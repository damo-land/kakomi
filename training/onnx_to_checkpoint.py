"""
Recover a PyTorch checkpoint from the exported ONNX model.

ONNX export (opset 13) fuses BatchNorm into Conv layers, so the ONNX file
has 36 weight tensors instead of 96.  We unfuse them back: extract the fused
conv weight+bias, then set BN to identity (weight=1, bias=0, mean=0, var=1).
The fused conv already encodes the BN transform, so inference gives identical
results.

Usage:
    python onnx_to_checkpoint.py --onnx wallgo_7x7.onnx --output checkpoints/best.pth.tar
"""

import argparse
import os
from types import SimpleNamespace

import numpy as np
import onnx
import torch

from wallgo.WallGoGame import WallGoGame
from wallgo.pytorch.WallGoNNet import WallGoNNet


MODEL_ARGS = SimpleNamespace(
    num_channels=128,
    num_res_blocks=6,
    lr=0.001,
    dropout=0.3,
    epochs=10,
    batch_size=64,
)


# Ordered list of (conv_weight_key, conv_has_bias, bn_prefix_or_None)
# Mirrors the layer order in WallGoNNet and the ONNX export order.
LAYER_MAP = [
    # Input block
    ('conv_input.weight', 'bn_input'),
    # 6 residual blocks × 2 convolutions each
    *[
        item
        for i in range(6)
        for item in [
            (f'res_blocks.{i}.conv1.weight', f'res_blocks.{i}.bn1'),
            (f'res_blocks.{i}.conv2.weight', f'res_blocks.{i}.bn2'),
        ]
    ],
    # Policy head
    ('policy_conv.weight', 'policy_bn'),
    # Value head
    ('value_conv.weight', 'value_bn'),
]

# FC layers that have direct name matches in ONNX
FC_LAYERS = ['policy_fc.weight', 'policy_fc.bias',
             'value_fc1.weight', 'value_fc1.bias',
             'value_fc2.weight', 'value_fc2.bias']


def recover_state_dict(onnx_path: str) -> dict:
    model = onnx.load(onnx_path)
    onnx_weights = {}
    for init in model.graph.initializer:
        onnx_weights[init.name] = np.array(onnx.numpy_helper.to_array(init))

    state_dict = {}

    # FC layers — these keep their names in ONNX
    for key in FC_LAYERS:
        if key in onnx_weights:
            state_dict[key] = torch.from_numpy(onnx_weights[key].copy())
            print(f'  FC:   {key:40s} {tuple(onnx_weights[key].shape)}')
        else:
            raise KeyError(f'Missing FC layer {key} in ONNX')

    # Conv+BN layers — ONNX names them onnx::Conv_NNN sequentially
    conv_keys = sorted(
        [k for k in onnx_weights if k.startswith('onnx::Conv_')],
        key=lambda k: int(k.split('_')[-1]),
    )

    # Each fused conv has weight + bias → 2 ONNX tensors per conv
    if len(conv_keys) != len(LAYER_MAP) * 2:
        raise ValueError(
            f'Expected {len(LAYER_MAP) * 2} conv tensors, got {len(conv_keys)}. '
            f'Keys: {conv_keys}'
        )

    for idx, (conv_key, bn_prefix) in enumerate(LAYER_MAP):
        w_onnx_key = conv_keys[idx * 2]
        b_onnx_key = conv_keys[idx * 2 + 1]

        w = onnx_weights[w_onnx_key]
        b = onnx_weights[b_onnx_key]

        # Store the fused conv weight and bias
        state_dict[conv_key] = torch.from_numpy(w.copy())
        # The original conv has bias=False, but the fused version bakes BN bias
        # into a conv bias.  We store it as the BN bias instead and set BN to
        # identity so that  conv(x) + fused_bias  ≡  BN(conv(x))  with
        # BN(weight=1, bias=fused_bias, mean=0, var=1).
        channels = b.shape[0]
        # BN formula: gamma * (x - mean) / sqrt(var + eps) + beta
        # For identity: need sqrt(var + eps) = 1, so var = 1 - eps
        eps = 1e-5  # PyTorch BatchNorm default
        state_dict[f'{bn_prefix}.weight'] = torch.ones(channels)
        state_dict[f'{bn_prefix}.bias'] = torch.from_numpy(b.copy())
        state_dict[f'{bn_prefix}.running_mean'] = torch.zeros(channels)
        state_dict[f'{bn_prefix}.running_var'] = torch.full((channels,), 1.0 - eps)
        state_dict[f'{bn_prefix}.num_batches_tracked'] = torch.tensor(0, dtype=torch.long)

        print(f'  Conv: {conv_key:40s} {tuple(w.shape)}  +  BN: {bn_prefix}')

    return state_dict


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--onnx', type=str, default='../public/wallgo_7x7.onnx')
    parser.add_argument('--output', type=str, default='checkpoints/best.pth.tar')
    cli = parser.parse_args()

    print(f'Loading ONNX from {cli.onnx}...')
    state_dict = recover_state_dict(cli.onnx)
    print(f'Recovered {len(state_dict)} parameters')

    # Verify by loading into a fresh model
    game = WallGoGame(n=7)
    net = WallGoNNet(game, MODEL_ARGS)
    net.load_state_dict(state_dict, strict=True)
    print('Loaded into PyTorch model (strict=True) ✓')

    # Verify outputs match ONNX
    import onnxruntime as ort
    session = ort.InferenceSession(cli.onnx)
    test_input = np.random.randn(1, 10, 7, 7).astype(np.float32)

    ort_result = session.run(None, {'board': test_input})

    net.eval()
    with torch.no_grad():
        pt_pi, pt_v = net(torch.FloatTensor(test_input))

    max_diff_pi = np.max(np.abs(pt_pi.numpy() - ort_result[0]))
    max_diff_v = np.max(np.abs(pt_v.numpy() - ort_result[1]))
    print(f'Max policy diff: {max_diff_pi:.6f}')
    print(f'Max value diff:  {max_diff_v:.6f}')

    if max_diff_pi > 0.001 or max_diff_v > 0.001:
        print('WARNING: Large diff detected — recovery may be imperfect')
    else:
        print('Outputs match ✓')

    # Save with optimizer state (fresh) to match NNet.load_checkpoint format
    optimizer = torch.optim.AdamW(net.parameters(), lr=MODEL_ARGS.lr, weight_decay=1e-4)
    os.makedirs(os.path.dirname(cli.output) or '.', exist_ok=True)
    torch.save({'state_dict': state_dict, 'optimizer': optimizer.state_dict()}, cli.output)
    print(f'Saved checkpoint to {cli.output}')


if __name__ == '__main__':
    main()

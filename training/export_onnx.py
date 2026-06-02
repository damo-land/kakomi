"""
Export trained PyTorch model to ONNX for browser/server inference.

Only exports policy + value heads (ownership and score are training-only).

Usage:
    python export_onnx.py
    python export_onnx.py --checkpoint checkpoints/best.pth.tar --output wallgo_7x7.onnx
"""

import argparse
import logging
import os
from types import SimpleNamespace

import numpy as np
import torch
import torch.nn as nn

from wallgo.WallGoGame import WallGoGame, NUM_PLANES
from wallgo.pytorch.NNet import NNet
from wallgo.pytorch.WallGoNNet import WallGoNNet

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(name)s %(levelname)s: %(message)s'
)
log = logging.getLogger(__name__)


class WallGoNNetExport(nn.Module):
    """Wrapper that only returns policy + value (drops ownership + score)."""

    def __init__(self, full_model):
        super().__init__()
        self.model = full_model

    def forward(self, x):
        pi, v, _own, _sc = self.model(x)
        return pi, v


def main():
    parser = argparse.ArgumentParser(description='Export Wall Go model to ONNX')
    parser.add_argument('--checkpoint', type=str, default='checkpoints/best.pth.tar')
    parser.add_argument('--output', type=str, default='wallgo_7x7.onnx')
    parser.add_argument('--factored-policy', action='store_true',
                        help='Checkpoint uses factored policy head')
    parser.add_argument('--num-channels', type=int, default=128)
    parser.add_argument('--num-res-blocks', type=int, default=10)
    cli_args = parser.parse_args()

    args = SimpleNamespace(
        num_channels=cli_args.num_channels,
        num_res_blocks=cli_args.num_res_blocks,
        lr=0.001,
        dropout=0.3,
        epochs=10,
        batch_size=64,
        factored_policy=cli_args.factored_policy,
    )

    game = WallGoGame(n=7)

    # Load trained model
    folder = '/'.join(cli_args.checkpoint.split('/')[:-1]) or '.'
    filename = cli_args.checkpoint.split('/')[-1]

    nnet = NNet(game, args)
    nnet.load_checkpoint(folder, filename)
    nnet.nnet.eval()

    # Wrap to export only policy + value
    export_model = WallGoNNetExport(nnet.nnet).cpu()
    export_model.eval()

    # Dummy input — 17 planes
    dummy_input = torch.randn(1, NUM_PLANES, 7, 7)

    # Export
    log.info(f'Exporting to {cli_args.output}...')
    torch.onnx.export(
        export_model,
        dummy_input,
        cli_args.output,
        input_names=['board'],
        output_names=['policy', 'value'],
        dynamic_axes={'board': {0: 'batch'}},
        opset_version=13,
        dynamo=False,
    )

    # Verify
    import onnx
    onnx_model = onnx.load(cli_args.output)
    onnx.checker.check_model(onnx_model)

    # Check output matches PyTorch
    import onnxruntime as ort
    session = ort.InferenceSession(cli_args.output)

    test_input = np.random.randn(1, NUM_PLANES, 7, 7).astype(np.float32)
    ort_result = session.run(None, {'board': test_input})

    export_model.eval()
    with torch.no_grad():
        pt_pi, pt_v = export_model(torch.FloatTensor(test_input))

    pt_pi_np = torch.exp(pt_pi).numpy()
    ort_pi_np = np.exp(ort_result[0])

    max_diff_pi = np.max(np.abs(pt_pi_np - ort_pi_np))
    max_diff_v = np.max(np.abs(pt_v.numpy() - ort_result[1]))

    log.info(f'Max policy diff: {max_diff_pi:.6f}')
    log.info(f'Max value diff: {max_diff_v:.6f}')
    log.info(f'Export successful! File size: {os.path.getsize(cli_args.output) / 1024 / 1024:.1f}MB')


if __name__ == '__main__':
    main()

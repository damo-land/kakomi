"""
Export trained PyTorch model to ONNX for browser inference.

Usage:
    python export_onnx.py
    python export_onnx.py --checkpoint checkpoints/best.pth.tar --output wallgo_7x7.onnx
"""

import argparse
import logging
from types import SimpleNamespace

import numpy as np
import torch

from wallgo.WallGoGame import WallGoGame
from wallgo.pytorch.NNet import NNet

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(name)s %(levelname)s: %(message)s'
)
log = logging.getLogger(__name__)


def main():
    parser = argparse.ArgumentParser(description='Export Wall Go model to ONNX')
    parser.add_argument('--checkpoint', type=str, default='checkpoints/best.pth.tar')
    parser.add_argument('--output', type=str, default='wallgo_7x7.onnx')
    cli_args = parser.parse_args()

    args = SimpleNamespace(
        num_channels=128,
        num_res_blocks=6,
        lr=0.001,
        dropout=0.3,
        epochs=10,
        batch_size=64,
    )

    game = WallGoGame(n=7)

    # Load trained model
    folder = '/'.join(cli_args.checkpoint.split('/')[:-1]) or '.'
    filename = cli_args.checkpoint.split('/')[-1]

    nnet = NNet(game, args)
    nnet.load_checkpoint(folder, filename)
    nnet.nnet.eval()

    # Move to CPU for ONNX export
    model = nnet.nnet.cpu()

    # Dummy input — 10 planes, see board_to_tensor in WallGoGame.py
    dummy_input = torch.randn(1, 10, 7, 7)

    # Export
    log.info(f'Exporting to {cli_args.output}...')
    torch.onnx.export(
        model,
        dummy_input,
        cli_args.output,
        input_names=['board'],
        output_names=['policy', 'value'],
        dynamic_axes={'board': {0: 'batch'}},
        opset_version=13,
    )

    # Verify
    import onnx
    onnx_model = onnx.load(cli_args.output)
    onnx.checker.check_model(onnx_model)

    # Check output matches PyTorch
    import onnxruntime as ort
    session = ort.InferenceSession(cli_args.output)

    test_input = np.random.randn(1, 10, 7, 7).astype(np.float32)
    ort_result = session.run(None, {'board': test_input})

    model.eval()
    with torch.no_grad():
        pt_pi, pt_v = model(torch.FloatTensor(test_input))

    pt_pi_np = torch.exp(pt_pi).numpy()
    ort_pi_np = np.exp(ort_result[0])  # ONNX outputs log_softmax

    max_diff_pi = np.max(np.abs(pt_pi_np - ort_pi_np))
    max_diff_v = np.max(np.abs(pt_v.numpy() - ort_result[1]))

    log.info(f'Max policy diff: {max_diff_pi:.6f}')
    log.info(f'Max value diff: {max_diff_v:.6f}')
    log.info(f'Export successful! File size: {os.path.getsize(cli_args.output) / 1024 / 1024:.1f}MB')


if __name__ == '__main__':
    import os
    main()

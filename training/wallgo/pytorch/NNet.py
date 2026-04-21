"""
NeuralNet wrapper for PyTorch — handles training, prediction, checkpointing.
Auto-detects device: CUDA → MPS (Apple Silicon) → CPU.
"""

import logging
import os
import time

import numpy as np
import torch
import torch.optim as optim
from tqdm import trange

from alpha_zero.NeuralNet import NeuralNet
from wallgo.pytorch.WallGoNNet import WallGoNNet
from wallgo.WallGoGame import board_to_tensor

log = logging.getLogger(__name__)


def get_device():
    """Auto-detect best available device."""
    if torch.cuda.is_available():
        device = torch.device('cuda')
        log.info(f'Using CUDA: {torch.cuda.get_device_name(0)}')
    elif hasattr(torch.backends, 'mps') and torch.backends.mps.is_available():
        device = torch.device('mps')
        log.info('Using Apple Silicon MPS')
    else:
        device = torch.device('cpu')
        log.info('Using CPU')
    return device


class NNet(NeuralNet):

    def __init__(self, game, args=None):
        if args is None:
            # Create default args for loading
            from types import SimpleNamespace
            args = SimpleNamespace(
                lr=0.001, dropout=0.3, epochs=10, batch_size=64,
                num_channels=128, num_res_blocks=6
            )

        self.game = game
        self.args = args
        self.device = get_device()
        self.nnet = WallGoNNet(game, args).to(self.device)
        self.optimizer = optim.Adam(self.nnet.parameters(), lr=args.lr)

    def train(self, examples):
        """
        Train on list of (board_tensor, pi, v) examples.
        board_tensor is a numpy array of shape (10, 7, 7).
        """
        self.nnet.train()

        for epoch in range(self.args.epochs):
            pi_losses = []
            v_losses = []

            batch_count = int(len(examples) / self.args.batch_size)
            t = trange(batch_count, desc=f'Epoch {epoch + 1}/{self.args.epochs}')

            # Shuffle examples
            indices = np.random.permutation(len(examples))

            for batch_idx in t:
                start = batch_idx * self.args.batch_size
                end = start + self.args.batch_size
                batch_indices = indices[start:end]

                boards = np.array([examples[i][0] for i in batch_indices])
                target_pis = np.array([examples[i][1] for i in batch_indices])
                target_vs = np.array([examples[i][2] for i in batch_indices])

                boards = torch.FloatTensor(boards).to(self.device)
                target_pis = torch.FloatTensor(target_pis).to(self.device)
                target_vs = torch.FloatTensor(target_vs).unsqueeze(1).to(self.device)

                # Forward
                out_pi, out_v = self.nnet(boards)

                # Loss
                l_pi = -torch.sum(target_pis * out_pi) / target_pis.size(0)
                l_v = torch.sum((target_vs - out_v) ** 2) / target_vs.size(0)
                total_loss = l_pi + l_v

                # Backward
                self.optimizer.zero_grad()
                total_loss.backward()
                self.optimizer.step()

                pi_losses.append(l_pi.item())
                v_losses.append(l_v.item())

                t.set_postfix(
                    Loss_pi=f'{np.mean(pi_losses):.4f}',
                    Loss_v=f'{np.mean(v_losses):.4f}'
                )

    def predict(self, board):
        """
        Return (pi, v) where pi is policy vector and v is scalar value.
        board is a Board object (canonical form).
        """
        from wallgo.WallGoLogic import Board
        if isinstance(board, Board):
            tensor = board_to_tensor(board, 1)
        else:
            tensor = board  # already a tensor (numpy array)

        tensor = torch.FloatTensor(tensor).unsqueeze(0).to(self.device)

        self.nnet.eval()
        with torch.no_grad():
            pi, v = self.nnet(tensor)

        return torch.exp(pi).data.cpu().numpy()[0], v.data.cpu().numpy()[0][0]

    def save_checkpoint(self, folder='checkpoint', filename='checkpoint.pth.tar'):
        filepath = os.path.join(folder, filename)
        if not os.path.exists(folder):
            os.makedirs(folder)
        torch.save({
            'state_dict': self.nnet.state_dict(),
            'optimizer': self.optimizer.state_dict(),
        }, filepath)

    def load_checkpoint(self, folder='checkpoint', filename='checkpoint.pth.tar'):
        filepath = os.path.join(folder, filename)
        if not os.path.exists(filepath):
            raise FileNotFoundError(f"No model in path {filepath}")
        checkpoint = torch.load(filepath, map_location=self.device, weights_only=False)
        self.nnet.load_state_dict(checkpoint['state_dict'])
        self.optimizer.load_state_dict(checkpoint['optimizer'])

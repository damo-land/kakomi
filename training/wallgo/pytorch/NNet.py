"""
NeuralNet wrapper for PyTorch — handles training, prediction, checkpointing.
Auto-detects device: CUDA → MPS (Apple Silicon) → CPU.
"""

import logging
import os
import time

import numpy as np
import torch
import torch.nn.functional as F
import torch.optim as optim
from tqdm import trange

from alpha_zero.NeuralNet import NeuralNet
from wallgo.pytorch.WallGoNNet import WallGoNNet, NUM_SCORE_BUCKETS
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
            from types import SimpleNamespace
            args = SimpleNamespace(
                lr=0.001, dropout=0.3, epochs=10, batch_size=64,
                num_channels=128, num_res_blocks=10
            )

        self.game = game
        self.args = args
        self.device = get_device()
        self.nnet = WallGoNNet(game, args).to(self.device)
        weight_decay = getattr(args, 'weight_decay', 1e-4)
        self.optimizer = optim.AdamW(self.nnet.parameters(), lr=args.lr, weight_decay=weight_decay)

        # Cosine annealing LR schedule
        total_epochs = getattr(args, 'numIters', 200) * getattr(args, 'epochs', 10)
        self.scheduler = optim.lr_scheduler.CosineAnnealingLR(
            self.optimizer, T_max=total_epochs, eta_min=1e-5
        )

    def train(self, examples):
        """
        Train on list of examples. Each example is one of:
          - (board_tensor, pi, v)                     — legacy 3-tuple
          - (board_tensor, pi, v, ownership, score)   — new 5-tuple
        board_tensor is numpy (17, 7, 7). ownership is numpy (7, 7) or None.
        score is an int (-25 to +25) or None.
        """
        self.nnet.train()

        for epoch in range(self.args.epochs):
            pi_losses = []
            v_losses = []
            own_losses = []
            sc_losses = []

            batch_count = int(len(examples) / self.args.batch_size)
            t = trange(batch_count, desc=f'Epoch {epoch + 1}/{self.args.epochs}')

            indices = np.random.permutation(len(examples))

            for batch_idx in t:
                start = batch_idx * self.args.batch_size
                end = start + self.args.batch_size
                batch_indices = indices[start:end]

                boards = np.array([examples[i][0] for i in batch_indices])
                target_vs = np.array([examples[i][2] for i in batch_indices])

                boards = torch.FloatTensor(boards).to(self.device)
                target_vs = torch.FloatTensor(target_vs).unsqueeze(1).to(self.device)

                # Forward
                out_pi, out_v, out_own, out_sc = self.nnet(boards)

                # Policy loss — only for examples with full-search pi (not None)
                pi_indices = [i for i in batch_indices if examples[i][1] is not None]
                if len(pi_indices) > 0:
                    pi_boards_idx = [list(batch_indices).index(i) for i in pi_indices]
                    target_pis = np.array([examples[i][1] for i in pi_indices])
                    target_pis = torch.FloatTensor(target_pis).to(self.device)
                    l_pi = -torch.sum(target_pis * out_pi[pi_boards_idx]) / target_pis.size(0)
                else:
                    l_pi = torch.tensor(0.0, device=self.device)

                # Value loss (always computed)
                l_v = torch.sum((target_vs - out_v) ** 2) / target_vs.size(0)
                total_loss = l_pi + 0.25 * l_v

                # Ownership loss (if available) — check ALL examples in batch for valid ownership
                own_indices = [i for i in batch_indices
                               if len(examples[i]) > 3 and examples[i][3] is not None]
                if len(own_indices) > 0:
                    own_batch_idx = [list(batch_indices).index(i) for i in own_indices]
                    target_own = np.array([examples[i][3] for i in own_indices])
                    target_own = torch.FloatTensor(target_own).unsqueeze(1).to(self.device)
                    # Target is in [-1, 1], convert to [0, 1] for BCE, clamp for safety
                    target_own_01 = torch.clamp((target_own + 1.0) / 2.0, 0.0, 1.0)
                    l_own = F.binary_cross_entropy(out_own[own_batch_idx], target_own_01)
                    total_loss += 0.15 * l_own
                    own_losses.append(l_own.item())

                # Score loss (if available) — check ALL examples in batch for valid score
                sc_indices = [i for i in batch_indices
                              if len(examples[i]) > 4 and examples[i][4] is not None]
                if len(sc_indices) > 0:
                    sc_batch_idx = [list(batch_indices).index(i) for i in sc_indices]
                    target_sc_raw = np.array([examples[i][4] for i in sc_indices])
                    # Clamp and shift to bucket index: score -25 → bucket 0, score +25 → bucket 50
                    target_sc_idx = np.clip(target_sc_raw + 25, 0, NUM_SCORE_BUCKETS - 1).astype(np.int64)
                    target_sc_idx = torch.LongTensor(target_sc_idx).to(self.device)
                    l_sc = F.nll_loss(out_sc[sc_batch_idx], target_sc_idx)
                    total_loss += 0.05 * l_sc
                    sc_losses.append(l_sc.item())

                    # Score CDF loss — ordinal gradient (KataGo-style)
                    # Penalizes wrong buckets proportional to their distance from the truth,
                    # giving richer gradient than NLL alone.
                    sc_probs = torch.exp(out_sc[sc_batch_idx])           # (N, 51) softmax probs
                    sc_cdf_pred = torch.cumsum(sc_probs, dim=1)          # (N, 51) predicted CDF
                    bucket_ids = torch.arange(NUM_SCORE_BUCKETS, device=self.device).unsqueeze(0)  # (1, 51)
                    target_expanded = target_sc_idx.unsqueeze(1)         # (N, 1)
                    sc_cdf_target = (bucket_ids >= target_expanded).float()  # (N, 51) step function
                    l_sc_cdf = torch.mean((sc_cdf_pred - sc_cdf_target) ** 2)
                    total_loss += 0.05 * l_sc_cdf

                # Backward
                self.optimizer.zero_grad()
                total_loss.backward()
                torch.nn.utils.clip_grad_norm_(self.nnet.parameters(), 1.0)
                self.optimizer.step()

                pi_losses.append(l_pi.item())
                v_losses.append(l_v.item())

                postfix = {
                    'Loss_pi': f'{np.mean(pi_losses):.4f}',
                    'Loss_v': f'{np.mean(v_losses):.4f}',
                }
                if own_losses:
                    postfix['Loss_own'] = f'{np.mean(own_losses):.4f}'
                if sc_losses:
                    postfix['Loss_sc'] = f'{np.mean(sc_losses):.4f}'
                t.set_postfix(**postfix)

            # Step LR scheduler after each epoch
            if self.scheduler is not None:
                self.scheduler.step()

        # Return final epoch losses for monitoring
        return {
            'pi': float(np.mean(pi_losses)) if pi_losses else 0.0,
            'v': float(np.mean(v_losses)) if v_losses else 0.0,
            'own': float(np.mean(own_losses)) if own_losses else 0.0,
            'sc': float(np.mean(sc_losses)) if sc_losses else 0.0,
        }

    def predict(self, board):
        """
        Return (pi, v) where pi is policy vector and v is scalar value.
        board is a Board object (canonical form).
        """
        from wallgo.WallGoLogic import Board
        if isinstance(board, Board):
            tensor = board_to_tensor(board, 1)
        else:
            tensor = board

        tensor = torch.FloatTensor(tensor).unsqueeze(0).to(self.device)

        self.nnet.eval()
        with torch.no_grad():
            pi, v, _own, _sc = self.nnet(tensor)

        return torch.exp(pi).data.cpu().numpy()[0], v.data.cpu().numpy()[0][0]

    def save_checkpoint(self, folder='checkpoint', filename='checkpoint.pth.tar'):
        filepath = os.path.join(folder, filename)
        if not os.path.exists(folder):
            os.makedirs(folder)
        torch.save({
            'state_dict': self.nnet.state_dict(),
            'optimizer': self.optimizer.state_dict(),
            'scheduler': self.scheduler.state_dict() if self.scheduler else None,
        }, filepath)

    def load_checkpoint(self, folder='checkpoint', filename='checkpoint.pth.tar'):
        filepath = os.path.join(folder, filename)
        if not os.path.exists(filepath):
            raise FileNotFoundError(f"No model in path {filepath}")
        checkpoint = torch.load(filepath, map_location=self.device, weights_only=False)
        self.nnet.load_state_dict(checkpoint['state_dict'])
        try:
            self.optimizer.load_state_dict(checkpoint['optimizer'])
        except (ValueError, KeyError):
            log.warning('Optimizer state incompatible (Adam→AdamW migration), reinitializing')
        if self.scheduler and checkpoint.get('scheduler'):
            try:
                self.scheduler.load_state_dict(checkpoint['scheduler'])
            except (ValueError, KeyError):
                log.warning('Scheduler state incompatible, reinitializing')

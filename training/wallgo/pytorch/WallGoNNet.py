"""
ResNet with policy + value heads for Wall Go.
"""

import torch
import torch.nn as nn
import torch.nn.functional as F


class ResBlock(nn.Module):
    """Residual block with two 3×3 convolutions."""

    def __init__(self, channels):
        super().__init__()
        self.conv1 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn1 = nn.BatchNorm2d(channels)
        self.conv2 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn2 = nn.BatchNorm2d(channels)

    def forward(self, x):
        residual = x
        out = F.relu(self.bn1(self.conv1(x)))
        out = self.bn2(self.conv2(out))
        out += residual
        return F.relu(out)


class WallGoNNet(nn.Module):
    """
    Neural network for Wall Go.

    Input: (batch, 10, 7, 7)   — see board_to_tensor for plane layout
    Output: policy logits (batch, action_size=833), value (batch, 1)
    """

    def __init__(self, game, args):
        super().__init__()
        self.board_x, self.board_y = game.getBoardSize()
        self.action_size = game.getActionSize()
        self.args = args

        num_channels = args.num_channels
        num_res_blocks = args.num_res_blocks
        dropout = args.dropout

        # Input conv — 10 planes (see board_to_tensor in WallGoGame.py)
        self.conv_input = nn.Conv2d(10, num_channels, 3, padding=1, bias=False)
        self.bn_input = nn.BatchNorm2d(num_channels)

        # Residual blocks
        self.res_blocks = nn.ModuleList([
            ResBlock(num_channels) for _ in range(num_res_blocks)
        ])

        # Policy head
        self.policy_conv = nn.Conv2d(num_channels, 32, 1, bias=False)
        self.policy_bn = nn.BatchNorm2d(32)
        self.policy_fc = nn.Linear(32 * self.board_x * self.board_y, self.action_size)
        self.policy_dropout = nn.Dropout(dropout)

        # Value head
        self.value_conv = nn.Conv2d(num_channels, 1, 1, bias=False)
        self.value_bn = nn.BatchNorm2d(1)
        self.value_fc1 = nn.Linear(self.board_x * self.board_y, 64)
        self.value_fc2 = nn.Linear(64, 1)
        self.value_dropout = nn.Dropout(dropout)

    def forward(self, x):
        # Input block
        x = F.relu(self.bn_input(self.conv_input(x)))

        # Residual blocks
        for block in self.res_blocks:
            x = block(x)

        # Policy head
        pi = F.relu(self.policy_bn(self.policy_conv(x)))
        pi = pi.view(pi.size(0), -1)
        pi = self.policy_dropout(pi)
        pi = self.policy_fc(pi)
        pi = F.log_softmax(pi, dim=1)

        # Value head
        v = F.relu(self.value_bn(self.value_conv(x)))
        v = v.view(v.size(0), -1)
        v = self.value_dropout(v)
        v = F.relu(self.value_fc1(v))
        v = torch.tanh(self.value_fc2(v))

        return pi, v

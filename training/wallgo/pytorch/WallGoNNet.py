"""
ResNet with policy, value, ownership, and score heads for Wall Go.
Includes global pooling in residual blocks (KataGo-style).
"""

import torch
import torch.nn as nn
import torch.nn.functional as F

NUM_INPUT_PLANES = 17
NUM_SCORE_BUCKETS = 51  # -25 to +25


class ResBlockWithGlobalPool(nn.Module):
    """Residual block with two 3×3 convolutions and global pooling bias."""

    def __init__(self, channels):
        super().__init__()
        self.conv1 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn1 = nn.BatchNorm2d(channels)
        self.conv2 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn2 = nn.BatchNorm2d(channels)
        # Global pooling branch: mean + max → FC → per-channel bias
        self.pool_fc = nn.Linear(channels * 2, channels)

    def forward(self, x):
        residual = x
        out = F.relu(self.bn1(self.conv1(x)))
        out = self.bn2(self.conv2(out))
        # Global pooling: board-wide context as a spatial bias
        pool_mean = x.mean(dim=[2, 3])          # (batch, channels)
        pool_max = x.amax(dim=[2, 3])            # (batch, channels)
        pool = torch.cat([pool_mean, pool_max], dim=1)
        bias = self.pool_fc(pool).unsqueeze(-1).unsqueeze(-1)
        out = out + bias
        out += residual
        return F.relu(out)


class WallGoNNet(nn.Module):
    """
    Neural network for Wall Go.

    Input: (batch, 17, 7, 7)   — see board_to_tensor for plane layout
    Output:
      - policy: log-softmax (batch, action_size=833)
      - value: tanh (batch, 1)
      - ownership: sigmoid (batch, 1, 7, 7)  [training only]
      - score: log-softmax (batch, 51)        [training only]
    """

    def __init__(self, game, args):
        super().__init__()
        self.board_x, self.board_y = game.getBoardSize()
        self.action_size = game.getActionSize()
        self.args = args

        num_channels = args.num_channels
        num_res_blocks = args.num_res_blocks
        dropout = args.dropout

        # Input conv — 17 planes
        self.conv_input = nn.Conv2d(NUM_INPUT_PLANES, num_channels, 3, padding=1, bias=False)
        self.bn_input = nn.BatchNorm2d(num_channels)

        # Residual blocks with global pooling
        self.res_blocks = nn.ModuleList([
            ResBlockWithGlobalPool(num_channels) for _ in range(num_res_blocks)
        ])

        # Policy head
        self.policy_conv = nn.Conv2d(num_channels, 32, 1, bias=False)
        self.policy_bn = nn.BatchNorm2d(32)
        self.policy_fc = nn.Linear(32 * self.board_x * self.board_y, self.action_size)
        self.policy_dropout = nn.Dropout(dropout)

        # Value head — local conv branch + global avg pool branch
        self.value_conv = nn.Conv2d(num_channels, 32, 1, bias=False)
        self.value_bn = nn.BatchNorm2d(32)
        # local: 32 * board_x * board_y features; global avg pool: 32 features
        value_in = 32 * self.board_x * self.board_y + 32
        self.value_fc1 = nn.Linear(value_in, 256)
        self.value_fc2 = nn.Linear(256, 1)
        self.value_dropout = nn.Dropout(dropout)

        # Ownership head (auxiliary — predicts per-cell territory at game end)
        self.ownership_conv = nn.Conv2d(num_channels, 1, 1)

        # Score head (auxiliary — predicts final score difference)
        self.score_conv = nn.Conv2d(num_channels, 1, 1, bias=False)
        self.score_bn = nn.BatchNorm2d(1)
        self.score_fc = nn.Linear(self.board_x * self.board_y, NUM_SCORE_BUCKETS)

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

        # Value head — local + global avg pool branches
        v = F.relu(self.value_bn(self.value_conv(x)))
        v_local = v.view(v.size(0), -1)                        # (batch, 32*7*7)
        v_global = v.mean(dim=[2, 3])                          # (batch, 32)
        v = torch.cat([v_local, v_global], dim=1)              # (batch, 32*49+32)
        v = self.value_dropout(v)
        v = F.relu(self.value_fc1(v))
        v = torch.tanh(self.value_fc2(v))

        # Ownership head
        own = torch.sigmoid(self.ownership_conv(x))  # (batch, 1, 7, 7)

        # Score head
        sc = F.relu(self.score_bn(self.score_conv(x)))
        sc = sc.view(sc.size(0), -1)
        sc = F.log_softmax(self.score_fc(sc), dim=1)

        return pi, v, own, sc

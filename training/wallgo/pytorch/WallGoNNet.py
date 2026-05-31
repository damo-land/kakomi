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


class FactoredPolicyHead(nn.Module):
    """Factored policy: P(action) = P(stone) * P(dest|stone) * P(wall|stone,dest).

    Decomposes the 784 movement actions (4 stones x 49 dests x 4 walls) into
    three sub-heads sharing the trunk. Each sub-head learns simpler patterns:
    - Stone head: which piece to move (global decision)
    - Dest head: where to move it (spatial, per-stone)
    - Wall head: which wall to place (spatial, per-stone)

    The placement phase uses a separate spatial head (49 logits).

    Total params: ~3K vs ~1.3M for flat head. The structural constraint forces
    parameter sharing across related actions — "stone 2 to (3,4) is good"
    automatically applies regardless of wall choice.
    """

    def __init__(self, num_channels, board_size=7, num_stones=4):
        super().__init__()
        self.board_size = board_size
        self.num_stones = num_stones
        n = board_size

        # Stone selection: global avg pool → FC → 4 logits
        self.stone_fc = nn.Linear(num_channels, num_stones)

        # Destination: Conv 1x1 → num_stones channels of NxN spatial maps
        self.dest_conv = nn.Conv2d(num_channels, num_stones, 1)

        # Wall: Conv 1x1 → num_stones*4 channels (reshaped to stone x wall x spatial)
        self.wall_conv = nn.Conv2d(num_channels, num_stones * 4, 1)

        # Placement: Conv 1x1 → 1 channel of NxN
        self.place_conv = nn.Conv2d(num_channels, 1, 1)

        # Precompute sizes
        self._n2 = n * n  # 49
        self._place_count = n * n  # 49
        self._move_count = num_stones * n * n * 4  # 784

    def forward(self, trunk):
        """Compute factored log-policy, reconstructed as full 833-dim vector.

        Args:
            trunk: (batch, C, N, N) trunk output from residual blocks.
        Returns:
            log_pi: (batch, 833) log-probabilities, same format as flat head.
        """
        batch = trunk.size(0)
        ns = self.num_stones
        n2 = self._n2

        # --- Placement logits: (batch, 49) ---
        place_logits = self.place_conv(trunk).view(batch, n2)

        # --- Stone logits: (batch, 4) ---
        pooled = trunk.mean(dim=[2, 3])
        stone_logits = self.stone_fc(pooled)
        log_stone = F.log_softmax(stone_logits, dim=1)  # (batch, 4)

        # --- Dest logits: (batch, 4, 49) ---
        dest_logits = self.dest_conv(trunk).view(batch, ns, n2)
        log_dest = F.log_softmax(dest_logits, dim=2)  # softmax over 49 dests per stone

        # --- Wall logits: (batch, 4, 4, 49) ---
        wall_logits = self.wall_conv(trunk)  # (batch, 16, N, N)
        wall_logits = wall_logits.view(batch, ns, 4, n2)  # (batch, stone, wall, dest)
        log_wall = F.log_softmax(wall_logits, dim=2)  # softmax over 4 walls per (stone, dest)

        # --- Joint log-probability for movement actions ---
        # Broadcasting: (batch, 4, 1, 1) + (batch, 4, 49, 1) + (batch, 4, 49, 4)
        log_wall_reordered = log_wall.permute(0, 1, 3, 2)  # (batch, stone, dest, wall)
        log_joint = (log_stone.unsqueeze(2).unsqueeze(3) +
                     log_dest.unsqueeze(3) +
                     log_wall_reordered)
        # log_joint: (batch, 4, 49, 4) = (batch, stone, dest, wall)
        # Flatten to (batch, 784) — matches encode_move layout: stone*196 + dest*4 + wall
        move_log_probs = log_joint.reshape(batch, self._move_count)

        # --- Combine placement + movement ---
        # During placement phase, only placement actions are valid (masked by getValidMoves).
        # During movement phase, only movement actions are valid.
        # We apply log_softmax to placement separately, then concatenate.
        log_place = F.log_softmax(place_logits, dim=1)  # (batch, 49)

        log_pi = torch.cat([log_place, move_log_probs], dim=1)  # (batch, 833)
        return log_pi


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
        self.use_factored_policy = getattr(args, 'factored_policy', False)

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

        # Policy head — flat or factored
        if self.use_factored_policy:
            self.factored_policy = FactoredPolicyHead(num_channels, self.board_x)
        else:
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
        if self.use_factored_policy:
            pi = self.factored_policy(x)
        else:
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

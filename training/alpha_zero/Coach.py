"""
Self-play training loop for alpha-zero-general.
Vendored and patched for Wall Go training.
"""

import ctypes
import logging
import multiprocessing
import os
import sys
from collections import deque
from pickle import Pickler, Unpickler
from random import shuffle

import numpy as np
from tqdm import tqdm, trange

from alpha_zero.Arena import Arena
from alpha_zero.MCTS import MCTS

# On Linux, force glibc to return freed pages to the OS.
# Python's pymalloc holds onto arenas even after objects are freed;
# malloc_trim reclaims them, preventing RSS from growing monotonically.
try:
    _libc = ctypes.CDLL('libc.so.6')
    def _release_memory():
        _libc.malloc_trim(0)
except OSError:
    def _release_memory():
        pass

log = logging.getLogger(__name__)

MAX_MOVES = 200  # Safety net: discard games that exceed this length


# ---------------------------------------------------------------------------
# Episode logic — shared by sequential and parallel paths
# ---------------------------------------------------------------------------

def _compute_final_ownership(board, game) -> np.ndarray:
    """Compute per-cell ownership from terminal board state.
    Returns 7x7 array: +1 = player 1 territory, -1 = player 2, 0 = neutral."""
    n = board.size
    ownership = np.zeros((n, n), dtype=np.float32)
    territory = board.get_territory_map()
    for player_val, cells in territory.items():
        for (y, x) in cells:
            ownership[y][x] = float(player_val)
    # Mark stone positions as owned by the stone's player
    for y in range(n):
        for x in range(n):
            if board.stones[y][x] != 0:
                ownership[y][x] = float(board.stones[y][x])
    return ownership


def _compute_final_score(board) -> int:
    """Compute final score difference (P1 territory - P2 territory)."""
    scores = board.get_scores()
    return scores.get(1, 0) - scores.get(-1, 0)


def _run_episode(game, nnet, args):
    """Execute one self-play episode.

    Returns list of (board_tensor, pi_or_None, v, ownership, score) training examples.
    pi is None for fast-search moves (playout cap randomization) — these
    contribute value/ownership/score targets only.
    """
    mcts = MCTS(game, nnet, args)
    trainExamples = []
    board = game.getInitBoard()
    curPlayer = 1
    episodeStep = 0

    full_sims = args.numMCTSSims
    fast_sims = max(full_sims // 4, 10)
    playout_cap_prob = getattr(args, 'playout_cap_prob', 0.25)

    while True:
        episodeStep += 1

        if episodeStep > MAX_MOVES:
            return []

        canonicalBoard = game.getCanonicalForm(board, curPlayer)
        temp = int(episodeStep < args.tempThreshold)

        # Playout cap randomization: 25% full search, 75% fast search
        use_full = np.random.random() < playout_cap_prob
        sims = full_sims if use_full else fast_sims

        pi = mcts.getActionProb(canonicalBoard, temp=temp, num_sims=sims)
        sym = game.getSymmetries(canonicalBoard, pi)
        for sym_idx, (b, p) in enumerate(sym):
            # Store pi only for full-search positions; None for fast-search
            trainExamples.append([b, curPlayer, p if use_full else None, sym_idx])

        action = np.random.choice(len(pi), p=pi)
        board, curPlayer = game.getNextState(board, curPlayer, action)

        r = game.getGameEnded(board, curPlayer)
        if r != 0:
            ownership = _compute_final_ownership(board, game)
            score_diff = _compute_final_score(board)

            # Get symmetry coord functions for transforming ownership
            from wallgo.WallGoGame import SYMMETRY_FNS
            n = board.size

            # Max possible territory on a 7×7 board (all 49 cells)
            max_territory = n * n

            results = []
            for x in trainExamples:
                player_sign = 1 if x[1] == 1 else -1
                sym_idx = x[3]  # symmetry index stored during self-play

                # Transform ownership map with the same symmetry as the board tensor
                _, coord_fn = SYMMETRY_FNS[sym_idx]
                own_transformed = np.zeros((n, n), dtype=np.float32)
                for y in range(n):
                    for xc in range(n):
                        ny, nx = coord_fn(y, xc)
                        own_transformed[ny][nx] = ownership[y][xc]
                own_transformed = own_transformed * player_sign

                # Value target: 50% binary outcome + 50% normalized score margin.
                # The score margin gives richer gradient signal, especially for close games.
                binary_outcome = float(r * ((-1) ** (x[1] != curPlayer)))
                score_margin = float(np.clip(score_diff * player_sign / max_territory, -1.0, 1.0))
                value_target = 0.5 * binary_outcome + 0.5 * score_margin

                results.append((
                    x[0],                                  # board tensor (already transformed)
                    x[2],                                  # policy (or None)
                    value_target,                          # mixed value target
                    own_transformed,                       # ownership (transformed + player-relative)
                    score_diff * player_sign,              # score (player-relative)
                ))
            return results


# ---------------------------------------------------------------------------
# Parallel self-play infrastructure
# ---------------------------------------------------------------------------

_worker_state = {}  # per-process state, populated by _init_worker


def _init_worker(n, args_dict, checkpoint_folder, checkpoint_file):
    """Per-process initializer for parallel self-play workers.

    Hides CUDA so workers use CPU-only inference, avoiding GPU memory
    contention and CUDA-fork issues.  Each worker gets its own Game,
    NNet, and args — fully independent.
    """
    # Hide GPU before torch is imported so workers stay on CPU.
    os.environ['CUDA_VISIBLE_DEVICES'] = ''

    import torch
    torch.set_num_threads(1)  # prevent CPU oversubscription

    from types import SimpleNamespace
    from wallgo.WallGoGame import WallGoGame
    from wallgo.pytorch.NNet import NNet as NNetWrapper

    args = SimpleNamespace(**args_dict)
    game = WallGoGame(n=n)
    nnet = NNetWrapper(game, args)
    nnet.load_checkpoint(checkpoint_folder, checkpoint_file)

    _worker_state['game'] = game
    _worker_state['nnet'] = nnet
    _worker_state['args'] = args


def _worker_episode(seed):
    """Entry point for a single self-play episode in a worker process."""
    np.random.seed(seed)
    result = _run_episode(
        _worker_state['game'],
        _worker_state['nnet'],
        _worker_state['args'],
    )
    _release_memory()
    return result


# ---------------------------------------------------------------------------
# Coach
# ---------------------------------------------------------------------------

class Coach:
    """
    Executes self-play + learning loop.
    """

    def __init__(self, game, nnet, args):
        self.game = game
        self.nnet = nnet
        # Pass the same args to the previous-best network so its architecture
        # matches nnet — otherwise checkpoint reloads fail with shape mismatches
        # when training is run with non-default num_channels / num_res_blocks.
        self.pnet = self.nnet.__class__(game, args)
        self.args = args
        self.trainExamplesHistory = []
        self.skipFirstSelfPlay = False
        self.monitor = None

        # Initialize training monitor if available
        try:
            from training_monitor import TrainingMonitor
            self.monitor = TrainingMonitor(
                auto_stop=getattr(args, 'auto_stop', False),
            )
        except ImportError:
            pass

    def executeEpisode(self):
        """Execute one episode of self-play (sequential path)."""
        return _run_episode(self.game, self.nnet, self.args)

    def learn(self):
        """
        Main training loop.
        """
        num_workers = getattr(self.args, 'num_workers', 1)
        if num_workers <= 0:
            num_workers = min(os.cpu_count() or 1, 16)
        use_parallel = num_workers > 1

        if use_parallel:
            log.info(f'Parallel self-play: {num_workers} workers (CPU inference)')

        if self.monitor:
            self.monitor.notify_start(vars(self.args))

        for i in range(1, self.args.numIters + 1):
            log.info(f'Starting Iter #{i} ...')

            if not self.skipFirstSelfPlay or i > 1:
                iterationTrainExamples = deque([], maxlen=self.args.maxlenOfQueue)

                if use_parallel:
                    self._parallel_self_play(iterationTrainExamples, num_workers)
                else:
                    for _ in trange(self.args.numEps, desc='Self Play'):
                        iterationTrainExamples += _run_episode(
                            self.game, self.nnet, self.args
                        )
                        _release_memory()

                self.trainExamplesHistory.append(iterationTrainExamples)

            if len(self.trainExamplesHistory) > self.args.numItersForTrainExamplesHistory:
                log.warning(
                    f"Removing oldest entry in trainExamplesHistory. "
                    f"len={len(self.trainExamplesHistory)}"
                )
                self.trainExamplesHistory.pop(0)

            # Save training examples every 5 iterations (and on the last).
            # Pickling the full history is expensive; only needed for resume.
            if i % 5 == 0 or i == self.args.numIters:
                self.saveTrainExamples(i - 1)

            trainExamples = []
            for e in self.trainExamplesHistory:
                trainExamples.extend(e)
            shuffle(trainExamples)

            self.nnet.save_checkpoint(
                folder=self.args.checkpoint, filename='temp.pth.tar'
            )
            self.pnet.load_checkpoint(
                folder=self.args.checkpoint, filename='temp.pth.tar'
            )

            # Arena evaluation: deterministic mode, optionally fewer sims
            from copy import copy
            arena_args = copy(self.args)
            arena_args.gumbel_scale = 0.0
            arena_sims = getattr(self.args, 'arena_mcts_sims', None)
            if arena_sims:
                arena_args.numMCTSSims = arena_sims

            pmcts = MCTS(self.game, self.pnet, arena_args)

            train_losses = self.nnet.train(trainExamples)
            nmcts = MCTS(self.game, self.nnet, arena_args)

            log.info('PITTING AGAINST PREVIOUS VERSION')
            arena = Arena(
                lambda x: np.argmax(pmcts.getActionProb(x, temp=0)),
                lambda x: np.argmax(nmcts.getActionProb(x, temp=0)),
                self.game,
            )
            pwins, nwins, draws = arena.playGames(self.args.arenaCompare)

            log.info(
                f'NEW/PREV WINS : {nwins} / {pwins} ; DRAWS : {draws}'
            )
            accepted = (
                pwins + nwins > 0
                and float(nwins) / (pwins + nwins) >= self.args.updateThreshold
            )

            if not accepted:
                log.info('REJECTING NEW MODEL')
                self.nnet.load_checkpoint(
                    folder=self.args.checkpoint, filename='temp.pth.tar'
                )
            else:
                log.info('ACCEPTING NEW MODEL')
                self.nnet.save_checkpoint(
                    folder=self.args.checkpoint, filename=self.getCheckpointFile(i)
                )
                self.nnet.save_checkpoint(
                    folder=self.args.checkpoint, filename='best.pth.tar'
                )

            # Training monitor
            if self.monitor:
                self.monitor.log_iteration(
                    iteration=i,
                    nwins=nwins, pwins=pwins, draws=draws,
                    accepted=accepted,
                    losses=train_losses or {},
                )

    def _parallel_self_play(self, iterationTrainExamples, num_workers):
        """Run self-play episodes across multiple CPU-only worker processes."""
        # Save current weights for workers to load
        self.nnet.save_checkpoint(
            folder=self.args.checkpoint, filename='_selfplay.pth.tar'
        )

        # Serialize args — only primitive types survive pickling cleanly
        args_dict = {
            k: v for k, v in vars(self.args).items()
            if isinstance(v, (int, float, str, bool))
        }

        # Unique seed per episode for reproducibility
        seeds = np.random.randint(0, 2**31, size=self.args.numEps).tolist()

        ctx = multiprocessing.get_context('spawn')
        with ctx.Pool(
            processes=num_workers,
            initializer=_init_worker,
            initargs=(
                self.game.n,
                args_dict,
                self.args.checkpoint,
                '_selfplay.pth.tar',
            ),
        ) as pool:
            for examples in tqdm(
                pool.imap_unordered(_worker_episode, seeds),
                total=self.args.numEps,
                desc=f'Self Play ({num_workers}w)',
            ):
                iterationTrainExamples += examples

    def getCheckpointFile(self, iteration):
        return f'checkpoint_{iteration}.pth.tar'

    def saveTrainExamples(self, iteration):
        folder = self.args.checkpoint
        if not os.path.exists(folder):
            os.makedirs(folder)
        filename = os.path.join(
            folder, self.getCheckpointFile(iteration) + ".examples"
        )
        with open(filename, "wb+") as f:
            Pickler(f).dump(self.trainExamplesHistory)

        # Remove older .examples files to prevent disk exhaustion.
        # Only the latest is needed for resume.
        import glob
        for old in glob.glob(os.path.join(folder, "checkpoint_*.pth.tar.examples")):
            if old != filename:
                try:
                    os.remove(old)
                except OSError:
                    pass

    def loadTrainExamples(self):
        modelFile = os.path.join(
            self.args.load_model[0], self.args.load_model[1]
        )
        examplesFile = modelFile + ".examples"
        if not os.path.isfile(examplesFile):
            log.warning(f'File "{examplesFile}" with trainExamples not found!')
            r = input("Continue? [y|n]")
            if r != "y":
                sys.exit()
        else:
            log.info("File with trainExamples found. Loading it...")
            with open(examplesFile, "rb") as f:
                self.trainExamplesHistory = Unpickler(f).load()
            log.info('Loading done!')
            self.skipFirstSelfPlay = True

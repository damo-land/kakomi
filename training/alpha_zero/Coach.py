"""
Self-play training loop for alpha-zero-general.
Vendored and patched for Wall Go training.

Methodology: KataGo architecture + Gumbel AlphaZero (always-update, no arena gate).
Self-play uses 75% current model / 25% randomly-sampled past checkpoints
to prevent catastrophic forgetting.
"""

import ctypes
import glob
import logging
import math
import multiprocessing
import os
import sys
from collections import deque
from copy import copy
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
# Replay buffer with recency-weighted sampling
# ---------------------------------------------------------------------------

class ReplayBuffer:
    """Fixed-size replay buffer with exponential-decay sampling.

    Replaces the old 'keep last N iterations' approach, which caused sudden
    distribution shifts when old data dropped out. Exponential decay gives
    smooth transitions: recent data is weighted more but old data still
    contributes diversity.
    """

    def __init__(self, max_size=2_000_000):
        self.max_size = max_size
        self.buffer = []         # list of training examples
        self.iterations = []     # iteration each example was added
        self._write_pos = 0      # ring-buffer write cursor
        self._full = False

    def __len__(self):
        return len(self.buffer) if not self._full else self.max_size

    def add(self, examples, iteration):
        """Add a batch of examples tagged with their iteration number."""
        for ex in examples:
            if len(self.buffer) < self.max_size:
                self.buffer.append(ex)
                self.iterations.append(iteration)
            else:
                self._full = True
                self.buffer[self._write_pos] = ex
                self.iterations[self._write_pos] = iteration
            self._write_pos = (self._write_pos + 1) % self.max_size

    def sample(self, n, current_iter, half_life=100):
        """Sample n examples with recency bias.

        half_life: examples from this many iterations ago are weighted at 50%.
        """
        size = len(self)
        if size == 0:
            return []
        n = min(n, size)

        iters = np.array(self.iterations[:size], dtype=np.float64)
        weights = np.power(2.0, -(current_iter - iters) / half_life)
        weights /= weights.sum()

        indices = np.random.default_rng().choice(size, size=n, p=weights, replace=False)
        return [self.buffer[i] for i in indices]

    def sample_all(self):
        """Return all examples (for backward compat / small buffers)."""
        return list(self.buffer[:len(self)])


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


def _run_episode(game, nnet, args, rng=None):
    """Execute one self-play episode.

    Returns list of (board_tensor, pi_or_None, v, ownership, score) training examples.
    pi is None for fast-search moves (playout cap randomization) — these
    contribute value/ownership/score targets only.

    Args:
        rng: numpy Generator for thread-safe randomness. If None, creates one.
    """
    if rng is None:
        rng = np.random.default_rng()
    mcts = MCTS(game, nnet, args, rng=rng)
    trainExamples = []
    board = game.getInitBoard()
    curPlayer = 1
    episodeStep = 0

    full_sims = args.numMCTSSims
    fast_sims = max(full_sims // 4, 10)
    # playout_cap_prob=1.0 means every move uses full search and contributes policy targets.
    # Values < 1.0 (e.g. 0.25 OLIVAW-style) withhold policy on fast-search moves, which
    # starves the policy head of training data — harmful at low game counts.
    playout_cap_prob = getattr(args, 'playout_cap_prob', 1.0)

    while True:
        episodeStep += 1

        if episodeStep > MAX_MOVES:
            return []

        canonicalBoard = game.getCanonicalForm(board, curPlayer)

        use_full = rng.random() < playout_cap_prob
        sims = full_sims if use_full else fast_sims

        # The training target is ALWAYS the full improved policy (temp=1).
        # Temperature only affects move SELECTION below — storing a temp=0
        # one-hot as the target would throw away the search's distribution
        # information for every move past tempThreshold.
        pi = mcts.getActionProb(canonicalBoard, temp=1, num_sims=sims)
        if np.sum(pi) < 1e-8:
            return []  # no valid moves in a non-terminal state — discard episode
        # Sample 1 random symmetry (not all 8) for genuine data diversity.
        # With more games per iteration, this gives better coverage than
        # 8 perfectly-correlated copies of fewer unique positions.
        sym = game.getSymmetries(canonicalBoard, pi)
        sym_idx = rng.integers(len(sym))
        b, p = sym[sym_idx]
        trainExamples.append([b, curPlayer, p if use_full else None, sym_idx])

        if episodeStep < args.tempThreshold:
            action = rng.choice(len(pi), p=pi)
        else:
            action = int(np.argmax(pi))
        board, curPlayer = game.getNextState(board, curPlayer, action)

        r = game.getGameEnded(board, curPlayer)
        if r != 0:
            ownership = _compute_final_ownership(board, game)
            score_diff = _compute_final_score(board)

            # Get symmetry coord functions for transforming ownership
            from wallgo.WallGoGame import SYMMETRY_FNS
            n = board.size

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

                # Value target: pure game result (win probability signal).
                # Score margin lives in the dedicated score head — mixing it
                # into the value target makes the net maximize territory
                # instead of win probability.
                value_target = float(r * ((-1) ** (x[1] != curPlayer)))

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


def _init_worker(n, args_dict, checkpoint_folder):
    """Per-process initializer for parallel self-play workers.

    Each worker uses the best available device (CUDA on pod, MPS on Mac,
    CPU as fallback) via NNet.get_device(). With 'spawn' multiprocessing,
    each worker gets its own CUDA context — no fork-safety issues.
    Memory: 24 workers × ~120MB model = ~2.9GB, well within 24GB VRAM
    on RTX 3090. torch.set_num_threads(1) prevents CPU thread
    oversubscription for non-GPU ops.
    """
    import torch
    torch.set_num_threads(1)  # prevent CPU oversubscription for non-GPU ops

    from types import SimpleNamespace
    from wallgo.WallGoGame import WallGoGame
    from wallgo.pytorch.NNet import NNet as NNetWrapper

    args = SimpleNamespace(**args_dict)
    game = WallGoGame(n=n)
    nnet = NNetWrapper(game, args)

    _worker_state['game'] = game
    _worker_state['nnet'] = nnet
    _worker_state['args'] = args
    _worker_state['checkpoint_folder'] = checkpoint_folder
    _worker_state['loaded_ckpt'] = None  # lazy-loaded on first episode


def _arena_game(task):
    """Play one arena game in a worker process.

    task: (seed, current_first, current_ckpt, ref_ckpt, folder, args_dict, n)
    Returns: +1 if current model wins, -1 if ref wins, 1e-4 for draw.

    Each worker loads both models independently — no shared state, no CUDA
    contention (spawn gives each worker its own GPU context).
    """
    seed, current_first, current_ckpt, ref_ckpt, checkpoint_folder, args_dict, n = task
    np.random.seed(seed)

    import torch
    torch.set_num_threads(1)

    from types import SimpleNamespace
    from wallgo.WallGoGame import WallGoGame
    from wallgo.pytorch.NNet import NNet as NNetWrapper

    args = SimpleNamespace(**args_dict)
    game = WallGoGame(n=n)

    current_nnet = NNetWrapper(game, args)
    current_nnet.load_checkpoint(checkpoint_folder, current_ckpt)
    ref_nnet = NNetWrapper(game, args)
    ref_nnet.load_checkpoint(checkpoint_folder, ref_ckpt)

    current_mcts = MCTS(game, current_nnet, args)
    ref_mcts = MCTS(game, ref_nnet, args)

    if current_first:
        # player1=current, player2=ref → raw result is from current's perspective
        arena = Arena(
            lambda x: np.argmax(current_mcts.getActionProb(x, temp=0)),
            lambda x: np.argmax(ref_mcts.getActionProb(x, temp=0)),
            game,
        )
        return arena.playGame()
    else:
        # player1=ref, player2=current → flip sign so +1 still means current wins
        arena = Arena(
            lambda x: np.argmax(ref_mcts.getActionProb(x, temp=0)),
            lambda x: np.argmax(current_mcts.getActionProb(x, temp=0)),
            game,
        )
        return -arena.playGame()


def _worker_episode(task):
    """Entry point for a single self-play episode in a worker process.

    task is (seed, checkpoint_filename). The checkpoint is lazy-loaded and
    cached so repeated episodes with the same checkpoint skip disk I/O.
    """
    seed, checkpoint_file = task
    rng = np.random.default_rng(seed)

    # Lazy-load (or switch) checkpoint only when it changes
    if _worker_state.get('loaded_ckpt') != checkpoint_file:
        folder = _worker_state['checkpoint_folder']
        _worker_state['nnet'].load_checkpoint(folder, checkpoint_file)
        _worker_state['loaded_ckpt'] = checkpoint_file

    result = _run_episode(
        _worker_state['game'],
        _worker_state['nnet'],
        _worker_state['args'],
        rng=rng,
    )
    _release_memory()
    return result


# ---------------------------------------------------------------------------
# Coach
# ---------------------------------------------------------------------------

class Coach:
    """
    Executes self-play + learning loop.

    Uses the AlphaZero (not AlphaGo Zero) paradigm:
    - Always update the network after training (no arena acceptance gate).
    - Save a checkpoint after every iteration.
    - Periodically evaluate against a fixed baseline to track absolute strength.
    """

    def __init__(self, game, nnet, args):
        self.game = game
        self.nnet = nnet
        self.args = args
        self.trainExamplesHistory = []  # legacy, kept for loadTrainExamples compat
        self.replay_buffer = ReplayBuffer(
            max_size=getattr(args, 'maxlenOfQueue', 2_000_000)
        )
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

    def _save_baseline(self):
        """Save the very first checkpoint as the fixed baseline for ELO tracking."""
        self.nnet.save_checkpoint(
            folder=self.args.checkpoint, filename='baseline.pth.tar'
        )
        log.info('Saved baseline checkpoint (baseline.pth.tar)')

    def _evaluate_vs_baseline(self, current_iter=0):
        """Pit current model against a reference checkpoint, return ELO difference.

        Reference is checkpoint_{max(1, current_iter - lookback)} if it exists,
        falling back to baseline.pth.tar (the model at training start).
        This gives a meaningful signal: "how much stronger am I vs N iters ago?"
        Games run in parallel (same spawn pool as self-play) — each worker loads
        both models independently. ~21 min sequential → ~3 min with 8 workers.
        """
        lookback = getattr(self.args, 'baseline_lookback', 20)
        target_iter = max(1, current_iter - lookback)
        ref_ckpt = self.getCheckpointFile(target_iter)
        ref_path = os.path.join(self.args.checkpoint, ref_ckpt)

        if not os.path.exists(ref_path):
            # Fall back to the model saved at the start of this run
            ref_ckpt = 'baseline.pth.tar'
            ref_path = os.path.join(self.args.checkpoint, ref_ckpt)
            if not os.path.exists(ref_path):
                log.warning('No reference checkpoint found, skipping ELO evaluation')
                return None

        log.info(f'ELO eval: current (iter {current_iter}) vs {ref_ckpt}')

        # Save current weights to disk so workers can load them
        current_ckpt = '_eval_current.pth.tar'
        self.nnet.save_checkpoint(folder=self.args.checkpoint, filename=current_ckpt)

        # Build eval args (primitive types only — must survive pickling)
        baseline_sims = getattr(self.args, 'baseline_mcts_sims', 50)
        eval_args_dict = {
            k: v for k, v in vars(self.args).items()
            if isinstance(v, (int, float, str, bool))
        }
        eval_args_dict['numMCTSSims'] = baseline_sims
        eval_args_dict['gumbel_scale'] = 0.5  # slight diversity to reduce variance

        # Build tasks: balanced first/second assignment to eliminate first-mover bias
        n_games = getattr(self.args, 'baseline_games', 50)
        half = n_games // 2
        seeds = np.random.randint(0, 2**31, size=n_games).tolist()
        tasks = [
            (seed, i < half, current_ckpt, ref_ckpt,
             self.args.checkpoint, eval_args_dict, self.game.n)
            for i, seed in enumerate(seeds)
        ]

        num_workers = getattr(self.args, 'num_workers', 8)
        ctx = multiprocessing.get_context('spawn')
        current_wins = ref_wins = draws = 0
        with ctx.Pool(processes=min(num_workers, n_games)) as pool:
            for result in tqdm(
                pool.imap_unordered(_arena_game, tasks),
                total=n_games,
                desc='ELO eval',
            ):
                if result > 0.5:
                    current_wins += 1
                elif result < -0.5:
                    ref_wins += 1
                else:
                    draws += 1

        # ELO formula: 400 * log10((wins+0.5) / (losses+0.5)) — Laplace smoothed
        elo = 400.0 * math.log10((current_wins + 0.5) / (ref_wins + 0.5))
        log.info(
            f'vs {ref_ckpt}: current={current_wins} ref={ref_wins} '
            f'draws={draws} → Elo={elo:+.0f}'
        )
        return elo

    def _list_historical_checkpoints(self):
        """Return sorted list of checkpoint_N.pth.tar filenames (excluding baseline/temp)."""
        pattern = os.path.join(self.args.checkpoint, 'checkpoint_*.pth.tar')
        files = sorted(glob.glob(pattern))
        return [os.path.basename(f) for f in files]

    def learn(self):
        """
        Main training loop (AlphaZero always-update style).

        Every iteration:
          1. Self-play (batched GPU inference by default; --no-batched for legacy multiprocessing)
          2. Train neural network on accumulated examples
          3. Always save the updated model as best.pth.tar + checkpoint_N.pth.tar
          4. Every baseline_pit_interval iterations: ELO eval vs rolling lookback checkpoint
        """
        num_workers = getattr(self.args, 'num_workers', 1)
        use_batched = getattr(self.args, 'use_batched', True)

        baseline_pit_interval = getattr(self.args, 'baseline_pit_interval', 5)

        if use_batched:
            log.info(f'Batched GPU self-play: {self.args.numEps} concurrent games')
        elif num_workers > 1:
            log.info(f'Legacy parallel self-play: {num_workers} workers')

        if self.monitor:
            self.monitor.notify_start(vars(self.args))

        # Save baseline before any training begins (iteration 0 weights)
        self._save_baseline()

        for i in range(1, self.args.numIters + 1):
            log.info(f'Starting Iter #{i} ...')

            if not self.skipFirstSelfPlay or i > 1:
                iterationTrainExamples = deque([], maxlen=self.args.maxlenOfQueue)

                if use_batched:
                    self._batched_self_play(iterationTrainExamples, i)
                elif num_workers > 1:
                    self._parallel_self_play(iterationTrainExamples, num_workers)
                else:
                    for ep in trange(self.args.numEps, desc='Self Play'):
                        rng = np.random.default_rng(ep * 1000 + i)
                        iterationTrainExamples += _run_episode(
                            self.game, self.nnet, self.args, rng=rng
                        )
                        _release_memory()

                # Add to replay buffer (exponential-decay sampling)
                self.replay_buffer.add(list(iterationTrainExamples), i)
                log.info(
                    f'Replay buffer: {len(self.replay_buffer):,} examples '
                    f'(+{len(iterationTrainExamples):,} this iter)'
                )

            # Sample training batch from replay buffer with recency bias
            train_sample_size = getattr(self.args, 'train_sample_size', 200_000)
            half_life = getattr(self.args, 'replay_half_life', 100)
            buf_size = len(self.replay_buffer)

            if buf_size <= train_sample_size:
                trainExamples = self.replay_buffer.sample_all()
            else:
                trainExamples = self.replay_buffer.sample(
                    train_sample_size, i, half_life=half_life
                )
            shuffle(trainExamples)

            # Train and always update — no arena acceptance gate (AlphaZero style)
            train_losses = self.nnet.train(trainExamples)

            self.nnet.save_checkpoint(
                folder=self.args.checkpoint, filename=self.getCheckpointFile(i)
            )
            self.nnet.save_checkpoint(
                folder=self.args.checkpoint, filename='best.pth.tar'
            )
            log.info(f'Saved checkpoint_{i}.pth.tar and best.pth.tar')

            # Periodic ELO evaluation vs rolling lookback checkpoint
            elo_vs_baseline = None
            if i % baseline_pit_interval == 0:
                elo_vs_baseline = self._evaluate_vs_baseline(i)

            # Training monitor
            if self.monitor:
                self.monitor.log_iteration(
                    iteration=i,
                    nwins=0, pwins=0, draws=0,  # no arena in always-update mode
                    accepted=True,               # always accepted
                    losses=train_losses or {},
                    elo_vs_baseline=elo_vs_baseline,
                )

    def _batched_self_play(self, iterationTrainExamples, iteration):
        """Run self-play with batched GPU inference via threading.

        All games run as threads sharing one GPU model via a BatchedInferenceServer.
        The server collects tensors into batches (up to 64) and runs one forward
        pass per batch — ~40x faster than per-worker single-sample inference.
        """
        from concurrent.futures import ThreadPoolExecutor, as_completed
        from batched_inference import BatchedInferenceServer

        server = BatchedInferenceServer.from_nnet(
            self.nnet,
            max_batch=getattr(self.args, 'inference_batch_size', 64),
            timeout_ms=getattr(self.args, 'inference_timeout_ms', 1),
        )

        num_eps = self.args.numEps
        max_threads = getattr(self.args, 'max_game_threads', 200)
        use_native = getattr(self.args, 'use_native', True)

        if use_native:
            try:
                import wallgo_native

                # Create C++ batch inference queue — eliminates per-prediction
                # GIL round-trips. The model_forward_fn runs batched GPU inference
                # and is called once per batch (not once per prediction).
                import torch
                model = self.nnet.nnet
                device = self.nnet.device

                def model_forward_fn(batch_np):
                    batch_t = torch.FloatTensor(batch_np).to(device)
                    model.eval()
                    with torch.no_grad():
                        log_pi, v, _, _ = model(batch_t)
                    pi = torch.exp(log_pi).cpu().numpy()
                    v_np = v.cpu().numpy()
                    return (pi, v_np)

                cpp_batcher = wallgo_native.create_batcher(
                    model_forward_fn,
                    max_batch=getattr(self.args, 'inference_batch_size', 64),
                    timeout_us=500,
                )

                def run_one(seed):
                    return wallgo_native.run_episode_batched(
                        batcher=cpp_batcher,
                        num_mcts_sims=self.args.numMCTSSims,
                        temp_threshold=self.args.tempThreshold,
                        playout_cap_prob=getattr(self.args, 'playout_cap_prob', 1.0),
                        gumbel_top_k=getattr(self.args, 'gumbel_top_k', 16),
                        gumbel_scale=getattr(self.args, 'gumbel_scale', 1.0),
                        maxvisit_init=getattr(self.args, 'maxvisit_init', 50.0),
                        value_scale=getattr(self.args, 'value_scale', 0.1),
                        seed=seed,
                    )
                log.info('Using C++ native episode runner with C++ batch queue')
            except ImportError:
                log.warning('wallgo_native not found, falling back to Python')
                use_native = False

        if not use_native:
            def run_one(seed):
                rng = np.random.default_rng(seed)
                return _run_episode(self.game, server, self.args, rng=rng)

        seeds = np.random.randint(0, 2**31, size=num_eps).tolist()
        completed = 0

        with ThreadPoolExecutor(max_workers=min(max_threads, num_eps)) as pool:
            futures = {pool.submit(run_one, s): s for s in seeds}
            for future in tqdm(as_completed(futures), total=num_eps, desc='Self Play (batched)'):
                examples = future.result()
                if examples:
                    iterationTrainExamples += examples
                completed += 1

        if use_native and 'cpp_batcher' in dir():
            total_evals, total_batches = cpp_batcher.stats()
            avg_batch = total_evals / max(total_batches, 1)
            log.info(
                f'C++ batched inference: {total_evals:,} evals in {total_batches:,} batches '
                f'(avg {avg_batch:.1f}/batch)'
            )
            cpp_batcher.stop()
        else:
            total_evals, total_batches, avg_batch = server.stats()
            log.info(
                f'Batched inference: {total_evals:,} evals in {total_batches:,} batches '
                f'(avg {avg_batch:.1f}/batch)'
            )
        server.stop()

    def _parallel_self_play(self, iterationTrainExamples, num_workers):
        """Run self-play episodes across multiple CPU-only worker processes.

        By default (historical_frac=0.0) all episodes use the current model —
        pure AlphaZero self-play. Set historical_frac > 0 to have that fraction
        of episodes play against past checkpoints (diversity/forgetting tradeoff).
        When enabled, only the most recent max_hist_checkpoints are sampled to
        avoid polluting data with near-random early-training opponents.
        """
        # Save current weights for workers to load
        self.nnet.save_checkpoint(
            folder=self.args.checkpoint, filename='_selfplay.pth.tar'
        )

        # Build episode task list: (seed, checkpoint_filename)
        hist_frac = getattr(self.args, 'historical_frac', 0.0)
        historical = self._list_historical_checkpoints() if hist_frac > 0 else []
        max_hist = getattr(self.args, 'max_hist_checkpoints', 20)
        if historical and len(historical) > max_hist:
            historical = historical[-max_hist:]  # only recent, non-random history

        seeds = np.random.randint(0, 2**31, size=self.args.numEps).tolist()

        tasks = []
        for seed in seeds:
            if historical and np.random.random() < hist_frac:
                hist_file = np.random.choice(historical)
                tasks.append((seed, hist_file))
            else:
                tasks.append((seed, '_selfplay.pth.tar'))

        # Serialize args — only primitive types survive pickling cleanly
        args_dict = {
            k: v for k, v in vars(self.args).items()
            if isinstance(v, (int, float, str, bool))
        }

        ctx = multiprocessing.get_context('spawn')
        with ctx.Pool(
            processes=num_workers,
            initializer=_init_worker,
            initargs=(
                self.game.n,
                args_dict,
                self.args.checkpoint,
            ),
        ) as pool:
            for examples in tqdm(
                pool.imap_unordered(_worker_episode, tasks),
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

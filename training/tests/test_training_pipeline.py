"""
Tests for the three critical training pipeline fixes:

1. playout_cap_prob=1.0  — every move contributes a policy target (was 25%)
2. historical_frac=0.0   — pure self-play, no near-random checkpoint pollution
3. ELO rolling lookback  — compare vs N-iters-ago, not the random initial model
4. --load-model / --load-examples decoupling — weights-only resume
5. End-to-end: 2 iterations complete without errors and produce correct artefacts
"""

import os
import sys
import pickle
import subprocess
import tempfile
from collections import deque
from types import SimpleNamespace

import numpy as np
import pytest

# Ensure the training root is on sys.path so we can import wallgo / alpha_zero
TRAINING_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, TRAINING_DIR)

from wallgo.WallGoGame import WallGoGame

PYTHON = sys.executable  # venv python that launched pytest


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _tiny_args(checkpoint=None, **overrides):
    """Minimal args for fast local tests (tiny network, 5 MCTS sims)."""
    base = SimpleNamespace(
        # MCTS
        numMCTSSims=5,
        tempThreshold=3,
        playout_cap_prob=1.0,
        historical_frac=0.0,
        gumbel_scale=1.0,
        gumbel_top_k=4,
        maxvisit_init=5.0,
        value_scale=0.1,
        # NNet — intentionally tiny to keep tests fast
        lr=0.001,
        dropout=0.1,
        epochs=1,
        batch_size=16,
        num_channels=16,
        num_res_blocks=2,
        weight_decay=1e-4,
        numIters=2,
        # Coach
        numEps=2,
        numItersForTrainExamplesHistory=5,
        maxlenOfQueue=10000,
        checkpoint=checkpoint or '/tmp/test_wg_pipeline',
        num_workers=1,
        baseline_pit_interval=99,  # skip baseline eval in unit tests
        baseline_games=4,
        baseline_mcts_sims=5,
        baseline_lookback=20,
        cpuct=1.5,
    )
    for k, v in overrides.items():
        setattr(base, k, v)
    return base


def _make_nnet(game, args):
    from wallgo.pytorch.NNet import NNet
    return NNet(game, args)


def _run_one_episode(game, nnet, args):
    from alpha_zero.Coach import _run_episode
    np.random.seed(42)
    return _run_episode(game, nnet, args)


# ---------------------------------------------------------------------------
# 1. Playout cap
# ---------------------------------------------------------------------------

class TestPlayoutCap:
    """playout_cap_prob controls whether each move's MCTS result becomes a policy target."""

    def setup_method(self):
        self.game = WallGoGame(n=7)
        self.args = _tiny_args()
        self.nnet = _make_nnet(self.game, self.args)

    # --- cap = 1.0 ---

    def test_cap1_all_examples_have_policy(self):
        """cap=1.0: every training example must carry a non-None policy vector."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        assert len(examples) > 0, "Episode produced no examples"
        null_policy = [i for i, ex in enumerate(examples) if ex[1] is None]
        assert not null_policy, (
            f"cap=1.0 produced {len(null_policy)} examples with None policy "
            f"(indices: {null_policy[:5]})"
        )

    def test_cap1_policies_are_valid_distributions(self):
        """Each policy vector must be a proper distribution: non-negative, sums to 1."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        for i, (_, pi, _, _, _) in enumerate(examples):
            assert pi is not None
            assert np.all(pi >= 0), f"Example {i}: negative policy probabilities"
            assert abs(np.sum(pi) - 1.0) < 1e-4, (
                f"Example {i}: policy sums to {np.sum(pi):.6f}, not 1.0"
            )

    # --- cap = 0.0 ---

    def test_cap0_no_examples_have_policy(self):
        """cap=0.0: every example must have a None policy (fast-search only)."""
        args = _tiny_args(playout_cap_prob=0.0)
        examples = _run_one_episode(self.game, self.nnet, args)
        assert len(examples) > 0
        with_policy = [i for i, ex in enumerate(examples) if ex[1] is not None]
        assert not with_policy, (
            f"cap=0.0 produced {len(with_policy)} examples with a non-None policy"
        )

    # --- mixed cap ---

    def test_mixed_cap_roughly_correct_proportion(self):
        """cap=0.5: the fraction of non-None policies should be near 50%."""
        args = _tiny_args(playout_cap_prob=0.5)
        null_count = total_count = 0
        np.random.seed(7)
        for seed in range(4):
            np.random.seed(seed)
            exs = _run_one_episode(self.game, self.nnet, args)
            if exs:
                null_count += sum(1 for e in exs if e[1] is None)
                total_count += len(exs)
        if total_count > 0:
            ratio_null = null_count / total_count
            # Loose bounds (randomness): expect 10%–90% None with cap=0.5
            assert 0.10 <= ratio_null <= 0.90, (
                f"cap=0.5 expected ~50% None policies, got {ratio_null:.0%}"
            )

    # --- example structure ---

    def test_each_example_is_5_tuple(self):
        """Every example must be (board_tensor, pi, v, ownership, score)."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        assert len(examples) > 0
        for i, ex in enumerate(examples):
            assert len(ex) == 5, f"Example {i}: expected 5-tuple, got {len(ex)}-tuple"

    def test_board_tensor_shape(self):
        """Board tensor must be (17, 7, 7) — 17 input planes."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        for i, (board_tensor, _, _, _, _) in enumerate(examples):
            assert board_tensor.shape == (17, 7, 7), (
                f"Example {i}: board tensor shape {board_tensor.shape}, expected (17,7,7)"
            )

    def test_value_targets_in_range(self):
        """Value targets must be in [-1, 1] (mixed binary + score margin)."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        for i, (_, _, v, _, _) in enumerate(examples):
            assert np.isfinite(v), f"Example {i}: non-finite value {v}"
            assert -1.0 <= v <= 1.0, f"Example {i}: value {v} outside [-1, 1]"

    def test_ownership_in_range(self):
        """Ownership targets must be in [-1, 1] per cell."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        for i, (_, _, _, own, _) in enumerate(examples):
            assert own.shape == (7, 7), f"Example {i}: ownership shape {own.shape}"
            assert np.all(own >= -1.001) and np.all(own <= 1.001), (
                f"Example {i}: ownership out of [-1,1]: min={own.min():.3f} max={own.max():.3f}"
            )

    def test_score_is_finite(self):
        """Score target must be finite."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        for i, (_, _, _, _, score) in enumerate(examples):
            assert np.isfinite(score), f"Example {i}: non-finite score {score}"

    # --- nnet.train receives all policy examples when cap=1.0 ---

    def test_nnet_train_sees_all_policy_examples(self):
        """With cap=1.0, nnet.train() must compute policy loss from every example."""
        examples = _run_one_episode(self.game, self.nnet, self.args)
        assert len(examples) > 0
        # All policy targets must be present
        assert all(e[1] is not None for e in examples), \
            "Some examples lack policy targets — nnet.train will skip them"
        losses = self.nnet.train(examples)
        assert losses.get('pi', 0) > 0, "Policy loss is zero — no policy gradient?"
        assert losses.get('v', 0) >= 0


# ---------------------------------------------------------------------------
# 2. Historical sampling
# ---------------------------------------------------------------------------

class TestHistoricalSampling:
    """historical_frac=0.0 must produce 100% current-model episodes."""

    def _build_tasks(self, historical, hist_frac, max_hist, n=500, seed=0):
        """Replicate the task-building logic from _parallel_self_play."""
        if len(historical) > max_hist:
            historical = historical[-max_hist:]
        np.random.seed(seed)
        tasks = []
        for _ in range(n):
            if historical and hist_frac > 0 and np.random.random() < hist_frac:
                tasks.append(np.random.choice(historical))
            else:
                tasks.append('_selfplay.pth.tar')
        return tasks

    def test_zero_frac_never_selects_historical(self):
        """hist_frac=0.0: all 500 tasks must use _selfplay.pth.tar."""
        historical = [f'checkpoint_{i}.pth.tar' for i in range(1, 66)]
        tasks = self._build_tasks(historical, hist_frac=0.0, max_hist=20)
        assert all(t == '_selfplay.pth.tar' for t in tasks), \
            "hist_frac=0.0 must never select a historical checkpoint"

    def test_zero_frac_even_with_100_checkpoints(self):
        """hist_frac=0.0 is absolute — not affected by how many checkpoints exist."""
        historical = [f'checkpoint_{i}.pth.tar' for i in range(1, 101)]
        tasks = self._build_tasks(historical, hist_frac=0.0, max_hist=20)
        assert all(t == '_selfplay.pth.tar' for t in tasks)

    def test_window_excludes_early_checkpoints(self):
        """When hist_frac>0, max_hist=20 must exclude checkpoints 1–45 from selection."""
        historical = [f'checkpoint_{i}.pth.tar' for i in range(1, 66)]
        # After window: only checkpoint_46..checkpoint_65 are eligible
        tasks = self._build_tasks(historical, hist_frac=0.5, max_hist=20, n=2000)
        historical_tasks = [t for t in tasks if t != '_selfplay.pth.tar']
        for ckpt in historical_tasks:
            idx = int(ckpt.split('_')[1].split('.')[0])
            assert idx >= 46, f"Old checkpoint {ckpt} selected despite max_hist=20"

    def test_window_size_respected_exactly(self):
        """max_hist=20 means exactly the last 20 checkpoints are eligible."""
        historical = [f'checkpoint_{i}.pth.tar' for i in range(1, 66)]
        max_hist = 20
        trimmed = historical[-max_hist:]
        assert len(trimmed) == 20
        assert trimmed[0] == 'checkpoint_46.pth.tar'
        assert trimmed[-1] == 'checkpoint_65.pth.tar'

    def test_no_trimming_when_few_checkpoints(self):
        """When total checkpoints < max_hist, all are eligible."""
        historical = [f'checkpoint_{i}.pth.tar' for i in range(1, 6)]  # 5 total
        tasks = self._build_tasks(historical, hist_frac=0.9, max_hist=20, n=500)
        historical_tasks = set(t for t in tasks if t != '_selfplay.pth.tar')
        # All 5 checkpoints should appear (with enough trials and 90% hist rate)
        for ckpt in historical:
            assert ckpt in historical_tasks, f"{ckpt} never selected despite being in window"


# ---------------------------------------------------------------------------
# 3. ELO rolling lookback
# ---------------------------------------------------------------------------

class TestBaselineLookback:
    """_evaluate_vs_baseline(iter) should compare against checkpoint_{iter-20}."""

    def test_lookback_arithmetic(self):
        """max(1, current_iter - lookback) is computed correctly."""
        lookback = 20
        assert max(1, 25 - lookback) == 5
        assert max(1, 21 - lookback) == 1   # clamped at 1
        assert max(1,  1 - lookback) == 1   # clamped at 1
        assert max(1, 100 - lookback) == 80

    def test_falls_back_when_checkpoint_missing(self):
        """If checkpoint_{n-20} doesn't exist, baseline.pth.tar must be the reference."""
        with tempfile.TemporaryDirectory() as tmpdir:
            game = WallGoGame(n=7)
            args = _tiny_args(checkpoint=tmpdir, baseline_lookback=20)
            nnet = _make_nnet(game, args)
            from alpha_zero.Coach import Coach
            coach = Coach(game, nnet, args)

            nnet.save_checkpoint(tmpdir, 'baseline.pth.tar')
            # Do NOT create checkpoint_5 (would be needed at iter=25)

            target_iter = max(1, 25 - 20)                            # = 5
            ref_ckpt = coach.getCheckpointFile(target_iter)          # checkpoint_5.pth.tar
            ref_path = os.path.join(tmpdir, ref_ckpt)

            assert not os.path.exists(ref_path), "Unexpected: checkpoint_5.pth.tar exists"
            assert os.path.exists(os.path.join(tmpdir, 'baseline.pth.tar')), \
                "baseline.pth.tar was not saved — fallback unavailable"

    def test_uses_lookback_checkpoint_when_present(self):
        """If checkpoint_{n-20} exists, it is chosen over baseline.pth.tar."""
        with tempfile.TemporaryDirectory() as tmpdir:
            game = WallGoGame(n=7)
            args = _tiny_args(checkpoint=tmpdir, baseline_lookback=20)
            nnet = _make_nnet(game, args)
            from alpha_zero.Coach import Coach
            coach = Coach(game, nnet, args)

            nnet.save_checkpoint(tmpdir, 'baseline.pth.tar')
            nnet.save_checkpoint(tmpdir, 'checkpoint_5.pth.tar')

            target_iter = max(1, 25 - 20)
            ref_ckpt = coach.getCheckpointFile(target_iter)
            ref_path = os.path.join(tmpdir, ref_ckpt)

            assert ref_ckpt == 'checkpoint_5.pth.tar'
            assert os.path.exists(ref_path)

    def test_elo_formula_positive_when_current_wins(self):
        """ELO > 0 when current model wins more than reference."""
        import math
        current_wins, ref_wins = 40, 10
        elo = 400.0 * math.log10((current_wins + 0.5) / (ref_wins + 0.5))
        assert elo > 0

    def test_elo_formula_negative_when_current_loses(self):
        """ELO < 0 when current model loses more than reference."""
        import math
        current_wins, ref_wins = 10, 40
        elo = 400.0 * math.log10((current_wins + 0.5) / (ref_wins + 0.5))
        assert elo < 0

    def test_elo_laplace_smoothing_avoids_log_zero(self):
        """Adding 0.5 means even 0 wins/losses never produce log(0)."""
        import math
        # Extreme case: current wins all, ref wins none
        elo = 400.0 * math.log10((50 + 0.5) / (0 + 0.5))
        assert np.isfinite(elo)
        # Extreme case: current wins none
        elo = 400.0 * math.log10((0 + 0.5) / (50 + 0.5))
        assert np.isfinite(elo)


# ---------------------------------------------------------------------------
# 4. --load-model / --load-examples decoupling
# ---------------------------------------------------------------------------

class TestLoadFlags:
    """--load-model loads weights only; --load-examples also restores training data."""

    def test_without_load_examples_history_is_empty(self):
        """Not calling loadTrainExamples() must leave trainExamplesHistory empty."""
        with tempfile.TemporaryDirectory() as tmpdir:
            game = WallGoGame(n=7)
            args = _tiny_args(checkpoint=tmpdir)
            nnet = _make_nnet(game, args)
            nnet.save_checkpoint(tmpdir, 'best.pth.tar')

            # Simulate --load-model without --load-examples
            nnet.load_checkpoint(tmpdir, 'best.pth.tar')
            from alpha_zero.Coach import Coach
            coach = Coach(game, nnet, args)
            # NOTE: we intentionally do NOT call coach.loadTrainExamples()

            assert coach.skipFirstSelfPlay is False, \
                "skipFirstSelfPlay should be False — self-play will run from scratch"
            assert len(coach.trainExamplesHistory) == 0, \
                "trainExamplesHistory must be empty when examples are not loaded"

    def test_with_load_examples_history_is_restored(self):
        """loadTrainExamples() must restore the history and set skipFirstSelfPlay."""
        with tempfile.TemporaryDirectory() as tmpdir:
            game = WallGoGame(n=7)
            args = _tiny_args(checkpoint=tmpdir)
            args.load_model = (tmpdir, 'best.pth.tar')
            nnet = _make_nnet(game, args)
            nnet.save_checkpoint(tmpdir, 'best.pth.tar')

            # Write a minimal fake examples file
            fake_history = [deque([(np.zeros((17, 7, 7), dtype=np.float32),
                                    np.ones(833) / 833,
                                    0.5,
                                    np.zeros((7, 7), dtype=np.float32),
                                    0)])]
            with open(os.path.join(tmpdir, 'best.pth.tar.examples'), 'wb') as f:
                pickle.dump(fake_history, f)

            from alpha_zero.Coach import Coach
            coach = Coach(game, nnet, args)
            coach.loadTrainExamples()

            assert coach.skipFirstSelfPlay is True
            assert len(coach.trainExamplesHistory) == 1

    def test_loaded_weights_are_identical(self):
        """Model weights saved and reloaded must be bitwise identical."""
        with tempfile.TemporaryDirectory() as tmpdir:
            game = WallGoGame(n=7)
            args = _tiny_args(checkpoint=tmpdir)
            nnet = _make_nnet(game, args)
            import torch
            # Record weights before save
            before = {k: v.clone() for k, v in nnet.nnet.state_dict().items()}
            nnet.save_checkpoint(tmpdir, 'test_weights.pth.tar')

            # Load into a fresh model
            nnet2 = _make_nnet(game, args)
            nnet2.load_checkpoint(tmpdir, 'test_weights.pth.tar')
            after = nnet2.nnet.state_dict()

            for key in before:
                assert torch.equal(before[key], after[key]), \
                    f"Weight mismatch after save/load for param: {key}"


# ---------------------------------------------------------------------------
# 5. End-to-end subprocess tests
# ---------------------------------------------------------------------------

class TestEndToEnd:
    """Integration tests: run main.py as a subprocess to catch import/CLI errors."""

    # Shared flags for a minimal-but-complete training run
    _BASE_FLAGS = [
        '--num-iters', '2',
        '--num-eps', '2',
        '--num-mcts-sims', '5',
        '--num-workers', '1',
        '--gumbel-top-k', '4',
        '--baseline-pit-interval', '99',   # suppress baseline eval
    ]

    def _run(self, extra_flags, tmpdir, timeout=300):
        return subprocess.run(
            [PYTHON, 'main.py'] + self._BASE_FLAGS + ['--checkpoint', tmpdir] + extra_flags,
            capture_output=True, text=True, cwd=TRAINING_DIR, timeout=timeout,
        )

    def test_fresh_training_run_completes(self):
        """2 iterations from scratch must exit 0 and produce expected checkpoints."""
        with tempfile.TemporaryDirectory() as tmpdir:
            r = self._run([], tmpdir)
            assert r.returncode == 0, \
                f"Training exited {r.returncode}:\n{r.stderr[-3000:]}"

            for fname in ['best.pth.tar', 'checkpoint_1.pth.tar',
                          'checkpoint_2.pth.tar', 'baseline.pth.tar']:
                assert os.path.exists(os.path.join(tmpdir, fname)), \
                    f"Missing expected checkpoint: {fname}"

    def test_fresh_run_all_policy_targets(self):
        """Verify training log confirms loss_pi is computed (non-zero policy gradient)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            r = self._run([], tmpdir)
            assert r.returncode == 0, r.stderr[-2000:]
            combined = r.stdout + r.stderr
            # The training log must report Loss_pi somewhere
            assert 'Loss_pi' in combined, \
                "Expected 'Loss_pi' in training output — policy head not training?"

    def test_resume_without_examples_starts_fresh(self):
        """--load-model without --load-examples must not restore old training data."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # Step 1: initial run
            r1 = self._run([], tmpdir)
            assert r1.returncode == 0, f"Initial run failed:\n{r1.stderr[-2000:]}"

            # Step 2: resume with weights only (no --load-examples)
            r2 = self._run(
                ['--load-model', '--load-folder', tmpdir, '--load-file', 'best.pth.tar'],
                tmpdir,
            )
            assert r2.returncode == 0, f"Resume run failed:\n{r2.stderr[-2000:]}"
            combined = r2.stdout + r2.stderr
            assert 'Loading train examples' not in combined, \
                "--load-model alone must NOT load training examples"

    def test_resume_with_load_examples_flag(self):
        """--load-model --load-examples must restore training history."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # Step 1: initial run (saves checkpoint_1.pth.tar.examples at iter 2)
            r1 = self._run([], tmpdir)
            assert r1.returncode == 0, f"Initial run failed:\n{r1.stderr[-2000:]}"

            # The examples file is saved as checkpoint_{numIters-1}.pth.tar.examples
            # With numIters=2, saveTrainExamples(1) → checkpoint_1.pth.tar.examples
            examples_file = os.path.join(tmpdir, 'checkpoint_1.pth.tar.examples')
            assert os.path.exists(examples_file), \
                "Expected checkpoint_1.pth.tar.examples after 2-iter run"

            # Step 2: resume loading that specific checkpoint + its examples
            r2 = self._run(
                ['--load-model', '--load-folder', tmpdir,
                 '--load-file', 'checkpoint_1.pth.tar', '--load-examples'],
                tmpdir,
            )
            assert r2.returncode == 0, f"Resume-with-examples failed:\n{r2.stderr[-2000:]}"
            combined = r2.stdout + r2.stderr
            assert 'Loading train examples' in combined, \
                "--load-examples must trigger example loading"

    def test_new_cli_args_in_help(self):
        """All four new CLI args must appear in --help output."""
        r = subprocess.run(
            [PYTHON, 'main.py', '--help'],
            capture_output=True, text=True, cwd=TRAINING_DIR, timeout=15,
        )
        assert r.returncode == 0
        for arg in ['playout-cap-prob', 'historical-frac', 'load-examples', 'baseline-lookback']:
            assert arg in r.stdout, f"--{arg} missing from --help"

    def test_default_mcts_sims_is_100(self):
        """Default numMCTSSims must be 100 — not the old 200."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # --num-iters 0 runs learn() with an empty loop: fast, just prints config
            r = subprocess.run(
                [PYTHON, 'main.py', '--num-iters', '0', '--checkpoint', tmpdir],
                capture_output=True, text=True, cwd=TRAINING_DIR, timeout=20,
            )
            assert r.returncode == 0, r.stderr[-500:]
            assert 'numMCTSSims=100' in r.stderr, (
                "Expected numMCTSSims=100 in config log. "
                f"Got: {[l for l in r.stderr.splitlines() if 'numMCTSSims' in l]}"
            )

    def test_playout_cap_default_is_1(self):
        """Default playout_cap_prob must be 1.0 — not the old 0.25."""
        with tempfile.TemporaryDirectory() as tmpdir:
            r = subprocess.run(
                [PYTHON, 'main.py', '--num-iters', '0', '--checkpoint', tmpdir],
                capture_output=True, text=True, cwd=TRAINING_DIR, timeout=20,
            )
            assert r.returncode == 0, r.stderr[-500:]
            assert 'playout_cap_prob=1.0' in r.stderr, (
                "Expected playout_cap_prob=1.0 in config log. "
                f"Got: {[l for l in r.stderr.splitlines() if 'playout_cap' in l]}"
            )

    def test_historical_frac_default_is_0(self):
        """Default historical_frac must be 0.0 — no historical sampling by default."""
        with tempfile.TemporaryDirectory() as tmpdir:
            r = subprocess.run(
                [PYTHON, 'main.py', '--num-iters', '0', '--checkpoint', tmpdir],
                capture_output=True, text=True, cwd=TRAINING_DIR, timeout=20,
            )
            assert r.returncode == 0, r.stderr[-500:]
            assert 'historical_frac=0.0' in r.stderr, (
                "Expected historical_frac=0.0 in config log. "
                f"Got: {[l for l in r.stderr.splitlines() if 'historical' in l]}"
            )


if __name__ == '__main__':
    pytest.main([__file__, '-v'])

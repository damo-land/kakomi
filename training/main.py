"""
Training entry point for Wall Go AlphaZero.

Usage:
    python main.py                    # Full training (200 iterations)
    python main.py --num-iters 10     # Quick validation run
"""

import argparse
import logging
from types import SimpleNamespace

from alpha_zero.Coach import Coach
from wallgo.WallGoGame import WallGoGame
from wallgo.pytorch.NNet import NNet

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(name)s %(levelname)s: %(message)s'
)
log = logging.getLogger(__name__)


def main():
    parser = argparse.ArgumentParser(description='Train Wall Go AlphaZero')
    parser.add_argument('--num-iters', type=int, default=2000, help='Training iterations')
    parser.add_argument('--num-eps', type=int, default=500, help='Self-play games per iteration')
    parser.add_argument('--num-mcts-sims', type=int, default=400, help='MCTS simulations per move')
    parser.add_argument('--checkpoint', type=str, default='./checkpoints/', help='Checkpoint directory')
    parser.add_argument('--load-model', action='store_true', help='Load existing model')
    parser.add_argument('--load-folder', type=str, default='./checkpoints/', help='Model folder to load')
    parser.add_argument('--load-file', type=str, default='best.pth.tar', help='Model file to load')
    parser.add_argument('--num-workers', type=int, default=24,
                        help='Parallel self-play workers (0=auto, 1=sequential)')
    parser.add_argument('--weight-decay', type=float, default=1e-4, help='AdamW weight decay')
    parser.add_argument('--baseline-pit-interval', type=int, default=5,
                        help='Evaluate vs baseline every N iterations')
    parser.add_argument('--baseline-games', type=int, default=50,
                        help='Games per baseline evaluation')
    parser.add_argument('--baseline-mcts-sims', type=int, default=50,
                        help='MCTS sims per move during baseline evaluation')
    parser.add_argument('--gumbel-top-k', type=int, default=16, help='Gumbel top-k candidates')
    parser.add_argument('--gumbel-scale', type=float, default=1.0,
                        help='Gumbel noise scale (0=deterministic)')
    parser.add_argument('--playout-cap-prob', type=float, default=1.0,
                        help='Fraction of moves using full MCTS (1.0=all contribute policy targets, '
                             '0.25=OLIVAW-style — only use <1.0 with large compute budgets)')
    parser.add_argument('--historical-frac', type=float, default=0.0,
                        help='Fraction of self-play episodes vs past checkpoints '
                             '(0.0=pure self-play AlphaZero, >0 adds diversity at data-quality cost)')
    parser.add_argument('--load-examples', action='store_true',
                        help='Also restore training examples history when using --load-model. '
                             'Omit to start fresh examples with loaded weights (recommended when '
                             'changing playout_cap_prob, as old None-policy examples persist for '
                             '10 iters otherwise)')
    parser.add_argument('--baseline-lookback', type=int, default=20,
                        help='ELO eval: compare current model vs this many iterations ago '
                             '(falls back to baseline.pth.tar when checkpoint not yet available)')
    parser.add_argument('--no-batched', action='store_true',
                        help='Disable batched GPU self-play (use legacy multiprocessing)')
    parser.add_argument('--max-game-threads', type=int, default=200,
                        help='Max concurrent game threads for batched self-play')
    parser.add_argument('--inference-batch-size', type=int, default=64,
                        help='Max batch size for GPU inference server')
    parser.add_argument('--no-native', action='store_true',
                        help='Disable C++ native episode runner (use Python)')
    parser.add_argument('--factored-policy', action='store_true',
                        help='Use factored policy head (stone x dest x wall decomposition)')
    parser.add_argument('--num-channels', type=int, default=128,
                        help='ResNet channel count (128=5M params, 160=8M params)')
    parser.add_argument('--num-res-blocks', type=int, default=10,
                        help='Number of residual blocks')
    parser.add_argument('--train-sample-size', type=int, default=200_000,
                        help='Max examples sampled from replay buffer per training step')
    parser.add_argument('--replay-half-life', type=int, default=100,
                        help='Replay buffer recency decay: examples from N iters ago weighted at 50%%')
    cli_args = parser.parse_args()

    args = SimpleNamespace(
        numIters=cli_args.num_iters,
        numEps=cli_args.num_eps,
        tempThreshold=25,
        maxlenOfQueue=2000000,
        numMCTSSims=cli_args.num_mcts_sims,
        cpuct=1.5,
        checkpoint=cli_args.checkpoint,

        # Neural net params
        lr=0.0005,
        dropout=0.3,
        epochs=2,
        batch_size=256,
        num_channels=cli_args.num_channels,
        num_res_blocks=cli_args.num_res_blocks,
        factored_policy=cli_args.factored_policy,
        weight_decay=cli_args.weight_decay,

        # Gumbel MCTS params
        gumbel_top_k=cli_args.gumbel_top_k,
        gumbel_scale=cli_args.gumbel_scale,
        maxvisit_init=50.0,
        value_scale=0.1,

        # Self-play data quality
        playout_cap_prob=cli_args.playout_cap_prob,
        historical_frac=cli_args.historical_frac,

        # Baseline ELO tracking (AlphaZero always-update — no arena gate)
        baseline_pit_interval=cli_args.baseline_pit_interval,
        baseline_games=cli_args.baseline_games,
        baseline_mcts_sims=cli_args.baseline_mcts_sims,
        baseline_lookback=cli_args.baseline_lookback,

        # Coach params
        numItersForTrainExamplesHistory=5,
        num_workers=cli_args.num_workers,
        use_batched=not cli_args.no_batched,
        use_native=not cli_args.no_native,
        max_game_threads=cli_args.max_game_threads,
        inference_batch_size=cli_args.inference_batch_size,
        train_sample_size=cli_args.train_sample_size,
        replay_half_life=cli_args.replay_half_life,
    )

    log.info('Initializing Wall Go AlphaZero training')
    log.info(f'Config: {args}')

    game = WallGoGame(n=7)
    nnet = NNet(game, args)

    if cli_args.load_model:
        log.info(f'Loading model from {cli_args.load_folder}/{cli_args.load_file}')
        nnet.load_checkpoint(cli_args.load_folder, cli_args.load_file)
        args.load_model = (cli_args.load_folder, cli_args.load_file)

    coach = Coach(game, nnet, args)

    if cli_args.load_model and cli_args.load_examples:
        log.info("Loading train examples from previous run...")
        coach.loadTrainExamples()

    log.info('Starting training loop...')
    coach.learn()


if __name__ == '__main__':
    main()

# Wall Go: AlphaZero training pipeline

Self-play training pipeline that produces an ONNX neural network for the
"expert" AI difficulty. Uses the alpha-zero-general pattern: MCTS guided by a
policy+value ResNet, trained entirely through self-play on 7×7 boards.

## Quick start

```bash
cd training
bash setup.sh                    # create venv, install deps
source .venv/bin/activate
python -m pytest tests/ -v       # verify everything works (68 tests)
python main.py --num-iters 10    # short validation run
python main.py                   # full training (200 iterations)
```

## How it works

Each training iteration:

1. **Self-play** — the current best model plays 100 games against itself,
   using MCTS (50 simulations/move) to choose actions. All board positions
   and the final outcome are recorded as training examples.
2. **Train** — the neural network trains on the accumulated self-play data
   (10 epochs, batch size 64).
3. **Arena** — the new model plays 40 games against the previous best. If it
   wins ≥55%, it becomes the new best; otherwise it's rejected.

Board positions are augmented with 8-fold symmetry (4 rotations × 2
reflections), multiplying training data.

## Architecture

```
Input: 9 feature planes × 7×7
  → Conv 3×3, 128 channels, BN, ReLU
  → 6 × ResBlock (128ch, 3×3, BN, ReLU, skip connection)
  → Policy head: Conv 1×1→32, FC→784, LogSoftmax
  → Value head:  Conv 1×1→1, FC→64, FC→1, Tanh
```

**Action space (784):** 4 stones × 49 destinations × 4 wall sides.
Each action = pick a stone, move it 0–2 steps, place a wall.

**9 input planes:** own stones, opponent stones, own/opp wallTop,
own/opp wallLeft, board edges, own/opp territory.

**Device auto-detection:** CUDA → MPS (Apple Silicon, ~2–3× over CPU) → CPU.

## Training time estimates

| Device | Per iteration | 200 iterations |
|--------|--------------|----------------|
| NVIDIA GPU (CUDA) | ~10–20 min | 2–3 days |
| M1/M2 MacBook (MPS) | ~20–40 min | 3–6 days |
| CPU only | ~60–90 min | 8–12 days |

Start with 50 iterations to validate the model is learning, then scale up.

## Checking progress

Checkpoints are saved every iteration that beats the previous best:
`checkpoints/checkpoint_N.pth.tar` and `checkpoints/best.pth.tar`.

Pit any checkpoint against baselines:

```bash
python pit.py --opponent random                          # should reach >95%
python pit.py --opponent greedy                          # target >80%
python pit.py --opponent minimax                         # stretch goal
python pit.py --checkpoint checkpoints/checkpoint_50.pth.tar --opponent random
```

## Resuming training

Training can be stopped and resumed from the last checkpoint:

```bash
python main.py --load-model
```

This loads `checkpoints/best.pth.tar` and the associated training examples,
then continues from where it left off.

To resume from a different checkpoint:

```bash
python main.py --load-model --load-folder ./checkpoints --load-file checkpoint_50.pth.tar
```

## Exporting to ONNX

Once the model is good enough (beats greedy >80%):

```bash
python export_onnx.py
# produces wallgo_7x7.onnx (~2–3 MB)
```

## File overview

```
training/
  main.py                  # training entry point
  pit.py                   # evaluate model vs baselines
  export_onnx.py           # PyTorch → ONNX conversion
  setup.sh                 # venv setup script
  requirements.txt
  wallgo/
    WallGoLogic.py         # game rules (Python port of src/utils/*.ts)
    WallGoGame.py          # alpha-zero-general Game interface
    WallGoPlayers.py       # random, greedy, minimax baseline players
    pytorch/
      WallGoNNet.py        # ResNet model definition
      NNet.py              # training/prediction/checkpoint wrapper
  alpha_zero/              # vendored alpha-zero-general core
    MCTS.py                # Monte Carlo Tree Search
    Coach.py               # self-play training loop
    Arena.py               # model vs model evaluation
    Game.py, NeuralNet.py  # base classes
  tests/
    test_logic.py          # game rules correctness
    test_game_interface.py # Game interface contract
    test_symmetries.py     # symmetry round-trip consistency
```

---

## What happens after training

Once you have a trained `wallgo_7x7.onnx`, the web app needs these changes
to enable the expert difficulty:

### 1. Install onnxruntime-web

```bash
npm install onnxruntime-web
```

### 2. Create `src/lib/ai/neural.ts`

- Load the ONNX model via `ort.InferenceSession.create('/wallgo_7x7.onnx')`
- Encode the board state into the 9-plane tensor (same as `board_to_tensor`
  in `WallGoGame.py`)
- Run inference → get policy vector (784) and value scalar
- Decode the policy into legal actions using the same action encoding

### 3. Create `src/lib/ai/mcts.ts`

- JavaScript MCTS implementation using the neural network for leaf evaluation
- Same algorithm as `alpha_zero/MCTS.py` but in TypeScript
- Use ~50 simulations per move (runs <500ms with ONNX at <10ms/inference)

### 4. Wire into existing AI

- In `src/lib/ai/index.ts`, add an `expert` branch to `computeAIMove` that
  uses the MCTS + neural network instead of the handcrafted evaluation
- The `useAI` hook already dispatches based on difficulty — no hook changes
  needed

### 5. Enable expert in the UI

- In `NewGameDialog.tsx`, change `expert` from `enabled: false` to
  `enabled: true` with a board size guard (7×7 only)
- When expert is selected and board size is not 7, either force 7×7 or
  show a message

### 6. Ship the model

- Copy `wallgo_7x7.onnx` to `public/`
- It loads on first use and is cached by the browser (~2–3 MB)

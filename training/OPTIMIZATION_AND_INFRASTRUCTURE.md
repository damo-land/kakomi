# Training: optimizations and infrastructure

Analysis for scaling the Wall Go AlphaZero training loop past the laptop-paging wall.

Last updated: 2026-04-21.

## TL;DR

- **Local training on the laptop is bottlenecked by RAM/disk paging**, not GPU compute. Per-iteration wall-clock time was doubling (iter 4: ~15 min, iter 5: ~32 min, iter 6: ~62 min) because `trainExamplesHistory` grows linearly and blows past available RAM.
- **Three code optimizations** below would cut the buffer from ~18 GB to ~2 GB at steady state and bring 200 iters down to ~2–3 days.
- **But**: cloud is cheap enough (~$12–20 for a full 60-hour run on RunPod / Vast.ai RTX 4090) that renting beats spending engineering time on the optimizations. **Decision: train on cloud, not the laptop.**
- **Picked**: RunPod Community Cloud RTX 4090 on-demand (~$0.34/hr, ~$20/run).

---

## Part 1 — memory optimizations

### Root cause

The self-play → train pause is doubling each iteration because of paging, not GPU load. `trainExamplesHistory` (in `alpha_zero/Coach.py`) is a list of deques of Python objects that grows linearly until `numItersForTrainExamplesHistory` (default 20) caps it. At steady state on this workload it hit ~18 GB in RAM and was pickled to disk every iteration (4.5 GB per `.examples` file).

### Fix 1 — store `pi` as `np.float32` instead of a Python list

Python-boxed floats cost ~23 KB per 833-element policy vector. As `np.float32` that's ~3.3 KB. **~7× reduction** on the largest data component.

- `alpha_zero/MCTS.py`: in `getActionProb`, return `np.asarray(probs, dtype=np.float32)` instead of a list.
- `wallgo/WallGoGame.py`: in `getSymmetries`, drop the `list(new_pi)` conversion — keep the numpy array.

Quality impact: **zero** — values are bit-identical.

### Fix 2 — cap `numItersForTrainExamplesHistory` at 10

In `main.py` (args block): `numItersForTrainExamplesHistory=10` instead of `20`.

Halves the steady-state buffer size again. For a 7×7 tactical game where policy changes quickly, smaller history often learns faster — AlphaZero's default 20 was tuned for Go/chess-scale games. Recommended: 10 (middle ground between memory and training stability).

Quality impact: **neutral to slightly positive**.

### Fix 3 — stop pickling `.examples` every iteration

In `alpha_zero/Coach.py`, `saveTrainExamples` is called on every iteration. At steady state that's writing ~2 GB of pickle to disk per iter. It's only needed for resuming, so:

- Write every 5th iteration, OR
- Write only on graceful shutdown (signal handler)

Quality impact: **zero** (only affects resume checkpoints).

### Projected outcome (if applied)

| Metric | Before | After |
|---|---|---|
| Buffer at steady state | ~18 GB | ~2 GB |
| Paging | heavy | none |
| Per-iter time at cap | 60+ min (growing) | 15–20 min (flat) |
| 200 iterations | 5+ days (infeasible on laptop) | 2–3 days |
| Final model quality | baseline | same or slightly better |

---

## Part 2 — cloud infrastructure

### Workload profile

- Single GPU, 24 GB VRAM is plenty (model is ~37 MB)
- 60 GPU-hours total for 200 iterations (after memory fixes)
- Self-play is **CPU-heavy** — CPU/RAM matters as much as GPU price
- Resumable from checkpoint → spot/preemptible is safe
- PyTorch + CUDA environment, Linux

### Comparison (60-hour run, pricing as of 2026-04-21)

| Provider | GPU | $/hr | CPU / RAM | 60-hr cost | Notes |
|---|---|---|---|---|---|
| Salad | RTX 4090 | $0.18 | 4 vCPU / 8 GB | $11 | ⚠️ CPU-starved for self-play |
| **RunPod Community (spot)** | RTX 4090 | $0.20 | 10–80 vCPU / 30–240 GB | **$12** | Preemptible; checkpoints handle it |
| GCE L4 (spot) | L4 24 GB | ~$0.20 | 4+ vCPU / 16 GB | $12 | $300 free trial can make it free |
| **Vast.ai** | RTX 4090 | $0.29–0.33 | 256–384 vCPU / 64–73 GB | **$18** | Marketplace — filter verified hosts |
| **RunPod Community (on-demand)** | RTX 4090 | $0.34 | 10–80 vCPU / 30–240 GB | **$20** | Pre-built PyTorch image, ssh ready |
| AWS g5.xlarge (spot) | A10G 24 GB | ~$0.30–0.40 | 4 vCPU / 16 GB | $18–24 | Egress fees |
| TensorDock | RTX 4090 | $0.46 | 16 vCPU / 32 GB | $28 | |
| Lambda A10G | A10G | $0.60 | shared | $36 | No egress/storage surcharge |
| GCE L4 (on-demand) | L4 | ~$0.67 | 4 vCPU / 16 GB | $40 | |
| Paperspace A4000 | A4000 16 GB | $0.76 + sub | varies | $46+ | Monthly sub required |
| AWS g5.xlarge (on-demand) | A10G | $1.006 | 4 vCPU / 16 GB | $60 | |
| Lambda A100 80 GB | A100 | $1.29 | included | $77 | Overkill for this model |

### Free-tier notes

- **Kaggle**: 30 hrs/week P100 16 GB free. Would cover a run over ~2 weeks, but 12-hr session cap and the notebook model make long resumable runs awkward. P100 is also slower.
- **Colab Pro+**: $50/mo for ~33 hrs A100. One month doesn't cover 60 hrs. Session disconnects.
- **Google Cloud $300 free trial**: new accounts, 90 days. Covers this run entirely if applicable.

### Top 3 picks

1. **RunPod Community RTX 4090 on-demand** — ~$20, zero setup, PyTorch template ready, 24 GB VRAM, good CPU. No preemption risk. ← **picked**
2. **GCE L4 spot + free trial** — effectively free for new GCP accounts, but more setup (`gcloud`/Terraform). Spot preemption ~every few hours; checkpoints handle it.
3. **Vast.ai RTX 4090** — ~$18, cheapest "real" option with excellent CPU/RAM. Filter on: verified host, DLPerf score, reliability >99%, adequate uplink.

### Why RTX 4090, not H100 / A100

This workload is **CPU-bound, not GPU-bound**. Dominant costs per iteration:

1. MCTS tree traversals in Python (thousands of small ops per move, no GPU)
2. Small-batch NN inference at batch=1 per MCTS sim (<1 ms on any modern GPU)
3. Data pickling, shuffling, disk I/O
4. Training at batch=64 on a 37 MB ResNet — finishes a 10-epoch pass in seconds

On a 6 res-block × 128 channel network with a 7×7 board, an H100 sits at **<5% GPU utilization**. The extra FLOPS literally cannot be exploited. Efficiency table at RunPod Community Cloud rates:

| GPU | $/hr | GPU util | 60-hr cost | Faster than 4090? |
|---|---|---|---|---|
| RTX A5000 | ~$0.26 | ~5% | $16 | ≈ same |
| **RTX 4090** | **$0.34** | ~3% | **$20** | baseline |
| L4 | ~$0.43 | ~5% | $26 | ≈ same (maybe 5% slower) |
| RTX 6000 Ada | ~$0.77 | ~2% | $46 | ≈ same |
| L40S | ~$1.70 | ~1% | $102 | marginally |
| A100 80 GB | ~$1.64 | <1% | $98 | marginally |
| H100 PCIe | ~$1.99 | <1% | $119 | maybe 5–10% faster |
| H200 | ~$3.00+ | <1% | $180+ | same as H100 |

**H100 costs ~6× more per hour for a workload that can't use 95% of it.** It would only be worth considering for a much larger model (e.g., 512 channels × 20 res blocks on a 19×19 board). For this project, RTX 4090 is already oversized on FLOPS — chosen for its low price and fast single-stream inference latency (matters for MCTS per-sim latency).

**Verification step before committing to a longer run:** after launching the pod, run one iteration and check `nvidia-smi`. If GPU utilization is >50% during training, reconsider; if <10% (expected), RTX 4090 is the right call.

### Gotchas

- **Don't pick Salad** — 4 vCPU will throttle self-play harder than the $9 savings are worth.
- **Don't rent A100** — model is 37 MB; you're paying for capacity you can't use.
- **Storage**: Vast.ai/RunPod ~$0.07–0.20/GB-month. `.examples` at ~5 GB → <$1 for a few days. Negligible.
- **Egress**: AWS/GCE charge for downloads. Final `best.pth.tar` at 37 MB is effectively free to pull.
- **Preemption**: the training loop already checkpoints per-iter, so spot/community is safe.

---

## Decision

Use **RunPod Community Cloud RTX 4090 on-demand** for the next full training run (~$20 budget, ~60 hours).

**Optimizations (Part 1) are now applied** (2026-04-22). The first cloud run on a
57 GiB RunPod pod hit OOM at 100% RAM with 0% CPU/GPU — the deferred fixes were
in fact required even on cloud hardware. Changes made:

- Fix 1: `pi` stored as `np.float32` arrays, not Python lists (MCTS.py, WallGoGame.py)
- Fix 2: `numItersForTrainExamplesHistory` reduced from 20 → 10 (main.py)
- Fix 3: `.examples` pickle saved every 5 iterations, not every iteration (Coach.py)
- Fix 4: Max game length of 200 moves added (Coach.py) — standard AlphaZero practice
- Fix 5: MCTS keys use raw `bytes` instead of hex strings (WallGoGame.py)
- Fix 6: `malloc_trim(0)` called after each episode on Linux (Coach.py)

Projected steady-state memory: ~3.6 GB (down from ~46 GB).

**Parallel self-play** also added (2026-04-22). Self-play episodes now run across
multiple CPU-only worker processes via `multiprocessing.Pool` (spawn context).
Workers hide `CUDA_VISIBLE_DEVICES` and use `torch.set_num_threads(1)` to avoid
GPU contention and CPU oversubscription. `--num-workers 0` auto-detects CPU count
(capped at 16). On a RunPod pod with 10+ vCPUs, this gives ~2–3× wall-clock
speedup per iteration (self-play is ~65% of iteration time; arena is not yet
parallelized).

## Operating the pod (Windows or Mac — either works)

RunPod access is pure SSH, so the local OS is effectively irrelevant:

- **macOS**: native `ssh`/`scp`/`rsync` in Terminal.
- **Windows 10/11**: built-in OpenSSH client in PowerShell (`ssh user@host` just works). Git Bash or WSL also work.
- **RunPod in-browser terminal**: works from any OS with no local ssh client at all.

Typical workflow:

1. RunPod web UI → deploy pod with a PyTorch 2.x template
2. Copy the ssh command shown (e.g., `ssh root@<ip> -p <port> -i ~/.ssh/id_rsa`)
3. Paste in your terminal
4. `git clone <repo>`, `pip install -r requirements.txt`, `python main.py`
5. `scp` checkpoints back when done (or push to S3/HF Hub from the pod)

No meaningful difference between Windows and Mac for this task.

## Sources

- [Vast.ai RTX 4090 pricing](https://vast.ai/pricing/gpu/RTX-4090)
- [RunPod RTX 4090 GPU Cloud](https://www.runpod.io/gpu-models/rtx-4090)
- [RunPod pricing](https://www.runpod.io/pricing)
- [Lambda Labs pricing](https://lambda.ai/pricing)
- [Paperspace pricing](https://www.paperspace.com/pricing)
- [Google Cloud GPU pricing](https://cloud.google.com/compute/gpus-pricing)
- [Google Cloud Spot VM pricing](https://cloud.google.com/spot-vms/pricing)
- [AWS g5 instances](https://aws.amazon.com/ec2/instance-types/g5/)
- [RTX 4090 cloud comparison](https://getdeploying.com/gpus/nvidia-rtx-4090)
- [L4 cloud pricing comparison](https://getdeploying.com/gpus/nvidia-l4)
- [Kaggle weekly GPU quota](https://www.kaggle.com/general/108481)

"""
Training monitor for Wall Go AlphaZero.

Tracks training progress, detects plateau, sends Telegram notifications,
and optionally auto-stops the RunPod pod when training is done.

Setup:
  1. Create a Telegram bot via @BotFather, get the token
  2. Send a message to your bot, then get your chat_id from:
     https://api.telegram.org/bot<TOKEN>/getUpdates
  3. Set environment variables:
     export TELEGRAM_BOT_TOKEN="your-bot-token"
     export TELEGRAM_CHAT_ID="your-chat-id"
     export RUNPOD_API_KEY="your-key"        # optional, for auto-stop
     export RUNPOD_POD_ID="your-pod-id"      # optional, for auto-stop
"""

import csv
import math
import os
import time
import logging
from datetime import datetime, timezone

log = logging.getLogger(__name__)

# ── Telegram notifications ──

TELEGRAM_BOT_TOKEN = os.environ.get('TELEGRAM_BOT_TOKEN', '')
TELEGRAM_CHAT_ID = os.environ.get('TELEGRAM_CHAT_ID', '')


def _send_telegram(text: str):
    """Send a message via Telegram Bot API. Fails silently if not configured."""
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        return
    try:
        import requests
        url = f'https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage'
        requests.post(url, json={
            'chat_id': TELEGRAM_CHAT_ID,
            'text': text,
            'parse_mode': 'HTML',
        }, timeout=10)
    except Exception as e:
        log.warning(f'Telegram notification failed: {e}')


# ── RunPod auto-stop ──

def _stop_pod():
    """Stop the current RunPod pod to save money."""
    api_key = os.environ.get('RUNPOD_API_KEY', '')
    pod_id = os.environ.get('RUNPOD_POD_ID', '')
    if not api_key or not pod_id:
        log.info('RUNPOD_API_KEY or RUNPOD_POD_ID not set, cannot auto-stop')
        return
    try:
        import requests
        requests.post(
            f'https://rest.runpod.io/v1/pods/{pod_id}/stop',
            headers={'Authorization': f'Bearer {api_key}'},
            timeout=30,
        )
        log.info(f'Pod {pod_id} stop request sent')
    except Exception as e:
        log.warning(f'Failed to stop pod: {e}')


# ── Plateau detection ──

PLATEAU_WINDOW = 15
MAX_CONSECUTIVE_REJECTS = 8
MIN_ELO_IMPROVEMENT = 20


def _detect_plateau(history: list) -> tuple:
    """Returns (is_plateau: bool, reason: str)."""
    if len(history) < PLATEAU_WINDOW:
        return False, ''

    # Check 1: Too many consecutive rejections
    consecutive_rejects = 0
    for entry in reversed(history):
        if not entry['accepted']:
            consecutive_rejects += 1
        else:
            break
    if consecutive_rejects >= MAX_CONSECUTIVE_REJECTS:
        return True, f'Model rejected {consecutive_rejects} times in a row'

    # Check 2: Elo vs baseline stagnant
    # ELO is only logged every 5 iterations, so we need far fewer samples
    # than PLATEAU_WINDOW to detect a trend.
    recent = history[-PLATEAU_WINDOW:]
    elo_values = [e['elo_vs_baseline'] for e in recent if e.get('elo_vs_baseline') is not None]
    if len(elo_values) >= 2:
        improvement = max(elo_values) - min(elo_values)
        if improvement < MIN_ELO_IMPROVEMENT:
            return True, f'Elo vs baseline improved only {improvement:.0f} in last {len(elo_values)} evals'

    # Check 3: Win rate stagnant (only meaningful when arena games are played)
    # With always-update (no arena), win_rate is always 0 — skip in that case.
    win_rates = [e['win_rate'] for e in recent if e.get('win_rate', 0) > 0]
    if len(win_rates) >= PLATEAU_WINDOW:
        half = PLATEAU_WINDOW // 2
        best_recent = max(win_rates[-half:]) if win_rates[-half:] else 0
        best_earlier = max(win_rates[:half]) if win_rates[:half] else 0
        if best_recent - best_earlier < 0.05:
            return True, f'Win rate stagnant: {best_recent:.1%} vs {best_earlier:.1%}'

    return False, ''


# ── Elo calculation ──

def _win_rate_to_elo(wins: int, losses: int) -> float:
    """Convert win/loss record to Elo difference."""
    if losses == 0:
        return 800.0 if wins > 0 else 0.0
    if wins == 0:
        return -800.0
    return 400.0 * math.log10(wins / losses)


# ── Main monitor class ──

class TrainingMonitor:
    """
    Tracks training progress and sends notifications.

    Usage:
        monitor = TrainingMonitor(log_path='training_log.csv')
        # After each iteration in Coach.learn():
        monitor.log_iteration(
            iteration=i,
            nwins=nwins, pwins=pwins, draws=draws,
            accepted=accepted,
            losses={'pi': 4.5, 'v': 0.9, 'own': 0.7, 'sc': 1.8},
            elo_vs_baseline=None,  # or float if baseline pit was run
        )
    """

    def __init__(self, log_path='training_log.csv', auto_stop=False,
                 baseline_pit_interval=5, notify_every=1):
        self.log_path = log_path
        self.auto_stop = auto_stop
        self.baseline_pit_interval = baseline_pit_interval
        self.notify_every = notify_every
        self.history = []
        self.start_time = time.time()
        self.best_elo = -float('inf')

        # Write CSV header if file doesn't exist
        if not os.path.exists(log_path):
            with open(log_path, 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow([
                    'iteration', 'timestamp', 'wall_hours',
                    'nwins', 'pwins', 'draws', 'win_rate', 'accepted',
                    'loss_pi', 'loss_v', 'loss_own', 'loss_sc',
                    'elo_vs_baseline', 'consecutive_rejects',
                ])

        configured = bool(TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID)
        log.info(f'Training monitor initialized (Telegram: {"configured" if configured else "not configured"})')

    def log_iteration(self, iteration: int, nwins: int, pwins: int, draws: int,
                      accepted: bool, losses: dict, elo_vs_baseline: float = None):
        """Call after each training iteration's arena evaluation."""
        wall_hours = (time.time() - self.start_time) / 3600
        total_games = nwins + pwins + draws
        win_rate = nwins / total_games if total_games > 0 else 0.0

        entry = {
            'iteration': iteration,
            'wall_hours': wall_hours,
            'nwins': nwins, 'pwins': pwins, 'draws': draws,
            'win_rate': win_rate, 'accepted': accepted,
            'losses': losses,
            'elo_vs_baseline': elo_vs_baseline,
        }
        self.history.append(entry)

        # Consecutive rejects count
        consecutive_rejects = 0
        for e in reversed(self.history):
            if not e['accepted']:
                consecutive_rejects += 1
            else:
                break

        # Append to CSV
        with open(self.log_path, 'a', newline='') as f:
            writer = csv.writer(f)
            writer.writerow([
                iteration,
                datetime.now(timezone.utc).isoformat(),
                f'{wall_hours:.2f}',
                nwins, pwins, draws,
                f'{win_rate:.4f}',
                int(accepted),
                f'{losses.get("pi", 0):.4f}',
                f'{losses.get("v", 0):.4f}',
                f'{losses.get("own", 0):.4f}',
                f'{losses.get("sc", 0):.4f}',
                f'{elo_vs_baseline:.0f}' if elo_vs_baseline is not None else '',
                consecutive_rejects,
            ])

        # Track best Elo
        if elo_vs_baseline is not None and elo_vs_baseline > self.best_elo:
            self.best_elo = elo_vs_baseline

        # Send Telegram notification
        if iteration % self.notify_every == 0:
            self._notify_iteration(iteration, win_rate, accepted, losses,
                                   elo_vs_baseline, wall_hours, consecutive_rejects)

        # Check for plateau
        is_plateau, reason = _detect_plateau(self.history)
        if is_plateau:
            self._notify_plateau(reason, iteration, wall_hours)
            if self.auto_stop:
                self._notify_complete(iteration, wall_hours)
                _stop_pod()

    def _notify_iteration(self, iteration, win_rate, accepted, losses,
                          elo_vs_baseline, wall_hours, consecutive_rejects):
        elo_str = f'{elo_vs_baseline:+.0f}' if elo_vs_baseline is not None else '—'

        text = (
            f'<b>Iteration {iteration}</b> — ✅ UPDATED\n'
            f'Loss: π={losses.get("pi", 0):.3f} v={losses.get("v", 0):.3f} '
            f'own={losses.get("own", 0):.3f} sc={losses.get("sc", 0):.3f}\n'
            f'Elo vs baseline: {elo_str}\n'
            f'Wall time: {wall_hours:.1f}h'
        )
        _send_telegram(text)

    def _notify_plateau(self, reason, iteration, wall_hours):
        text = (
            f'⚠️ <b>PLATEAU DETECTED</b>\n'
            f'Iteration: {iteration}\n'
            f'Reason: {reason}\n'
            f'Best Elo vs baseline: {self.best_elo:+.0f}\n'
            f'Wall time: {wall_hours:.1f}h\n'
            f'Consider stopping training.'
        )
        _send_telegram(text)
        log.warning(f'Plateau detected at iteration {iteration}: {reason}')

    def _notify_complete(self, iteration, wall_hours):
        text = (
            f'🏁 <b>Training stopped</b>\n'
            f'Iteration: {iteration}\n'
            f'Best Elo vs baseline: {self.best_elo:+.0f}\n'
            f'Total wall time: {wall_hours:.1f}h\n'
            f'Pod auto-stop triggered.'
        )
        _send_telegram(text)
        log.info(f'Training complete at iteration {iteration}')

    def notify_start(self, config: dict = None):
        """Call at the beginning of training."""
        text = '🚀 <b>Training started</b>\n'
        if config:
            text += (
                f'Iterations: {config.get("numIters", "?")}\n'
                f'Episodes/iter: {config.get("numEps", "?")}\n'
                f'MCTS sims: {config.get("numMCTSSims", "?")}\n'
                f'Workers: {config.get("num_workers", "?")}\n'
                f'ResBlocks: {config.get("num_res_blocks", "?")}\n'
                f'Channels: {config.get("num_channels", "?")}'
            )
        _send_telegram(text)

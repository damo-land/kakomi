"""
Batched GPU inference server for self-play.

Instead of 24 workers each doing single-sample GPU inference, this runs a
single daemon thread that collects evaluation requests from concurrent game
threads into batches and runs them through the model in one GPU call.

Throughput: ~300K evaluations/sec (batch=64 on RTX 3090) vs ~8K with
single-sample inference across 24 spawn workers.

Usage:
    server = BatchedInferenceServer(model, device)
    # In game threads:
    pi, v = server.predict(board)   # blocks until batch result ready
    # When done:
    server.stop()
"""

import threading
import time
import queue

import numpy as np
import torch

from wallgo.WallGoGame import board_to_tensor


class BatchedInferenceServer:
    """Thread-safe batched inference server for MCTS self-play.

    A daemon thread collects Board objects from concurrent game threads,
    converts to tensors, batches them, and runs a single model.forward()
    call. Results are dispatched back to the waiting threads via Events.

    Compatible with MCTS: exposes a .predict(board) method with the same
    signature as NNet.predict().
    """

    def __init__(self, model, device, max_batch=64, timeout_ms=1):
        """
        Args:
            model: The nn.Module (WallGoNNet), already on device.
            device: torch.device for inference.
            max_batch: Maximum batch size per forward pass.
            timeout_ms: Max ms to wait for batch to fill after first request.
        """
        self.model = model
        self.device = device
        self.max_batch = max_batch
        self.timeout = timeout_ms / 1000.0
        self._queue = queue.Queue()
        self._running = True
        self._thread = threading.Thread(target=self._run, daemon=True, name='batch-inference')
        self._thread.start()
        self._stats_lock = threading.Lock()
        self._total_evals = 0
        self._total_batches = 0

    def predict(self, board):
        """Evaluate a board position. Blocks until batch result is ready.

        Args:
            board: A Board object (canonical form, current player = +1),
                   or a numpy tensor (17, 7, 7) if already encoded (from C++).

        Returns:
            (pi, v): policy vector (numpy, shape action_size) and scalar value.
        """
        if isinstance(board, np.ndarray):
            tensor = board
        else:
            tensor = board_to_tensor(board, 1)

        event = threading.Event()
        result_slot = [None]
        self._queue.put((tensor, event, result_slot))
        event.wait()
        return result_slot[0]

    def _run(self):
        """Daemon loop: collect requests, batch, infer, distribute."""
        self.model.eval()

        while self._running:
            batch_tensors = []
            batch_events = []
            batch_slots = []

            # Block until at least one request arrives
            try:
                tensor, event, slot = self._queue.get(timeout=0.5)
            except queue.Empty:
                continue
            batch_tensors.append(tensor)
            batch_events.append(event)
            batch_slots.append(slot)

            # Collect more requests up to max_batch or timeout
            deadline = time.monotonic() + self.timeout
            while len(batch_tensors) < self.max_batch:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                try:
                    tensor, event, slot = self._queue.get(timeout=remaining)
                    batch_tensors.append(tensor)
                    batch_events.append(event)
                    batch_slots.append(slot)
                except queue.Empty:
                    break

            # Batched forward pass
            batch_np = np.array(batch_tensors)
            batch_torch = torch.FloatTensor(batch_np).to(self.device)

            with torch.no_grad():
                log_pi, v, _own, _sc = self.model(batch_torch)

            pi_np = torch.exp(log_pi).cpu().numpy()
            v_np = v.cpu().numpy()

            # Distribute results to waiting threads
            for i in range(len(batch_tensors)):
                batch_slots[i][0] = (pi_np[i], float(v_np[i][0]))
                batch_events[i].set()

            with self._stats_lock:
                self._total_evals += len(batch_tensors)
                self._total_batches += 1

    def stop(self):
        """Signal the inference thread to stop and wait for it."""
        self._running = False
        self._thread.join(timeout=5.0)

    def stats(self):
        """Return (total_evals, total_batches, avg_batch_size)."""
        with self._stats_lock:
            avg = self._total_evals / max(self._total_batches, 1)
            return self._total_evals, self._total_batches, avg

    @classmethod
    def from_nnet(cls, nnet_wrapper, max_batch=64, timeout_ms=1):
        """Create from an NNet wrapper (convenience)."""
        return cls(nnet_wrapper.nnet, nnet_wrapper.device, max_batch, timeout_ms)

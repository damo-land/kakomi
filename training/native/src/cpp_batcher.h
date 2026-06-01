#pragma once

#include "game.h"

#include <atomic>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <thread>
#include <vector>

/**
 * C++ batch inference queue — eliminates per-prediction GIL round-trips.
 *
 * Game threads submit tensors via predict() and block on a condition variable
 * (pure C++, no GIL). A dedicated batcher thread collects up to max_batch
 * tensors, acquires the GIL ONCE, calls Python for the whole batch, releases
 * the GIL, and distributes results back.
 *
 * GIL acquisitions drop from N-per-prediction to 1-per-batch (64x reduction).
 */

// Callback for batch inference: takes (batch_tensor, batch_size),
// returns (pi_batch, v_batch). Called with GIL held.
using BatchPredictFn = std::function<void(const float* tensors, int batch_size,
                                          float* out_pi, float* out_v)>;

class CppBatcher {
public:
    CppBatcher(BatchPredictFn batch_fn, int max_batch = 64, int timeout_us = 500);
    ~CppBatcher();

    // Called by game threads. Blocks until result is ready. No GIL needed.
    // tensor: float[TENSOR_SIZE], out_pi: float[ACTION_SIZE], returns value.
    float predict(const float* tensor, float* out_pi);

    // Stats
    struct Stats {
        uint64_t total_evals;
        uint64_t total_batches;
    };
    Stats stats() const;

    void stop();

private:
    struct PendingRequest {
        const float* tensor;       // input (owned by caller, valid until done)
        float* out_pi;             // output policy (owned by caller)
        float out_v;               // output value
        bool done;                 // set to true when result is ready
    };

    void batcher_loop();

    BatchPredictFn batch_fn_;
    int max_batch_;
    int timeout_us_;

    // Pending requests queue
    std::mutex mutex_;
    std::condition_variable cv_submit_;   // batcher waits for submissions
    std::condition_variable cv_done_;     // game threads wait for results
    std::vector<PendingRequest*> pending_;

    // Batcher thread
    std::thread batcher_thread_;
    bool running_;

    // Stats
    std::atomic<uint64_t> total_evals_{0};
    std::atomic<uint64_t> total_batches_{0};
};

#include "cpp_batcher.h"
#include <algorithm>
#include <chrono>
#include <cstring>

CppBatcher::CppBatcher(BatchPredictFn batch_fn, int max_batch, int timeout_us)
    : batch_fn_(std::move(batch_fn)), max_batch_(max_batch),
      timeout_us_(timeout_us), running_(true) {
    batcher_thread_ = std::thread(&CppBatcher::batcher_loop, this);
}

CppBatcher::~CppBatcher() {
    stop();
}

void CppBatcher::stop() {
    {
        std::lock_guard<std::mutex> lock(mutex_);
        running_ = false;
    }
    cv_submit_.notify_all();
    if (batcher_thread_.joinable())
        batcher_thread_.join();
}

float CppBatcher::predict(const float* tensor, float* out_pi) {
    PendingRequest req;
    req.tensor = tensor;
    req.out_pi = out_pi;
    req.out_v = 0.0f;
    req.done = false;

    {
        std::lock_guard<std::mutex> lock(mutex_);
        pending_.push_back(&req);
    }
    cv_submit_.notify_one();

    // Wait for result — pure C++, no GIL needed
    {
        std::unique_lock<std::mutex> lock(mutex_);
        cv_done_.wait(lock, [&req] { return req.done; });
    }

    return req.out_v;
}

void CppBatcher::batcher_loop() {
    std::vector<PendingRequest*> batch;
    // Pre-allocate batch buffers
    std::vector<float> batch_tensors(max_batch_ * TENSOR_SIZE);
    std::vector<float> batch_pi(max_batch_ * ACTION_SIZE);
    std::vector<float> batch_v(max_batch_);

    while (true) {
        batch.clear();

        // Wait for at least one request
        {
            std::unique_lock<std::mutex> lock(mutex_);
            cv_submit_.wait(lock, [this] {
                return !pending_.empty() || !running_;
            });
            if (!running_ && pending_.empty()) break;

            // Grab first request
            batch.push_back(pending_.back());
            pending_.pop_back();
        }

        // Collect more requests up to max_batch or timeout
        auto deadline = std::chrono::steady_clock::now() +
                        std::chrono::microseconds(timeout_us_);
        {
            std::unique_lock<std::mutex> lock(mutex_);
            while (static_cast<int>(batch.size()) < max_batch_) {
                if (pending_.empty()) {
                    auto remaining = deadline - std::chrono::steady_clock::now();
                    if (remaining <= std::chrono::microseconds(0)) break;
                    cv_submit_.wait_for(lock, remaining);
                    if (pending_.empty()) break;
                }
                // Grab all available
                while (!pending_.empty() && static_cast<int>(batch.size()) < max_batch_) {
                    batch.push_back(pending_.back());
                    pending_.pop_back();
                }
            }
        }

        int n = static_cast<int>(batch.size());

        // Copy tensors into contiguous batch buffer
        for (int i = 0; i < n; ++i) {
            std::memcpy(batch_tensors.data() + i * TENSOR_SIZE,
                        batch[i]->tensor, TENSOR_SIZE * sizeof(float));
        }

        // Call the batch predict function (this acquires GIL internally)
        batch_fn_(batch_tensors.data(), n, batch_pi.data(), batch_v.data());

        // Distribute results back
        {
            std::lock_guard<std::mutex> lock(mutex_);
            for (int i = 0; i < n; ++i) {
                std::memcpy(batch[i]->out_pi, batch_pi.data() + i * ACTION_SIZE,
                            ACTION_SIZE * sizeof(float));
                batch[i]->out_v = batch_v[i];
                batch[i]->done = true;
            }
        }
        cv_done_.notify_all();

        total_evals_ += n;
        total_batches_++;
    }
}

CppBatcher::Stats CppBatcher::stats() const {
    return {total_evals_.load(), total_batches_.load()};
}

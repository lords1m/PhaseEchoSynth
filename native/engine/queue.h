// Queue for one thread that writes and one that reads, without locks and without new memory.
#pragma once
#include <atomic>
#include <cstddef>
#include <vector>

namespace pes {
template <class T> class Queue {
public:
  explicit Queue(size_t n) : d_(n + 1) {}
  bool push(const T& x) { // false: full
    const size_t w = w_.load(std::memory_order_relaxed), n = w + 1 == d_.size() ? 0 : w + 1;
    if (n == r_.load(std::memory_order_acquire)) return false;
    d_[w] = x;
    w_.store(n, std::memory_order_release);
    return true;
  }
  bool pop(T& x) { // false: empty
    const size_t r = r_.load(std::memory_order_relaxed);
    if (r == w_.load(std::memory_order_acquire)) return false;
    x = d_[r];
    r_.store(r + 1 == d_.size() ? 0 : r + 1, std::memory_order_release);
    return true;
  }
private:
  std::vector<T> d_;
  std::atomic<size_t> w_{0}, r_{0};
};
} // namespace pes

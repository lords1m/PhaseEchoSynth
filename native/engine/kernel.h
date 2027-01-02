// The kernel calculates the new state F_h(η) after each kick: makeKernel() in src/engine.js.
// It works in parts of 128 rows. Each part can be calculated alone, so the worker thread does the first rows of all notes first.
// When the player needs a part that nobody has started, it calculates this part itself (need()). A kick is then never late, and the result is the same.
#pragma once
#include "base.h"
#include "fx.h"
#include <atomic>
#include <semaphore>
#include <thread>

namespace pes {
constexpr int ROWS = (J + 1 + 7) & ~7, PARTS = (J + CH) / CH; // rows in memory, parts of a table
// place of a value in a table: harmonic h = 1…H, negative = the other sign; then the rows one after the other (real, imaginary)
inline size_t tabAt(int h, bool negative) { return (size_t) ((h - 1) * 2 + negative) * ROWS * 2; }

struct JobSpec {
  int ring = 0, id = 0, q = 0, k = 1, nu = 0; // q: steps of the drift, k: number of the kick, nu: number of the groups
  double A = 0, keep = 0, sig = 0, gam = 0, dif = 0, u[5]{}; // A [rad/s], u: groups [rad/s], symmetrical
  bool raw = false, sine = true; // raw: table without g(η)
  float wave[N];
};
struct Job {
  JobSpec s;
  const float* in = nullptr; // state before the kick (only with keep > 0)
  float* out = nullptr;      // state after the kick, or nothing
  float* tab = nullptr;      // table for the player, or nothing
  Job* dep = nullptr;        // must be complete before
  uint32_t depSerial = 0;
  std::atomic<uint32_t> serial{0};
  std::atomic<uint8_t> part[PARTS]{}; // 0: free, 1: somebody works on it, 2: done
  std::atomic<int> left{0};           // parts that are not done
  std::atomic<bool> listed{false};    // the worker has it in its list
  bool complete() const { return left.load(std::memory_order_acquire) == 0; }
  bool ready() const { return !dep || dep->complete() || dep->serial.load(std::memory_order_acquire) != depSerial; }
};
struct Scratch { alignas(32) float x[N][8], y[N][8], zr[N][8], zi[N][8], sr[N], si[N], e[8], w[8]; };

class Kernel {
public:
  static constexpr int JOBS = 96;
  explicit Kernel(bool worker = true);
  ~Kernel();
  // for the player (one thread)
  Job* fresh(bool wait = false); // a free job. Nothing: all are in use, and wait is false
  void submit(Job*);
  // calculates the missing parts up to this row. wait: without a limit of time. Result: number of rows that are ready
  int need(Job*, int rows, bool wait);
  bool finish(Job*, bool wait); // all parts
  void cancel(); // gives up all jobs and waits until the worker is out of their memory. Not for the audio thread
  // counters
  std::atomic<uint64_t> helped{0}, twice{0}, late{0}, worked{0}; // parts: by the player, by the player and the worker, missing, by the worker
  static const char* instructions();
  static void useAvx2(bool); // for the tests
private:
  void loop();
  void part(Job*, int c, Scratch&);
  static void rows_(Job*, int c, Scratch&);
  Job jobs_[JOBS];
  Scratch mine_, his_; // player, worker
  std::atomic<Job*> q_[JOBS + 1]{};
  std::atomic<int> qw_{0}, qr_{0};
  uint32_t serial_ = 0;
  std::atomic<bool> stop_{false};
  std::counting_semaphore<1 << 20> wake_{0};
  std::thread th_;
};

// one part of a job. Both functions give the same bits
void kernelRowsSse(const Job&, int c, Scratch&);
void kernelRowsAvx2(const Job&, int c, Scratch&);
} // namespace pes

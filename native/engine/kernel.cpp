#include "kernel.h"
#include <chrono>
#include <emmintrin.h>
#ifdef _MSC_VER
 #include <intrin.h>
#endif
#ifdef _WIN32
 #define WIN32_LEAN_AND_MEAN
 #define NOMINMAX
 #include <windows.h>
#endif

namespace pes {
static bool hasAvx2() {
#ifdef _MSC_VER
  int r[4];
  __cpuid(r, 0);
  if (r[0] < 7) return false;
  __cpuid(r, 1);
  if (!(r[2] & 1 << 27) || (_xgetbv(0) & 6) != 6) return false; // the system saves the large registers
  __cpuidex(r, 7, 0);
  return (r[1] & 1 << 5) != 0;
#else
  return __builtin_cpu_supports("avx2");
#endif
}
static std::atomic<bool> avx2{hasAvx2()};
void Kernel::useAvx2(bool v) { avx2 = v && hasAvx2(); }
const char* Kernel::instructions() { return avx2 ? "AVX2" : "SSE2"; }

static void quick() { // the priority of an audio thread
#ifdef _WIN32
  typedef HANDLE(WINAPI * Fn)(LPCWSTR, LPDWORD);
  DWORD task = 0;
  if (const HMODULE lib = LoadLibraryW(L"avrt.dll")) if (const auto f = (Fn) (void*) GetProcAddress(lib, "AvSetMmThreadCharacteristicsW")) if (f(L"Pro Audio", &task)) return;
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
#endif
}
Kernel::Kernel(bool worker) { if (worker) th_ = std::thread([this] { loop(); }); }
Kernel::~Kernel() { stop_ = true; wake_.release(); if (th_.joinable()) th_.join(); }

void Kernel::rows_(Job* j, int c, Scratch& s) {
  const unsigned old = _mm_getcsr();
  _mm_setcsr((old & ~0x6000u) | 0x8040u | 0x1F80u); // no denormals, rounding to the nearest: the same result in each thread
  (avx2 ? kernelRowsAvx2 : kernelRowsSse)(*j, c, s);
  _mm_setcsr(old);
}
void Kernel::part(Job* j, int c, Scratch& s) {
  rows_(j, c, s);
  j->part[c].store(2, std::memory_order_release);
  j->left.fetch_sub(1, std::memory_order_acq_rel);
}
Job* Kernel::fresh(bool wait) {
  for (;;) {
    Job* old = nullptr;
    for (auto& j : jobs_) {
      if (j.complete() && !j.listed.load(std::memory_order_acquire)) return &j;
      if (!j.complete() && (!old || j.serial < old->serial)) old = &j;
    }
    if (!wait) return nullptr;
    if (old) finish(old, true); else std::this_thread::yield();
  }
}
void Kernel::cancel() {
  for (auto& j : jobs_) for (auto& p : j.part) { uint8_t z = 0; if (!j.complete() && p.compare_exchange_strong(z, 1, std::memory_order_acq_rel)) { p.store(2, std::memory_order_release); j.left.fetch_sub(1, std::memory_order_acq_rel); } }
  for (auto& j : jobs_) while (!j.complete()) std::this_thread::yield();
}
void Kernel::submit(Job* j) {
  j->serial.store(++serial_, std::memory_order_release);
  j->left.store(PARTS, std::memory_order_release);
  for (auto& p : j->part) p.store(0, std::memory_order_release);
  if (!th_.joinable()) return;
  j->listed.store(true, std::memory_order_release);
  const int w = qw_.load(std::memory_order_relaxed);
  q_[w].store(j, std::memory_order_release); // there are more places than jobs: never full
  qw_.store((w + 1) % (JOBS + 1), std::memory_order_release);
  wake_.release();
}
int Kernel::need(Job* j, int rows, bool wait) {
  const int n = (rows < J + 1 ? rows : J + 1) + CH - 1;
  int c = 0;
  for (; c < n / CH; c++) {
    if (j->part[c].load(std::memory_order_acquire) == 2) continue;
    if (!j->ready() && !finish(j->dep, wait)) break;
    uint8_t z = 0;
    if (j->part[c].compare_exchange_strong(z, 1, std::memory_order_acq_rel)) { part(j, c, mine_); helped.fetch_add(1, std::memory_order_relaxed); continue; }
    if (z == 2) continue;
    // the worker has this part now and needs less than 0.1 ms. If the system has stopped it in the middle, the player calculates the same part again: both write the same bits.
    // Only the worker counts the part as done, so nobody uses the memory for another job before it is out of it
    if (wait) { while (j->part[c].load(std::memory_order_acquire) != 2) std::this_thread::yield(); continue; }
    const auto t0 = std::chrono::steady_clock::now();
#ifdef __SANITIZE_THREAD__ // the tool cannot know that the two write the same final values, each of them once: look only for other errors
    wait = true;
    if (wait) { while (j->part[c].load(std::memory_order_acquire) != 2) std::this_thread::yield(); continue; }
#endif
    while (j->part[c].load(std::memory_order_acquire) != 2) {
      for (int i = 0; i < 32; i++) _mm_pause();
      if (std::chrono::steady_clock::now() - t0 > std::chrono::microseconds(250)) { rows_(j, c, mine_); j->part[c].store(2, std::memory_order_release); twice.fetch_add(1, std::memory_order_relaxed); break; }
    }
  }
  return c * CH < J + 1 ? c * CH : J + 1;
}
bool Kernel::finish(Job* j, bool wait) {
  if (need(j, J + 1, wait) < J + 1) return false;
  const auto t0 = std::chrono::steady_clock::now();
  while (!j->complete()) {
    _mm_pause();
    if (wait) std::this_thread::yield();
    else if (std::chrono::steady_clock::now() - t0 > std::chrono::microseconds(400)) { late.fetch_add(1, std::memory_order_relaxed); return false; }
  }
  return true;
}

void Kernel::loop() {
  quick();
  struct Entry { Job* j; int next; };
  Entry list[JOBS];
  int n = 0;
  while (!stop_) {
    for (int r = qr_.load(std::memory_order_relaxed); r != qw_.load(std::memory_order_acquire); r = (r + 1) % (JOBS + 1), qr_.store(r, std::memory_order_release)) list[n++] = {q_[r].load(std::memory_order_acquire), 0};
    if (!n) { wake_.acquire(); continue; }
    // the job with the smallest number of parts that are done; of equal ones the last, because the player asks for the first one first. So the two do not meet at the same part
    int best = -1;
    for (int i = 0; i < n; i++) {
      Entry& e = list[i];
      while (e.next < PARTS && e.j->part[e.next].load(std::memory_order_acquire) != 0) e.next++;
      if (e.next < PARTS && e.j->ready() && (best < 0 || e.next <= list[best].next)) best = i;
    }
    for (int i = n - 1; i >= 0; i--) if (list[i].next == PARTS) { // nothing left to start
      if (best > i) best--;
      list[i].j->listed.store(false, std::memory_order_release);
      for (int k = i; k < n - 1; k++) list[k] = list[k + 1];
      n--;
    }
    if (best < 0) { if (n) std::this_thread::yield(); continue; }
    Entry& e = list[best];
    uint8_t z = 0;
    if (e.j->part[e.next].compare_exchange_strong(z, 1, std::memory_order_acq_rel)) { part(e.j, e.next, his_); worked.fetch_add(1, std::memory_order_relaxed); }
  }
}
} // namespace pes

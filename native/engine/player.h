// The player reads the state of each ring along η = h·s and adds the harmonics: makePlayer() in src/engine.js.
// All memory comes from the constructor. render() and all other functions take no memory and no lock.
#pragma once
#include "base.h"
#include "fx.h"
#include "kernel.h"
#include "mod.h"
#include "shapes.h"
#include <atomic>
#include <memory>
#include <vector>

namespace pes {
struct Part { int id = 0; double r[H + 1]{}; }; // frequency ratios of the partials

// the controls in the units of the engine
struct Values {
  double temp = .5, lor = 0, forget = 0, flow = 1, halt = .9, breath = .4, pick = .02, width = .15, vol = .8, lift = .5, num = 1, gap = 0, echo = 0, etime = .5, ek = 2;
  bool rep = true;
  const Form* form = nullptr; // nothing = sine
  const Mask* mask = nullptr; // nothing = point
  const Part* part = nullptr; // nothing = harmonic
  const double* body = nullptr; // [H+1]: ln(ratio / h) at 100 % shift, only when the shift is modulated
};
// a kick. f: pitch [Hz] or 0, a: strength [Hz], k: number of the pad, v: velocity 0..1 or -1
// x: expression of a melody [time in beats, bend in semitones, pressure 0..1 or -1, timbre 0..1] · nx. live: the expression comes with expression()
struct Hit {
  int ring = 0, k = 1;
  double f = 0, a = 1, v = -1;
  bool fresh = false, hold = false, skip = false, song = false, live = false;
  const double* x = nullptr;
  int nx = 0;
  double xs = 1, rn = -1;
  double bend = 0, press = -1, timb = .5;
};
struct Step { int k = 0; double a = 1; }; // k = 0: no kick
struct SongEvent { double t, d, f, a, v; int ring, nx; const double* x; };

struct Event { // for the picture
  enum Type : uint8_t { kick, step, note, panic, gone, job, undo } type;
  bool wipe, raw, ec, sine, mute;
  int ring, id, k, nu, q;
  double at; // sample of the sound at which it happens
  double A, keep, sig, gam, dif, f, u[5];
};
struct EventSink { virtual ~EventSink() = default; virtual void event(const Event&) = 0; };
struct RingState { int n = 0; double s = 0, al = 0, f = 0, lv = 0; bool held = false, wait = false; Shown m; };
struct PlayerState { int count = 0; RingState ring[RINGS]; double level = 0, time = 0; bool fx = false; Shown m; };

class Player {
public:
  // lead 0: times of the web version (10 or 30 ms for a live kick, 150 ms for the steps), for the comparison. Otherwise: samples between an order and the kick, a multiple of 16
  Player(double sr, Kernel&, Fx*, EventSink* = nullptr, int lead = 0);
  ~Player();
  Player(const Player&) = delete;
  void set(const Values&);
  Mods& mods() { return M_; }
  void hit(const Hit&, double at = -1, int sq = 0); // at: sample of the kick, −1 = as soon as possible
  void release(int ring);                           // end of a live kick (pads)
  void releaseAt(int ring, double at);
  void forget(int ring, double at);                 // no releases and no expression from this time on: a new note takes the ring
  void dropExpression();                            // the memory of the melody goes away
  void expression(int ring, double at, double bend, double press, double timb);
  void tune(int ring, double f) { ring_[ring].f = f; }
  void stale() { for (auto& r : ring_) r.fresh = true; }
  void panic();
  void reset(); // as after the constructor: the same input gives the same bits again
  void restart() { count_ = 0; }
  void setSteps(const Step* s, double f, double len);                                             // 16 steps of len seconds, nothing = stop
  void setSong(const SongEvent* e, int n, double beatsPerSecond, double beats);                   // melody, nothing = stop
  void render(float* L, float* R, int n);
  void state(PlayerState&); // the level starts again at 0
  int lead() const { return slow_; }
  double now() const { return (double) now_; }
  void offline(bool v) { wait_ = v; } // wait for the kernel
  uint64_t lost = 0; // kicks that were not possible
  // the picture starts again with no tables: a table from the store sends its job again at its next kick. From any thread
  void showAgain() { picture_.fetch_add(1, std::memory_order_relaxed); }

private:
  struct Key { double v[18]{}; bool any = false; bool operator==(const Key& o) const { if (any != o.any) return false; for (int i = 0; i < 18; i++) if (v[i] != o.v[i]) return false; return true; } };
  struct Table { Zeroed<float> d; Job* job = nullptr; uint32_t serial = 0; int id = 0, rows = 0; bool used = false, cached = false; uint64_t order = 0; Key key; uint32_t seen = 0; }; // seen: the picture that has the job of this table
  struct Plan { bool on = false; double x = 0, t = 0; int n = 2, k = 1; Key key; double A = 0; };
  struct Order { // an ordered kick
    double A = 0, f = 0, at = 0, xs = 1;
    int k = 1, sq = 0, nx = 0;
    bool fresh = false, hold = false, skip = false, song = false, ec = false, live = false;
    const double* x = nullptr;
    NoteProp m;
    double bend = 0, press = -1, timb = .5;
    Plan plan; // ec: data of the echo kick
  };
  struct Kick {
    Table* T = nullptr;
    int q = 0, k = 1, nu = 0;
    double at = 0, s0 = 0, t0 = 0, A = 0, keep = 0, f = 0, u[5]{}, sig = 0, gam = 0, dif = 0, sum0 = 0;
    bool on = false, wipe = false, hold = false, raw = false, path = false, ky = false, ec = false, fr0 = false, state = false; // state: the kernel has a new state for this kick
    float* env = nullptr;
    Order p;
    Plan plan;
  };
  static constexpr int PEND = 16, LATER = 2048, TABLES = 60;
  struct Ring {
    int n = 0;
    bool on = false, fresh = true;
    int held = 0, ep = 0, tp = -1, np = 0, xi = 0, nx = 0;
    double f = 110, s = 0, e = 0, al = 1, hs = 0, A = 1, sum = 0, xf = 0, lfo = 0, U = 0, x0 = 0, xs = 1, pb = 1, gain = 1, tilt = 0, tf = 0, sh = -1, sg = 0, eh = 0;
    const double* x = nullptr;
    bool live = false;
    double bend = 0, press = -1, timb = .5;
    Kick tab, next;
    Order pend[PEND];
    const double* R = nullptr;
    alignas(16) double cr[H + 1]{}, ci[H + 1]{}, dr[H + 1]{}, di[H + 1]{}, zr[H + 1], zi[H + 1]{}, wr[H + 1]{}, wi[H + 1]{}, br[H + 1]{}, bi[H + 1]{}, Rm[H + 1]{};
    NoteMod m;
    std::vector<float> e0, e1, path;
    // state of the kernel
    Zeroed<float> sa, sb;
    bool swapped = false, used = false, usedBefore = false, hasLazy = false;
    Job* last = nullptr;
    uint32_t lastSerial = 0;
    JobSpec lazy; // first kick that the kernel did not calculate, because its table was there. An echo kick needs its state
    float* state() { return swapped ? sb.data() : sa.data(); }
    float* other() { return swapped ? sa.data() : sb.data(); }
  };
  struct Look { double A, sig, dif, u[5], ex, et, en; int nu, q; bool path; };
  struct Later { double at; int ring; uint8_t type; float a, b, c; }; // type 0: release, 1: expression

  int groups(double* u) const;
  double early(const Ring& r) const { return (P_.form ? P_.form->hold : 1.2) / std::fmax(3, r.A); }
  double brk(const Ring& r) const { return r.ep ? 1e300 : r.eh != 0 ? r.eh : early(r); }
  bool wipes(const Ring& r, const Order& p) const { return r.fresh || p.fresh || !r.tab.on || std::fabs(r.s) >= MEM; }
  double mv(const Ring& r, int i, double v) const { return M_.use[i] ? M_.val(r.m, i) : v; }
  Key key(double A, int k) const;
  const Look& look(Ring&, const Order&, double at);
  void turn(Ring&);
  void spin(Ring&, double f, double a);
  void express(Ring&);
  void ask(Ring&, const Order&);
  void order(Ring&, const Order&, bool front = false);
  Table* table();
  Table* cached(const Key&);
  void cache(Table*);
  void drop(Table*);
  bool submit(Ring&, const JobSpec&, Table*, bool state, bool show);
  int rows(Table*, int want);
  void voice(Ring&, double* L, double* R, int n, double s, double as, bool neg, double fo, double lim, double side, double pq, double br, double bi, double lp, double ld);
  void master(float* L, float* R, int n, bool lv);
  void raise(float* L, float* R, int n);
  void limit(float* L, float* R, int n, bool lv);
  void send(Event::Type t, int ring, int id, double at);
  void sendJob(const JobSpec&, bool mute);
  void showTable(const JobSpec&, Table*, bool sent);

  const double sr_;
  Kernel& K_;
  Fx* fx_;
  EventSink* ev_;
  const int fast_, slow_, look_, calmStep_;
  Values P_;
  Mods M_;
  std::vector<Ring> rings_;
  Ring* ring_begin() { return rings_.data(); }
  struct Span { Ring* b; Ring* e; Ring* begin() const { return b; } Ring* end() const { return e; } Ring& operator[](int i) const { return b[i]; } } ring_{};
  int order_[RINGS]{}, active_ = 0; // rings in the order of their first use, as the Map of the web version
  Table tables_[TABLES];
  uint64_t stamp_ = 0;
  std::atomic<uint32_t> picture_{1};
  int ids_ = 0;
  int64_t now_ = 0;
  double env_ = 0, lvl_ = 0, slow_env_ = 0, gl_ = .8, calm_ = 0, count_ = 0;
  Later later_[LATER];
  int nl_ = 0;
  NoteMod W_, idle_;
  double wg_[3]{}, ky_[RINGS][ND]{};
  Look L_{};
  bool wait_ = false;
  static constexpr int GV = 64;
  double gv_[GV]{}, fv_[GV * Fx::NV]{};
  // steps and melody of the web version
  struct Seq { bool on = false; Step s[16]; double f = 110, len = .125, at = 0; int i = 0; double n = 0; } seq_;
  struct Song { bool on = false; const SongEvent* e = nullptr; int n = 0, i = 0; double sp = 1, len = 4, t0 = 0, bt = 0; } song_;
};
} // namespace pes

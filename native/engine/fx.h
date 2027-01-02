// Effects after the sum of all notes: filter → distortion → chorus/phaser → delay → reverb. Port of makeFx() in src/fx.js.
#pragma once
#include "base.h"
#include "params.h"
#include <cstdlib>
#include <memory>

namespace pes {
// memory that is zero and that the system gives page by page at the first use
template <class T> class Zeroed {
public:
  explicit Zeroed(size_t n = 0) : p_(n ? (T*) std::calloc(n, sizeof(T)) : nullptr), n_(n) { if (n && !p_) std::abort(); }
  Zeroed(Zeroed&& o) noexcept : p_(o.p_), n_(o.n_) { o.p_ = nullptr; o.n_ = 0; }
  Zeroed& operator=(Zeroed&& o) noexcept { std::swap(p_, o.p_); std::swap(n_, o.n_); return *this; }
  ~Zeroed() { std::free(p_); }
  T* data() const { return p_; }
  size_t size() const { return n_; }
  T& operator[](size_t i) const { return p_[i]; }
  void clear() { for (size_t i = 0; i < n_; i++) p_[i] = T(); }
private:
  T* p_;
  size_t n_;
};

// settings in the units of the user interface. The time of the delay is in seconds also when it follows the tempo
struct FxData { bool on[5]{}; int type[3]{}; double v[NFX]; bool sync = false, pingpong = false; double div = .5; FxData() { for (int i = 0; i < NFX; i++) v[i] = FXPARAM[i].def; } };

class Fx {
public:
  // order of the values inside of the effects
  enum { CUT, RES, DRIVE, DTONE, DMIX, RATE, DEPTH, MFB, MMIX, TIME, EFB, ETONE, EMIX, PP, SIZE, DECAY, DAMP, PRE, RMIX, NV };
  static int valueOfFx(int fx) { return fx < FX_SIZE ? fx : fx + 1; } // number in FXPARAM → number here (PP is between them)
  explicit Fx(double sr);
  void set(const FxData&, double bpm);
  const double* base() const { return base_; }
  bool live() const { return live_; }
  bool ringing() const; // the delay or the reverb still have something to play
  void clear();
  void reset(); // as after the constructor, the effects that are on have their full level at once
  // V: values with modulation, NV for each block of 16 samples
  void run(float* L, float* R, int len, const double* V, int rows);

private:
  static constexpr int BL = 16, T = 16;
  void filter(int n, double w0, double w1);
  void distort(int n, double w0, double w1);
  void swirl(int n, double w0, double w1);
  void delay(int n, double w0, double w1);
  void reverb(int n, double w0, double w1);
  void wipe(int e);
  void alive() { live_ = false; for (int e = 0; e < 5; e++) live_ = live_ || on_[e] || act_[e]; }
  struct Tap { double a = 0, b = 0, next = 0, f0 = 0, f1 = 0; };
  void steer(Tap&, double to) const;
  double tan_(double f) const { return std::tan(PI * std::fmin(f, .45 * sr_) / sr_); }

  const double sr_, ramp_, fade_, glide_;
  double base_[NV], t_[NV], a_[NV], z_[NV], smooth_[NV];
  bool on_[5]{}, act_[5]{}, live_ = false;
  int cold_[5]{};
  double w_[5]{};
  double X_[BL]{}, Y_[BL]{};
  // filter
  double fs_[4]{}, fw_[3]{1, 0, 0}, fg_ = 0;
  int fType_ = 0;
  // distortion
  double up_[3][T], dn_[33]{}, dh_[2][T + BL]{}, du_[2][4 * (T + BL)]{}, dl_[2]{}, dF_ = 1, dComp_ = 0, dKey_ = -1;
  int dType_ = 0, dNow_ = 0, dOld_ = 0;
  // chorus, phaser
  int cn_, cw_ = 0, mType_ = 0;
  Zeroed<float> cb_[2];
  double ps_[2][7]{}, pc_[2]{}, mp_[4]{-1, -1, -1, -1}, mPh_ = 0, mF_ = 0;
  // delay
  int en_, ew_ = 0, have_ = 0;
  Zeroed<float> eb_[2];
  Tap et_;
  double es_[2]{}, eq_ = 1e12;
  // reverb
  int rn_, pn_, rw_ = 0, pw_ = 0, phave_ = 0, al_[2][4], ap_[2][4]{};
  Zeroed<float> rb_[16], pb_[2], ab_[2][4];
  Tap pt_;
  double rl_[16], r1_[16]{}, rg_[16]{}, rd_[16]{}, rs_[16]{}, v_[16][BL]{}, xr_[2][BL]{}, rq_ = 1e12, rlev_ = 0;
  bool rset_ = false;
};
double delaySeconds(const FxData&, double bpm);
} // namespace pes

#include "fx.h"
#include <algorithm>
#include <cstring>

namespace pes {
static const double LO[Fx::NV] = {20, 0, 1, 200, 0, .02, 0, 0, 0, .001, 0, 200, 0, 0, 0, .1, 0, 0, 0}, HI[Fx::NV] = {2e4, 1, 100, 2e4, 1, 10, 1, .9, 1, 36, .95, 2e4, 1, 1, 1, 20, 1, .25, 1}; // the longest delay is 4/1 dotted at 40 BPM
static const int OF[6] = {Fx::CUT, Fx::DRIVE, Fx::RATE, Fx::TIME, Fx::SIZE, Fx::NV};
static const double MS[16] = {29.7, 33.1, 36.9, 40.3, 43.7, 47.9, 51.3, 55.7, 59.3, 63.1, 67.9, 71.9, 77.3, 83.9, 89.1, 97.3}, ALM[2][4] = {{4.7, 3.6, 12.7, 9.3}, {4.9, 3.9, 12.1, 8.9}}, AG[4] = {.7, .7, .6, .6};
static inline double nz(double x) { return x > 1e-20 || x < -1e-20 ? x : 0; } // a value near 0 becomes 0: no denormals. NaN becomes 0 also
static inline float fz(double x) { return x > 1e-15 || x < -1e-15 ? (float) x : 0.f; }
static inline double move(double x, double to, double d) { return x < to ? std::fmin(to, x + d) : std::fmax(to, x - d); }
static inline double sq(double x) { return x * x; }

double delaySeconds(const FxData& d, double bpm) { return d.sync ? d.div * 60 / bpm : d.v[FX_TIME]; }

Fx::Fx(double sr) : sr_(sr), ramp_(BL / (.02 * sr)), fade_(BL / (.03 * sr)), glide_(1 - std::exp(-BL / sr / .05)) {
  const double b[NV] = {1200, .3, 4, 8e3, .7, .6, .5, .2, .5, .35, .4, 6e3, .3, 0, .6, 2.2, .4, .01, .25};
  for (int i = 0; i < NV; i++) { base_[i] = t_[i] = a_[i] = z_[i] = b[i]; smooth_[i] = i == TIME || i == PRE || i == SIZE ? 1 : 1 - std::exp(-BL / sr / .006); }
  for (int p = 1; p <= 3; p++) {
    double s = 0;
    for (int k = 0; k < T; k++) { const double x = (4 * k + p - 32) / 4., r = (4 * k + p - 32) / 33.; s += up_[p - 1][k] = std::sin(PI * x) / (PI * x) * (.42 + .5 * std::cos(PI * r) + .08 * std::cos(2 * PI * r)); }
    for (int k = 0; k < T; k++) up_[p - 1][k] /= s;
  }
  for (int m = 1; m < 33; m++) if (m & 3 && ((32 + m) >> 2) < T) dn_[m] = up_[((32 + m) & 3) - 1][(32 + m) >> 2] / 4;
  cn_ = 1;
  while (cn_ < .04 * sr) cn_ *= 2;
  for (auto& x : cb_) x = Zeroed<float>((size_t) cn_);
  en_ = (int) std::ceil(HI[TIME] * sr) + 4 * BL;
  for (auto& x : eb_) x = Zeroed<float>((size_t) en_);
  rn_ = (int) std::ceil(.0973 * sr) + 4 * BL;
  for (int j = 0; j < 16; j++) { rb_[j] = Zeroed<float>((size_t) rn_); rl_[j] = MS[j]; }
  pn_ = (int) std::ceil(HI[PRE] * sr) + 4 * BL;
  for (auto& x : pb_) x = Zeroed<float>((size_t) pn_);
  for (int c = 0; c < 2; c++) for (int j = 0; j < 4; j++) { al_[c][j] = (int) jsRound(ALM[c][j] * sr / 1e3); ab_[c][j] = Zeroed<float>((size_t) al_[c][j]); }
}

/* ---- 1 filter: state variable filter with trapezoidal integration (Simper), 12 dB per octave ---- */
void Fx::filter(int n, double w0, double w1) {
  const auto damp = [](double r) { return 1.4142 / std::pow(17, r); };
  const double g1 = tan_(z_[CUT]), g0 = fg_ != 0 ? fg_ : g1, k0 = damp(a_[RES]), k1 = damp(z_[RES]), dg = (g1 - g0) / n, dk = (k1 - k0) / n, dw = (w1 - w0) / n, l0 = fw_[0], h0 = fw_[1], b0 = fw_[2];
  for (int i = 0; i < 3; i++) fw_[i] = move(fw_[i], i == fType_ ? 1 : 0, ramp_);
  const double dl = (fw_[0] - l0) / n, dh = (fw_[1] - h0) / n, db = (fw_[2] - b0) / n;
  fg_ = g1;
  for (int c = 0; c < 2; c++) {
    double* x = c ? Y_ : X_;
    double s1 = fs_[2 * c], s2 = fs_[2 * c + 1], g = g0, k = k0, u = w0, l = l0, h = h0, b = b0;
    for (int i = 0; i < n; i++) {
      g += dg; k += dk; u += dw; l += dl; h += dh; b += db;
      const double v = x[i], a1 = 1 / (1 + g * (g + k)), v3 = v - s2, v1 = a1 * (s1 + g * v3), v2 = s2 + g * v1;
      s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
      x[i] = v + u * (l * v2 + h * (v - k * v1 - v2) + b * k * v1 - v);
    }
    fs_[2 * c] = nz(s1); fs_[2 * c + 1] = nz(s2);
  }
}

/* ---- 2 distortion with four times the sample rate. The dry part has the same delay of 16 samples ---- */
static inline double bend(double x, int k) { return k == 0 ? std::tanh(x) : k == 1 ? (x > 1 ? 1 : x < -1 ? -1 : x) : std::sin(1.5707963 * x); }
static double level(double G, int k) { // a signal with the typical level of the sum has the same level after the curve
  constexpr double SG = .25;
  static const double QG[10] = {.0627, .1891, .3186, .4538, .5978, .7554, .9346, 1.1503, 1.4395, 1.9600};
  if (k == 2) return SG / std::sqrt((1 - std::exp(-2 * sq(1.5707963 * G * SG))) / 2);
  double s = 0, q = 0;
  for (const double x : QG) { s += sq(bend(G * SG * x, k)); q += x * x; }
  return SG * std::sqrt(q / s);
}
void Fx::distort(int n, double w0, double w1) {
  if (dF_ >= 1 && dNow_ != dType_) { dOld_ = dNow_; dNow_ = dType_; dF_ = 0; }
  const double f0 = dF_, G0 = a_[DRIVE], dG = (z_[DRIVE] - G0) / n / 4, key = z_[DRIVE] * 4 + dNow_;
  const int k = dNow_, old = dOld_;
  dF_ = std::fmin(1, dF_ + ramp_);
  const double c1 = key == dKey_ && dComp_ != 0 ? dComp_ : level(z_[DRIVE], k), C0 = dComp_ != 0 ? dComp_ : c1, dC = (c1 - C0) / n, df = (dF_ - f0) / n / 4;
  dComp_ = c1; dKey_ = key;
  const double A = z_[DTONE] > 19990 ? 1 : 1 - std::exp(-TAU * z_[DTONE] / sr_), m0 = a_[DMIX] * w0, dm = (z_[DMIX] * w1 - m0) / n, dw = (w1 - w0) / n;
  for (int c = 0; c < 2; c++) {
    double *x = c ? Y_ : X_, *h = dh_[c], *u = du_[c];
    for (int i = 0; i < n; i++) h[T + i] = x[i];
    double G = G0, f = f0;
    for (int i = 0; i < n; i++) {
      double p1 = 0, p2 = 0, p3 = 0;
      const int o = T + i, q = 4 * o;
      for (int j = 0; j < T; j++) { const double v = h[o - j]; p1 += up_[0][j] * v; p2 += up_[1][j] * v; p3 += up_[2][j] * v; }
      u[q] = h[o - 8]; u[q + 1] = p1; u[q + 2] = p2; u[q + 3] = p3;
      for (int j = q; j < q + 4; j++) { G += dG; f += df; const double v = u[j] * G; u[j] = f >= 1 ? bend(v, k) : bend(v, old) * (1 - f) + bend(v, k) * f; }
    }
    double s = dl_[c], C = C0, m = m0, e = w0;
    for (int i = 0; i < n; i++) {
      const int o = 4 * (T + i) - 32;
      double y = u[o] * .25;
      for (int j = 1; j < 32; j += 4) y += dn_[j] * (u[o - j] + u[o + j]) + dn_[j + 1] * (u[o - j - 1] + u[o + j + 1]) + dn_[j + 2] * (u[o - j - 2] + u[o + j + 2]);
      C += dC; m += dm; e += dw;
      s += (y * C - s) * A;
      x[i] = x[i] * (1 - e) + h[i] * (e - m) + s * m;
    }
    dl_[c] = nz(s);
    std::memmove(h, h + n, T * sizeof(double));
    std::memmove(u, u + 4 * n, 4 * T * sizeof(double));
  }
}

/* ---- 3 chorus and phaser ---- */
static inline double cubic(double yp, double y0, double y1, double y2, double r) { return y0 + .5 * r * (y1 - yp + r * (2 * yp - 5 * y0 + 4 * y1 - y2 + r * (3 * (y0 - y1) + y2 - yp))); }
void Fx::swirl(int n, double w0, double w1) {
  mPh_ += a_[RATE] * n / sr_;
  mPh_ -= std::floor(mPh_);
  const double f0 = mF_;
  mF_ = move(mF_, mType_, ramp_);
  const double df = (mF_ - f0) / n, fb0 = a_[MFB], dfb = (z_[MFB] - fb0) / n, m0 = a_[MMIX] * w0, dm = (z_[MMIX] * w1 - m0) / n, dw = (w1 - w0) / n;
  const int M = cn_ - 1;
  for (int c = 0; c < 2; c++) {
    double* x = c ? Y_ : X_;
    float* b = cb_[c].data();
    const double p = mPh_ + c * .25, sn = std::sin(TAU * p), e1 = sr_ * .001 * (8 + 6 * z_[DEPTH] * sn), e2 = sr_ * .001 * (14 + 6 * z_[DEPTH] * std::sin(TAU * (p + .45)));
    const int o = 2 * c;
    double d1 = mp_[o] < 0 ? e1 : mp_[o], d2 = mp_[o + 1] < 0 ? e2 : mp_[o + 1];
    const double i1 = (e1 - d1) / n, i2 = (e2 - d2) / n;
    mp_[o] = e1; mp_[o + 1] = e2;
    const double g = std::tan(PI * std::fmin(.45 * sr_, 750 * std::pow(2, 2.2 * z_[DEPTH] * sn)) / sr_), A1 = (g - 1) / (g + 1);
    double* q = ps_[c];
    double A = pc_[c] != 0 ? pc_[c] : A1, f = f0, fb = fb0, m = m0;
    const double dA = (A1 - A) / n;
    pc_[c] = A1;
    for (int i = 0; i < n; i++) {
      const double v = x[i];
      const int w = cw_ + i;
      d1 += i1; d2 += i2; A += dA; f += df; fb += dfb; m += dm;
      const double gain = std::sqrt(1 - fb * fb);
      const int k = (int) d1, k2 = (int) d2;
      const double s = cubic(b[(w - k + 1) & M], b[(w - k) & M], b[(w - k - 1) & M], b[(w - k - 2) & M], d1 - k) + cubic(b[(w - k2 + 1) & M], b[(w - k2) & M], b[(w - k2 - 1) & M], b[(w - k2 - 2) & M], d2 - k2);
      b[w & M] = fz(v * (w0 + dw * (i + 1)) + fb * .5 * s);
      double out = .75 * s * (1 - f);
      if (f > 0) {
        double u = v + fb * q[6], y = 0;
        for (int j = 0; j < 6; j++) { y = A * u + q[j]; q[j] = u - A * y; u = y; }
        q[6] = y;
        out += y * f;
      }
      x[i] = (v * (1 - m) + out * gain * m) / std::sqrt(m * m + (1 - m) * (1 - m));
    }
    for (int j = 0; j < 7; j++) q[j] = nz(q[j]);
  }
  cw_ = (cw_ + n) & M;
}

/* ---- read position of a delay. A small change is a glide of the position; a large change is a crossfade of 30 ms ---- */
void Fx::steer(Tap& s, double to) const {
  s.a = s.b;
  if (s.a == 0) { s.a = s.b = to; return; }
  if (s.next != 0) {
    if (s.f1 >= 1) { s.a = s.b = s.next; s.next = s.f0 = s.f1 = 0; }
    else { s.f0 = s.f1; s.f1 = std::fmin(1, s.f0 + fade_); return; }
  }
  const double d = to - s.a;
  if (std::fabs(d) < .02) s.b = to;
  else if (std::fabs(d) < .012 * sr_) s.b = s.a + d * glide_;
  else { s.next = to; s.f0 = 0; s.f1 = fade_; }
}
// value of ring b at d samples before position p (cubic). have: number of samples since the buffer was cleared
static inline double readRing(const float* b, int len, int p, double d, int have) {
  const int k = (int) d;
  const double r = d - k;
  if (k + 2 > have) return 0;
  int i = p - k;
  if (i < 0) i += len;
  const double y0 = b[i];
  if (r == 0) return y0;
  const int i1 = i ? i - 1 : len - 1, i2 = i1 ? i1 - 1 : len - 1, ip = i + 1 == len ? 0 : i + 1;
  return cubic(b[ip], y0, b[i1], b[i2], r);
}

/* ---- 4 delay ---- */
static inline double dry(double x) { return std::fmin(1, 2 - 2 * x); } // up to 50 % the direct sound stays as it is
static inline double wet(double x) { return std::fmin(1, 2 * x); }
static inline double sat(double x) { return x > 2 ? 4 - 4 / x : x < -2 ? -4 - 4 / x : x; } // the loop is linear up to 2 and never goes above 4
void Fx::delay(int n, double w0, double w1) {
  const double m = t_[TIME] * sr_;
  steer(et_, t_[TIME] == base_[TIME] ? jsRound(m) : m);
  const double A = z_[ETONE] > 19990 ? 1 : 1 - std::exp(-TAU * z_[ETONE] / sr_), fb0 = a_[EFB], dfb = (z_[EFB] - fb0) / n, p0 = a_[PP], dp = (z_[PP] - p0) / n;
  const double d0 = et_.a, dd = (et_.b - d0) / n, d2 = et_.next, f0 = et_.f0, df = (et_.f1 - f0) / n, g0 = 1 + (dry(a_[EMIX]) - 1) * w0, dg = (1 + (dry(z_[EMIX]) - 1) * w1 - g0) / n, h0 = wet(a_[EMIX]) * w0, dh = (wet(z_[EMIX]) * w1 - h0) / n, dw = (w1 - w0) / n;
  float *L = eb_[0].data(), *R = eb_[1].data();
  double l = es_[0], r = es_[1], mx = 0;
  int p = ew_;
  for (int i = 0; i < n; i++) {
    const int u = i + 1;
    const double d = d0 + dd * u, fb = fb0 + dfb * u, pp = p0 + dp * u, e = w0 + dw * u, g = g0 + dg * u, h = h0 + dh * u;
    double yl = readRing(L, en_, p, d, have_), yr = readRing(R, en_, p, d, have_);
    if (d2 != 0) { const double f = f0 + df * u; yl += (readRing(L, en_, p, d2, have_) - yl) * f; yr += (readRing(R, en_, p, d2, have_) - yr) * f; }
    l += (yl - l) * A; r += (yr - r) * A;
    const double x = X_[i], y = Y_[i], u1 = sat(e * (x + pp * .5 * (y - x)) + fb * (l + pp * (r - l))), u2 = sat(e * y * (1 - pp) + fb * (r + pp * (l - r)));
    L[p] = fz(u1); R[p] = fz(u2);
    mx = std::fmax(mx, std::fmax(std::fabs(u1), std::fabs(u2)));
    X_[i] = x * g + l * h; Y_[i] = y * g + r * h;
    if (++p == en_) p = 0;
    if (have_ < en_) have_++;
  }
  es_[0] = nz(l); es_[1] = nz(r); ew_ = p;
  eq_ = mx * wet(z_[EMIX]) > .003 ? 0 : eq_ + n;
}

/* ---- 5 reverb: early diffusion, then 16 delays with a Hadamard matrix and a loss for each delay ---- */
void Fx::reverb(int n, double w0, double w1) {
  const double r0 = rset_ ? rlev_ : 0;
  steer(pt_, std::fmax(2, jsRound(t_[PRE] * sr_)));
  bool moved = !rset_;
  const double GL = 1 - std::exp(-BL / sr_ / .25);
  for (int j = 0; j < 16; j++) { // the delays glide to their new length. In rest, a length is a whole number
    const double to = jsRound(MS[j] * .001 * sr_ * (.2 + .8 * t_[SIZE]));
    rl_[j] = rset_ ? r1_[j] : to;
    const double d = to - rl_[j];
    r1_[j] = std::fabs(d) < .02 ? to : rl_[j] + d * GL;
    if (d != 0) moved = true;
  }
  if (moved || a_[DECAY] != z_[DECAY] || a_[DAMP] != z_[DAMP]) {
    const double Td = z_[DECAY], q = 1 / (Td * (1 - .95 * z_[DAMP])) - 1 / Td;
    double s = 0;
    for (int j = 0; j < 16; j++) { const double l = -6.907755 * r1_[j] / sr_, g = std::exp(l / Td), r = std::exp(l * q); rg_[j] = g; rd_[j] = (1 - r) / (1 + r); s += g * g; }
    rlev_ = .29 * std::pow(1 - s / 16, .4);
    rset_ = true;
  }
  const double e0 = pt_.a, de = (pt_.b - e0) / n, e2 = pt_.next, f0 = pt_.f0, df = (pt_.f1 - f0) / n, dw = (w1 - w0) / n;
  double mx = 0;
  int p = pw_;
  for (int c = 0; c < 2; c++) {
    const double* x = c ? Y_ : X_;
    float* b = pb_[c].data();
    double* o = xr_[c];
    int hv = phave_;
    p = pw_;
    for (int i = 0; i < n; i++) {
      const int u = i + 1;
      const double v = x[i] * (w0 + dw * u), d = e0 + de * u;
      b[p] = fz(v);
      double y = readRing(b, pn_, p, d, hv);
      if (e2 != 0) y += (readRing(b, pn_, p, e2, hv) - y) * (f0 + df * u);
      o[i] = y;
      if (++p == pn_) p = 0;
      if (hv < pn_) hv++;
      mx = std::fmax(mx, std::fabs(v));
    }
    for (int j = 0; j < 4; j++) {
      float* ab = ab_[c][j].data();
      const int len = al_[c][j];
      const double g = AG[j];
      int q = ap_[c][j];
      for (int i = 0; i < n; i++) { const double d = ab[q], v = o[i] + g * d; ab[q] = fz(v); o[i] = d - g * v; if (++q == len) q = 0; }
      ap_[c][j] = q;
    }
    if (c) phave_ = hv;
  }
  pw_ = p;
  for (int j = 0; j < 16; j++) {
    const float* b = rb_[j].data();
    const double d0 = rl_[j], d1 = r1_[j], g = rg_[j], h = rd_[j], k = 1 - h;
    double s = rs_[j];
    if (d0 == d1 && d0 == (int) d0) {
      int q = rw_ - (int) d0;
      if (q < 0) q += rn_;
      for (int i = 0; i < n; i++) { s = b[q] * k + s * h; v_[j][i] = s * g; if (++q == rn_) q = 0; }
    } else for (int i = 0; i < n; i++) {
      const double d = d0 + (d1 - d0) * (i + 1) / n;
      const int I = (int) d;
      const double r = d - I;
      int q = rw_ + i - I;
      if (q < 0) q += rn_; else if (q >= rn_) q -= rn_;
      const int q1 = q ? q - 1 : rn_ - 1;
      s = (b[q] + ((double) b[q1] - b[q]) * r) * k + s * h;
      v_[j][i] = s * g;
    }
    rs_[j] = nz(s);
  }
  const double g0 = 1 + (dry(a_[RMIX]) - 1) * w0, dg = (1 + (dry(z_[RMIX]) - 1) * w1 - g0) / n, h0 = wet(a_[RMIX]) * w0 * (r0 != 0 ? r0 : rlev_), dh = (wet(z_[RMIX]) * w1 * rlev_ - h0) / n;
  for (int i = 0; i < n; i++) {
    double l = 0, r = 0;
    for (int j = 0; j < 16; j += 4) { l += v_[j][i] - v_[j + 2][i]; r += v_[j + 1][i] - v_[j + 3][i]; }
    const double g = g0 + dg * (i + 1), h = h0 + dh * (i + 1);
    X_[i] = X_[i] * g + l * h; Y_[i] = Y_[i] * g + r * h;
    mx = std::fmax(mx, std::fmax(std::fabs(l), std::fabs(r)) * rlev_);
  }
  for (int s = 1; s < 16; s *= 2) for (int j = 0; j < 16; j++) if (!(j & s)) for (int i = 0; i < n; i++) { const double u = v_[j][i], v = v_[j + s][i]; v_[j][i] = u + v; v_[j + s][i] = u - v; }
  for (int j = 0; j < 16; j++) {
    float* b = rb_[j].data();
    const double *x = xr_[j & 1], g = j & 2 ? -1 : 1;
    int q = rw_;
    for (int i = 0; i < n; i++) { b[q] = fz(.25 * v_[j][i] + g * x[i]); if (++q == rn_) q = 0; }
  }
  rw_ += n;
  if (rw_ >= rn_) rw_ -= rn_;
  rq_ = mx * wet(z_[RMIX]) > .003 ? 0 : rq_ + n;
}

/* ---- all together ---- */
void Fx::wipe(int e) {
  switch (e) {
    case 0: std::memset(fs_, 0, sizeof fs_); fg_ = 0; break;
    case 1: std::memset(dh_, 0, sizeof dh_); std::memset(du_, 0, sizeof du_); dl_[0] = dl_[1] = 0; dComp_ = 0; break;
    case 2: cb_[0].clear(); cb_[1].clear(); std::memset(ps_, 0, sizeof ps_); pc_[0] = pc_[1] = 0; for (double& x : mp_) x = -1; break;
    case 3: have_ = 0; es_[0] = es_[1] = 0; et_ = Tap(); eq_ = 1e12; break;
    case 4: for (auto& b : rb_) b.clear(); for (auto& c : ab_) for (auto& b : c) b.clear(); std::memset(rs_, 0, sizeof rs_); phave_ = 0; pt_ = Tap(); rset_ = false; rq_ = 1e12; break;
  }
}
void Fx::clear() { for (int e = 0; e < 5; e++) wipe(e); }
void Fx::reset() {
  clear();
  cw_ = ew_ = rw_ = pw_ = 0; mPh_ = 0; mF_ = mType_; dF_ = 1; dNow_ = dOld_ = dType_; dKey_ = -1; rlev_ = 0;
  std::memset(ap_, 0, sizeof ap_); std::memset(v_, 0, sizeof v_);
  for (int k = 0; k < 3; k++) fw_[k] = k == fType_;
  for (int i = 0; i < NV; i++) a_[i] = z_[i] = t_[i] = base_[i];
  for (int e = 0; e < 5; e++) { act_[e] = on_[e]; w_[e] = on_[e] ? 1 : 0; cold_[e] = 0; }
  alive();
}
void Fx::set(const FxData& o, double bpm) {
  for (int f = 0; f < NFX; f++) {
    const int i = valueOfFx(f);
    const double v = convert(FXPARAM[f].conv, f == FX_TIME ? delaySeconds(o, bpm) : o.v[f]);
    if (v == v) base_[i] = t_[i] = clampTo(v, LO[i], HI[i]);
  }
  base_[PP] = t_[PP] = o.pingpong ? 1 : 0;
  for (int e = 0; e < 5; e++) on_[e] = o.on[e];
  // a switched-off effect takes its new type at once
  fType_ = clampTo(o.type[0], 0, 2);
  if (!act_[0]) for (int k = 0; k < 3; k++) fw_[k] = k == fType_;
  const int d = clampTo(o.type[1], 0, 2);
  if (!act_[1] && (dNow_ != d || dF_ < 1)) { dNow_ = d; dF_ = 1; dComp_ = 0; }
  dType_ = d;
  mType_ = clampTo(o.type[2], 0, 1);
  if (!act_[2]) mF_ = mType_;
  alive();
}
bool Fx::ringing() const { return live_ && ((on_[3] && eq_ < et_.b + .05 * sr_) || (on_[4] && rq_ < (t_[PRE] + .1) * sr_)); }
void Fx::run(float* L, float* R, int len, const double* V, int rows) {
  for (int o = 0, q = 0; o < len; o += BL, q++) {
    const int n = std::min(BL, len - o);
    if (!V) for (int i = 0; i < NV; i++) t_[i] = base_[i];
    else if (q < rows) for (int i = 0; i < NV; i++) { const double v = V[q * NV + i]; if (v == v) t_[i] = clampTo(v, LO[i], HI[i]); }
    for (int i = 0; i < NV; i++) { a_[i] = z_[i]; const double d = t_[i] - z_[i]; z_[i] = d < 1e-6 * t_[i] && d > -1e-6 * t_[i] ? t_[i] : z_[i] + d * smooth_[i]; }
    for (int i = 0; i < n; i++) { const double l = L[o + i], r = R[o + i]; X_[i] = l < 1e3 && l > -1e3 ? l : 0; Y_[i] = r < 1e3 && r > -1e3 ? r : 0; }
    for (int e = 0; e < 5; e++) {
      const double w0 = w_[e];
      if (!on_[e] && !act_[e]) continue;
      if (!act_[e]) { act_[e] = true; cold_[e] = e == 1 ? 4 : 0; for (int i = OF[e]; i < OF[e + 1]; i++) a_[i] = z_[i] = t_[i]; } // no way from the old values
      if (cold_[e]) cold_[e]--; else w_[e] = move(w0, on_[e] ? 1 : 0, ramp_);
      switch (e) {
        case 0: filter(n, w0, w_[e]); break;
        case 1: distort(n, w0, w_[e]); break;
        case 2: swirl(n, w0, w_[e]); break;
        case 3: delay(n, w0, w_[e]); break;
        case 4: reverb(n, w0, w_[e]); break;
      }
      if (!on_[e] && w_[e] == 0) { act_[e] = false; wipe(e); alive(); }
    }
    for (int i = 0; i < n; i++) { L[o + i] = (float) X_[i]; R[o + i] = (float) Y_[i]; }
  }
}
} // namespace pes

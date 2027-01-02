// One part (128 rows) of a job, eight rows at the same time. kernel_sse.cpp and kernel_avx2.cpp give the type V.
// No multiply-add instructions: so both versions have the same rounding.
#include "kernel.h"

namespace pes {
namespace {
struct Twiddles { // for the transforms with four branches: steps 256, 64, 16, 4
  float c[3][4][64], s[3][4][64];
  int rev[N];
  double eh[1];
  Twiddles() {
    for (int st = 0, L = N; st < 4; st++, L /= 4) for (int k = 0; k < L / 4; k++) for (int m = 1; m < 4; m++) { c[m - 1][st][k] = (float) std::cos(TAU * m * k / L); s[m - 1][st][k] = (float) std::sin(TAU * m * k / L); }
    for (int i = 0; i < N; i++) rev[i] = (i & 3) << 6 | (i >> 2 & 3) << 4 | (i >> 4 & 3) << 2 | i >> 6;
  }
};
const Twiddles& tw() { static const Twiddles t; return t; }

// h → θ, output in reversed order
inline void forward(float (*x)[8], float (*y)[8]) {
  const Twiddles& t = tw();
  for (int st = 0, q = N / 4; st < 4; st++, q /= 4)
    for (int k = 0; k < q; k++) {
      const V c1 = all(t.c[0][st][k]), s1 = all(t.s[0][st][k]), c2 = all(t.c[1][st][k]), s2 = all(t.s[1][st][k]), c3 = all(t.c[2][st][k]), s3 = all(t.s[2][st][k]);
      for (int i = k; i < N; i += 4 * q) {
        const V ar = load(x[i]), ai = load(y[i]), br = load(x[i + q]), bi = load(y[i + q]), cr = load(x[i + 2 * q]), ci = load(y[i + 2 * q]), dr = load(x[i + 3 * q]), di = load(y[i + 3 * q]);
        const V sr = ar + cr, si = ai + ci, tr = ar - cr, ti = ai - ci, ur = br + dr, ui = bi + di, vr = br - dr, vi = bi - di;
        store(x[i], sr + ur); store(y[i], si + ui);
        const V pr = tr - vi, pi = ti + vr, qr = sr - ur, qi = si - ui, rr = tr + vi, ri = ti - vr;
        store(x[i + q], pr * c1 - pi * s1); store(y[i + q], pr * s1 + pi * c1);
        store(x[i + 2 * q], qr * c2 - qi * s2); store(y[i + 2 * q], qr * s2 + qi * c2);
        store(x[i + 3 * q], rr * c3 - ri * s3); store(y[i + 3 * q], rr * s3 + ri * c3);
      }
    }
}
// θ (reversed order) → h
inline void backward(float (*x)[8], float (*y)[8]) {
  const Twiddles& t = tw();
  for (int st = 3, q = 1; st >= 0; st--, q *= 4)
    for (int k = 0; k < q; k++) {
      const V c1 = all(t.c[0][st][k]), s1 = all(t.s[0][st][k]), c2 = all(t.c[1][st][k]), s2 = all(t.s[1][st][k]), c3 = all(t.c[2][st][k]), s3 = all(t.s[2][st][k]);
      for (int i = k; i < N; i += 4 * q) {
        const V ar = load(x[i]), ai = load(y[i]), xb = load(x[i + q]), yb = load(y[i + q]), xc = load(x[i + 2 * q]), yc = load(y[i + 2 * q]), xd = load(x[i + 3 * q]), yd = load(y[i + 3 * q]);
        const V br = xb * c1 + yb * s1, bi = yb * c1 - xb * s1, cr = xc * c2 + yc * s2, ci = yc * c2 - xc * s2, dr = xd * c3 + yd * s3, di = yd * c3 - xd * s3;
        const V sr = ar + cr, si = ai + ci, tr = ar - cr, ti = ai - ci, ur = br + dr, ui = bi + di, vr = br - dr, vi = bi - di;
        store(x[i], sr + ur); store(y[i], si + ui);
        store(x[i + q], tr + vi); store(y[i + q], ti - vr);
        store(x[i + 2 * q], sr - ur); store(y[i + 2 * q], si - ui);
        store(x[i + 3 * q], tr - vi); store(y[i + 3 * q], ti + vr);
      }
    }
}
void rowsOf(const Job& job, int c, Scratch& w) {
  const JobSpec& m = job.s;
  const Twiddles& t = tw();
  const int j0 = c * CH, j1 = j0 + CH < J + 1 ? j0 + CH : J + 1;
  // turn of each place on the ring for one row: exp(i·g). zr, zi: turn for eight rows, sr, si: step to the next eight rows
  for (int i = 0; i < N; i++) {
    const int n = m.k * t.rev[i] % N;
    const double g = -D * m.A / m.k * (m.sine ? std::sin(TAU * n / N) : (double) m.wave[n]), cr = std::cos(g), ci = std::sin(g), a = std::fmod(j0 * g, TAU);
    double r = c ? std::cos(a) : 1, s = c ? std::sin(a) : 0, pr = 1, pi = 0;
    for (int l = 0; l < 8; l++) {
      w.zr[i][l] = (float) (r / N); w.zi[i][l] = (float) (s / N);
      double v = r * cr - s * ci; s = r * ci + s * cr; r = v;
      v = pr * cr - pi * ci; pi = pr * ci + pi * cr; pr = v;
    }
    w.sr[i] = (float) pr; w.si[i] = (float) pi;
  }
  const bool old = m.keep > 0 && job.in;
  const double T = std::abs(m.q) * D, DV = m.dif;
  for (int j = j0; j < j1; j += 8) {
    for (int l = 0; l < 8; l++) { // g(η) of the cloud and the window at the end
      const double eta = (j + l) * D;
      double g0 = 1;
      if (m.nu) { g0 = 0; for (int i = 0; i < m.nu; i++) g0 += std::cos(m.u[i] * eta); g0 /= m.nu; }
      w.e[l] = (float) (g0 * std::exp(-.5 * (m.sig * eta) * (m.sig * eta) - m.gam * eta));
      constexpr int M = J / 10;
      w.w[l] = j + l < J - M ? 1.f : j + l > J ? 0.f : (float) (.5 + .5 * std::cos(PI * (j + l - J + M) / M));
    }
    const V e = load(w.e);
    const V first = m.raw ? all(1.f) : all((float) (1 - (old ? m.keep : 0))) * e;
    if (!old) for (int i = 0; i < N; i++) { store(w.x[i], load(w.zr[i]) * first); store(w.y[i], load(w.zi[i]) * first); } // all places have the same value
    else {
      for (int i = B + 1; i < N - B; i++) { store(w.x[i], all(0)); store(w.y[i], all(0)); }
      alignas(32) float re[8], im[8], wi[8];
      for (int h = -B; h <= B; h++) {
        const int d = h & (N - 1), i0 = j + h * m.q;
        if (i0 > J || i0 + 7 < -J) { store(w.x[d], all(0)); store(w.y[d], all(0)); continue; }
        V gr, gi;
        if (i0 >= 0 && i0 + 7 < J - J / 10) pairs(job.in + ((size_t) (h + B) * ROWS + (size_t) i0) * 2, gr, gi);
        else {
          for (int l = 0; l < 8; l++) {
            int i = i0 + l, s = 1, b = h;
            if (i < 0) { i = -i; s = -1; b = -h; }
            if (i > J) { re[l] = im[l] = 0; continue; }
            const float* p = job.in + ((size_t) (b + B) * ROWS + (size_t) i) * 2;
            constexpr int M = J / 10;
            wi[l] = i < J - M ? 1.f : (float) (.5 + .5 * std::cos(PI * (i - J + M) / M));
            re[l] = p[0] * wi[l]; im[l] = (float) s * p[1] * wi[l];
          }
          gr = load(re); gi = load(im);
        }
        V g = all((float) m.keep);
        if (DV > 0) { // diffusion on the way
          for (int l = 0; l < 8; l++) { const double eta = (j + l) * D; re[l] = (float) -(DV * T * eta * eta + DV * h * h * T * T * T / 3 + DV * eta * h * m.q * D * T); }
          g = g * expo(load(re));
        }
        store(w.x[d], gr * g); store(w.y[d], gi * g);
      }
      store(w.x[0], load(w.x[0]) + first);
      forward(w.x, w.y);
      for (int i = 0; i < N; i++) { const V a = load(w.x[i]), b = load(w.y[i]), zr = load(w.zr[i]), zi = load(w.zi[i]); store(w.x[i], a * zr - b * zi); store(w.y[i], a * zi + b * zr); }
    }
    backward(w.x, w.y);
    for (int i = 0; i < N; i++) { const V zr = load(w.zr[i]), zi = load(w.zi[i]), sr = all(w.sr[i]), si = all(w.si[i]); store(w.zr[i], zr * sr - zi * si); store(w.zi[i], zr * si + zi * sr); }
    if (job.out) {
      const V g = m.raw ? e : all(1.f);
      for (int h = -B; h <= B; h++) { const int d = h & (N - 1); unpairs(job.out + ((size_t) (h + B) * ROWS + (size_t) j) * 2, load(w.x[d]) * g, load(w.y[d]) * g); }
    }
    if (job.tab) {
      const V g = load(w.w);
      for (int h = 1; h <= H; h++) {
        unpairs(job.tab + tabAt(h, false) + (size_t) j * 2, load(w.x[h]) * g, load(w.y[h]) * g);
        unpairs(job.tab + tabAt(h, true) + (size_t) j * 2, load(w.x[N - h]) * g, load(w.y[N - h]) * g);
      }
    }
  }
}
} // namespace
} // namespace pes

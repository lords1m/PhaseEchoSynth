#include "shapes.h"
#include <algorithm>
#include <atomic>
#include <functional>
#include <map>
#include <vector>

namespace pes {
static std::atomic<int> ids{0};
constexpr int HK = 12, MT = 512;
using Curve = std::vector<float>;
using Fn = std::function<double(double)>;

static Curve tab(int n, const Fn& f) { Curve t((size_t) n); for (int i = 0; i < n; i++) t[(size_t) i] = (float) f((double) i / n * TAU); return t; }
struct Pair { double a, b; };
static std::vector<Pair> coef(const float* t, int n, int top) {
  std::vector<Pair> o;
  for (int h = 0; h <= top; h++) {
    double a = 0, b = 0;
    for (int i = 0; i < n; i++) { const double q = (double) (h * i % n) / n * TAU; a += t[i] * std::cos(q); b += t[i] * std::sin(q); }
    o.push_back({a / n, b / n});
  }
  return o;
}
std::shared_ptr<const Form> makeKick(const float* t, int n) {
  const auto c = coef(t, n, HK);
  const Curve raw = tab(4096, [&](double x) {
    double v = 0;
    for (int h = 1; h <= HK; h++) { const double q = PI * h / (HK + 1), g = std::sin(q) / q; v += 2 * g * (c[(size_t) h].a * std::cos(h * x) + c[(size_t) h].b * std::sin(h * x)); }
    return v;
  });
  double m = 0;
  for (const float v : raw) m = std::max(m, (double) std::fabs(v));
  if (m < 1e-3) return nullptr;
  auto f = std::make_shared<Form>();
  for (int i = 0; i < N; i++) f->t[i] = (float) (raw[(size_t) i * 16] / m);
  double best = 0;
  for (double s = .2; s < 3.4; s += .05) {
    double e = 0;
    for (int h = 1; h <= 20; h++) {
      double a = 0, b = 0;
      for (int i = 0; i < N; i++) { const double q = i / 256. * TAU + s * f->t[i]; a += std::cos(h * q); b += std::sin(h * q); }
      e += (a * a + b * b) / 65536;
    }
    if (e > best * 1.02) { best = e; f->hold = s; }
  }
  f->id = ++ids;
  return f;
}
std::shared_ptr<const Mask> makeMask(const float* t, int n) {
  const auto c = coef(t, n, H);
  double s = 0, r = 0;
  for (int h = 1; h <= 40; h++) { const auto& q = c[(size_t) h]; s += 1. / h; r += (q.a * q.a + q.b * q.b) / h; }
  if (r < 1e-9) return nullptr;
  auto m = std::make_shared<Mask>();
  const double k = std::sqrt(s / r);
  for (int h = 1; h <= H; h++) { m->g[2 * h] = (float) (c[(size_t) h].a * k); m->g[2 * h + 1] = (float) (c[(size_t) h].b * k); }
  m->id = ++ids;
  return m;
}

static const std::map<std::string, std::shared_ptr<const Form>>& kicks() {
  static const auto K = [] {
    const std::pair<const char*, Fn> F[] = {
      {"saw", [](double x) { return (PI - x) / PI; }}, {"square", [](double x) { return x < PI ? 1. : -1.; }},
      {"pulse", [](double x) { const double d = x - PI; return -d * std::exp(-.5 * (d / .38) * (d / .38)); }}, {"two", [](double x) { return std::sin(x) + .75 * std::sin(3 * x); }}};
    std::map<std::string, std::shared_ptr<const Form>> m{{"sine", nullptr}};
    for (auto& f : F) m[f.first] = makeKick(tab(MT, f.second).data(), MT);
    return m;
  }();
  return K;
}
struct Formant { double f, b, g; };
static Curve voice(const std::vector<Formant>& F) { // resonances at fixed positions on the ring (correct near A3)
  std::vector<double> a;
  for (int h = 1; h <= 40; h++) { double e = 0; for (auto& f : F) { const double d = (h * 220 - f.f) / f.b; e += f.g / (1 + d * d); } a.push_back(e); }
  return tab(MT, [&](double x) { double v = 0; for (size_t i = 0; i < a.size(); i++) v += a[i] * std::cos((double) (i + 1) * x + .9 * std::sin((double) i * 1.7)); return v; });
}
static double near(double x, double c, double w) { const double d = std::fabs(std::fmod(x - c + PI * 3, TAU) - PI); return std::exp(-.5 * (d / w) * (d / w)); }
static const std::map<std::string, std::shared_ptr<const Mask>>& masks() {
  static const auto K = [] {
    std::map<std::string, std::shared_ptr<const Mask>> m{{"point", nullptr}};
    const std::pair<const char*, Curve> F[] = {
      {"heads", tab(MT, [](double x) { return near(x, 0, .03) + near(x, PI / 2, .03); })}, {"half", tab(MT, [](double x) { return std::cos(x) > 0 ? 1. : 0.; })},
      {"organ", tab(MT, [](double x) { return std::cos(x) + .7 * std::cos(2 * x) + .8 * std::cos(3 * x) + .55 * std::cos(4 * x) + .45 * std::cos(6 * x) + .4 * std::cos(8 * x); })},
      {"va", voice({{730, 90, 1}, {1090, 110, .7}, {2440, 160, .3}})}, {"vo", voice({{400, 70, 1}, {800, 90, .55}, {2600, 160, .08}})}, {"vi", voice({{280, 60, 1}, {2250, 130, .55}, {2900, 170, .4}})}};
    for (auto& f : F) m[f.first] = makeMask(f.second.data(), MT);
    return m;
  }();
  return K;
}
std::shared_ptr<const Form> kickOf(const std::string& n, bool* known) { const auto& k = kicks(); const auto i = k.find(n); if (known) *known = i != k.end(); return i == k.end() ? nullptr : i->second; }
std::shared_ptr<const Mask> maskOf(const std::string& n, bool* known) { const auto& k = masks(); const auto i = k.find(n); if (known) *known = i != k.end(); return i == k.end() ? nullptr : i->second; }

static const std::map<std::string, std::vector<double>>& bodies() {
  static const auto K = [] {
    std::map<std::string, std::vector<double>> m;
    const auto list = [&](const char* n, const std::function<double(int)>& f) { auto& v = m[n]; v.push_back(0); for (int h = 1; h <= H; h++) v.push_back(std::log(f(h) / h)); };
    std::vector<double> plate;
    const double q = 1.4 * 1.4;
    for (int a = 1; a < 40; a++) for (int b = 1; b < 40; b++) plate.push_back((a * a + b * b * q) / (1 + q)); // supported plate, sides 1.4 : 1
    std::sort(plate.begin(), plate.end());
    static const int DRUM[H] = {1000, 1593, 2136, 2295, 2653, 2917, 3155, 3500, 3598, 3647, 4059, 4132, 4230, 4601, 4610, 4832, 4903, 5084, 5131, 5412, 5540, 5553, 5651, 5977, 6019, 6153, 6163, 6209, 6483, 6529, 6669, 6746, 6849, 6944, 7071, 7169, 7325, 7402, 7468, 7515, 7605, 7665, 7859, 7893, 8071, 8131, 8157, 8157, 8314, 8450, 8645, 8652, 8660, 8768, 8781, 8820, 8999, 9130, 9168, 9220, 9239, 9391, 9464, 9541, 9612, 9671, 9679, 9808, 9988, 10077, 10092, 10092, 10121, 10127, 10186, 10369, 10569, 10569, 10575, 10608}; // zeros of the Bessel functions
    static const double BELL[] = {.5, 1, 1.2, 1.5, 2, 2.5, 2.67, 3, 4, 5.33, 6.7, 8.2}, BAR[] = {4.73004, 7.8532, 10.99561, 14.13717};
    list("string", [](int h) { return h * std::sqrt((1 + .002 * h * h) / 1.002); });
    list("bar", [](int h) { const double x = (h <= 4 ? BAR[h - 1] : (h + .5) * PI) / BAR[0]; return x * x; });
    list("plate", [&](int h) { return plate[(size_t) h - 1]; });
    list("drum", [](int h) { return DRUM[h - 1] / 1000.; });
    list("bell", [](int h) { return h <= 12 ? BELL[h - 1] : 8.2 * std::pow((h - 3) / 9., 1.4); });
    return m;
  }();
  return K;
}
bool bodyKnown(const std::string& k) { return bodies().count(k) > 0; }
void bodyOf(const std::string& k, double* out) { const auto i = bodies().find(k); for (int h = 0; h <= H; h++) out[h] = i == bodies().end() ? 0 : i->second[(size_t) h]; }
void ratiosOf(const double* body, double a, double* out) { out[0] = 0; for (int h = 1; h <= H; h++) out[h] = h * std::exp(a * body[h]); }
} // namespace pes

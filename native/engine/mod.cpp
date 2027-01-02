#include "mod.h"
#include <cstring>

namespace pes {
const char* const SRCID[NS] = {"lfo1", "lfo2", "lfo3", "env1", "env2", "mac1", "mac2", "mac3", "mac4", "vel", "key", "rnd", "pad", "press", "timb", "bend"};

static const int FXT[NFXT] = {FX_CUT, FX_RES, FX_DRIVE, FX_DMIX, FX_RATE, FX_DEPTH, FX_MFB, FX_MMIX, FX_TIME, FX_EFB, FX_EMIX, FX_DECAY, FX_RMIX};
static const struct Table {
  Target t[ND];
  Table() {
    for (int i = 0; i < NP; i++) t[i] = {PARAM[i], i == P_TEMP || i == P_NUM || i == P_GAP ? When::cloud : i == P_ECHO || i == P_ETIME || i == P_EK ? When::kick : When::run, i != P_VOL, -1, PARAM[i].name};
    t[T_FORCE] = {{"force", "Kick strength", .1, 10, Text::rateHz, true, 3.16, Conv::id}, When::kick, true, -1, "Kick strength"};
    t[T_PITCH] = {{"pitch", "Pitch", -24, 24, Text::signSt, false, 0, Conv::id}, When::run, true, -1, "Pitch"};
    t[T_LEVEL] = {{"level", "Note level", 0, 2, Text::pc, false, 1, Conv::id}, When::run, true, -1, "Note level"};
    t[T_BRIGHT] = {{"bright", "Brightness", -1, 1, Text::signPc, false, 0, Conv::bright}, When::run, true, -1, "Brightness"};
    t[T_WIDTH] = {{"width", "Stereo width", 0, .5, Text::widthPc, false, .15, Conv::id}, When::run, false, -1, "Stereo width"};
    static const char* const R[3][2] = {{"lfo1.rate", "LFO 1 rate"}, {"lfo2.rate", "LFO 2 rate"}, {"lfo3.rate", "LFO 3 rate"}};
    for (int i = 0; i < 3; i++) t[T_RATE1 + i] = {{R[i][0], R[i][1], .02, 40, Text::rateHz, true, 1, Conv::id}, When::run, true, -1, R[i][1]};
    for (int i = 0; i < NFXT; i++) {
      const Param& p = FXPARAM[FXT[i]];
      std::string n;
      for (auto& u : FXUNIT) if (FXT[i] >= u.first && FXT[i] < u.first + u.count) { n = std::string(u.name) + " " + p.name; for (size_t k = std::strlen(u.name) + 1; k < n.size(); k++) if (n[k] >= 'A' && n[k] <= 'Z') n[k] += 32; }
      t[T_FX + i] = {p, When::run, false, FXT[i], n};
    }
  }
} TAB;
const Target& target(int i) { return TAB.t[i]; }
int targetOf(const std::string& id) { for (int i = 0; i < ND; i++) if (id == TAB.t[i].p.id) return i; return -1; }
int sourceOf(const std::string& id) { for (int i = 0; i < NS; i++) if (id == SRCID[i]) return i; return -1; }
int targetOfFx(int fx) { for (int i = 0; i < NFXT; i++) if (FXT[i] == fx) return T_FX + i; return -1; }

static double cap(double x) { return x < -1 ? -1 : x > 1 ? 1 : x; }
double Mods::random(double a, double b) {
  uint32_t x = (uint32_t) (int64_t) a * 374761393u + (uint32_t) (int64_t) b * 668265263u + 1274126177u;
  x = (x ^ x >> 13) * 1274126177u;
  x ^= x >> 16;
  return x / 2147483648. - 1;
}
Mods::Mods() { double ui[ND]; for (int i = 0; i < ND; i++) ui[i] = target(i).p.def; set(ModData(), ui, 60); }

double Mods::lfo(const NoteMod& r, int i) const {
  const LfoData& c = data_.lfo[i];
  const bool one = c.mode == Mode::one, fr = c.mode == Mode::free;
  const double q = (fr ? r.g[i] : one ? std::fmin(r.ph[i], 1 - 1e-9) : r.ph[i]) + c.phase, k = std::floor(q), p = q - k, b = fr ? i : i + 4 * r.rn + 4;
  double x = 0;
  switch (c.shape) {
    case Shape::tri: x = p < .25 ? 4 * p : p < .75 ? 2 - 4 * p : 4 * p - 4; break;
    case Shape::up: x = 2 * p - 1; break;
    case Shape::down: x = 1 - 2 * p; break;
    case Shape::square: x = p < .5 ? 1 : -1; break;
    case Shape::hold: x = random(k, b); break;
    case Shape::smooth: { const double a = random(k, b); x = a + (random(k + 1, b) - a) * (.5 - .5 * std::cos(PI * p)); break; }
    case Shape::sine: x = std::sin(TAU * p); break;
  }
  if (!c.bi) x = (x + 1) / 2;
  return c.fade > .0011 ? x * std::fmin(1, r.age / c.fade) : x;
}
static double bow(double x, double e) { return x >= 1 ? 1 : 1 - std::pow(1 - x, e); }
// envelope. A kick with a key (pad, MIDI) stays on the sustain level until the release; a step has no key and releases after the decay
double Mods::env(const NoteMod& r, int i) const {
  if (r.idle) return 0;
  const EnvData& c = data_.env[i];
  const double e = e_[i];
  if (r.rel >= 0) return r.rl[i] * (1 - bow((r.age - r.rel) / c.r, e));
  double t = r.age - c.delay;
  if (c.delay > .0011 && t < 0) return r.st[i];
  if (c.delay <= .0011) t = r.age;
  if (t < c.a) return r.st[i] + (1 - r.st[i]) * bow(t / c.a, e);
  t -= c.a;
  if (t < c.h) return 1;
  t -= c.h;
  if (t < c.d) return 1 - (1 - c.s) * bow(t / c.d, e);
  t -= c.d;
  return r.gate ? c.s : c.s * (1 - bow(t / c.r, e));
}
double Mods::source(const NoteMod& r, int i) const {
  switch (i) {
    case S_LFO1: case S_LFO2: case S_LFO3: return lfo(r, i);
    case S_ENV1: case S_ENV2: return env(r, i - S_ENV1);
    case S_MAC1: case S_MAC2: case S_MAC3: case S_MAC4: return mac[i - S_MAC1];
    case S_VEL: return r.vel;
    case S_KEY: return r.key;
    case S_RND: return r.rnd;
    case S_PAD: return r.pad;
    case S_PRESS: return r.press;
    case S_TIMB: return r.timb;
    case S_BEND: return r.bend;
  }
  return 0;
}
void Mods::rates() {
  for (int i = 0; i < 3; i++) {
    const LfoData& c = data_.lfo[i];
    bt_[i] = c.sync ? c.div : 0;
    rt_[i] = c.sync ? bpm / 60 / bt_[i] : clampTo(ui_[T_RATE1 + i], .02, 40.);
  }
}
void Mods::setBase(const double* ui) {
  for (int i = 0; i < ND; i++) ui_[i] = ui[i];
  rates();
  bool any = n_ > 0;
  for (int i = 0; i < ND; i++) {
    bu[i] = clampTo(u0(target(i).p, i >= T_RATE1 && i < T_FX ? rt_[i - T_RATE1] : ui_[i]), 0., 1.);
    // in the web version, these five have no control of their own. Here the host can move them: then they have an effect also without a connection
    use[i] = conUse_[i] || (i >= T_FORCE && i <= T_WIDTH && std::fabs(ui_[i] - target(i).p.def) > 1e-6);
    any = any || use[i];
  }
  on = any;
}
void Mods::set(const ModData& m, const double* ui, double tempo) {
  data_ = m;
  bpm = tempo;
  for (int i = 0; i < 2; i++) e_[i] = std::pow(4, m.env[i].curve);
  for (int i = 0; i < 4; i++) mac[i] = m.mac[i];
  for (int i = 0; i < NS; i++) bi_[i] = i < 3 ? m.lfo[i].bi : i == S_KEY || i == S_RND || i == S_TIMB || i == S_BEND;
  // first the connections that change the depth of others. In a loop, one of them uses the sum of the last block
  const auto at = [&](const Con& c) { if (c.dst >= 0) return c.dst; for (int k = m.n - 1; k >= 0; k--) if (m.con[k].id == c.dstCon) return ND + k; return -1; };
  const auto ok = [&](const Con& c) { return c.on && c.src >= 0 && at(c) >= 0; };
  int mark[MAXC]{}, ord[MAXC], no = 0, sk[MAXC], sj[MAXC], sp;
  bool late[MAXC]{};
  for (int first = 0; first < m.n; first++) {
    if (!ok(m.con[first]) || mark[first]) continue;
    sp = 0; sk[0] = first; sj[0] = 0; mark[first] = 1;
    while (sp >= 0) {
      const int k = sk[sp], j = sj[sp];
      if (j == m.n) { mark[k] = 2; ord[no++] = k; sp--; continue; }
      sj[sp]++;
      if (!ok(m.con[j]) || m.con[j].dst >= 0 || m.con[j].dstCon != m.con[k].id) continue;
      if (!mark[j]) { mark[j] = 1; sp++; sk[sp] = j; sj[sp] = 0; }
      else if (mark[j] == 1) late[k] = true;
    }
  }
  std::memset(conUse_, 0, sizeof conUse_);
  std::memset(need_, 0, sizeof need_);
  n_ = 0;
  for (int q = 0; q < no; q++) {
    const int k = ord[q];
    const Con& c = m.con[k];
    Row& r = c_[n_++];
    r = {c.src, at(c), c.via, k, late[k], c.amt, c.curve != 0 ? std::pow(4, c.curve) : 1};
    conUse_[r.d] = true;
    need_[r.s] = true;
    if (r.v >= 0) need_[r.v] = true;
  }
  for (int k = 0; k < MAXC; k++) use[ND + k] = conUse_[ND + k];
  fm = conUse_[T_RATE1] || conUse_[T_RATE2] || conUse_[T_RATE3];
  cloud = conUse_[P_TEMP] || conUse_[P_NUM] || conUse_[P_GAP];
  fx = false;
  for (int i = T_FX; i < ND; i++) fx = fx || conUse_[i];
  setBase(ui);
}
void Mods::align(double beats) { for (int i = 0; i < 3; i++) if (bt_[i] > 0 && data_.lfo[i].mode == Mode::free && !use[T_RATE1 + i]) g[i] = beats / bt_[i]; }
void Mods::calc(NoteMod& r) const {
  for (int i = 0; i < NS; i++) if (need_[i]) r.s[i] = source(r, i);
  for (int k = 0; k < MAXC; k++) r.o[k] = r.d[ND + k];
  std::memset(r.d, 0, sizeof r.d);
  for (int j = 0; j < n_; j++) {
    const Row& c = c_[j];
    double x = r.s[c.s], a = c.a;
    if (c.e != 1) x = x < 0 ? -std::pow(-x, c.e) : std::pow(x, c.e);
    if (use[ND + c.k]) a = cap(a + 2 * (c.lag ? r.o[c.k] : r.d[ND + c.k]));
    if (c.v >= 0) a *= bi_[c.v] ? (r.s[c.v] + 1) / 2 : r.s[c.v];
    r.d[c.d] += x * a;
  }
}
void Mods::ease(NoteMod& r, double dt) const { const double c = 1 - std::exp(-dt / .004); for (int i = 0; i < ND; i++) if (use[i]) r.y[i] += (r.d[i] - r.y[i]) * c; }
void Mods::prop(NoteMod& r, const NoteProp& p) const {
  r.rn = p.rn;
  r.vel = p.v >= 0 ? p.v : clampTo(std::log(p.a / .1) / std::log(100.), 0., 1.);
  r.key = cap((69 + 12 * std::log2(p.f / 440) - 60) / 48);
  r.rnd = random(p.rn, 77);
  r.pad = (p.k - 1) / 7.;
  r.press = p.press; r.timb = p.timb; r.bend = p.bend;
}
void Mods::start(NoteMod& r, int gate) const {
  for (int i = 0; i < 2; i++) r.st[i] = env(r, i);
  r.idle = false; r.age = 0; r.rel = -1; r.gate = gate;
  r.ph[0] = r.ph[1] = r.ph[2] = 0;
  if (on) { calc(r); for (int i = 0; i < ND; i++) if (target(i).jump) r.y[i] = r.d[i]; }
}
void Mods::release(NoteMod& r) const { if (r.rel < 0 && !r.idle) { for (int i = 0; i < 2; i++) r.rl[i] = env(r, i); r.rel = r.age; } }
void Mods::reset(NoteMod& r) const {
  std::memset(r.k, 0, sizeof r.k); std::memset(r.y, 0, sizeof r.y); std::memset(r.d, 0, sizeof r.d);
  r.idle = true; r.age = 0; r.rel = -1; r.gate = 0; r.ph[0] = r.ph[1] = r.ph[2] = 0;
}
void Mods::show(const NoteMod& r, Shown& o) const {
  o.has = true;
  for (int i = 0; i < ND; i++) o.u[i] = !use[i] ? -1.f : (float) (target(i).when == When::run ? u(r, i) : clampTo(bu[i] + r.k[i], 0., 1.));
  for (int i = 0; i < NS; i++) o.s[i] = (float) source(r, i);
  for (int i = 0; i < 3; i++) { const LfoData& c = data_.lfo[i]; const double p = (c.mode == Mode::free ? r.g[i] : c.mode == Mode::one ? std::fmin(r.ph[i], 1 - 1e-9) : r.ph[i]) + c.phase; o.ph[i] = (float) (p - (p > 1e4 ? std::floor(p / 1e4) * 1e4 : 0)); }
  o.rn = r.rn; o.age = r.idle ? -1 : r.age; o.rel = r.rel; o.gate = r.gate;
}
} // namespace pes

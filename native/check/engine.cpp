// Tests of the engine alone: kernel, player, presets. The comparison with the JavaScript engine is in compare.mjs.
#include "check.h"
#include "../engine/patch.h"
#include "../engine/player.h"
#include <chrono>
#include <cmath>
#include <cstring>
#include <random>
using namespace pes;

static std::vector<float> chord(Kernel& K, double sr, bool offline, int lead, bool pace = false, bool effects = true) {
  Fx fx(sr);
  Player P(sr, K, effects ? &fx : nullptr, nullptr, lead);
  P.offline(offline);
  if (effects) { FxData d; for (bool& x : d.on) x = true; fx.set(d, 100); }
  ModData m;
  m.n = 3;
  m.con[0].id = 1; m.con[0].src = S_LFO1; m.con[0].dst = P_FLOW; m.con[0].amt = .2;
  m.con[1].id = 2; m.con[1].src = S_RND; m.con[1].dst = P_TEMP; m.con[1].amt = .3;
  m.con[2].id = 3; m.con[2].src = S_LFO2; m.con[2].dst = T_PITCH; m.con[2].amt = .02;
  double ui[ND];
  for (int i = 0; i < ND; i++) ui[i] = target(i).p.def;
  P.mods().set(m, ui, 100);
  Values v;
  v.pick = .02; v.echo = .5; v.etime = .2;
  P.set(v);
  std::vector<float> o;
  float L[128], R[128];
  const auto t0 = std::chrono::steady_clock::now();
  const int blocks = (int) (sr * .9 / 128);
  for (int b = 0; b < blocks; b++) {
    if (b % 70 == 3) for (int i = 0; i < 6; i++) { Hit h; h.ring = (b / 70 * 6 + i) % 12; h.f = 110 * std::pow(2, i / 5.); h.a = 1.5 + i * .4; h.v = .5; h.fresh = h.hold = h.skip = true; P.hit(h, lead ? P.now() + lead : -1, lead ? 1 : 0); }
    if (b % 70 == 50) for (int i = 0; i < 12; i++) P.release(i);
    P.render(L, R, 128);
    for (int i = 0; i < 128; i++) { o.push_back(L[i]); o.push_back(R[i]); }
    if (pace) std::this_thread::sleep_until(t0 + std::chrono::duration<double>((b + 1) * 128 / sr));
  }
  EXPECT(P.lost == 0);
  return o;
}
static bool finite(const std::vector<float>& x) { for (const float v : x) if (!std::isfinite(v)) return false; return true; }
static float top(const std::vector<float>& x) { float m = 0; for (const float v : x) m = std::fmax(m, std::fabs(v)); return m; }

TEST("kernel: SSE2 and AVX2 give the same bits") {
  Zeroed<float> in((size_t) W * ROWS * 2), a((size_t) W * ROWS * 2), b((size_t) W * ROWS * 2), ta((size_t) H * 4 * ROWS), tb((size_t) H * 4 * ROWS);
  Kernel K(false);
  const auto run = [&](const JobSpec& s, const float* i, float* o, float* t) { Job* j = K.fresh(); j->s = s; j->in = i; j->out = o; j->tab = t; j->dep = nullptr; K.submit(j); EXPECT(K.need(j, J + 1, true) == J + 1); };
  JobSpec s;
  s.A = 20; s.sig = 3.4; s.nu = 3; s.u[0] = -9; s.u[2] = 9; s.k = 1;
  run(s, nullptr, in.data(), nullptr);
  for (const double dif : {0., .2}) for (const int q : {170, -300}) {
    s.keep = 1; s.q = q; s.dif = dif; s.k = 3; s.A = 7;
    Kernel::useAvx2(false); run(s, in.data(), a.data(), ta.data());
    Kernel::useAvx2(true); run(s, in.data(), b.data(), tb.data());
    EXPECT(!std::memcmp(a.data(), b.data(), a.size() * 4));
    EXPECT(!std::memcmp(ta.data(), tb.data(), ta.size() * 4));
  }
}
TEST("player: with and without the worker thread, each run is the same to the bit") {
  Kernel none(false), worker;
  const auto a = chord(none, 48000, true, 192), b = chord(worker, 48000, true, 192), c = chord(worker, 48000, true, 192);
  EXPECT(a == b && b == c);
  EXPECT(top(a) > .1);
}
TEST("player: in real time the sound is the same as offline") {
  Kernel K;
  const auto a = chord(K, 48000, true, 192), b = chord(K, 48000, false, 192, true);
  if (K.late == 0) EXPECT(a == b); else std::printf("    the computer was busy: %d parts were late\n", (int) K.late.load());
}
TEST("player: all sample rates, no value that is not finite, no value above the limit") {
  Kernel K;
  for (const double sr : {44100., 48000., 88200., 96000., 176400., 192000.}) for (const int lead : {0, 192}) {
    const auto x = chord(K, sr, true, lead);
    EXPECT_MSG(finite(x) && top(x) <= .9001f && top(x) > .1, std::to_string(sr) + " " + std::to_string(top(x)));
  }
}
TEST("player: random settings in each block stay finite") {
  Kernel K;
  std::mt19937 g(7);
  const auto r = [&] { return std::uniform_real_distribution<double>(0, 1)(g); };
  Fx fx(48000);
  Player P(48000, K, &fx, nullptr, 96);
  P.offline(true);
  const auto form = kickOf("saw");
  const auto mask = maskOf("va");
  Part part;
  double body[H + 1];
  bodyOf("drum", body);
  std::vector<float> o;
  float L[128], R[128];
  for (int b = 0; b < 1500; b++) {
    if (b % 5 == 0) {
      double ui[ND];
      for (int i = 0; i < ND; i++) { const double u = r(); ui[i] = v0(target(i).p, u < .1 ? 0 : u > .9 ? 1 : u); }
      Values v;
      const auto c = [&](int i) { return convert(PARAM[i].conv, ui[i]); };
      v.temp = c(P_TEMP); v.num = jsRound(c(P_NUM)); v.gap = c(P_GAP); v.forget = b % 50 ? v.forget : c(P_FORGET); v.flow = c(P_FLOW); v.halt = c(P_HALT); v.echo = c(P_ECHO); v.etime = c(P_ETIME); v.ek = jsRound(c(P_EK)); v.pick = c(P_PICK); v.vol = c(P_VOL);
      if (r() < .5) v.form = form.get();
      if (r() < .5) v.mask = mask.get();
      if (r() < .5) { ratiosOf(body, ui[P_STR], part.r); part.id++; v.part = &part; }
      v.body = body;
      P.set(v);
      ModData m;
      for (m.n = 0; m.n < 8; m.n++) { Con& x = m.con[m.n]; x.id = m.n + 1; x.src = (int) (r() * (int) NS * .999); x.dst = (int) (r() * (int) ND * .999); x.amt = 2 * r() - 1; x.curve = 2 * r() - 1; if (r() < .2) { x.dst = -1; x.dstCon = 1 + (int) (r() * 8); } }
      P.mods().set(m, ui, 40 + 140 * r());
      FxData d;
      for (bool& x : d.on) x = r() < .6;
      for (int& x : d.type) x = (int) (r() * 2);
      for (int i = 0; i < NFX; i++) d.v[i] = v0(FXPARAM[i], r());
      fx.set(d, 100);
    }
    if (r() < .1) { Hit h; h.ring = (int) (r() * 13); h.f = 20 * std::pow(2, r() * 9); h.a = .1 * std::pow(100, r()); h.k = 1 + (int) (r() * 8); h.fresh = r() < .7; h.hold = r() < .5; h.skip = r() < .5; h.live = r() < .3; h.bend = 96 * r() - 48; h.press = r(); P.hit(h, P.now() + 96, 1); }
    if (r() < .1) P.release((int) (r() * 13));
    if (r() < .01) P.panic();
    P.render(L, R, 128);
    o.insert(o.end(), L, L + 128); o.insert(o.end(), R, R + 128);
  }
  EXPECT(finite(o)); EXPECT(top(o) <= .9001f); EXPECT(top(o) > .1);
}
TEST("presets: wrong data becomes a correct preset, correct data stays") {
  const Json e = emptyPreset();
  EXPECT(e["set"]["temp"].num() == .55); EXPECT(!e["set"].has("vol")); EXPECT(e["steps"].size() == 16); EXPECT(cleanPreset(e) == e);
  const Json x = cleanPreset(Json::parse(R"({"name":"  A   b ","set":{"temp":99,"flow":"x"},"kind":"wood","form":"toString","mask":{"t":[1,2]},"bpm":1e9,"steps":[{"k":9,"a":0},5],"mod":{"lfo":[{"rate":-1}],"con":[{"id":1,"src":"lfo1","dst":"c2"},{"id":3,"src":"vel","dst":"pick","amt":5},{"id":3,"src":"vel","dst":"vol"}]},"fx":{"fOn":true,"fType":"xx","eDiv":"1/4T"}})"));
  EXPECT(x["name"].str() == "A b"); EXPECT(x["set"]["temp"].num() == 4); EXPECT(x["set"]["flow"].num() == 1); EXPECT(x["kind"].str() == "bell"); EXPECT(x["form"].str() == "sine"); EXPECT(x["mask"].str() == "point"); EXPECT(x["bpm"].num() == 180);
  EXPECT(x["steps"][0]["k"].num() == 8 && x["steps"][0]["a"].num() == .1 && x["steps"][1].isNull());
  EXPECT(x["mod"]["con"].size() == 1 && x["mod"]["con"][0]["amt"].num() == 1); EXPECT(x["mod"]["lfo"][0]["rate"].num() == .02); EXPECT(x["fx"]["fOn"].num() == 1 && x["fx"]["fType"].str() == "lp" && x["fx"]["eDiv"].str() == "1/4T");
  EXPECT(cleanPreset(Json::parse("[1]")).isNull()); EXPECT(cleanPreset(Json::parse("{\"set\":")).isNull());
}
int main(int argc, char** argv) { return check::run(argc, argv); }

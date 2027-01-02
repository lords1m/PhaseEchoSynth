// pes-render: the engine as a command line program.
//   pes-render scene <scene.json> <out.wav> [--block n] [--worker]   plays the messages of a scene (check/compare.mjs writes them)
//   pes-render shapes                                                tables of the shapes, partials and texts as JSON, for the comparison
//   pes-render bench                                                 time of the kernel and of the player
//   pes-render lead                                                  twelve notes in real time with some values of the latency
#include "../engine/patch.h"
#include "../engine/synth.h"
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iostream>
#include <map>
#include <sstream>
using namespace pes;

static std::string slurp(const char* p) { std::ifstream f(p, std::ios::binary); std::stringstream s; s << f.rdbuf(); return s.str(); }
static void wav(const char* path, const std::vector<float>& x, int sr) { // 32 bit float, stereo
  std::ofstream f(path, std::ios::binary);
  const uint32_t n = (uint32_t) (x.size() * 4);
  const auto u32 = [&](uint32_t v) { f.write((const char*) &v, 4); };
  const auto u16 = [&](uint16_t v) { f.write((const char*) &v, 2); };
  f.write("RIFF", 4); u32(36 + n); f.write("WAVEfmt ", 8); u32(16); u16(3); u16(2); u32((uint32_t) sr); u32((uint32_t) sr * 8); u16(8); u16(32); f.write("data", 4); u32(n);
  f.write((const char*) x.data(), n);
}
struct Scene {
  double sr;
  Kernel K;
  Fx fx;
  Player P;
  Values v;
  Part part;
  double body[H + 1]{};
  std::vector<std::unique_ptr<Form>> forms;
  std::vector<std::unique_ptr<Mask>> masks;
  std::vector<std::vector<double>> xs;
  std::vector<SongEvent> song;
  std::vector<float> out;
  Scene(double r, bool worker, bool useFx) : sr(r), K(worker), fx(r), P(r, K, useFx ? &fx : nullptr) { P.offline(true); }
  static void read(const Json& o, const char* k, double& d) { if (o.has(k)) d = o[k].num(); }
  void set(const Json& s) {
    const std::pair<const char*, double*> F[] = {{"temp", &v.temp}, {"lor", &v.lor}, {"forget", &v.forget}, {"flow", &v.flow}, {"halt", &v.halt}, {"breath", &v.breath}, {"pick", &v.pick}, {"width", &v.width}, {"vol", &v.vol}, {"lift", &v.lift}, {"num", &v.num}, {"gap", &v.gap}, {"echo", &v.echo}, {"etime", &v.etime}, {"ek", &v.ek}};
    for (auto& f : F) read(s, f.first, *f.second);
    if (s.has("form")) {
      v.form = nullptr;
      if (s["form"].isObject()) { auto f = std::make_unique<Form>(); f->id = (int) s["form"]["id"].num(); f->hold = s["form"]["hold"].num(); for (size_t i = 0; i < N; i++) f->t[i] = (float) s["form"]["t"][i].num(); v.form = f.get(); forms.push_back(std::move(f)); }
    }
    if (s.has("mask")) {
      v.mask = nullptr;
      if (s["mask"].isObject()) { auto m = std::make_unique<Mask>(); m->id = (int) s["mask"]["id"].num(); for (size_t i = 0; i < 2 * (H + 1); i++) m->g[i] = (float) s["mask"]["g"][i].num(); v.mask = m.get(); masks.push_back(std::move(m)); }
    }
    if (s.has("part")) { v.part = nullptr; if (s["part"].isObject()) { part.id = (int) s["part"]["id"].num(); for (size_t h = 0; h <= H; h++) part.r[h] = s["part"]["r"][h].num(); v.part = &part; } }
    if (s.has("body")) { v.body = nullptr; if (s["body"].isArray()) { for (size_t h = 0; h <= H; h++) body[h] = s["body"][h].num(); v.body = body; } }
    P.set(v);
    const double bpm = s["bpm"].num(60);
    if (s["mod"].isObject()) {
      double ui[ND];
      for (int i = 0; i < ND; i++) { ui[i] = target(i).p.def; read(s["ui"], target(i).p.id, ui[i]); }
      for (size_t i = 0; i < 3; i++) ui[T_RATE1 + i] = s["mod"]["lfo"][i]["rate"].num(1);
      P.mods().set(modOf(cleanMod(s["mod"])), ui, bpm);
    }
    if (s["fx"].isObject()) { FxData d = fxOf(s["ui"]); d.sync = false; fx.set(d, bpm); }
  }
  void message(const Json& m) {
    if (m["set"].isObject()) set(m["set"]);
    if (m["hit"].isObject()) {
      const Json& h = m["hit"];
      Hit q;
      q.ring = (int) h["ring"].num(); q.f = h["f"].num(); q.a = h["a"].num(1); q.k = (int) h["k"].num(1); q.v = h["v"].num(-1); q.fresh = h["fresh"].truthy(); q.hold = h["hold"].truthy(); q.skip = h["skip"].truthy();
      P.hit(q);
    }
    if (m.has("off")) P.release((int) m["off"].num());
    if (m["tune"].isObject()) P.tune((int) m["tune"]["ring"].num(), m["tune"]["f"].num());
    if (m.has("stale")) P.stale();
    if (m.has("panic")) P.panic();
    if (m.has("seq")) {
      const Json& q = m["seq"];
      Step st[16];
      for (size_t i = 0; i < 16; i++) { st[i].k = (int) q["steps"][i]["k"].num(); st[i].a = q["steps"][i]["a"].num(1); }
      P.setSteps(q.isObject() ? st : nullptr, q["f"].num(110), q["len"].num(.125));
    }
    if (m.has("song")) {
      const Json& q = m["song"];
      if (!q.isObject()) { P.setSong(nullptr, 0, 1, 4); return; }
      xs.clear(); song.clear();
      xs.reserve(q["ev"].size());
      for (const Json& e : q["ev"].items()) {
        xs.emplace_back();
        for (const Json& x : e["x"].items()) xs.back().push_back(x.num());
        song.push_back({e["t"].num(), e["d"].num(), e["f"].num(), e["a"].num(), e["v"].num(-1), (int) e["ring"].num(), (int) xs.back().size(), xs.back().empty() ? nullptr : xs.back().data()});
      }
      P.setSong(song.data(), (int) song.size(), q["sp"].num(), q["len"].num());
    }
  }
  void run(int blocks, int n) {
    std::vector<float> L((size_t) n), R((size_t) n);
    for (int i = 0; i < blocks; i++) { P.render(L.data(), R.data(), n); for (size_t k = 0; k < (size_t) n; k++) { out.push_back(L[k]); out.push_back(R[k]); } }
  }
};
static int scene(int argc, char** argv) {
  bool worker = false, ok = false;
  for (int i = 4; i < argc; i++) if (!std::strcmp(argv[i], "--worker")) worker = true;
  const Json s = Json::parse(slurp(argv[2]), &ok);
  if (!ok) { std::cerr << "not a scene: " << argv[2] << "\n"; return 1; }
  auto q = std::make_unique<Scene>(s["sr"].num(48000), worker, s["fx"].truthy());
  for (const Json& m : s["msgs"].items()) if (m.has("run")) q->run((int) m["run"].num(), (int) m["n"].num(128)); else q->message(m["msg"]);
  for (const float x : q->out) if (!std::isfinite(x)) { std::cerr << "a value is not finite\n"; return 1; }
  wav(argv[3], q->out, (int) q->sr);
  return 0;
}
static int shapes() {
  Json o = Json::object(), K = Json::object(), M = Json::object(), R = Json::object(), T = Json::object();
  for (const char* n : {"saw", "square", "pulse", "two"}) { const auto f = kickOf(n); Json x = Json::object(), t = Json::array(); for (const float v : f->t) t.push((double) v); x.set("t", t); x.set("hold", f->hold); K.set(n, x); }
  for (const char* n : {"heads", "half", "organ", "va", "vo", "vi"}) { const auto m = maskOf(n); Json g = Json::array(); for (const float v : m->g) g.push((double) v); M.set(n, g); }
  for (const char* n : {"string", "bar", "plate", "drum", "bell"}) { double b[H + 1], r[H + 1]; bodyOf(n, b); ratiosOf(b, .6, r); Json x = Json::array(); for (const double v : r) x.push(v); R.set(n, x); }
  const auto texts = [&](const Param& p, const std::string& id) { Json a = Json::array(); for (int i = 0; i <= 200; i++) a.push(textOf(p, v0(p, i / 200.))); T.set(id, a); };
  for (int i = 0; i < ND; i++) texts(target(i).p, target(i).name);
  for (auto& u : FXUNIT) for (int i = u.first; i < u.first + u.count; i++) texts(FXPARAM[i], FXPARAM[i].id);
  o.set("kicks", K); o.set("masks", M); o.set("ratios", R); o.set("texts", T);
  Json t = Json::array();
  for (int i = 0; i < ND; i++) { const Target& x = target(i); Json q = Json::array(); q.push(x.p.id); q.push(x.name); q.push(x.p.lo); q.push(x.p.hi); q.push(x.p.log ? 1 : 0); q.push(x.p.def); t.push(q); }
  o.set("targets", t);
  std::cout << o.write();
  return 0;
}
using Clock = std::chrono::steady_clock;
static double ms(Clock::time_point a) { return std::chrono::duration<double, std::milli>(Clock::now() - a).count(); }
static int bench() {
  std::printf("kernel: %s\n", Kernel::instructions());
  Kernel K(false);
  Zeroed<float> a((size_t) W * ROWS * 2), b((size_t) W * ROWS * 2), t((size_t) H * 4 * ROWS);
  const auto run = [&](const char* n, double keep, double dif, bool state, int rows) {
    std::vector<double> T;
    for (int i = 0; i < 60; i++) {
      Job* j = K.fresh();
      j->s = JobSpec(); j->s.A = 20 + i; j->s.keep = keep; j->s.dif = dif; j->s.sig = 3.4; j->s.q = keep > 0 ? 50 : 0;
      j->in = a.data(); j->out = state ? b.data() : nullptr; j->tab = t.data(); j->dep = nullptr;
      K.submit(j);
      const auto t0 = Clock::now();
      K.need(j, rows, true);
      T.push_back(ms(t0));
      K.need(j, J + 1, true);
    }
    std::sort(T.begin(), T.end());
    std::printf("  %-44s median %.3f ms, longest %.3f ms\n", n, T[30], T[59]);
  };
  run("new cloud, table only, all rows", 0, 0, false, J + 1);
  run("new cloud, table only, first 128 rows", 0, 0, false, 128);
  run("new cloud with state, all rows", 0, 0, true, J + 1);
  run("kick on a state, all rows", 1, 0, true, J + 1);
  run("kick on a state with diffusion, all rows", 1, .3, true, J + 1);
  // twelve notes that sound, blocks of 128 samples at 48 kHz
  for (const int mode : {0, 1, 2}) {
    Kernel K2;
    auto F = std::make_unique<Fx>(48000);
    auto P = std::make_unique<Player>(48000, K2, F.get(), nullptr, 240);
    FxData d;
    if (mode == 2) for (bool& x : d.on) x = true;
    F->set(d, 90);
    Values v;
    v.temp = .12; v.pick = .0105;
    Part part;
    double body[H + 1];
    bodyOf("bell", body); ratiosOf(body, 1, part.r); part.id = 1;
    if (mode == 1) v.part = &part;
    P->set(v);
    for (int i = 0; i < 12; i++) { Hit h; h.ring = i; h.f = 55 * std::pow(2, i / 4.); h.a = 3; h.fresh = h.hold = h.skip = true; P->hit(h, 240, 1); }
    std::vector<double> T;
    float L[128], R[128];
    P->offline(true);
    for (int i = 0; i < 100; i++) P->render(L, R, 128);
    for (int i = 0; i < 3000; i++) { const auto t0 = Clock::now(); P->render(L, R, 128); T.push_back(ms(t0)); }
    double s = 0;
    for (const double x : T) s += x;
    std::sort(T.begin(), T.end());
    std::printf("player, 12 notes%-24s mean %.3f ms = %.1f %% of a block, p99 %.3f ms\n", mode == 1 ? ", bell partials" : mode == 2 ? ", all effects" : "", s / 3000, s / 3000 / (128 / 48.) * 100, T[2970]);
  }
  return 0;
}
// chords of twelve notes in real time with nine new tables, because each strength has its own: how many samples must a kick be ordered before?
static int lead() {
  std::printf("%s. Times in ms, parts of the kernel: by the worker / by the audio thread / by both / missing\n", Kernel::instructions());
  for (const int block : {64, 128, 512}) for (const int lead : {16, 64, 128, 240, 480}) {
    Synth s(48000, true, lead);
    Patch p;
    s.patch(&p);
    double par[NPAR];
    for (int i = 0; i < NPAR; i++) par[i] = parInfo(i).def;
    std::vector<float> L((size_t) block), R((size_t) block);
    std::vector<double> T;
    const auto t0 = Clock::now();
    const int n = (int) (48000 * 1.6 / block);
    int chord = 0;
    for (int b = 0; b < n; b++) {
      std::vector<MidiEvent> m;
      if ((double) b * block / 48000 >= chord * .1) {
        for (int i = 0; i < 12; i++) m.push_back({0, {0x80, (uint8_t) (40 + 4 * i), 0}});
        for (int i = 0; i < 12; i++) m.push_back({0, {0x90, (uint8_t) (40 + 4 * i), (uint8_t) (5 + 11 * i)}});
        chord++;
      }
      if (!m.empty()) par[P_TEMP] = .2 + .01 * chord; // no table from the chord before
      const auto a = Clock::now();
      s.process(L.data(), R.data(), block, m.data(), (int) m.size(), {}, par);
      T.push_back(ms(a));
      std::this_thread::sleep_until(t0 + std::chrono::duration<double>((b + 1.) * block / 48000));
    }
    std::sort(T.begin(), T.end());
    double sum = 0;
    for (const double x : T) sum += x;
    const auto& K = s.kernel();
    std::printf("  block %3d (%.2f ms), lead %3d, latency %.2f ms: mean %.3f, 99 %% %.3f, longest %.3f; %d / %d / %d / %d\n", block, block / 48., lead, s.latency() / 48., sum / (double) T.size(), T[T.size() * 99 / 100], T.back(), (int) K.worked, (int) K.helped, (int) K.twice, (int) K.late);
  }
  return 0;
}
int main(int argc, char** argv) {
  const std::string m = argc > 1 ? argv[1] : "";
  if (m == "scene" && argc > 3) return scene(argc, argv);
  if (m == "shapes") return shapes();
  if (m == "bench") return bench();
  if (m == "lead") return lead();
  std::cerr << "pes-render scene <scene.json> <out.wav> [--worker] | shapes | bench | lead\n";
  return 2;
}

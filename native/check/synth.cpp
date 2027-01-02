// Tests of the instrument without JUCE: blocks, MIDI, transport, parameters.
#include "check.h"
#include "../engine/synth.h"
#include <array>
#include <chrono>
#include <cmath>
#include <functional>
#include <map>
#include <random>
using namespace pes;

struct Par { double v[NPAR]; Par() { for (int i = 0; i < NPAR; i++) v[i] = parInfo(i).def; } };
struct Note { int64_t at; uint8_t a, b, c; };
static std::unique_ptr<Patch> patch(const std::string& json = "{\"set\":{}}", std::shared_ptr<const Song> song = nullptr) { return patchOf(cleanPreset(Json::parse(json)), std::move(song)); }
static const char* const RICH = R"({"set":{},"form":"saw","mask":"va","kind":"drum","fx":{"fOn":1,"eOn":1,"eSync":1,"rOn":1,"mOn":1},"mod":{"lfo":[{"rate":3},{"sync":1,"div":"1/8"}],"env":[{"a":0.1}],"mac":[{"v":0.3}],"con":[{"id":1,"src":"lfo1","dst":"flow","amt":0.2},{"id":2,"src":"lfo2","dst":"pick","amt":0.3},{"id":3,"src":"rnd","dst":"temp","amt":0.2},{"id":4,"src":"press","dst":"fCut","amt":0.3},{"id":5,"src":"mac1","dst":"str","amt":0.3}]},"steps":[{"k":1,"a":4},null,{"k":2,"a":1.2},null,{"k":1,"a":3},null,null,{"k":3,"a":0.9}]})";
static std::vector<Note> score(double sr, unsigned seed = 3, double T = 1.2) {
  std::mt19937 g(seed);
  std::vector<Note> o;
  const auto r = [&](int n) { return (int) (g() % (unsigned) n); };
  std::vector<std::pair<int64_t, int>> off;
  for (int64_t t = 50; t < (int64_t) (T * sr); t += 1 + r((int) (sr * .05))) {
    const int n = 40 + r(45);
    o.push_back({t, 0x90, (uint8_t) n, (uint8_t) (1 + r(127))});
    o.push_back({t + r((int) (sr * .3)), 0x80, (uint8_t) n, 0});
    if (r(3) == 0) o.push_back({t + r(900), 0xE0, (uint8_t) r(128), (uint8_t) r(128)});
    if (r(5) == 0) o.push_back({t + r(900), 0xD0, (uint8_t) r(128), 0});
    if (r(9) == 0) o.push_back({t, 0xB0, 64, (uint8_t) (r(2) * 127)});
  }
  std::stable_sort(o.begin(), o.end(), [](const Note& a, const Note& b) { return a.at < b.at; });
  return o;
}
struct Opt { double bpm = 0; bool playing = false; double ppq = 0; };
// size(): length of the next block
static std::vector<float> play(Synth& s, const std::vector<Note>& notes, const Par& p, int64_t len, const std::function<int()>& size, const Opt& o = {}, double sr = 48000) {
  std::vector<float> L((size_t) len), R((size_t) len);
  size_t k = 0;
  for (int64_t at = 0; at < len;) {
    const int n = (int) std::min<int64_t>(size(), len - at);
    std::vector<MidiEvent> m;
    while (k < notes.size() && notes[k].at < at + n) { m.push_back({(int) (notes[k].at - at), {notes[k].a, notes[k].b, notes[k].c}}); k++; }
    Transport t;
    t.bpm = o.bpm; t.playing = o.playing; t.ppq = o.ppq + (double) at * o.bpm / 60 / sr;
    s.process(L.data() + at, R.data() + at, n, m.data(), (int) m.size(), t, p.v);
    at += n;
  }
  L.insert(L.end(), R.begin(), R.end());
  return L;
}
static bool finite(const std::vector<float>& x) { for (const float v : x) if (!std::isfinite(v)) return false; return true; }
static float top(const std::vector<float>& x) { float m = 0; for (const float v : x) m = std::fmax(m, std::fabs(v)); return m; }
static double dB(const std::vector<float>& a, const std::vector<float>& b) { double d = 0, s = 0; for (size_t i = 0; i < a.size(); i++) { d += (a[i] - b[i]) * (double) (a[i] - b[i]); s += a[i] * (double) a[i]; } return 10 * std::log10(d / s + 1e-30); }

TEST("blocks: each size gives the same bits") {
  const auto P = patch(RICH);
  const auto notes = score(48000);
  const Par par;
  std::vector<float> a;
  std::mt19937 g(1);
  const std::vector<std::function<int()>> sizes = {[] { return 512; }, [] { return 1; }, [] { return 16; }, [] { return 37; }, [&] { return 1 + (int) (g() % 1024); }, [] { return 48000; }};
  for (auto& f : sizes) {
    Synth s(48000);
    s.offline(true); s.patch(P.get());
    const auto x = play(s, notes, par, 60000, f);
    if (a.empty()) { a = x; EXPECT(top(a) > .1); } else EXPECT(a == x);
  }
}
TEST("blocks: with the transport of the host, each size gives the same sound") {
  const auto P = patch(RICH);
  Par par;
  par.v[PAR_SEQ] = 1;
  std::vector<float> a;
  for (const int n : {512, 1, 37, 480}) {
    Synth s(48000);
    s.offline(true); s.patch(P.get());
    const auto x = play(s, {}, par, 60000, [&] { return n; }, {125, true, 0});
    if (a.empty()) { a = x; EXPECT(top(a) > .1); } else EXPECT_MSG(dB(a, x) < -100, std::to_string(dB(a, x)));
  }
}
TEST("offline: the second export is equal to the bit, after reset and in a new instance") {
  const auto P = patch(RICH);
  Par par;
  par.v[PAR_SEQ] = 1;
  const auto notes = score(48000);
  Synth s(48000), q(48000);
  const auto go = [&](Synth& x) { x.offline(true); x.patch(P.get()); return play(x, notes, par, 70000, [] { return 441; }, {100, true, 4}); };
  const auto a = go(s);
  play(s, score(48000, 9), par, 20000, [] { return 100; });
  s.reset();
  EXPECT(go(s) == a); EXPECT(go(q) == a);
}
TEST("latency: a note comes out after the reported time, ±8 samples") {
  for (const double sr : {44100., 48000., 96000., 192000.}) for (const int at : {1000, 1003, 1015}) {
    Synth s(sr);
    s.offline(true);
    Par p;
    p.v[P_PICK] = .2;
    const auto x = play(s, {{at, 0x90, 84, 127}}, p, 20000, [] { return 64; }, {}, sr);
    int i = 0;
    while (i < 20000 && std::fabs(x[(size_t) i]) < 1e-7f) i++;
    const int d = i - at - s.latency();
    EXPECT_MSG(d >= -8 && d <= 12, std::to_string(sr) + ": " + std::to_string(i - at) + ", reported " + std::to_string(s.latency()));
  }
}
static std::vector<std::pair<int, double>> stepsOf(Synth& s, Event::Type type = Event::step) { std::vector<std::pair<int, double>> o; Event e; while (s.events.pop(e)) if (e.type == type) o.push_back({e.id, e.at}); return o; }
TEST("transport: steps at the correct time; start, stop, jump, tempo and loop without double steps") {
  const auto P = patch(RICH);
  Par par;
  par.v[PAR_SEQ] = 1;
  const double sr = 48000, per = 120 / 60. / sr; // a step has 6000 samples
  float L[700], R[700];
  const auto run = [&](Synth& s, double& ppq, int64_t len, int n, double a, double b) { // a, b: loop. The host goes back inside of a block
    for (int64_t at = 0; at < len; at += n) {
      Transport t{true, 120, ppq, b > a, a, b};
      s.process(L, R, n, nullptr, 0, t, par.v);
      ppq += n * per;
      if (b > a && ppq >= b - 1e-9) ppq -= b - a;
    }
  };
  const auto check = [&](const std::vector<std::pair<int, double>>& e, std::vector<int> want, const char* name) {
    std::string t; for (auto& x : e) t += std::to_string(x.first) + " ";
    std::vector<int> got; for (auto& x : e) got.push_back(x.first);
    EXPECT_MSG(got == want, std::string(name) + ": " + t);
  };
  for (const int n : {64, 441, 700}) {
    Synth s(sr);
    s.offline(true); s.patch(P.get()); s.watch(true);
    double ppq = 0;
    run(s, ppq, 6000 * 5 - 700, n, 0, 0);
    auto e = stepsOf(s);
    check(e, {0, 1, 2, 3, 4}, "start");
    for (size_t i = 0; i < e.size(); i++) EXPECT(std::fabs(e[i].second - s.player().lead() - 6000. * (double) i) <= 16);
    Transport stop{false, 120, ppq};
    for (int i = 0; i < 40; i++) s.process(L, R, n, nullptr, 0, stop, par.v);
    check(stepsOf(s), {}, "stop");
    ppq = 2.5; // jump to step 10
    run(s, ppq, 6000 * 2 - 700, n, 0, 0);
    check(stepsOf(s), {10, 11}, "jump");
    ppq = 15; // bar 4: step 60 = 12
    run(s, ppq, 6000 * 9 - 700, n, 15, 16);
    check(stepsOf(s), {12, 13, 14, 15, 12, 13, 14, 15, 12}, "loop");
    ppq = -.5; // count-in
    run(s, ppq, 6000 * 3 - 700, n, 0, 0);
    check(stepsOf(s), {14, 15, 0}, "before the start");
    par.v[PAR_SEQ] = 0;
    run(s, ppq, 6000 * 3, n, 0, 0);
    check(stepsOf(s), {}, "sequencer off");
    par.v[PAR_SEQ] = 1;
  }
  // a host that goes back only at the end of its block, and small errors in the position
  Synth s(sr);
  s.offline(true); s.patch(P.get()); s.watch(true);
  std::mt19937 g(2);
  double ppq = 0;
  for (int i = 0; i < 6000 * 16 / 128; i++) { const Transport t{true, 120, ppq + ((int) (g() % 200) - 100) * 1e-5}; s.process(L, R, 128, nullptr, 0, t, par.v); ppq += 128 * per; }
  EXPECT(stepsOf(s).size() == 16);
}
TEST("transport: a synchronous free LFO has the position of the host") {
  const auto P = patch(RICH);
  Par par;
  Synth s(48000);
  s.offline(true); s.patch(P.get());
  float L[500], R[500];
  for (const double at : {3.1, 20.7}) {
    double ppq = at;
    for (int i = 0; i < 30; i++) { s.process(L, R, 500, nullptr, 0, {true, 90, ppq}, par.v); ppq += 500 * 1.5 / 48000; }
    const double want = ppq / .5, got = s.player().mods().g[1]; // 1/8 = half a beat
    EXPECT_MSG(std::fabs(got - want) < .02, std::to_string(got) + " " + std::to_string(want));
  }
}
static int held(Synth& s) { PlayerState st; s.player().state(st); int n = 0; for (int i = 0; i < st.count; i++) n += st.ring[i].held; return n; }
static void send(Synth& s, std::initializer_list<std::array<int, 3>> m, int n = 64) {
  std::vector<MidiEvent> e;
  for (auto& x : m) e.push_back({0, {(uint8_t) x[0], (uint8_t) x[1], (uint8_t) x[2]}});
  std::vector<float> L((size_t) n), R((size_t) n);
  static const Par p;
  s.process(L.data(), R.data(), n, e.data(), (int) e.size(), {}, p.v);
}
TEST("MIDI: no note stays after all keys are up, also with chords of more than twelve notes") {
  for (unsigned seed = 1; seed < 25; seed++) {
    Synth s(48000);
    s.offline(true);
    const Par p;
    auto n = score(48000, seed, .8);
    for (int i = 0; i < 16; i++) { n.push_back({39000, 0x90, (uint8_t) (30 + i), 90}); n.push_back({39000 + (seed % 3) * 7, 0x80, (uint8_t) (30 + i), 0}); }
    n.push_back({60000, 0xB0, 64, 0});
    for (int k = 0; k < 128; k++) n.push_back({60000, 0x80, (uint8_t) k, 0});
    std::stable_sort(n.begin(), n.end(), [](const Note& a, const Note& b) { return a.at < b.at; });
    play(s, n, p, 61000, [&] { return 1 + (int) (seed * 31 % 700); });
    EXPECT_MSG(s.sounding() == 0 && held(s) == 0, "seed " + std::to_string(seed) + ": " + std::to_string(s.sounding()) + ", " + std::to_string(held(s)));
  }
}
TEST("bypass: silence, and no note stays when its key goes up in this time") {
  Synth s(48000);
  s.offline(true);
  const auto p = patch();
  s.patch(p.get());
  const Par v;
  play(s, {{0, 0x90, 60, 100}, {0, 0x90, 64, 100}, {10, 0xB0, 64, 127}}, v, 9600, [] { return 256; });
  EXPECT(s.sounding() == 2);
  const MidiEvent m[] = {{0, {0x80, 60, 0}}, {0, {0x80, 64, 0}}, {0, {0xB0, 64, 0}}, {0, {0x90, 67, 100}}};
  s.bypass(m, 4);
  s.bypass(nullptr, 0);
  EXPECT(s.sounding() == 0);
  EXPECT(top(play(s, {}, v, 9600, [] { return 256; })) == 0);
  // after it, the instrument plays again, and the pedal is up
  EXPECT(top(play(s, {{0, 0x90, 60, 100}, {4800, 0x80, 60, 0}}, v, 9600, [] { return 256; })) > .05);
  EXPECT(s.sounding() == 0);
}
TEST("picture: a table from the store sends its job again after the picture has lost its tables") {
  Synth s(48000);
  s.offline(true);
  s.watch(true);
  const auto p = patch();
  s.patch(p.get());
  const Par v;
  const auto jobs = [&] { // the same note: how many tables does the picture get?
    play(s, {{0, 0x90, 60, 100}, {2400, 0x80, 60, 0}}, v, 9600, [] { return 256; });
    std::map<int, bool> got;
    int kicks = 0, known = 0;
    for (Event e; s.events.pop(e);) { if (e.type == Event::job && !e.mute) got[e.id] = true; if (e.type == Event::kick) { kicks++; known += got.count(e.id) > 0; } }
    EXPECT(kicks == 1);
    return known;
  };
  EXPECT(jobs() == 1); EXPECT(jobs() == 0); // the second time, the picture has it already
  s.showAgain();
  EXPECT(jobs() == 1); EXPECT(jobs() == 0);
}
TEST("presets: two windows write the same file") {
  const auto list = [](const std::string& t) { return Json::parse("{\"app\":\"PhaseEchoSynth\",\"version\":1,\"presets\":[" + t + "]}"); };
  const std::string a = R"({"id":"a","name":"A"})", a2 = R"({"id":"a","name":"A2"})", a3 = R"({"id":"a","name":"A3"})", b = R"({"id":"b","name":"B"})", c = R"({"id":"c","name":"C"})", d = R"({"id":"d","name":"D"})";
  const auto names = [&](const std::string& base, const std::string& mine, const std::string& other) { std::string o; const Json l = mergeLists(list(base), list(mine), list(other)); for (const Json& p : l["presets"].items()) o += p["name"].str() + " "; return o; };
  EXPECT(names(a + "," + b, a + "," + b + "," + c, a + "," + b + "," + d) == "A B C D "); // both add one
  EXPECT(names(a + "," + b, a2 + "," + b, a) == "A2 ");                                    // I change A, the other deletes B
  EXPECT(names(a + "," + b, b, a + "," + b + "," + c) == "B C ");                          // I delete A, the other adds C
  EXPECT(names(a, a + "," + b, a2) == "A2 B ");                                             // the other changes A
  EXPECT(names(a, a2, a3) == "A2 ");                                                        // both change A
  EXPECT(mergeLists(Json::parse("[]"), list(a), Json::parse("[" + b + "]"))["presets"].size() == 2); // a list without a frame, as in an old file
}
TEST("MIDI: pedal, twelve voices, which note goes") {
  Synth s(48000);
  s.offline(true);
  send(s, {{0xB0, 64, 127}, {0x90, 60, 100}, {0x80, 60, 0}}, 2000);
  EXPECT(s.sounding() == 1 && held(s) == 1);
  send(s, {{0xB0, 64, 0}}, 2000);
  EXPECT(s.sounding() == 0 && held(s) == 0);
  for (int i = 0; i < 12; i++) send(s, {{0x90, 50 + i, 100}}, 500);
  EXPECT(s.sounding() == 12 && held(s) == 12);
  send(s, {{0x90, 80, 100}}, 2000);
  EXPECT(s.sounding() == 12);
  send(s, {{0xB0, 123, 0}}, 2000);
  EXPECT(s.sounding() == 0 && held(s) == 0);
}
TEST("MIDI: pitch bend, bend range and MPE") {
  const auto f = [](Synth& s) { PlayerState st; s.player().state(st); return st.count ? st.ring[0].f : 0; };
  const auto near = [](double a, double st) { return std::fabs(12 * std::log2(a / 440) - st) < .03; };
  Synth s(48000);
  s.offline(true);
  send(s, {{0x90, 69, 100}}, 2000);
  EXPECT(near(f(s), 0));
  send(s, {{0xE0, 127, 127}}, 2000);
  EXPECT(near(f(s), 2));
  send(s, {{0xB0, 101, 0}, {0xB0, 100, 0}, {0xB0, 6, 12}, {0xE0, 127, 127}}, 2000);
  EXPECT(near(f(s), 12));
  Synth m(48000);
  m.offline(true);
  send(m, {{0xB0, 101, 0}, {0xB0, 100, 6}, {0xB0, 6, 15}, {0x91, 69, 100}, {0x92, 81, 100}, {0xE1, 0, 96}}, 2000); // the second member channel stays
  EXPECT_MSG(near(f(m), 24), std::to_string(f(m)));
  PlayerState st;
  m.player().state(st);
  EXPECT(st.count == 2 && near(st.ring[1].f, 12));
}
TEST("parameters: ids, ranges and texts go both ways") {
  std::map<std::string, int> ids;
  for (int i = 0; i < NPAR; i++) {
    const ParInfo& p = parInfo(i);
    ids[p.id]++;
    EXPECT(parOf(p.id) == i);
    EXPECT_MSG(std::fabs(parFromUnit(i, parToUnit(i, p.def)) - p.def) < 1e-9, p.id);
    for (const double u : {0., .31, .5, 1.}) {
      const double v = parFromUnit(i, u);
      double w = -1;
      EXPECT_MSG(parValue(i, parText(i, v), w), p.id + " " + parText(i, v));
      EXPECT_MSG(parText(i, w) == parText(i, v), p.id + ": " + parText(i, v) + " became " + parText(i, w));
    }
  }
  EXPECT(ids.size() == NPAR && NPAR == 39);
}
TEST("all sample rates with random parameters, patches, notes and block sizes: finite and below the limit") {
  std::mt19937 g(5);
  for (const double sr : {44100., 48000., 88200., 96000., 176400., 192000.}) {
    Synth s(sr);
    s.offline(true);
    const auto A = patch(RICH), B = patch();
    std::vector<float> all;
    for (int k = 0; k < 12; k++) {
      Par p;
      for (int i = 0; i < NPAR; i++) { const int z = (int) (g() % 8); p.v[i] = parFromUnit(i, z == 0 ? 0 : z == 1 ? 1 : (g() % 1000) / 999.); }
      p.v[P_VOL] = 1;
      s.patch(k & 1 ? A.get() : B.get());
      const auto x = play(s, score(sr, g(), .1), p, (int64_t) (.1 * sr), [&] { return 1 + (int) (g() % 900); }, {30. + g() % 200, k % 3 > 0, (double) (g() % 50)}, sr);
      all.insert(all.end(), x.begin(), x.end());
    }
    EXPECT_MSG(finite(all) && top(all) < .9001f && top(all) > .01f, std::to_string(sr));
  }
}
TEST("melody: notes at their time, a new melody while notes sound") {
  const auto song = songOf(Json::parse(R"({"len":4,"bar":4,"ev":[{"t":0,"d":1,"ring":0,"n":60,"a":3,"v":0.5,"x":[0,0,0.5,0.5,0.5,1,0.6,0.5]},{"t":0.5,"d":3,"ring":1,"n":64,"a":3,"v":0.5,"x":[0,0,0.5,0.5]},{"t":2,"d":0.5,"ring":0,"n":67,"a":3,"v":0.5}]})"));
  EXPECT(song != nullptr);
  const auto A = patch("{\"set\":{}}", song), B = patch();
  Synth s(48000);
  s.offline(true); s.patch(A.get()); s.watch(true);
  Par p;
  p.v[PAR_SEQ] = 1;
  play(s, {}, p, 24000 * 9, [] { return 333; }, {120, true, 0});
  const auto e = stepsOf(s, Event::note);
  EXPECT(e.size() == 8); // beats 0, .5, 2, 4, 4.5, 6, 8, 8.5
  for (size_t i = 0; i < e.size(); i++) { const double t[] = {0, .5, 2}; EXPECT(std::fabs(e[i].second - s.player().lead() - 24000 * (4. * (double) (i / 3) + t[i % 3])) <= 16); }
  s.patch(B.get());
  play(s, {}, p, 9000, [] { return 333; });
  EXPECT(s.sounding() == 0 && held(s) == 0);
}
TEST("real time: twelve notes again and again, blocks of 128 samples") {
  Synth s(48000);
  Par p;
  const auto P = patch(RICH);
  s.patch(P.get());
  float L[128], R[128];
  const auto t0 = std::chrono::steady_clock::now();
  double sum = 0, worst = 0;
  const int blocks = 1500; // 4 s
  std::vector<MidiEvent> m;
  for (int b = 0; b < blocks; b++) {
    m.clear();
    if (b % 100 == 0) { p.v[P_TEMP] = .3 + b * 1e-4; p.v[P_FORGET] = b * 1e-4; for (int i = 0; i < 12; i++) m.push_back({i, {0x90, (uint8_t) (40 + 4 * i), (uint8_t) (20 + 9 * i)}}); } // new tables each time
    if (b % 100 == 90) for (int i = 0; i < 12; i++) m.push_back({i, {0x80, (uint8_t) (40 + 4 * i), 0}});
    const auto a = std::chrono::steady_clock::now();
    s.process(L, R, 128, m.data(), (int) m.size(), {}, p.v);
    const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - a).count();
    sum += ms; worst = std::max(worst, ms);
    std::this_thread::sleep_until(t0 + std::chrono::duration<double>((b + 1) * 128 / 48000.));
  }
  const auto& K = s.kernel();
  std::printf("    latency %d samples = %.2f ms. Mean time %.3f ms = %.1f %% of a block, longest %.3f ms. Parts of the kernel: %d by the worker, %d by the audio thread, %d by both, %d missing\n", s.latency(), s.latency() / 48., sum / blocks, sum / blocks / (128 / 48.) * 100, worst, (int) K.worked, (int) K.helped, (int) K.twice, (int) K.late);
  EXPECT(sum / blocks < .25 * 128 / 48.); EXPECT(s.player().lost == 0);
}
int main(int argc, char** argv) { return check::run(argc, argv); }

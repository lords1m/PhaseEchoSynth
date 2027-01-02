// Modulation: registry of the sources and targets and their calculation. Port of REG() and makeMods() in src/mod.js.
#pragma once
#include "base.h"
#include "params.h"

namespace pes {
enum { S_LFO1, S_LFO2, S_LFO3, S_ENV1, S_ENV2, S_MAC1, S_MAC2, S_MAC3, S_MAC4, S_VEL, S_KEY, S_RND, S_PAD, S_PRESS, S_TIMB, S_BEND, NS };
extern const char* const SRCID[NS];
// targets: first the controls (the same numbers as P_…), then the others
enum { T_FORCE = NP, T_PITCH, T_LEVEL, T_BRIGHT, T_WIDTH, T_RATE1, T_RATE2, T_RATE3, T_FX, NFXT = 13, ND = T_FX + NFXT };
enum class When { run, kick, cloud };
struct Target { Param p; When when; bool jump; int fx; std::string name; }; // jump: no smoothing at a kick. fx: number in FXPARAM or -1
const Target& target(int i);
int targetOf(const std::string& id); // -1: unknown
int sourceOf(const std::string& id);
int targetOfFx(int fx);              // -1: this value of the effects is not a target

enum class Shape { sine, tri, up, down, square, hold, smooth };
enum class Mode { free, retrig, one };
constexpr int MAXC = 32, RAS = 16; // connections, steps of the kick strength
struct LfoData { Shape shape = Shape::sine; double rate = 1; bool sync = false; double div = 1; double phase = 0, fade = .001; Mode mode = Mode::free; bool bi = true; };
struct EnvData { double delay = .001, a = .01, h = .001, d = .4, s = .5, r = .5, curve = .5; };
struct Con { int id = 0, src = 0, dst = -1, dstCon = 0; double amt = 0, curve = 0; int via = -1; bool on = true; }; // dst: target, or -1 and dstCon = id of the connection whose depth changes
struct ModData { LfoData lfo[3]; EnvData env[2]; double mac[4]{}; Con con[MAXC]; int n = 0; };

// values of one note
struct NoteMod {
  bool idle = true;
  double age = 0;
  int gate = 0;
  double rel = -1, rn = 0, vel = 0, key = 0, rnd = 0, pad = 0, press = 0, timb = 0, bend = 0;
  double* g = nullptr;
  double ph[3]{}, st[2]{}, rl[2]{}, s[NS]{}, d[ND + MAXC]{}, y[ND]{}, o[MAXC]{}, k[ND]{};
};
struct NoteProp { double a = 1, v = -1, f = 440; int k = 1; double press = 0, timb = 0, bend = 0; double rn = 0; }; // v < 0: from the strength a
struct Shown { bool has = false; float u[ND]{}, s[NS]{}, ph[3]{}; double rn = 0, age = -1, rel = -1; int gate = 0; }; // u < 0: target without connection

class Mods {
public:
  Mods();
  // ui: positions of the controls and targets in the units of the user interface. No memory is taken: the audio thread can call it
  void set(const ModData&, const double* ui, double bpm);
  void setBase(const double* ui); // only new positions of the controls
  void align(double beats);
  void calc(NoteMod&) const;
  void ease(NoteMod&, double dt) const;
  double rate(const NoteMod* r, int i) const { return use[T_RATE1 + i] && r ? val(*r, T_RATE1 + i) : rt_[i]; }
  void step(NoteMod& r, double dt) const { r.age += dt; for (int i = 0; i < 3; i++) r.ph[i] += rate(&r, i) * dt; }
  void tick(double* phase, const NoteMod* r, double dt) const { for (int i = 0; i < 3; i++) phase[i] += rate(r, i) * dt; }
  double u(const NoteMod& r, int i) const { return clampTo(bu[i] + r.y[i], 0., 1.); }
  double val(const NoteMod& r, int i) const { const Param& p = target(i).p; return convert(p.conv, v0(p, u(r, i))); }
  void prop(NoteMod&, const NoteProp&) const;
  void start(NoteMod&, int gate) const;
  void release(NoteMod&) const;
  void reset(NoteMod&) const;
  void show(const NoteMod&, Shown&) const;
  static double random(double a, double b); // reproducible chance: the same numbers give the same value −1..1

  bool on = false, fm = false, cloud = false, fx = false;
  bool use[ND + MAXC]{};
  double bu[ND]{}, g[3]{}, mac[4]{};
  const NoteMod* cur = nullptr;
  double bpm = 60;

private:
  double source(const NoteMod&, int i) const;
  double lfo(const NoteMod&, int i) const;
  double env(const NoteMod&, int i) const;
  void rates();
  ModData data_;
  double ui_[ND]{}, rt_[3]{1, 1, 1}, bt_[3]{}, e_[2]{};
  bool need_[NS]{}, bi_[NS]{}, conUse_[ND + MAXC]{};
  struct Row { int s, d, v, k; bool lag; double a, e; } c_[MAXC];
  int n_ = 0;
};
} // namespace pes

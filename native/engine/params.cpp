#include "params.h"
#include "base.h"
#include <charconv>

namespace pes {
const Param PARAM[NP] = {
  {"temp", "Speed spread", .1, 4, Text::hz2, true, .55, Conv::id},
  {"num", "Speed groups", 1, 5, Text::int0, false, 1, Conv::id, true},
  {"gap", "Group spacing", 0, 4, Text::gapHz, false, 0, Conv::gap},
  {"forget", "Diffusion", 0, 2, Text::sq2, false, 0, Conv::square},
  {"flow", "Drift rate", -1, 2, Text::times, false, 1, Conv::id},
  {"halt", "Hold strength", 0, 1, Text::pc, false, .9, Conv::id},
  {"echo", "Echo strength", 0, 2, Text::pc, false, 0, Conv::id},
  {"etime", "Echo time", .1, 2, Text::s2, true, .5, Conv::id},
  {"ek", "Echo number", 2, 6, Text::int0, false, 2, Conv::id, true},
  {"str", "Partial shift", 0, 1, Text::pc, false, 0, Conv::id},
  {"pick", "Pickup width", .2, 12, Text::deg, true, 1.1, Conv::degToRad},
  {"vol", "Output level", 0, 1, Text::pc, false, .8, Conv::id}};

const Param FXPARAM[NFX] = {
  {"fCut", "Cutoff", 20, 2e4, Text::cutHz, true, 1200, Conv::id},
  {"fRes", "Resonance", 0, 1, Text::pc, false, .3, Conv::id},
  {"dDrive", "Drive", 0, 40, Text::dB1, false, 12, Conv::dB},
  {"dTone", "Tone", 200, 2e4, Text::cutHz, true, 8e3, Conv::id},
  {"dMix", "Mix", 0, 1, Text::pc, false, .7, Conv::id},
  {"mRate", "Rate", .02, 10, Text::cutHz, true, .6, Conv::id},
  {"mDepth", "Depth", 0, 1, Text::pc, false, .5, Conv::id},
  {"mFb", "Feedback", 0, .9, Text::pc, false, .2, Conv::id},
  {"mMix", "Mix", 0, 1, Text::pc, false, .5, Conv::id},
  {"eTime", "Time", .001, 2, Text::ms, true, .35, Conv::id},
  {"eFb", "Feedback", 0, .95, Text::pc, false, .4, Conv::id},
  {"eTone", "Tone", 200, 2e4, Text::cutHz, true, 6e3, Conv::id},
  {"eMix", "Mix", 0, 1, Text::pc, false, .3, Conv::id},
  {"rSize", "Size", 0, 1, Text::pc, false, .6, Conv::id},
  {"rDecay", "Decay", .1, 20, Text::decay, true, 2.2, Conv::id},
  {"rDamp", "Damping", 0, 1, Text::pc, false, .4, Conv::id},
  {"rPre", "Pre-delay", 0, .25, Text::ms, false, .01, Conv::id},
  {"rMix", "Mix", 0, 1, Text::pc, false, .25, Conv::id}};

const FxUnit FXUNIT[5] = {{'f', "Filter", {"lp", "hp", "bp"}, FX_CUT, 2}, {'d', "Distortion", {"soft", "hard", "fold"}, FX_DRIVE, 3}, {'m', "Chorus/Phaser", {"chorus", "phaser", nullptr}, FX_RATE, 4}, {'e', "Delay", {nullptr, nullptr, nullptr}, FX_TIME, 4}, {'r', "Reverb", {nullptr, nullptr, nullptr}, FX_SIZE, 5}};

double u0(const Param& p, double v) { return p.log ? std::log(v / p.lo) / std::log(p.hi / p.lo) : (v - p.lo) / (p.hi - p.lo); }
double v0(const Param& p, double u) { return p.log ? p.lo * std::pow(p.hi / p.lo, u) : p.lo + u * (p.hi - p.lo); }
double convert(Conv c, double v) {
  switch (c) {
    case Conv::gap: return v * v * TAU;
    case Conv::square: return v * v;
    case Conv::degToRad: return v / 57.2958;
    case Conv::dB: return std::pow(10., v / 20);
    case Conv::bright: return v > 0 ? -.02 * v : -.25 * v;
    case Conv::id: break;
  }
  return v;
}
std::string toFixed(double v, int d) {
  const double k = std::pow(10., d), a = std::fabs(v), s = a * k, f = std::floor(s);
  // JavaScript rounds an exact half up, printf to the even digit. The half is exact only when the value is a short binary fraction
  const bool half = s < 1e15 && s - f == .5 && std::fmod(std::ldexp(a, 20), 1) == 0;
  char b[352];
  const auto e = std::to_chars(b, b + sizeof b, half ? (f + 1) / k : a, std::chars_format::fixed, d); // does not depend on the language of the host
  return (v < 0 ? "-" : "") + std::string(b, e.ptr); // JavaScript keeps the sign also for -0.0
}
static std::string whole(double v) { return toFixed(jsRound(v) + 0., 0); }
static std::string pct(double v) { const double r = jsRound(v * 100); return (r == 0 ? "0" : whole(r)) + " %"; }
std::string textOf(const Param& p, double v) {
  const std::string sign = v > 0 ? "+" : v < 0 ? "\xE2\x88\x92" : "\xC2\xB1";
  switch (p.text) {
    case Text::hz2: return toFixed(v, 2) + " Hz";
    case Text::int0: return toFixed(v, 0);
    case Text::gapHz: return toFixed(v * v, v != 0 && v < 1 ? 2 : v < 3.16 ? 1 : 0) + " Hz";
    case Text::sq2: return toFixed(v * v, 2);
    case Text::times: return toFixed(v, 2) + " \xC3\x97";
    case Text::pc: return pct(v);
    case Text::s2: return toFixed(v, 2) + " s";
    case Text::deg: return toFixed(v, 1) + "\xC2\xB0";
    case Text::signSt: return sign + toFixed(std::fabs(v), 1) + " st";
    case Text::signPc: return sign + whole(std::fabs(jsRound(v * 100))) + " %";
    case Text::widthPc: return whole(v * 200) + " %";
    case Text::rateHz: return toFixed(v, v < 1 ? 2 : v < 10 ? 1 : 0) + " Hz";
    case Text::cutHz: return v < 1e3 ? toFixed(v, v < 9.95 ? 2 : 0) + " Hz" : toFixed(v / 1e3, v < 9950 ? 2 : 1) + " kHz";
    case Text::dB1: return toFixed(v, 1) + " dB";
    case Text::ms: return whole(v * 1e3) + " ms";
    case Text::decay: return toFixed(v, v < 10 ? 2 : 1) + " s";
    case Text::phase: return whole(v * 360) + "\xC2\xB0";
  }
  return {};
}
bool valueOf(const Param& p, const std::string& in, double& out) {
  std::string t;
  for (size_t i = 0; i < in.size(); i++) {
    if (in.compare(i, 3, "\xE2\x88\x92") == 0) { t += '-'; i += 2; }
    else if (in.compare(i, 2, "\xC2\xB1") == 0) i++;
    else if (in[i] == ',') t += '.';
    else if (in[i] != ' ' && in[i] != '+') t += in[i];
  }
  double v = 0;
  const char* e = std::from_chars(t.data(), t.data() + t.size(), v).ptr;
  if (e == t.data() || !std::isfinite(v)) return false;
  const bool kilo = *e == 'k' || *e == 'K', milli = *e == 'm';
  switch (p.text) {
    case Text::pc: case Text::signPc: v /= 100; break;
    case Text::widthPc: v /= 200; break;
    case Text::gapHz: case Text::sq2: v = std::sqrt(std::fmax(0, v)); break;
    case Text::ms: if (*e != 's') v /= 1e3; break;
    case Text::phase: v /= 360; break;
    case Text::s2: case Text::decay: if (milli) v /= 1e3; break;
    case Text::cutHz: case Text::rateHz: case Text::hz2: if (kilo) v *= 1e3; break;
    default: break;
  }
  out = clampTo(v, p.lo, p.hi);
  return true;
}
double divOf(const std::string& s) {
  static const struct { const char* n; double a, b; } T[] = {{"4/1", 4, 1}, {"2/1", 2, 1}, {"1/1", 1, 1}, {"1/2", 1, 2}, {"1/4", 1, 4}, {"1/8", 1, 8}, {"1/16", 1, 16}, {"1/32", 1, 32}};
  for (auto& t : T) {
    if (s == t.n) return 4 * t.a / t.b;
    if (s == std::string(t.n) + ".") return 6 * t.a / t.b;
    if (s == std::string(t.n) + "T") return 8 * t.a / t.b / 3;
  }
  return 0;
}
} // namespace pes

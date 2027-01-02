// Controls: range, text and conversion to the values of the engine. Same table as PARAMS() in src/params.js.
#pragma once
#include <string>
#include <vector>

namespace pes {
enum class Text { hz2, int0, gapHz, sq2, times, pc, s2, deg, signSt, signPc, widthPc, rateHz, cutHz, dB1, ms, decay, phase };
enum class Conv { id, gap, square, degToRad, dB, bright };

struct Param {
  const char *id, *name;
  double lo, hi;
  Text text;
  bool log;
  double def;
  Conv conv;
  bool whole = false; // whole numbers only
};
double u0(const Param&, double v); // value → position of the control 0..1
double v0(const Param&, double u); // position → value
double convert(Conv, double v);    // value of the control → value for the engine
std::string textOf(const Param&, double v);                    // the text in the user interface, UTF-8
bool valueOf(const Param&, const std::string& text, double&); // the other way, for a number that the user types in the host

enum { P_TEMP, P_NUM, P_GAP, P_FORGET, P_FLOW, P_HALT, P_ECHO, P_ETIME, P_EK, P_STR, P_PICK, P_VOL, NP };
extern const Param PARAM[NP];
constexpr double GAP0 = 1.7; // spacing and number of groups when only one of the two controls makes groups
constexpr int NUM0 = 3;

// effects, in the order of the signal
enum { FX_CUT, FX_RES, FX_DRIVE, FX_DTONE, FX_DMIX, FX_RATE, FX_DEPTH, FX_MFB, FX_MMIX, FX_TIME, FX_EFB, FX_ETONE, FX_EMIX, FX_SIZE, FX_DECAY, FX_DAMP, FX_PRE, FX_RMIX, NFX };
extern const Param FXPARAM[NFX];
struct FxUnit { char key; const char* name; const char* types[3]; int first, count; };
extern const FxUnit FXUNIT[5];

// lengths of the synchronous LFOs and of the delay, in beats; 0 = unknown name
double divOf(const std::string&);
std::string toFixed(double v, int digits); // Number.prototype.toFixed
} // namespace pes

// Shared grid and small helpers. The constants are those of CFG() in src/engine.js.
#pragma once
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace pes {
constexpr int N = 256, B = 85, J = 2000, H = 80, CH = 128; // places on the ring, band, rows, harmonics that you hear, rows of a part
constexpr double D = .002;                                  // distance of two rows [s]
constexpr int W = 2 * B + 1, SUB = 16;                      // width of a state, samples of a block of the player
constexpr double PI = 3.14159265358979323846, TAU = 2 * PI, MEM = J * D;
constexpr int VOICES = 12, RINGS = VOICES + 1; // twelve notes (MIDI or melody) and one ring for the pads and the steps
constexpr int PAD_RING = VOICES;

inline double jsRound(double x) { return std::floor(x + .5); } // Math.round
template <class T> inline T clampTo(T x, T a, T b) { return x < a ? a : x > b ? b : x; }
} // namespace pes

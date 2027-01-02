// Shapes for one turn of the ring and the partials of a body: src/shapes.js.
#pragma once
#include "base.h"
#include <memory>
#include <string>

namespace pes {
struct Form { int id = 0; float t[N]{}; double hold = 1.2; };  // kick shape. hold = time (x strength) at which the bunches are strongest
struct Mask { int id = 0; float g[2 * (H + 1)]{}; };           // pickup shape: Fourier values

// t: n values of one turn. Nothing when the curve is flat. Each result has a new id
std::shared_ptr<const Form> makeKick(const float* t, int n);
std::shared_ptr<const Mask> makeMask(const float* t, int n);
// shapes of the lists. known = false: there is no shape with this name. "sine" and "point" are nothing
std::shared_ptr<const Form> kickOf(const std::string& name, bool* known = nullptr);
std::shared_ptr<const Mask> maskOf(const std::string& name, bool* known = nullptr);

bool bodyKnown(const std::string& kind);
void bodyOf(const std::string& kind, double* out);              // [H+1]: ln(ratio / h) at 100 %
void ratiosOf(const double* body, double a, double* out);       // [H+1]: frequency ratios at the shift a
} // namespace pes

// The data of a sound in the format of the presets: src/presets.js, cleanMod() in src/mod.js, cleanFx() in src/fx.js.
// JSON from a file or from a host can be wrong: only known fields with permitted values stay.
#pragma once
#include "fx.h"
#include "json.h"
#include "mod.h"
#include "player.h"
#include "shapes.h"
#include <memory>
#include <string>

namespace pes {
constexpr int CURVE = 512; // values of a curve that the user made
Json cleanMod(const Json&);
Json cleanFx(const Json&);
Json cleanShape(const Json&, bool mask); // name of the list, or {name, t}
Json cleanPreset(const Json&);           // without id. Null: this is not a preset
Json emptyPreset();
std::string cleanText(const Json&, size_t n);

ModData modOf(const Json& clean);
FxData fxOf(const Json& clean);
std::shared_ptr<const Form> formOf(const Json& clean);
std::shared_ptr<const Mask> maskOfJson(const Json& clean);
} // namespace pes

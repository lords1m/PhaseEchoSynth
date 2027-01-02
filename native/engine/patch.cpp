#include "patch.h"
#include <set>

namespace pes {
static const char* const SHAPES[] = {"sine", "tri", "up", "down", "square", "hold", "smooth"};
static const char* const MODES[] = {"free", "retrig", "one"};
struct Field { const char* id; double lo, hi, def; };
static const Field LF[] = {{"rate", .02, 40, 1}, {"phase", 0, 1, 0}, {"fade", .001, 10, .001}};
static const Field EF[] = {{"delay", .001, 5, .001}, {"a", .001, 10, .01}, {"h", .001, 5, .001}, {"d", .001, 10, .4}, {"s", 0, 1, .5}, {"r", .001, 10, .5}, {"curve", -1, 1, .5}};

static double num(const Json& v, double a, double b, double d) { return v.isNumber() && std::isfinite(v.num()) ? clampTo(v.num(), a, b) : d; }
template <size_t K> static int pick(const Json& v, const char* const (&list)[K]) { if (v.isString()) for (size_t i = 0; i < K; i++) if (v.str() == list[i]) return (int) i; return -1; }

// one space for each group of spaces, none at the ends, n characters at most
std::string cleanText(const Json& v, size_t n) {
  if (!v.isString()) return {};
  std::string o;
  bool gap = false;
  size_t count = 0;
  for (const char c : v.str()) {
    if (c == ' ' || (c >= 9 && c <= 13)) { gap = !o.empty(); continue; }
    const bool start = (c & 0xC0) != 0x80;
    if (start) { if (gap) { if (++count > n) break; o += ' '; gap = false; } if (++count > n) break; }
    o += c;
  }
  while (!o.empty() && o.back() == ' ') o.pop_back();
  return o;
}
Json cleanMod(const Json& o) {
  Json r = Json::object(), lfo = Json::array(), env = Json::array(), mac = Json::array(), con = Json::array();
  for (size_t i = 0; i < 3; i++) {
    const Json& x = o["lfo"][i];
    Json l = Json::object();
    const int s = pick(x["shape"], SHAPES), m = pick(x["mode"], MODES);
    l.set("shape", s < 0 ? "sine" : SHAPES[s]);
    for (auto& f : LF) l.set(f.id, num(x[f.id], f.lo, f.hi, f.def));
    l.set("sync", x["sync"].truthy() ? 1 : 0);
    l.set("div", x["div"].isString() && divOf(x["div"].str()) > 0 ? x["div"].str() : "1/4");
    l.set("mode", m < 0 ? "free" : MODES[m]);
    l.set("bi", !x.has("bi") || x["bi"].truthy() ? 1 : 0);
    lfo.push(l);
  }
  for (size_t i = 0; i < 2; i++) { Json e = Json::object(); for (auto& f : EF) e.set(f.id, num(o["env"][i][f.id], f.lo, f.hi, f.def)); env.push(e); }
  for (size_t i = 0; i < 4; i++) {
    const Json& x = o["mac"][i];
    const std::string n = cleanText(x["name"], 16);
    Json m = Json::object();
    m.set("name", n.empty() ? "Macro " + std::to_string(i + 1) : n);
    m.set("v", num(x["v"], 0, 1, 0));
    mac.push(m);
  }
  struct C { int id; Json j; int to; }; // to: id of the connection whose depth changes, or 0
  std::vector<C> c;
  std::set<int> ids;
  for (const Json& x : o["con"].items()) {
    const double id = x["id"].num(-1);
    if (!x["id"].isNumber() || id != std::floor(id) || id <= 0 || id >= 1e6 || ids.count((int) id)) continue;
    ids.insert((int) id);
    if (!x["src"].isString() || sourceOf(x["src"].str()) < 0 || !x["dst"].isString()) continue;
    const std::string& d = x["dst"].str();
    int to = 0;
    if (targetOf(d) < 0) { // "c" + number of a connection
      if (d.size() < 2 || d.size() > 7 || d[0] != 'c') continue;
      for (size_t i = 1; i < d.size(); i++) if (d[i] < '0' || d[i] > '9') to = -1; else if (to >= 0) to = to * 10 + d[i] - '0';
      if (to <= 0 || d[1] == '0') continue;
    }
    Json q = Json::object();
    q.set("id", (int) id); q.set("src", x["src"].str()); q.set("dst", d);
    q.set("amt", num(x["amt"], -1, 1, 0)); q.set("curve", num(x["curve"], -1, 1, 0));
    q.set("via", x["via"].isString() && sourceOf(x["via"].str()) >= 0 ? x["via"].str() : "");
    q.set("on", !x.has("on") || x["on"].truthy() ? 1 : 0);
    c.push_back({(int) id, q, to});
    if (c.size() == MAXC) break;
  }
  for (size_t n = c.size() + 1; n != c.size();) { // a depth target goes away without its connection
    n = c.size();
    std::set<int> have;
    for (auto& x : c) have.insert(x.id);
    std::vector<C> k;
    for (auto& x : c) if (!x.to || have.count(x.to)) k.push_back(x);
    c = k;
  }
  for (auto& x : c) con.push(x.j);
  r.set("lfo", lfo); r.set("env", env); r.set("mac", mac); r.set("con", con);
  return r;
}
static const std::vector<Json>& listOf(const Json& o) { return o.isArray() ? o.items() : o["presets"].items(); }
Json mergeLists(const Json& base, const Json& mine, const Json& other) {
  const auto find = [](const Json& l, const Json& p) -> const Json* { for (const Json& q : listOf(l)) if (!q["id"].str().empty() && q["id"] == p["id"]) return &q; return nullptr; };
  Json list = Json::array();
  for (const Json& p : listOf(mine)) {
    const Json *b = find(base, p), *q = find(other, p);
    if (b && *b == p) { if (!q) continue; list.push(*q); } // not changed here: as in the file, where it can also be gone
    else list.push(p);
  }
  for (const Json& q : listOf(other)) if (!q["id"].str().empty() && !find(mine, q)) { const Json* b = find(base, q); if (!b || !(*b == q)) list.push(q); } // new in the file, or changed there and deleted here
  Json o = Json::object();
  o.set("app", "PhaseEchoSynth"); o.set("version", 1); o.set("presets", list);
  return o;
}
ModData modOf(const Json& o) {
  ModData m;
  for (size_t i = 0; i < 3; i++) {
    const Json& x = o["lfo"][i];
    LfoData& l = m.lfo[i];
    l.shape = (Shape) std::max(0, pick(x["shape"], SHAPES)); l.mode = (Mode) std::max(0, pick(x["mode"], MODES));
    l.rate = x["rate"].num(1); l.phase = x["phase"].num(); l.fade = x["fade"].num(.001); l.sync = x["sync"].truthy(); l.bi = x["bi"].truthy();
    const double d = divOf(x["div"].str());
    l.div = d > 0 ? d : 1;
  }
  for (size_t i = 0; i < 2; i++) { const Json& x = o["env"][i]; m.env[i] = {x["delay"].num(.001), x["a"].num(.01), x["h"].num(.001), x["d"].num(.4), x["s"].num(.5), x["r"].num(.5), x["curve"].num(.5)}; }
  for (size_t i = 0; i < 4; i++) m.mac[i] = o["mac"][i]["v"].num();
  for (const Json& x : o["con"].items()) {
    if (m.n == MAXC) break;
    Con& c = m.con[m.n++];
    c.id = (int) x["id"].num(); c.src = sourceOf(x["src"].str()); c.dst = targetOf(x["dst"].str());
    c.dstCon = c.dst < 0 && x["dst"].str().size() > 1 ? std::atoi(x["dst"].str().c_str() + 1) : 0;
    c.amt = x["amt"].num(); c.curve = x["curve"].num(); c.via = sourceOf(x["via"].str()); c.on = x["on"].truthy();
  }
  return m;
}
static int flag(const Json& v) { return (v.isNumber() && v.num() == 1) || (v.type() == Json::Bool && v.num() != 0) ? 1 : 0; }
Json cleanFx(const Json& o) {
  Json r = Json::object();
  for (auto& u : FXUNIT) {
    const std::string k(1, u.key);
    r.set(k + "On", flag(o[(k + "On").c_str()]));
    if (u.types[0]) { const Json& t = o[(k + "Type").c_str()]; const char* v = u.types[0]; for (const char* x : u.types) if (x && t.isString() && t.str() == x) v = x; r.set(k + "Type", v); }
    for (int i = u.first; i < u.first + u.count; i++) r.set(FXPARAM[i].id, num(o[FXPARAM[i].id], FXPARAM[i].lo, FXPARAM[i].hi, FXPARAM[i].def));
  }
  r.set("eSync", flag(o["eSync"]));
  r.set("eDiv", o["eDiv"].isString() && divOf(o["eDiv"].str()) > 0 ? o["eDiv"].str() : "1/8");
  r.set("ePp", flag(o["ePp"]));
  return r;
}
FxData fxOf(const Json& o) {
  FxData d;
  for (int e = 0; e < 5; e++) {
    const FxUnit& u = FXUNIT[e];
    const std::string k(1, u.key);
    d.on[e] = o[(k + "On").c_str()].truthy();
    if (u.types[0]) for (int i = 0; i < 3; i++) if (u.types[i] && o[(k + "Type").c_str()].str() == u.types[i]) d.type[e] = i;
  }
  for (int i = 0; i < NFX; i++) d.v[i] = o[FXPARAM[i].id].num(FXPARAM[i].def);
  d.sync = o["eSync"].truthy(); d.pingpong = o["ePp"].truthy();
  const double v = divOf(o["eDiv"].str());
  d.div = v > 0 ? v : .5;
  return d;
}
Json cleanShape(const Json& v, bool mask) {
  bool known = false;
  if (v.isString()) { if (mask) maskOf(v.str(), &known); else kickOf(v.str(), &known); if (known) return v; }
  const Json& t = v["t"];
  const char* const d = mask ? "point" : "sine";
  if (!t.isArray() || t.size() != CURVE) return d;
  double m = 0;
  bool flat = true;
  for (const Json& x : t.items()) { if (!x.isNumber() || !std::isfinite(x.num())) return d; m = std::fmax(m, std::fabs(x.num())); flat = flat && x.num() == t[(size_t) 0].num(); }
  if (flat) return d;
  Json o = Json::object(), a = Json::array();
  const std::string n = cleanText(v["name"], 40);
  o.set("name", n.empty() ? "Drawn" : n);
  for (const Json& x : t.items()) a.push(jsRound(x.num() / m * 1e4) / 1e4);
  o.set("t", a);
  return o;
}
template <class F> static auto curveOf(const Json& v, F make) { float t[CURVE]{}; for (size_t i = 0; i < CURVE; i++) t[i] = (float) v["t"][i].num(); return make(t, CURVE); }
std::shared_ptr<const Form> formOf(const Json& v) { return v.isObject() ? curveOf(v, makeKick) : kickOf(v.str()); }
std::shared_ptr<const Mask> maskOfJson(const Json& v) { return v.isObject() ? curveOf(v, makeMask) : maskOf(v.str()); }

Json cleanPreset(const Json& o) {
  if (!o.isObject() || !(o["set"].isObject() || o["set"].isArray())) return {};
  Json r = Json::object(), set = Json::object(), steps = Json::array();
  const std::string n = cleanText(o["name"], 40);
  r.set("name", n.empty() ? "Preset" : n);
  for (auto& p : PARAM) if (std::string(p.id) != "vol") set.set(p.id, num(o["set"][p.id], p.lo, p.hi, p.def)); // the output level is not part of a preset
  r.set("set", set);
  r.set("kind", o["kind"].isString() && bodyKnown(o["kind"].str()) ? o["kind"].str() : "bell");
  r.set("form", cleanShape(o["form"], false));
  r.set("mask", cleanShape(o["mask"], true));
  r.set("root", jsRound(num(o["root"], 24, 72, 48)));
  r.set("bpm", jsRound(num(o["bpm"], 40, 180, 60)));
  for (size_t i = 0; i < 16; i++) {
    const Json& x = o["steps"][i];
    if (x["k"].isNumber() && x["a"].isNumber()) { Json s = Json::object(); s.set("k", jsRound(num(x["k"], 1, 8, 1))); s.set("a", num(x["a"], .1, 10, 1)); steps.push(s); } else steps.push({});
  }
  r.set("steps", steps);
  r.set("mel", cleanText(o["mel"], 200));
  r.set("mod", cleanMod(o["mod"]));
  r.set("fx", cleanFx(o["fx"]));
  return r;
}
Json emptyPreset() { Json o = Json::object(); o.set("set", Json::object()); return cleanPreset(o); }
} // namespace pes

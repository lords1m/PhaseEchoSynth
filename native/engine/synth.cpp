#include "synth.h"
#include <algorithm>
#include <cstring>

namespace pes {
/* ---- parameters. The ids and their order stay for ever: projects of the host use them ---- */
static const std::vector<ParInfo>& infos() {
  static const std::vector<ParInfo> list = [] {
    std::vector<ParInfo> a;
    for (int i = 0; i < ND; i++) { const Target& t = target(i); a.push_back({t.p.id, t.name, ParInfo::target, {}, t.p.lo, t.p.hi, t.p.def, t.p.whole}); }
    for (int i = 0; i < 4; i++) a.push_back({"mac" + std::to_string(i + 1), "Macro " + std::to_string(i + 1), ParInfo::macro, {}, 0, 1, 0, false});
    a.push_back({"seq", "Sequencer", ParInfo::toggle, {"Off", "On"}, 0, 1, 0, true});
    a.push_back({"mpe", "MPE", ParInfo::choice, {"Automatic", "On"}, 0, 1, 0, true});
    return a;
  }();
  return list;
}
const ParInfo& parInfo(int i) { return infos()[(size_t) i]; }
int parOf(const std::string& id) { for (int i = 0; i < NPAR; i++) if (parInfo(i).id == id) return i; return -1; }
double parToUnit(int i, double v) { const ParInfo& p = parInfo(i); v = clampTo(v, p.lo, p.hi); return clampTo(i < ND ? u0(target(i).p, v) : (v - p.lo) / (p.hi - p.lo), 0., 1.); }
double parFromUnit(int i, double u) { const ParInfo& p = parInfo(i); u = clampTo(u, 0., 1.); const double v = i < ND ? v0(target(i).p, u) : p.lo + u * (p.hi - p.lo); return clampTo(p.whole ? jsRound(v) : v, p.lo, p.hi); }
std::string parText(int i, double v) {
  const ParInfo& p = parInfo(i);
  if (i < ND) return textOf(target(i).p, v);
  if (p.kind == ParInfo::macro) return textOf(PARAM[P_VOL], v);
  return p.names[(size_t) clampTo((int) jsRound(v), 0, (int) p.names.size() - 1)];
}
bool parValue(int i, const std::string& t, double& v) {
  const ParInfo& p = parInfo(i);
  if (i < ND) { if (!valueOf(target(i).p, t, v)) return false; if (p.whole) v = jsRound(v); return true; }
  if (p.kind == ParInfo::macro) return valueOf(PARAM[P_VOL], t, v);
  for (size_t k = 0; k < p.names.size(); k++) if (p.names[k] == t) { v = (double) k; return true; }
  return false;
}

/* ---- data ---- */
std::shared_ptr<const Song> songOf(const Json& o) {
  const Json& ev = o["ev"];
  if (!ev.isArray() || !ev.size() || ev.size() > 8000) return nullptr;
  const auto num = [](const Json& v, double a, double b, double d) { return v.isNumber() && std::isfinite(v.num()) ? clampTo(v.num(), a, b) : d; };
  auto s = std::make_shared<Song>();
  s->len = num(o["len"], .25, 1e5, 4); s->bar = num(o["bar"], .25, 64, 4);
  s->x.reserve(ev.size());
  double last = 0;
  for (const Json& e : ev.items()) {
    SongEvent q{num(e["t"], 0, s->len, -1), num(e["d"], .01, 1e5, .25), num(e["n"], 0, 127, -1), num(e["a"], .1, 10, 1), num(e["v"], 0, 1, -1), (int) num(e["ring"], 0, VOICES - 1, 0), 0, nullptr};
    if (q.t < last || q.f < 0) return nullptr;
    last = q.t;
    s->x.emplace_back();
    const Json& x = e["x"];
    if (x.size() >= 4 && x.size() % 4 == 0) { for (const Json& v : x.items()) s->x.back().push_back(num(v, -1e5, 1e5, 0)); q.x = s->x.back().data(); q.nx = (int) x.size(); }
    s->ev.push_back(q);
  }
  s->json = o;
  return s;
}
std::unique_ptr<Patch> patchOf(const Json& o, std::shared_ptr<const Song> song) {
  auto p = std::make_unique<Patch>();
  p->form = formOf(o["form"]); p->mask = maskOfJson(o["mask"]); p->song = std::move(song);
  bodyOf(o["kind"].str(), p->body);
  static std::atomic<int> ids{0};
  p->kind = ++ids;
  p->mod = modOf(o["mod"]); p->fx = fxOf(o["fx"]);
  for (size_t i = 0; i < 16; i++) { const Json& s = o["steps"][i]; if (s.isObject()) { p->steps[i].k = (int) s["k"].num(1); p->steps[i].a = s["a"].num(1); } }
  p->root = (int) o["root"].num(48); p->bpm = o["bpm"].num(60);
  return p;
}
static double pitchOf(double n) { return 440 * std::pow(2, (n - 69) / 12); }

Synth::Synth(double sr, bool worker, int lead) : sr_(sr), K_(worker), fx_(sr), P_(sr, K_, &fx_, this, lead ? lead : leadFor(sr)) { for (int i = 0; i < NPAR; i++) par_[i] = parInfo(i).def; }
Synth::~Synth() = default;
void Synth::reset() {
  P_.reset();
  pos_ = 0; shown_ = 0;
  std::memset(bl_, 0, sizeof bl_); std::memset(br_, 0, sizeof br_);
  for (auto& c : ch_) c = Channel();
  for (auto& v : vo_) v = Voice();
  mpe_ = false; if (mpeOn_) zone(false, 15);
  playing_ = seqOn_ = false; beat_ = 0; last16_ = INT64_MIN;
  first_ = true; asleep_ = false;
}
int Synth::sounding() const { int n = 0; for (auto& v : vo_) n += v.s != Voice::idle; return n; }

/* ---- controls ---- */
void Synth::update(const double* par, double bpm) {
  const Patch* old = patch_;
  const bool swap = next_ && next_ != patch_;
  if (swap) { if (old && old->song && old->song != next_->song) { P_.dropExpression(); for (int i = 0; i < VOICES; i++) if (vo_[i].s == Voice::song) stop(i); } patch_ = next_; }
  if (!patch_) patch_ = &empty_;
  const Patch& p = *patch_;
  bool same = !swap && !first_ && bpm == bpm_, mac = false;
  for (int i = 0; i < NPAR; i++) { if (par[i] == par_[i]) continue; if (i >= PAR_MAC1 && i < PAR_SEQ) mac = true; same = false; }
  if (same) return;
  const bool tempo = bpm != bpm_;
  double ui[ND];
  for (int i = 0; i < ND; i++) ui[i] = par[i];
  // one group and no spacing are the same state, as in src/main.js
  ui[P_NUM] = jsRound(ui[P_NUM]); ui[P_EK] = jsRound(ui[P_EK]);
  if (ui[P_NUM] < 2) ui[P_GAP] = 0; else if (ui[P_GAP] < .05) ui[P_GAP] = GAP0;
  if (ui[P_STR] < .005) ui[P_STR] = 0;
  const auto c = [&](int i) { return convert(target(i).p.conv, ui[i]); };
  Values& g = goal_;
  const double temp = g.temp, num = g.num, gap = g.gap;
  g.temp = c(P_TEMP); g.num = c(P_NUM); g.gap = c(P_GAP); g.forget = c(P_FORGET); g.flow = c(P_FLOW); g.halt = c(P_HALT); g.echo = c(P_ECHO); g.etime = c(P_ETIME); g.ek = c(P_EK); g.pick = c(P_PICK); g.vol = c(P_VOL); g.width = c(T_WIDTH);
  g.form = p.form.get(); g.mask = p.mask.get(); g.body = p.body;
  if (ui[P_STR] > 0) { if (swap || first_ || par[P_STR] != par_[P_STR] || !g.part) { ratiosOf(p.body, ui[P_STR], part_.r); part_.id = part_.id % 1000000 + 1; } g.part = &part_; } else g.part = nullptr;
  if (temp != g.temp || num != g.num || gap != g.gap) P_.stale();
  if (swap || first_ || tempo || mac) { mod_ = p.mod; for (int i = 0; i < 4; i++) mod_.mac[i] = par[PAR_MAC1 + i]; P_.mods().set(mod_, ui, bpm); } else P_.mods().setBase(ui);
  fxd_ = p.fx;
  for (int i = T_FX; i < ND; i++) fxd_.v[target(i).fx] = ui[i];
  fx_.set(fxd_, bpm);
  const bool on = par[PAR_MPE] >= .5;
  if (on != mpeOn_) { mpeOn_ = on; if (on) zone(false, 15); else { mpe_ = false; for (auto& x : ch_) x.range = 2; } }
  for (int i = 0; i < NPAR; i++) par_[i] = par[i];
  bpm_ = bpm;
  smooth(first_);
  if (first_) { fx_.reset(); first_ = false; }
}
// three controls change the level at once: a short way to the new value, or the automation of the host makes clicks
void Synth::smooth(bool now) {
  const double k = now ? 1 : 1 - std::exp(-SUB / (.008 * sr_));
  const auto go = [&](double a, double b) { const double d = b - a; return std::fabs(d) < 1e-5 ? b : a + d * k; };
  const double vol = go(v_.vol, goal_.vol), pick = go(v_.pick, goal_.pick), width = go(v_.width, goal_.width);
  v_ = goal_;
  v_.vol = vol; v_.pick = pick; v_.width = width;
  P_.set(v_);
}

/* ---- notes: velocity, voices and MPE as in src/midi.js ---- */
void Synth::stop(int i) { Voice& v = vo_[i]; if (v.s == Voice::idle) return; v.s = Voice::idle; P_.releaseAt(i, P_.now() + P_.lead()); }
void Synth::lift(int c) { for (int i = 0; i < VOICES; i++) if (vo_[i].s == Voice::pedal && vo_[i].c == c) stop(i); }
void Synth::endKey(int n) { for (int i = 0; i < VOICES; i++) if (vo_[i].s == Voice::pedal && vo_[i].n == n) stop(i); }
void Synth::zone(bool upper, int n) {
  if (!n) return;
  mpe_ = true;
  for (int i = upper ? 15 - n : 1, e = i + n; i < e && i < 16; i++) if (i >= 0) ch_[i].range = 48;
}
void Synth::express(int c) { const Channel& C = ch_[c]; for (int i = 0; i < VOICES; i++) if ((vo_[i].s == Voice::down) && vo_[i].c == c) P_.expression(i, P_.now() + P_.lead(), C.bend * C.range, C.press, C.timb); }
int Synth::place(bool top, double) {
  const auto free = [&](int i) { return vo_[i].s == Voice::idle; };
  if (top && free(0)) return 0;
  for (int i = 1; i < VOICES; i++) if (free(i)) return i;
  if (free(0)) return 0;
  // no free ring: the oldest note whose key is up (the pedal holds it), then the oldest note
  int r = 1;
  const auto later = [&](int a, int b) { const bool pa = vo_[a].s == Voice::pedal, pb = vo_[b].s == Voice::pedal; return pa != pb ? pa : vo_[a].t < vo_[b].t; };
  for (int i = 2; i < VOICES; i++) if (later(i, r)) r = i;
  return pos_ - vo_[r].t < (int64_t) (.005 * sr_) ? -1 : r; // all twelve notes are new: there is no place for a thirteenth
}
void Synth::start(int i, Hit& h) {
  const double at = P_.now() + P_.lead();
  P_.forget(i, at);
  h.ring = i; h.fresh = h.hold = h.skip = true;
  P_.hit(h, at, 1);
}
void Synth::noteOn(int c, int n, int vel) {
  noteOff(c, n); // the same key again
  endKey(n);
  bool top = true;
  for (auto& v : vo_) if (v.s == Voice::down && v.n > n) top = false;
  const int i = place(top, 0);
  if (i < 0) return;
  const Channel& C = ch_[c];
  Hit h;
  h.f = pitchOf(n); h.a = jsRound(1.3 * std::pow(2, jsRound(vel / 16.) / 4.2) * 100) / 100; h.v = jsRound(vel / 127. * 1000) / 1000;
  h.live = true; h.bend = C.bend * C.range; h.press = C.press; h.timb = C.timb;
  vo_[i] = {Voice::down, c, n, pos_, 0};
  start(i, h);
}
void Synth::noteOff(int c, int n) { for (int i = 0; i < VOICES; i++) if (vo_[i].s == Voice::down && vo_[i].c == c && vo_[i].n == n) { if (ch_[c].pedal) vo_[i].s = Voice::pedal; else stop(i); } }
void Synth::allOff() { for (auto& c : ch_) c.pedal = false; for (int i = 0; i < VOICES; i++) if (vo_[i].s != Voice::song) stop(i); }
void Synth::midi(const uint8_t* b) {
  const int m = b[0] >> 4, c = b[0] & 15, x = b[1] & 127, y = b[2] & 127;
  Channel& C = ch_[c];
  const bool manager = mpe_ && (c == 0 || c == 15);
  switch (m) {
    case 9: if (y) { noteOn(c, x, y); break; } [[fallthrough]];
    case 8: noteOff(c, x); break;
    case 14: C.bend = ((y << 7 | x) - 8192) / 8192.; express(c); break;
    case 13: C.press = x / 127.; express(c); break;
    case 11:
      if (x == 101) C.rpn[0] = y; else if (x == 100) C.rpn[1] = y;
      else if (x == 6 && !C.rpn[0]) { if (C.rpn[1] == 0) C.range = y; else if (C.rpn[1] == 6 && (c == 0 || c == 15)) zone(c == 15, y); }
      else if (x == 74) { C.timb = y / 127.; express(c); }
      else if (x == 64) { for (int i = 0; i < 16; i++) if (i == c || manager) { ch_[i].pedal = y >= 64; if (y < 64) lift(i); } }
      else if (x == 120) silence();
      else if (x == 123) allOff();
      else if (x == 121) { C.bend = 0; C.press = -1; C.timb = .5; C.pedal = false; lift(c); express(c); }
      break;
  }
}
void Synth::silence() { for (auto& v : vo_) v.s = Voice::idle; P_.panic(); }
void Synth::command(const Command& c) {
  const double at = P_.now() + P_.lead();
  switch (c.type) {
    case Command::pad: { Hit h; h.ring = PAD_RING; h.f = pitchOf(patch_ ? patch_->root : 48); h.k = clampTo(c.k, 1, 8); h.a = clampTo(c.a, .1, 10.); h.fresh = h.a >= 2; h.hold = c.hold; P_.forget(PAD_RING, at); P_.hit(h, at, 1); break; }
    case Command::off: P_.releaseAt(PAD_RING, at); break;
    case Command::panic: silence(); break;
  }
}

void Synth::bypass(const MidiEvent* m, int nm) {
  if (!asleep_) {
    asleep_ = true; playing_ = false;
    silence();
    std::memset(bl_, 0, sizeof bl_); std::memset(br_, 0, sizeof br_);
  }
  for (int i = 0; i < nm; i++) if (m[i].b[0] >> 4 != 9) midi(m[i].b); // no new notes
}

/* ---- 16 steps and melody ---- */
void Synth::step(int i) {
  const Step& s = patch_->steps[i];
  if (watch_) { Event e{}; e.type = Event::step; e.id = i; e.at = P_.now() + P_.lead(); events.push(e); }
  if (!s.k) return;
  int i0 = 0;
  while (!patch_->steps[i0].k) i0++;
  Hit h;
  h.ring = PAD_RING; h.f = pitchOf(patch_->root); h.k = s.k; h.a = s.a; h.fresh = s.a >= 2 || i == i0;
  P_.hit(h, P_.now() + P_.lead(), 1);
}
void Synth::play(const SongEvent& e) {
  int i = e.ring;
  if (vo_[i].s == Voice::down || vo_[i].s == Voice::pedal) i = place(false, 0); // you play on this ring
  if (watch_) { Event q{}; q.type = Event::note; q.id = (int) (&e - patch_->song->ev.data()); q.at = P_.now() + P_.lead(); events.push(q); }
  if (i < 0) return;
  const double beat = sr_ * 60 / bpm_;
  Hit h;
  h.f = pitchOf(e.f + patch_->root - 48); h.a = e.a; h.v = e.v; h.x = e.x; h.nx = e.nx; h.xs = beat;
  vo_[i] = {Voice::song, -1, (int) e.f, pos_, pos_ + (int64_t) (e.d * beat)};
  start(i, h);
}
void Synth::seek(double b) {
  next16_ = (int64_t) std::ceil(b * 4 - 1e-6);
  for (int i = 0; i < VOICES; i++) if (vo_[i].s == Voice::song) stop(i);
  if (const Song* s = patch_->song.get()) {
    cycle_ = std::floor((b + 1e-6) / s->len);
    const double t = b - cycle_ * s->len - 1e-6;
    songAt_ = (int) (std::lower_bound(s->ev.begin(), s->ev.end(), t, [](const SongEvent& e, double v) { return e.t < v; }) - s->ev.begin());
  }
}
// all events from the position beat_ up to beat_ + beats
void Synth::sequence(double beats, double perSample) {
  const double end = beat_ + beats - 1e-9;
  if (const Song* s = patch_->song.get()) {
    for (int k = 0; k < 64; k++) {
      if (songAt_ >= (int) s->ev.size()) { songAt_ = 0; cycle_++; }
      const SongEvent& e = s->ev[(size_t) songAt_];
      if (cycle_ * s->len + e.t >= end) break;
      play(e);
      songAt_++;
    }
    next16_ = (int64_t) std::ceil((beat_ + beats) * 4 - 1e-6);
    return;
  }
  for (; (double) next16_ * .25 < end; next16_++) {
    if (next16_ == last16_ && (double) (pos_ - lastAt_) * perSample < .125) continue; // the host went back by a few samples
    last16_ = next16_; lastAt_ = pos_;
    step((int) (((next16_ % 16) + 16) % 16));
  }
}

/* ---- sound ---- */
void Synth::process(float* L, float* R, int n, const MidiEvent* m, int nm, const Transport& t, const double* par) {
  const double bpm = t.bpm > 0 ? clampTo(t.bpm, 10., 999.) : (next_ ? next_ : patch_ ? patch_ : &empty_)->bpm, per = bpm / 60 / sr_;
  const Song* song = patch_ ? patch_->song.get() : nullptr;
  asleep_ = false;
  update(par, bpm);
  const bool seq = par_[PAR_SEQ] >= .5;
  if (t.playing) {
    if (!playing_) { P_.restart(); for (int i = 0; i < 3; i++) P_.mods().g[i] = 0; last16_ = INT64_MIN; }
    if (!playing_ || std::fabs(t.ppq - beat_) > .03 || seq != seqOn_ || song != patch_->song.get()) { beat_ = t.ppq; seek(beat_); } else beat_ = t.ppq;
  } else if (playing_) for (int i = 0; i < VOICES; i++) if (vo_[i].s == Voice::song) stop(i);
  playing_ = t.playing; seqOn_ = seq;
  int im = 0;
  for (int i = 0; i < n;) {
    const int o = (int) (pos_ & (SUB - 1)), run = std::min(n - i, SUB - o);
    for (; im < nm && m[im].pos < i + run; im++) midi(m[im].b);
    for (int k = 0; k < VOICES; k++) if (vo_[k].s == Voice::song && vo_[k].end < pos_ + run) stop(k);
    if (playing_) {
      double beats = run * per;
      if (t.looping && t.loopEnd - t.loopStart > .01 && beat_ < t.loopEnd - 1e-6 && beat_ + beats > t.loopEnd - .5 * per) { // the loop ends in this block
        const double a = t.loopEnd - beat_;
        if (seq) sequence(a, per);
        beat_ = t.loopStart; beats -= a;
        seek(beat_);
        if (beats < .5 * per) beats = 0;
      }
      if (seq && beats > 0) sequence(beats, per);
      beat_ += beats;
    }
    // the output is 15 samples behind the input
    for (int k = o; k < o + run && k < SUB - 1; k++) { L[i + k - o] = bl_[k + 1]; R[i + k - o] = br_[k + 1]; }
    if (o + run == SUB) {
      if (playing_) P_.mods().align(beat_ - (SUB + P_.lead()) * per);
      if (v_.vol != goal_.vol || v_.pick != goal_.pick || v_.width != goal_.width) smooth(false);
      P_.render(bl_, br_, SUB);
      L[i + run - 1] = bl_[0]; R[i + run - 1] = br_[0];
      if (++shown_ >= (int) (sr_ / 90 / SUB)) { shown_ = 0; if (watch_) { P_.state(view_.s); view_.bpm = bpm; view_.beat = beat_; view_.playing = playing_; views.push(view_); } }
    }
    pos_ += run; i += run;
  }
  for (; im < nm; im++) midi(m[im].b); // a block without samples
}
} // namespace pes

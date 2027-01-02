#include "Processor.h"
#include "Editor.h"

using namespace pes;

Processor::Processor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)) {
  const auto group = [](const char* id, const char* name) { return std::make_unique<juce::AudioProcessorParameterGroup>(id, name, "|"); };
  auto sound = group("sound", "Sound"), note = group("note", "Note"), mod = group("mod", "Modulation"), fx = group("fx", "Effects"), set = group("set", "Settings");
  // the order of the parameters is the order in pes::parInfo(): the groups come one after the other in it
  for (int i = 0; i < NPAR; i++) {
    auto p = std::make_unique<Parameter>(i);
    par_[(size_t) i] = p.get();
    (i < NP ? sound : i < T_RATE1 ? note : i < T_FX ? mod : i < ND ? fx : i < PAR_SEQ ? mod : set)->addChild(std::move(p));
  }
  for (auto* g : {&sound, &note, &mod, &fx, &set}) addParameterGroup(std::move(*g));
  // a new instance has the first pattern of the web version: its steps, and the normal values of the controls
  preset_ = cleanPreset(Json::parse(R"({"set":{},"steps":[{"k":1,"a":3},null,null,{"k":7,"a":0.9}]})"));
  ui_ = Json::parse(R"({"preset":"0"})");
  midi_.reserve(1 << 14);
  setLatencySamples(Synth::leadFor(48000) + SUB / 2); // for hosts that ask before prepareToPlay()
  publish();
}
Processor::~Processor() = default;

/* ---- audio ---- */
void Processor::prepareToPlay(double sr, int) {
  auto s = std::make_unique<Synth>(sr);
  s->watch(watched_);
  {
    const juce::ScopedLock l(swap_);
    synth_ = std::move(s);
    rate_ = sr;
  }
  before_ = nullptr; now_ = nullptr;
  beat_ = 0; ran_ = false;
  setLatencySamples(synth_->latency());
}
void Processor::reset() { if (synth_) synth_->reset(); beat_ = 0; ran_ = false; }
const Patch* Processor::take() {
  for (;;) { const Patch* p = wanted_.load(); now_.store(p); if (wanted_.load() == p) return p; } // the other thread deletes nothing that now_ or before_ names
}
void Processor::readMidi(const juce::MidiBuffer& m, int n) {
  midi_.clear();
  for (const auto e : m) if (e.numBytes > 0 && e.numBytes <= 3 && midi_.size() < midi_.capacity()) midi_.push_back({juce::jlimit(0, juce::jmax(0, n - 1), e.samplePosition), {e.data[0], e.numBytes > 1 ? e.data[1] : (uint8_t) 0, e.numBytes > 2 ? e.data[2] : (uint8_t) 0}});
}
// JUCE takes the MIDI away here: without this, a note whose key goes up now never ends
void Processor::processBlockBypassed(juce::AudioBuffer<float>& b, juce::MidiBuffer& m) {
  b.clear();
  if (!synth_) return;
  readMidi(m, b.getNumSamples());
  for (Command c; commands_.pop(c);) {}
  synth_->bypass(midi_.data(), (int) midi_.size());
  beat_ = 0; ran_ = false;
  hostPlays.store(false, std::memory_order_relaxed);
}
void Processor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& m) {
  const juce::ScopedNoDenormals no;
  const int n = b.getNumSamples();
  if (!synth_ || b.getNumChannels() < 1) { b.clear(); return; }
  Synth& s = *synth_;
  s.patch(take());
  s.offline(isNonRealtime());
  double par[NPAR];
  for (int i = 0; i < NPAR; i++) par[i] = par_[(size_t) i]->value();
  readMidi(m, n);
  for (Command c; commands_.pop(c);) s.command(c);

  Transport t;
  if (standalone()) { // the program has its own transport: the switch of the sequencer starts and stops it
    t.playing = par[PAR_SEQ] >= .5;
    t.bpm = now_.load()->bpm;
    if (!t.playing) beat_ = 0;
    t.ppq = beat_;
    beat_ += n * t.bpm / 60 / rate_;
  } else if (auto* h = getPlayHead()) if (const auto p = h->getPosition()) {
    if (const auto x = p->getBpm()) if (std::isfinite(*x) && *x > 0) t.bpm = *x;
    t.playing = p->getIsPlaying() && t.bpm > 0;
    if (!t.playing) { beat_ = 0; ran_ = false; }
    else {
      const auto x = p->getPpqPosition();
      const bool ok = x && std::isfinite(*x) && std::fabs(*x) < 1e7;
      t.ppq = ok ? *x : beat_; // a host without a position: count from its start
      beat_ = t.ppq + n * t.bpm / 60 / rate_;
      if (const auto l = p->getLoopPoints()) if (p->getIsLooping() && std::isfinite(l->ppqStart) && std::isfinite(l->ppqEnd)) { t.looping = true; t.loopStart = l->ppqStart; t.loopEnd = l->ppqEnd; }
    }
  }
  shownBpm.store(t.bpm > 0 ? t.bpm : now_.load()->bpm, std::memory_order_relaxed);
  hostPlays.store(t.playing, std::memory_order_relaxed);

  float* L = b.getWritePointer(0);
  if (b.getNumChannels() > 1) s.process(L, b.getWritePointer(1), n, midi_.data(), (int) midi_.size(), t, par);
  else { // mono: the middle of the two
    float R[256];
    int done = 0, k = 0;
    do {
      const int c = juce::jmin(256, n - done);
      int q = k;
      while (q < (int) midi_.size() && (midi_[(size_t) q].pos < done + c || done + c == n)) midi_[(size_t) q++].pos -= done;
      s.process(L + done, R, c, midi_.data() + k, q - k, t, par);
      for (int i = 0; i < c; i++) L[done + i] = .5f * (L[done + i] + R[i]);
      t.ppq += c * t.bpm / 60 / rate_;
      if (t.looping && t.ppq >= t.loopEnd && t.loopEnd - t.loopStart > .01) t.ppq -= t.loopEnd - t.loopStart;
      k = q; done += c;
    } while (done < n);
  }
  for (int c = 2; c < b.getNumChannels(); c++) b.clear(c, 0, n);
  before_.store(now_.load());
}
double Processor::getTailLengthSeconds() const {
  // the order of a cloud is gone after 4 s at the latest; then the delay and the reverb
  const auto v = [&](int fx) { return par_[(size_t) targetOfFx(fx)]->value(); };
  const juce::ScopedLock l(data_);
  double t = MEM;
  const Json& f = preset_["fx"];
  if (f["eOn"].truthy()) { const double fb = juce::jlimit(.001, .95, v(FX_EFB)); t += juce::jmin(60., v(FX_TIME) * std::log(.001) / std::log(fb)); }
  if (f["rOn"].truthy()) t += v(FX_DECAY);
  return t;
}

/* ---- data ---- */
void Processor::publish() { // data_ is locked, or this is the constructor
  patches_.push_back(patchOf(preset_, song_));
  wanted_.store(patches_.back().get());
  const Patch *a = wanted_, *b = now_, *c = before_;
  patches_.erase(std::remove_if(patches_.begin(), patches_.end(), [&](const auto& p) { return p.get() != a && p.get() != b && p.get() != c; }), patches_.end());
}
// parameters that are a part of the preset
static void merge(Json& o, const std::function<double(int)>& v) {
  Json set = Json::object(), mod = o["mod"], fx = o["fx"];
  for (int i = 0; i < NP; i++) if (i != P_VOL) set.set(PARAM[i].id, v(i));
  Json lfo = Json::array(), mac = Json::array();
  for (int i = 0; i < 3; i++) { Json l = mod["lfo"][i]; l.set("rate", v(T_RATE1 + i)); lfo.push(l); }
  for (int i = 0; i < 4; i++) { Json m = mod["mac"][i]; m.set("v", v(PAR_MAC1 + i)); mac.push(m); }
  mod.set("lfo", lfo); mod.set("mac", mac);
  for (int i = T_FX; i < ND; i++) fx.set(FXPARAM[target(i).fx].id, v(i));
  o.set("set", set); o.set("mod", mod); o.set("fx", fx);
}
Json Processor::preset() const {
  const juce::ScopedLock l(data_);
  Json o = preset_;
  merge(o, [&](int i) { return par_[(size_t) i]->value(); });
  return o;
}
Json Processor::song() const { const juce::ScopedLock l(data_); return songJson_; }
Json Processor::ui() const { const juce::ScopedLock l(data_); return ui_; }
void Processor::setUi(const Json& u) { const juce::ScopedLock l(data_); ui_ = u.isObject() ? u : Json::object(); }
bool Processor::setPreset(const Json& in, const Json& song, bool values, bool tellHost, uint32_t* seen) {
  Json o = cleanPreset(in);
  if (o.isNull()) return true;
  {
    const juce::ScopedLock l(data_);
    if (seen && *seen != rev_) return false;
    if (!(song == songJson_)) { song_ = song.isObject() ? songOf(song) : nullptr; songJson_ = song_ ? song : Json(); }
    preset_ = o;
    publish();
    rev_++;
    if (seen) *seen = rev_;
  }
  if (values) {
    const auto set = [&](int i, double v) { Parameter& p = par(i); if (p.value() == v) return; if (tellHost) { p.beginChangeGesture(); p.send(v); p.endChangeGesture(); } else p.put(v); };
    for (int i = 0; i < NP; i++) if (i != P_VOL) set(i, o["set"][PARAM[i].id].num(PARAM[i].def));
    for (int i = 0; i < 3; i++) set(T_RATE1 + i, o["mod"]["lfo"][i]["rate"].num(1));
    for (int i = 0; i < 4; i++) set(PAR_MAC1 + i, o["mod"]["mac"][i]["v"].num());
    for (int i = T_FX; i < ND; i++) { const Param& p = FXPARAM[target(i).fx]; set(i, o["fx"][p.id].num(p.def)); }
    rev_++; // now also the parameters are there
  }
  return true;
}
void Processor::getStateInformation(juce::MemoryBlock& out) {
  Json o = Json::object(), more = Json::object();
  o.set("app", "PhaseEchoSynth"); o.set("version", 1);
  o.set("preset", preset());
  // parameters that the presets do not have
  for (int i = 0; i < NPAR; i++) if (i == P_VOL || (i >= T_FORCE && i <= T_WIDTH) || i >= PAR_SEQ) more.set(parInfo(i).id, par(i).value());
  o.set("host", more); o.set("song", song()); o.set("ui", ui());
  if (const auto s = size(); s.x) { Json w = Json::array(); w.push(s.x); w.push(s.y); o.set("size", w); }
  const std::string t = o.write();
  out.replaceAll(t.data(), t.size());
}
void Processor::setStateInformation(const void* data, int size) {
  if (!data || size <= 0) return;
  bool ok = false;
  const Json o = Json::parse(std::string((const char*) data, (size_t) size), &ok);
  if (!ok || o["app"].str() != "PhaseEchoSynth" || cleanPreset(o["preset"]).isNull()) return;
  for (int i = 0; i < NPAR; i++) if (i == P_VOL || (i >= T_FORCE && i <= T_WIDTH) || i >= PAR_SEQ) { const double v = o["host"][parInfo(i).id.c_str()].num(parInfo(i).def); par(i).put(std::isfinite(v) ? v : parInfo(i).def); }
  if (standalone()) par(PAR_SEQ).put(0); // the program starts silent
  setUi(o["ui"]);
  if (o["size"].size() == 2) setSize({(int) o["size"][(size_t) 0].num(), (int) o["size"][(size_t) 1].num()});
  setPreset(o["preset"], o["song"], true, false);
  updateHostDisplay(ChangeDetails().withParameterInfoChanged(true));
}
void Processor::setWatched(bool v) { const juce::ScopedLock l(swap_); watched_ = v; if (synth_) synth_->watch(v); }
juce::AudioProcessorEditor* Processor::createEditor() { return makeEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new Processor(); }

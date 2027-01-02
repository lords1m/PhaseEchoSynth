// Tests of the plugin through the interface of JUCE, as a host uses it.
#include "check.h"
#include "../plugin/Editor.h"
#include <atomic>
#include <cmath>
#include <thread>
using namespace pes;

struct Head final : juce::AudioPlayHead { PositionInfo p; juce::Optional<PositionInfo> getPosition() const override { return p; } };
static std::unique_ptr<Processor> make() { juce::AudioProcessor::setTypeOfNextNewPlugin(juce::AudioProcessor::wrapperType_VST3); auto p = std::make_unique<Processor>(); juce::AudioProcessor::setTypeOfNextNewPlugin(juce::AudioProcessor::wrapperType_Undefined); return p; }
static const char* const RICH = R"({"name":"Test","set":{"temp":0.3,"echo":0.5,"str":0.2},"form":"saw","mask":"va","kind":"drum","root":43,"bpm":97,"fx":{"fOn":1,"fType":"bp","fCut":900,"eOn":1,"eSync":1,"rOn":1},"mod":{"lfo":[{"rate":3},{"sync":1,"div":"1/8"}],"env":[{"a":0.1}],"mac":[{"name":"Wind","v":0.3}],"con":[{"id":1,"src":"lfo1","dst":"flow","amt":0.2},{"id":4,"src":"mac1","dst":"c1","amt":0.3}]},"steps":[{"k":1,"a":4},null,{"k":2,"a":1.2},null,{"k":1,"a":3}]})";
static std::vector<float> render(Processor& p, double sr, int block, bool seq, double T = 1) {
  Head head;
  p.setPlayHead(&head);
  p.setNonRealtime(true);
  p.setRateAndBufferSizeDetails(sr, block);
  p.prepareToPlay(sr, block);
  p.par(PAR_SEQ).put(seq);
  std::vector<float> o;
  juce::AudioBuffer<float> b(2, block);
  double at = 0;
  for (int i = 0; at < T * sr; i++, at += block) {
    juce::MidiBuffer m;
    if (i == 0) m.addEvent(juce::MidiMessage::noteOn(1, 60, (juce::uint8) 100), 3);
    if (at <= .5 * sr && at + block > .5 * sr) m.addEvent(juce::MidiMessage::noteOff(1, 60), (int) (.5 * sr - at));
    head.p.setIsPlaying(true); head.p.setBpm(120.); head.p.setPpqPosition(at * 2 / sr);
    p.processBlock(b, m);
    for (int c = 0; c < 2; c++) o.insert(o.end(), b.getReadPointer(c), b.getReadPointer(c) + block);
  }
  p.releaseResources();
  p.setPlayHead(nullptr);
  return o;
}
static float top(const std::vector<float>& x) { float m = 0; for (const float v : x) { if (!std::isfinite(v)) return 1e9f; m = std::fmax(m, std::fabs(v)); } return m; }

TEST("state: a new instance with the saved state has the same values and the same sound") {
  auto a = make(), b = make();
  a->setPreset(Json::parse(RICH), Json::parse(R"({"len":4,"bar":4,"name":"x","ev":[{"t":0,"d":1,"ring":0,"n":60,"a":3,"v":0.5}]})"), true, true);
  a->par(T_LEVEL).put(1.3); a->par(P_VOL).put(.61); a->par(T_PITCH).put(-2); a->par(PAR_MPE).put(1);
  a->par(P_PICK).setValue(.4321f); // from the host
  a->setUi(Json::parse(R"({"design":"orbit"})"));
  juce::MemoryBlock s, t;
  a->getStateInformation(s);
  b->setStateInformation(s.getData(), (int) s.getSize());
  b->getStateInformation(t);
  EXPECT(s == t);
  for (int i = 0; i < NPAR; i++) EXPECT_MSG(a->par(i).value() == b->par(i).value() && a->par(i).getValue() == b->par(i).getValue(), parInfo(i).id);
  EXPECT(b->preset()["mod"]["mac"][0]["name"].str() == "Wind" && b->preset()["steps"][2]["k"].num() == 2 && b->ui()["design"].str() == "orbit" && b->song()["ev"].size() == 1);
  const auto x = render(*a, 48000, 256, true), y = render(*b, 48000, 256, true);
  EXPECT(x == y); EXPECT(top(x) > .05 && top(x) < .901f);
}
TEST("state: wrong data has no effect") {
  auto a = make();
  a->setPreset(Json::parse(RICH), {}, true, true);
  const auto before = a->preset();
  for (const char* t : {"", "{", "[]", "{\"app\":\"PhaseEchoSynth\"}", "{\"app\":\"Other\",\"preset\":{\"set\":{}}}", "\xff\xfe\x00\x01"}) a->setStateInformation(t, (int) std::strlen(t));
  EXPECT(a->preset() == before);
}
TEST("preset: the format of the web version goes in and out without a change") {
  auto a = make();
  const Json in = cleanPreset(Json::parse(RICH));
  a->setPreset(in, {}, true, true);
  EXPECT(a->preset() == in); EXPECT(cleanPreset(a->preset()) == in);
}
TEST("offline: two exports are equal to the bit, each size of the blocks gives the same notes") {
  auto a = make();
  a->setPreset(Json::parse(RICH), {}, true, true);
  const auto x = render(*a, 44100, 512, true), y = render(*a, 44100, 512, true);
  EXPECT(x == y && top(x) > .05);
}
TEST("all sample rates and sizes of blocks") {
  auto a = make();
  a->setPreset(Json::parse(RICH), {}, true, true);
  for (const double sr : {44100., 48000., 88200., 96000., 176400., 192000.}) for (const int n : {1, 31, 2048}) {
    const auto x = render(*a, sr, n, false, n == 1 ? .05 : .3);
    EXPECT_MSG(top(x) < .901f && top(x) > .005, std::to_string(sr) + " " + std::to_string(n) + " " + std::to_string(top(x)));
    const double ms = a->getLatencySamples() / sr * 1000;
    EXPECT_MSG(ms > 2 && ms < 3.2, std::to_string(ms));
  }
}
TEST("sequencer: off in a new instance, then the steps of the host tempo") {
  auto a = make();
  EXPECT(a->par(PAR_SEQ).value() == 0);
  a->setPreset(Json::parse(RICH), {}, true, true);
  Head head;
  a->setPlayHead(&head);
  a->setNonRealtime(true);
  for (const bool on : {false, true}) {
    a->par(PAR_SEQ).put(on);
    a->prepareToPlay(48000, 480);
    juce::AudioBuffer<float> b(2, 480);
    float m = 0;
    for (int i = 0; i < 100; i++) { juce::MidiBuffer e; head.p.setIsPlaying(true); head.p.setBpm(120.); head.p.setPpqPosition(i * .02); a->processBlock(b, e); m = std::fmax(m, b.getMagnitude(0, 480)); }
    EXPECT(on ? m > .05 : m == 0);
  }
  a->setPlayHead(nullptr);
}
TEST("mono output and parameters while another thread gives new presets") {
  auto a = make();
  juce::AudioProcessor::BusesLayout l;
  l.outputBuses.add(juce::AudioChannelSet::mono());
  EXPECT(a->setBusesLayout(l));
  a->prepareToPlay(48000, 700);
  std::atomic<bool> stop{false};
  std::thread t([&] { for (int i = 0; !stop; i++) { a->setPreset(i & 1 ? Json::parse(RICH) : emptyPreset(), i & 2 ? Json::parse(R"({"len":4,"ev":[{"t":0,"d":1,"ring":0,"n":60,"a":3,"v":0.5,"x":[0,0,0.5,0.5]}]})") : Json(), true, false); juce::MemoryBlock m; a->getStateInformation(m); } });
  juce::AudioBuffer<float> b(1, 700);
  float m = 0;
  for (int i = 0; i < 400; i++) { juce::MidiBuffer e; if (i % 10 == 0) e.addEvent(juce::MidiMessage::noteOn(1, 40 + i % 40, (juce::uint8) 100), i % 700); a->par(i % NPAR).setValue((float) (i % 7) / 6); a->processBlock(b, e); const float v = b.getMagnitude(0, 700); EXPECT(std::isfinite(v)); m = std::fmax(m, v); }
  stop = true;
  t.join();
  EXPECT(m > .01 && m < .901f);
}
TEST("bypass: a key that goes up in this time does not leave a note") {
  auto a = make();
  a->setNonRealtime(true);
  a->prepareToPlay(48000, 480);
  juce::AudioBuffer<float> b(2, 480);
  const auto run = [&](int blocks, bool bypass, juce::MidiBuffer m = {}) { float v = 0; for (int i = 0; i < blocks; i++) { if (bypass) a->processBlockBypassed(b, m); else a->processBlock(b, m); m.clear(); v = std::fmax(v, b.getMagnitude(0, 480)); } return v; };
  juce::MidiBuffer on, off;
  on.addEvent(juce::MidiMessage::noteOn(1, 60, (juce::uint8) 100), 0); off.addEvent(juce::MidiMessage::noteOff(1, 60), 0);
  a->par(P_HALT).put(parInfo(P_HALT).hi); a->par(P_FORGET).put(0); // this note stays as long as the key is down
  EXPECT(run(30, false, on) > .05);
  EXPECT(run(5, true, off) == 0);
  EXPECT(run(50, false) == 0);
  EXPECT(run(30, false, on) > .05);
}
TEST("window: a change from the page of an old sound does not go into a new one") {
  auto a = make();
  uint32_t seen = a->revision();
  EXPECT(a->setPreset(Json::parse(R"({"set":{},"root":40})"), {}, false, false, &seen) && seen == a->revision() && a->preset()["root"].num() == 40);
  a->setPreset(Json::parse(R"({"set":{},"root":50})"), {}, true, false); // the host opens a project
  EXPECT(!a->setPreset(Json::parse(R"({"set":{},"root":41})"), {}, false, false, &seen) && seen != a->revision() && a->preset()["root"].num() == 50);
}
TEST("window: the normal size fits on the screen") {
  const auto size = [](int w, int h, juce::Point<int> s = {}) { return windowSize(s, {0, 0, w, h}); };
  EXPECT(size(1920, 1040) == juce::Point<int>(1240, 780));
  for (const auto& s : {juce::Point<int>(1366, 728), {1280, 680}, {1024, 728}}) { const auto p = size(s.x, s.y); EXPECT(p.x < s.x && p.y < s.y - 60 && p.x >= 640 && p.y >= 460); } // small notebook, Full HD at 150 %
  EXPECT(size(1920, 1040, {900, 600}) == juce::Point<int>(900, 600)); // the size from the project
  EXPECT(size(1280, 680, {1800, 1000}).y < 680);                      // from a larger screen
  EXPECT(windowSize({}, {}) == juce::Point<int>(1240, 780));          // the screen is not known
}
int main(int argc, char** argv) { const juce::ScopedJuceInitialiser_GUI gui; return check::run(argc, argv); }

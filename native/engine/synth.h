// The instrument: MIDI, MPE, sequencer, parameters of the host and the block sizes around the player. No JUCE here.
// Times: the player works in blocks of 16 samples. An event at the sample h of the host belongs to the block floor(h / 16). The kick comes LEAD samples later, and the
// output is 15 samples behind, so that all events of a block are known. The latency is LEAD + 15 − (h mod 16), and the host gets LEAD + 8. The size of the blocks of the host has no effect.
#pragma once
#include "patch.h"
#include "player.h"
#include "queue.h"

namespace pes {
// parameters of the host: first all targets of the modulation (the same numbers as P_… and T_…), then these
enum { PAR_MAC1 = ND, PAR_SEQ = ND + 4, PAR_MPE, NPAR };
struct ParInfo { std::string id, name; enum Kind { target, macro, toggle, choice } kind = target; std::vector<std::string> names; double lo = 0, hi = 1, def = 0; bool whole = false; };
const ParInfo& parInfo(int i);
int parOf(const std::string& id); // -1: unknown
double parToUnit(int i, double value), parFromUnit(int i, double unit); // position 0..1 ↔ value
std::string parText(int i, double value);
bool parValue(int i, const std::string& text, double& value);

struct Song { // melody from a MIDI file, as readMidi() in src/midi.js gives it
  std::vector<SongEvent> ev;  // f: number of the MIDI note, with the pitch of the preset at 48
  std::vector<std::vector<double>> x;
  double len = 4, bar = 4;
  Json json;
};
std::shared_ptr<const Song> songOf(const Json&); // nothing: wrong data

// all values of a sound that are not parameters of the host. The audio thread only reads it
struct Patch {
  std::shared_ptr<const Form> form;
  std::shared_ptr<const Mask> mask;
  std::shared_ptr<const Song> song;
  double body[H + 1]{};
  ModData mod;
  FxData fx;
  Step steps[16];
  int root = 48, kind = 0;
  double bpm = 60;
};
std::unique_ptr<Patch> patchOf(const Json& clean, std::shared_ptr<const Song> song);

struct MidiEvent { int pos; uint8_t b[3]; };
struct Transport { bool playing = false; double bpm = 0, ppq = 0; bool looping = false; double loopStart = 0, loopEnd = 0; }; // bpm 0: the host does not say
struct Command { enum Type : uint8_t { pad, off, panic } type = pad; int k = 1; double a = 3; bool hold = false; };      // from the user interface

class Synth : private EventSink {
public:
  explicit Synth(double sr, bool worker = true, int lead = 0); // lead 0: the normal value
  ~Synth() override;
  static int leadFor(double sr) { return std::max(SUB, (int) jsRound(sr * .0025 / SUB) * SUB); }
  int latency() const { return P_.lead() + SUB / 2; }
  // audio thread
  void offline(bool v) { P_.offline(v); }
  void patch(const Patch* p) { next_ = p; } // it must live until the next one is in use (patchInUse)
  const Patch* patchInUse() const { return patch_; }
  void reset();
  void process(float* L, float* R, int n, const MidiEvent* m, int nm, const Transport&, const double* par);
  void command(const Command&);
  // the host has switched the instrument off: silence, and no note stays. The wheels and the pedal go on
  void bypass(const MidiEvent* m, int nm);
  // for the picture: the audio thread writes, one other thread reads
  void watch(bool v) { watch_ = v; }
  void showAgain() { P_.showAgain(); } // the picture has lost its tables
  Queue<Event> events{4096};
  struct View { PlayerState s; double bpm = 0, beat = 0; bool playing = false; };
  Queue<View> views{6};
  Kernel& kernel() { return K_; }
  Player& player() { return P_; }
  int sounding() const;

private:
  void event(const Event& e) override { if (watch_.load(std::memory_order_relaxed)) events.push(e); }
  void update(const double* par, double bpm);
  void smooth(bool now);
  void midi(const uint8_t* b);
  void noteOn(int c, int n, int vel);
  void noteOff(int c, int n);
  void express(int c);
  void zone(bool upper, int members);
  void lift(int c);
  void endKey(int key);
  void stop(int ring);
  int place(bool top, double at);
  void start(int ring, Hit& h);
  void allOff();
  void step(int i);
  void play(const SongEvent&);
  void seek(double beat);
  void sequence(double beats, double perSample);
  void silence();

  const double sr_;
  Kernel K_;
  Fx fx_;
  Player P_;
  std::atomic<bool> watch_{false};
  const Patch *patch_ = nullptr, *next_ = nullptr;
  Patch empty_;
  double par_[NPAR], bpm_ = 0;
  bool first_ = true, asleep_ = false;
  Values v_, goal_;
  ModData mod_;
  FxData fxd_;
  Part part_;
  // blocks
  int64_t pos_ = 0;
  float bl_[SUB]{}, br_[SUB]{};
  int shown_ = 0;
  View view_;
  // keys
  struct Channel { double bend = 0, range = 2, press = -1, timb = .5; int rpn[2] = {127, 127}; bool pedal = false; } ch_[16];
  struct Voice { enum : uint8_t { idle, down, pedal, song } s = idle; int c = 0, n = 0; int64_t t = 0, end = 0; } vo_[VOICES];
  bool mpe_ = false, mpeOn_ = false;
  // transport
  bool playing_ = false, seqOn_ = false;
  double beat_ = 0;
  int64_t next16_ = 0, last16_ = INT64_MIN, lastAt_ = 0;
  double cycle_ = 0;
  int songAt_ = 0;
};
} // namespace pes

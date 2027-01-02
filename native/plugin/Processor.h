// VST3 plugin and program for Windows: the instrument of engine/synth.h in JUCE.
#pragma once
#include "Parameter.h"
#include <array>

class Processor final : public juce::AudioProcessor {
public:
  Processor();
  ~Processor() override;

  const juce::String getName() const override { return JucePlugin_Name; }
  bool acceptsMidi() const override { return true; }
  bool producesMidi() const override { return false; }
  bool supportsMPE() const override { return true; }
  double getTailLengthSeconds() const override;
  int getNumPrograms() override { return 1; }
  int getCurrentProgram() override { return 0; }
  void setCurrentProgram(int) override {}
  const juce::String getProgramName(int) override { return "Default"; } // the validator of Steinberg wants a name
  void changeProgramName(int, const juce::String&) override {}
  bool isBusesLayoutSupported(const BusesLayout& l) const override { return l.getMainInputChannels() == 0 && (l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo() || l.getMainOutputChannelSet() == juce::AudioChannelSet::mono()); }
  void prepareToPlay(double sr, int block) override;
  void releaseResources() override {}
  void reset() override;
  void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
  using AudioProcessor::processBlock;
  void processBlockBypassed(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
  using AudioProcessor::processBlockBypassed;
  bool hasEditor() const override { return true; }
  juce::AudioProcessorEditor* createEditor() override;
  void getStateInformation(juce::MemoryBlock&) override;
  void setStateInformation(const void*, int) override;

  /* ---- for the user interface and the tests, not for the audio thread ---- */
  Parameter& par(int i) { return *par_[(size_t) i]; }
  // the sound in the format of the presets of the web version, with the values of the parameters
  pes::Json preset() const;
  // takes a sound. values: also the parameters. song: melody, Null = none.
  // seen: the revision that the sender knows. When there is a newer sound, nothing changes and the result is false; otherwise seen is the new revision
  bool setPreset(const pes::Json&, const pes::Json& song, bool values, bool tellHost, uint32_t* seen = nullptr);
  pes::Json song() const;
  uint32_t revision() const { return rev_; } // changes when setPreset() or the host gives a new sound
  // free data of the user interface that the project keeps (design, name of the preset)
  pes::Json ui() const;
  void setUi(const pes::Json&);
  juce::Point<int> size() const { const juce::ScopedLock l(data_); return size_; } // of the window, 0 = normal
  void setSize(juce::Point<int> s) { const juce::ScopedLock l(data_); size_ = s; }
  bool standalone() const { return wrapperType == wrapperType_Standalone; }
  // the user interface writes, the audio thread reads
  void command(const pes::Command& c) { commands_.push(c); }
  // events and values for the picture. Only one thread may read them. f gets the instrument, or is not called when there is none
  template <class F> void watch(F&& f) { const juce::ScopedLock l(swap_); if (synth_) f(*synth_); }
  void setWatched(bool);
  double sampleRate() const { return rate_; }
  std::atomic<double> shownBpm{60}; // tempo that the instrument uses now
  std::atomic<bool> hostPlays{false};

private:
  void publish();
  void readMidi(const juce::MidiBuffer&, int n);
  const pes::Patch* take();

  std::array<Parameter*, pes::NPAR> par_{};
  juce::CriticalSection data_, swap_; // data_: preset_, song_, ui_, patches. swap_: a new instrument (prepareToPlay)
  pes::Json preset_, songJson_, ui_;
  juce::Point<int> size_;
  std::shared_ptr<const pes::Song> song_;
  std::atomic<uint32_t> rev_{1};
  // patches: the audio thread says which ones it uses, all others are deleted by the thread that makes a new one
  std::vector<std::unique_ptr<pes::Patch>> patches_;
  std::atomic<const pes::Patch*> wanted_{nullptr}, now_{nullptr}, before_{nullptr};
  std::unique_ptr<pes::Synth> synth_;
  std::vector<pes::MidiEvent> midi_;
  pes::Queue<pes::Command> commands_{256};
  double rate_ = 0, beat_ = 0;
  bool watched_ = false, ran_ = false;

  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(Processor)
};

// One parameter of the host. It keeps the exact value of the user interface or of a preset; the host itself knows only the position 0..1 as a float.
#pragma once
#include "../engine/synth.h"
#include <juce_audio_processors/juce_audio_processors.h>

class Parameter final : public juce::AudioProcessorParameterWithID {
public:
  explicit Parameter(int i)
    : AudioProcessorParameterWithID(juce::ParameterID(pes::parInfo(i).id, 1), juce::String::fromUTF8(pes::parInfo(i).name.c_str())), index(i), info(pes::parInfo(i)), value_(info.def) {}
  double value() const { return value_.load(std::memory_order_relaxed); }
  // exact value, without a message to the host
  void put(double v) { value_.store(pes::clampTo(info.whole ? pes::jsRound(v) : v, info.lo, info.hi), std::memory_order_relaxed); }
  // the same with a message to the host
  void send(double v) { put(v); sendValueChangedMessageToListeners(getValue()); }

  float getValue() const override { return (float) pes::parToUnit(index, value()); }
  void setValue(float u) override {
    if (!(u >= 0 && u <= 1) || u == getValue()) return; // the host gives back what it has: the exact value stays
    const double v = pes::parFromUnit(index, u);
    if (info.whole || v == 0) { value_.store(v, std::memory_order_relaxed); return; }
    const double k = std::pow(10., 6 - std::ceil(std::log10(std::fabs(v)))); // six digits are enough: short numbers in the presets
    value_.store(pes::clampTo(std::round(v * k) / k, info.lo, info.hi), std::memory_order_relaxed);
  }
  float getDefaultValue() const override { return (float) pes::parToUnit(index, info.def); }
  int getNumSteps() const override { return info.whole ? (int) (info.hi - info.lo) + 1 : AudioProcessorParameter::getNumSteps(); }
  bool isDiscrete() const override { return info.whole; }
  bool isBoolean() const override { return info.kind == pes::ParInfo::toggle; }
  juce::String getText(float u, int n) const override {
    const double v = u == getValue() ? value() : pes::parFromUnit(index, u);
    const auto t = juce::String::fromUTF8(pes::parText(index, v).c_str());
    return n > 0 ? t.substring(0, n) : t;
  }
  float getValueForText(const juce::String& t) const override { double v = 0; return pes::parValue(index, t.trim().toStdString(), v) ? (float) pes::parToUnit(index, v) : getValue(); }

  const int index;
  const pes::ParInfo& info;
private:
  std::atomic<double> value_;
};

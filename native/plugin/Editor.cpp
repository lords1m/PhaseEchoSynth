#include "Editor.h"
juce::AudioProcessorEditor* makeEditor(Processor& p) { return new juce::GenericAudioProcessorEditor(p); }

#pragma once
#include "Processor.h"
juce::AudioProcessorEditor* makeEditor(Processor&);
// size of the window on a screen with this free area. wanted: the size from the project, 0 = normal
juce::Point<int> windowSize(juce::Point<int> wanted, juce::Rectangle<int> screen);

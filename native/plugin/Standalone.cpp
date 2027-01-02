// The program for Windows: the plugin in a window of its own. The button "Options" has the sound device and the MIDI inputs.
#include <juce_audio_plugin_client/detail/juce_CheckSettingMacros.h>
#include <juce_audio_plugin_client/detail/juce_IncludeSystemHeaders.h>
#include <juce_audio_plugin_client/detail/juce_IncludeModuleHeaders.h>
#include <juce_gui_basics/native/juce_WindowsHooks_windows.h>
#include <juce_audio_plugin_client/detail/juce_PluginUtilities.h>
#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_gui_extra/juce_gui_extra.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_audio_plugin_client/Standalone/juce_StandaloneFilterWindow.h>

class Program final : public juce::JUCEApplication {
public:
  Program() {
    juce::PropertiesFile::Options o;
    o.applicationName = JucePlugin_Name;
    o.filenameSuffix = ".settings";
   #if JUCE_WINDOWS
    o.folderName = JucePlugin_Name;
   #else
    o.folderName = "~/.config";
   #endif
    settings_.setStorageParameters(o);
  }
  const juce::String getApplicationName() override { return JucePlugin_Name; }
  const juce::String getApplicationVersion() override { return JucePlugin_VersionString; }
  bool moreThanOneInstanceAllowed() override { return true; }
  void initialise(const juce::String&) override {
    auto* s = settings_.getUserSettings();
    const bool first = !s->containsKey("audioSetup"); // at the first start, all MIDI inputs are on
    window_ = std::make_unique<juce::StandaloneFilterWindow>(getApplicationName(), juce::Colours::black, std::make_unique<juce::StandalonePluginHolder>(s, false, juce::String(), nullptr, juce::Array<juce::StandalonePluginHolder::PluginInOuts>(), first));
    window_->setVisible(true);
  }
  void shutdown() override { window_ = nullptr; settings_.saveIfNeeded(); }
  void systemRequestedQuit() override {
    if (window_) window_->pluginHolder->savePluginState();
    if (juce::ModalComponentManager::getInstance()->cancelAllModalComponents()) juce::Timer::callAfterDelay(100, [] { if (auto* a = JUCEApplicationBase::getInstance()) a->systemRequestedQuit(); });
    else quit();
  }
private:
  juce::ApplicationProperties settings_;
  std::unique_ptr<juce::StandaloneFilterWindow> window_;
};
juce::JUCEApplicationBase* juce_CreateApplication();
juce::JUCEApplicationBase* juce_CreateApplication() { return new Program(); }

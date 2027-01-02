// Window of the plugin: the pages of the web version in a WebView. The bridge is src/native.js on the other side.
// When there is no WebView2 on the computer, the window has a message and simple controls. The sound does not need the WebView.
#include "Editor.h"
#include <BinaryData.h>
#include <cinttypes>
#include <juce_gui_extra/juce_gui_extra.h>

using namespace pes;
namespace {
#if JUCE_WINDOWS
constexpr auto BACKEND = juce::WebBrowserComponent::Options::Backend::webview2;
#else
constexpr auto BACKEND = juce::WebBrowserComponent::Options::Backend::defaultBackend; // for tests on other systems
#endif
constexpr int W0 = 1240, H0 = 780, WMIN = 640, HMIN = 460, FRAME_W = 24, FRAME_H = 84; // FRAME: what the window of a host needs around the plugin

/* ---- file with the presets of the user, for all instances ---- */
juce::File presetFile() {
  const auto other = juce::SystemStats::getEnvironmentVariable("PES_PRESETS", {}); // for the tests
  return (other.isNotEmpty() ? juce::File(other) : juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory).getChildFile("PhaseEchoSynth")).getChildFile("phase-echo-presets.json");
}

juce::File webFolder() { // the runtime keeps its own files here
#if JUCE_WINDOWS
  return juce::File::getSpecialLocation(juce::File::windowsLocalAppData).getChildFile("PhaseEchoSynth").getChildFile("WebView2");
#else
  return {};
#endif
}

/* ---- text for the page ---- */
void num(std::string& o, double v) { char b[32]; std::snprintf(b, sizeof b, "%.9g", std::isfinite(v) ? v : 0.); for (char* c = b; *c; c++) if (*c == ',') *c = '.'; o += b; }
void field(std::string& o, const char* name, double v) { if (o.back() != '{') o += ','; o += '"'; o += name; o += "\":"; num(o, v); }
void groups(std::string& o, const Event& e) { if (!e.nu) return; o += ",\"u\":["; for (int i = 0; i < e.nu; i++) { if (i) o += ','; num(o, e.u[i]); } o += ']'; }
void eventText(std::string& o, const Event& e, double sr) {
  o += '{';
  field(o, "at", e.at / sr);
  switch (e.type) {
    case Event::kick: field(o, "kick", e.ring); field(o, "view", e.id); field(o, "q", e.q * D); field(o, "A", e.A); field(o, "k", e.k); field(o, "keep", e.keep); field(o, "wipe", e.wipe); field(o, "sig", e.sig); field(o, "gam", e.gam); field(o, "f", e.f); field(o, "raw", e.raw); field(o, "ec", e.ec); field(o, "sine", e.sine); groups(o, e); break;
    case Event::step: field(o, "step", e.id); break;
    case Event::note: field(o, "note", e.id); break;
    case Event::panic: field(o, "panic", 1); break;
    case Event::gone: field(o, "gone", e.id); break;
    case Event::undo: field(o, "undo", e.ring); break;
    case Event::job: o += ",\"job\":{"; field(o, "ring", e.ring); field(o, "id", e.id); field(o, "q", e.q); field(o, "A", e.A); field(o, "k", e.k); field(o, "keep", e.keep); field(o, "raw", e.raw); field(o, "sig", e.sig); field(o, "gam", e.gam); field(o, "dif", e.dif); field(o, "sine", e.sine); field(o, "mute", e.mute); groups(o, e); o += '}'; break;
  }
  o += '}';
}
void shownText(std::string& o, const Shown& m) {
  bool any = false;
  for (const float u : m.u) any = any || u >= 0;
  o += "\"m\":{\"u\":";
  if (any) { o += '['; for (int i = 0; i < ND; i++) { if (i) o += ','; if (m.u[i] < 0) o += "null"; else num(o, m.u[i]); } o += ']'; } else o += "null";
  o += ",\"s\":[";
  for (size_t i = 0; i < std::size(m.s); i++) { if (i) o += ','; num(o, m.s[i]); }
  o += "],\"ph\":[";
  for (int i = 0; i < 3; i++) { if (i) o += ','; num(o, m.ph[i]); }
  o += "],\"rn\":"; num(o, m.rn); o += ",\"age\":"; num(o, m.age); o += ",\"rel\":"; num(o, m.rel); o += ",\"gate\":"; num(o, m.gate);
  o += '}';
}
void stateText(std::string& o, const PlayerState& s) {
  o += '{';
  field(o, "lvl", s.level); field(o, "fx", s.fx);
  o += ","; shownText(o, s.m); o += ",\"rings\":[";
  for (int i = 0; i < s.count; i++) {
    const RingState& r = s.ring[i];
    if (i) o += ',';
    o += '{';
    field(o, "n", r.n); field(o, "s", r.s); field(o, "al", r.al); field(o, "f", r.f); field(o, "held", r.held); field(o, "wait", r.wait); field(o, "lv", r.lv);
    o += ','; shownText(o, r.m);
    o += '}';
  }
  o += "]}";
}
juce::String ascii(const std::string& json) { // other characters as \u…: see src/native.js
  juce::String o;
  o.preallocateBytes(json.size() + 64);
  bool plain = true;
  for (const char c : json) plain = plain && (unsigned char) c < 127;
  if (plain) return juce::String(json.data(), json.size());
  const auto s = juce::String::fromUTF8(json.data(), (int) json.size());
  const auto add = [&](unsigned u) { char b[16]; std::snprintf(b, sizeof b, "\\u%04x", u); o += b; };
  for (auto p = s.getCharPointer(); !p.isEmpty();) { const auto c = (unsigned) p.getAndAdvance(); if (c < 127) o += (juce::juce_wchar) c; else if (c < 0x10000) add(c); else { add(0xd800 + ((c - 0x10000) >> 10)); add(0xdc00 + ((c - 0x10000) & 0x3ff)); } }
  return o;
}
juce::String utf8(const std::string& s) { return juce::String::fromUTF8(s.data(), (int) s.size()); }

/* ---- WebView ---- */
class Page final : public juce::WebBrowserComponent {
public:
  using WebBrowserComponent::WebBrowserComponent;
  bool pageAboutToLoad(const juce::String& url) override { // other addresses go to the browser of the user
    if (url.startsWith(getResourceProviderRoot()) || url.startsWith("about:") || url.startsWith("blob:") || url.startsWith("data:")) return true;
    if (url.startsWith("https://")) juce::URL(url).launchInDefaultBrowser();
    return false;
  }
  void newWindowAttemptingToLoad(const juce::String& url) override { if (url.startsWith("https://")) juce::URL(url).launchInDefaultBrowser(); }
};

class Editor final : public juce::AudioProcessorEditor, private juce::Timer {
public:
  explicit Editor(Processor& p) : AudioProcessorEditor(p), p_(p) {
    auto& displays = juce::Desktop::getInstance().getDisplays();
    const auto* screen = displays.getDisplayForPoint(juce::Desktop::getInstance().getMainMouseSource().getScreenPosition()); // the user has just opened the window there
    if (!screen) screen = displays.getPrimaryDisplay();
    const auto size = windowSize(p.size(), screen ? screen->userBounds.toNearestInt() : juce::Rectangle<int>());
    setResizable(true, true);
    setResizeLimits(WMIN, HMIN, 5000, 4000);
    const auto options = juce::WebBrowserComponent::Options()
      .withBackend(BACKEND)
      .withWinWebView2Options(juce::WebBrowserComponent::Options::WinWebView2().withUserDataFolder(webFolder()).withStatusBarDisabled().withBackgroundColour(juce::Colours::black))
      .withKeepPageLoadedWhenBrowserIsHidden()
      .withNativeIntegrationEnabled()
      .withEventListener("page", [this](const juce::var& v) { receive(v); })
      .withResourceProvider([](const juce::String& url) { return resource(url); });
    if (juce::SystemStats::getEnvironmentVariable("PES_NO_WEBVIEW", {}).isEmpty() && juce::WebBrowserComponent::areOptionsSupported(options)) {
      page_ = std::make_unique<Page>(options);
      addAndMakeVisible(*page_);
      page_->goToURL(juce::WebBrowserComponent::getResourceProviderRoot());
    } else simple("This computer does not have the Microsoft Edge WebView2 Runtime. The normal window of PhaseEchoSynth needs it.");
    setSize(size.x, size.y);
    p_.setWatched(page_ != nullptr);
    startTimerHz(60);
  }
  ~Editor() override { stopTimer(); endGestures(); p_.setWatched(false); page_ = nullptr; }
  void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xff15181c)); }
  void resized() override {
    p_.setSize({getWidth(), getHeight()});
    auto r = getLocalBounds();
    if (page_) page_->setBounds(r);
    if (controls_) { auto t = r.removeFromTop(96).reduced(14, 8); link_.setBounds(t.removeFromBottom(24)); text_.setBounds(t); controls_->setBounds(r); }
  }

private:
  static std::optional<juce::WebBrowserComponent::Resource> resource(const juce::String& url) {
    const auto path = url.upToFirstOccurrenceOf("?", false, false).upToFirstOccurrenceOf("#", false, false);
    const auto make = [](const char* d, int n) { std::vector<std::byte> v((size_t) n); std::memcpy(v.data(), d, v.size()); return juce::WebBrowserComponent::Resource{std::move(v), "text/html"}; };
    if (path == "/" || path.isEmpty() || path.endsWith("/index.html")) return make(BinaryData::index_html, BinaryData::index_htmlSize);
    if (path.endsWith("/info.html")) return make(BinaryData::info_html, BinaryData::info_htmlSize);
    return std::nullopt;
  }
  void simple(const juce::String& why) {
    page_ = nullptr;
    text_.setText(why + " The sound works also without it. Install the runtime, then open this window again. Until then, you have these simple controls.", juce::dontSendNotification);
    text_.setJustificationType(juce::Justification::topLeft);
    text_.setColour(juce::Label::textColourId, juce::Colours::white);
    text_.setMinimumHorizontalScale(1);
    link_.setButtonText("Download the WebView2 Runtime from Microsoft");
    link_.setURL(juce::URL("https://developer.microsoft.com/microsoft-edge/webview2/"));
    link_.setJustificationType(juce::Justification::centredLeft);
    controls_ = std::make_unique<juce::GenericAudioProcessorEditor>(p_);
    addAndMakeVisible(text_); addAndMakeVisible(link_); addAndMakeVisible(*controls_);
    resized();
  }

  /* ---- to the page ---- */
  void send(const std::string& json) { if (page_) page_->emitEventIfBrowserIsVisible("engine", ascii(json)); }
  void load() {
    Json o = Json::object(), par = Json::object();
    rev_ = p_.revision(); // first: when a newer sound comes now, the next tick loads again
    for (int i = 0; i < NPAR; i++) { shown_[i] = p_.par(i).value(); par.set(parInfo(i).id, shown_[i]); }
    readList();
    o.set("m", "load"); o.set("plugin", !p_.standalone()); o.set("preset", p_.preset()); o.set("song", p_.song()); o.set("ui", p_.ui()); o.set("par", par); o.set("lib", list_.toStdString()); o.set("bpm", p_.shownBpm.load());
    send(o.write());
  }
  void say(const juce::String& t) { Json o = Json::object(); o.set("m", "say"); o.set("text", t.toStdString()); send(o.write()); }
  void timerCallback() override {
    if (!page_) return;
    if (!ready_) { // a WebView that does not work must not take the controls away
      if (isShowing() && ++waited_ > 60 * 30) { p_.setWatched(false); simple("The WebView2 Runtime on this computer does not show the page."); }
      return;
    }
    if (rev_ != p_.revision()) load();
    Json par = Json::object();
    bool any = false;
    for (int i = 0; i < NPAR; i++) { const double v = p_.par(i).value(); if (v != shown_[i]) { shown_[i] = v; par.set(parInfo(i).id, v); any = true; } }
    if (any) { Json o = Json::object(); o.set("m", "par"); o.set("par", par); send(o.write()); }
    live();
    if (++ticks_ % 60 == 0 && changed()) { const auto old = list_; readList(); if (list_ != old) sendList(); }
    if (!touch_ && !gestures_.empty() && ++idle_ > 20) endGestures();
  }
  void live() {
    const bool visible = isShowing();
    std::string ev;
    bool any = false;
    double sr = 48000;
    p_.watch([&](Synth& s) {
      sr = p_.sampleRate();
      int n = 0;
      for (Event e; s.events.pop(e);) { any = true; n++; if (!visible) continue; if (!ev.empty()) ev += ','; eventText(ev, e, sr); }
      if (n >= 4000) lost_ = true; // the queue was full
      while (s.views.pop(view_)) any = true;
      if (visible && any && (lost_ || n >= 4000)) s.showAgain(); // the page starts its picture again
    });
    if (!visible) { lost_ = lost_ || any; return; }
    if (!any) return;
    std::string o = "{\"m\":\"live\"";
    field(o, "t", view_.s.time); field(o, "lat", .01 + 2. * p_.getBlockSize() / sr); field(o, "bpm", p_.shownBpm.load()); field(o, "runs", p_.standalone() ? p_.par(PAR_SEQ).value() : (double) p_.hostPlays.load()); field(o, "lost", lost_);
    o += ",\"ev\":[" + ev + "],\"st\":";
    stateText(o, view_.s);
    o += '}';
    lost_ = false;
    send(o);
  }

  /* ---- from the page ---- */
  void receive(const juce::var& v) {
    bool ok = false;
    const Json o = Json::parse(v.toString().toStdString(), &ok);
    if (!ok) return;
    const std::string m = o["m"].str();
    if (m == "ready") { ready_ = true; lost_ = true; load(); }
    else if ((m == "par" || m == "preset" || m == "ui") && rev_ != p_.revision()) load(); // the host has opened another sound: this message is about the old one
    else if (m == "par") for (int i = 0; i < NPAR; i++) {
      const Json& x = o["par"][parInfo(i).id.c_str()];
      if (!x.isNumber() || !std::isfinite(x.num())) continue;
      Parameter& q = p_.par(i);
      if (std::find(gestures_.begin(), gestures_.end(), i) == gestures_.end()) { gestures_.push_back(i); q.beginChangeGesture(); }
      q.send(x.num());
      shown_[i] = x.num() == q.value() ? q.value() : std::nan(""); // not equal: the page gets the corrected value
      idle_ = 0;
    } else if (m == "preset") { // everything that is not a parameter
      const Json& s = o["song"];
      if (!p_.setPreset(o["preset"], s.isObject() || (s.isNull() && o.has("song")) ? s : p_.song(), false, false, &rev_)) return load();
      p_.updateHostDisplay(juce::AudioProcessorListener::ChangeDetails().withNonParameterStateChanged(true));
    } else if (m == "hit") p_.command({Command::pad, (int) o["k"].num(1), o["a"].num(3), o["hold"].truthy()});
    else if (m == "off") p_.command({Command::off});
    else if (m == "touch") { touch_ = o["on"].truthy(); if (!touch_) endGestures(); }
    else if (m == "size") setSize(juce::jlimit(WMIN, 5000, (int) o["w"].num(W0)), juce::jlimit(HMIN, 4000, (int) o["h"].num(H0)));
    else if (m == "ui") p_.setUi(o["ui"]);
    else if (m == "lib") writeList(o["text"].str(), o["base"].str());
    else if (m == "export") save(utf8(o["text"].str()));
  }
  void endGestures() { for (const int i : gestures_) p_.par(i).endChangeGesture(); gestures_.clear(); idle_ = 0; }

  /* ---- files ---- */
  bool changed() const { const auto f = presetFile(); return f.getLastModificationTime() != listTime_ || f.getSize() != listSize_; }
  void readList() { const auto f = presetFile(); listTime_ = f.getLastModificationTime(); listSize_ = f.getSize(); list_ = f.existsAsFile() ? f.loadFileAsString() : juce::String("[]"); }
  void sendList() { Json o = Json::object(); o.set("m", "lib"); o.set("text", list_.toStdString()); send(o.write()); }
  // mine: the list of the page, base: the list before its change. Another instance can have changed the file in the meantime
  void writeList(const std::string& mine, const std::string& base) {
    const auto f = presetFile();
    bool ok = !f.getParentDirectory().createDirectory().failed();
    juce::String t = utf8(mine);
    if (ok) {
      juce::InterProcessLock lock("PhaseEchoSynth-presets");
      const bool held = lock.enter(2000); // a program that hangs must not stop this one
      if (f.existsAsFile()) if (const auto now = f.loadFileAsString(); now != utf8(base) && now != t) {
        bool good = false;
        const Json other = Json::parse(now.toStdString(), &good);
        if (good) t = utf8(mergeLists(Json::parse(base), Json::parse(mine), other).write());
      }
      ok = f.replaceWithText(t, false, false, "\n");
      if (held) lock.exit();
    }
    if (!ok) { say("The presets could not be written to " + f.getFullPathName()); return; }
    list_ = t; listTime_ = f.getLastModificationTime(); listSize_ = f.getSize();
    if (t != utf8(mine)) sendList();
  }
  void save(const juce::String& t) {
    chooser_ = std::make_unique<juce::FileChooser>("Export all presets", juce::File::getSpecialLocation(juce::File::userDocumentsDirectory).getChildFile("phase-echo-presets.json"), "*.json");
    chooser_->launchAsync(juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::canSelectFiles | juce::FileBrowserComponent::warnAboutOverwriting, [self = juce::Component::SafePointer<Editor>(this), t](const juce::FileChooser& c) {
      const auto f = c.getResult();
      if (self && f != juce::File()) self->say(f.replaceWithText(t, false, false, "\n") ? "The presets are in " + f.getFullPathName() : "The file could not be written.");
    });
  }

  Processor& p_;
  std::unique_ptr<Page> page_;
  std::unique_ptr<juce::GenericAudioProcessorEditor> controls_;
  juce::Label text_;
  juce::HyperlinkButton link_;
  std::unique_ptr<juce::FileChooser> chooser_;
  Synth::View view_;
  double shown_[NPAR]{};
  uint32_t rev_ = 0;
  std::vector<int> gestures_;
  juce::String list_;
  juce::Time listTime_;
  juce::int64 listSize_ = 0;
  bool ready_ = false, lost_ = false, touch_ = false;
  int waited_ = 0, ticks_ = 0, idle_ = 0;
};
} // namespace
juce::Point<int> windowSize(juce::Point<int> s, juce::Rectangle<int> screen) {
  if (s.x <= 0 || s.y <= 0) s = {W0, H0};
  if (!screen.isEmpty()) s = {juce::jmin(s.x, screen.getWidth() - FRAME_W), juce::jmin(s.y, screen.getHeight() - FRAME_H)};
  return {juce::jlimit(WMIN, 5000, s.x), juce::jlimit(HMIN, 4000, s.y)};
}
juce::AudioProcessorEditor* makeEditor(Processor& p) { return new Editor(p); }

// Test of the window with a simple host: the page in the WebView, the bridge and the instrument together.
// PES_PRESETS: folder for the presets, so that the test does not touch yours. PES_PICTURE: command that saves a picture of the screen, %s = name of the file.
#include "check.h"
#include "../plugin/Processor.h"
#include <cmath>
#include <iostream>
#include <juce_gui_extra/juce_gui_extra.h>
#include <thread>
using namespace pes;

static std::string picture(const char* name) {
  const auto c = juce::SystemStats::getEnvironmentVariable("PES_PICTURE", {});
  if (c.isNotEmpty() && std::system(c.replace("%s", name).toRawUTF8())) return "no picture";
  return {};
}
template <class F> static auto onMain(F&& f) { // the test has a thread of its own
  using R = decltype(f());
  std::optional<R> r;
  juce::WaitableEvent done;
  juce::MessageManager::callAsync([&] { r = f(); done.signal(); });
  done.wait(-1);
  return *r;
}
// a machine without a graphics card needs more time: PES_SLOW=8 waits up to 8 times as long
static int slow() { static const int v = juce::jmax(1, juce::SystemStats::getEnvironmentVariable("PES_SLOW", "1").getIntValue()); return v; }
struct Head final : juce::AudioPlayHead { PositionInfo p; juce::Optional<PositionInfo> getPosition() const override { return p; } };
struct Host : juce::AudioProcessorListener {
  std::unique_ptr<Processor> p;
  std::unique_ptr<juce::AudioProcessorEditor> e;
  std::unique_ptr<juce::DocumentWindow> w;
  Head head;
  std::atomic<bool> stop{false}, play{false};
  std::atomic<double> bpm{120}, level{0}, longest{0};
  std::atomic<int> begins{0}, ends{0}, values{0}, data{0}; // data: the plugin says that its project has changed
  juce::CriticalSection lock;
  std::vector<juce::MidiMessage> midi;
  std::thread audio;
  Host() {
    onMain([&] { juce::AudioProcessor::setTypeOfNextNewPlugin(juce::AudioProcessor::wrapperType_VST3); p = std::make_unique<Processor>(); juce::AudioProcessor::setTypeOfNextNewPlugin(juce::AudioProcessor::wrapperType_Undefined); p->setPlayHead(&head); p->addListener(this); p->setRateAndBufferSizeDetails(48000, 256); p->prepareToPlay(48000, 256); return 0; });
    audio = std::thread([this] {
      juce::AudioBuffer<float> b(2, 256);
      auto next = std::chrono::steady_clock::now();
      double ppq = 0;
      while (!stop) {
        juce::MidiBuffer m;
        { const juce::ScopedLock l(lock); for (auto& x : midi) m.addEvent(x, 0); midi.clear(); }
        if (!play) ppq = 0;
        head.p.setIsPlaying(play); head.p.setBpm(bpm.load()); head.p.setPpqPosition(ppq);
        const auto a = std::chrono::steady_clock::now();
        p->processBlock(b, m);
        longest = std::max(longest.load(), std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - a).count());
        level = std::max((double) b.getMagnitude(0, 256), level * .97);
        ppq += 256 / 48000. * bpm / 60;
        next += std::chrono::microseconds(5333);
        std::this_thread::sleep_until(next);
      }
    });
  }
  ~Host() override { stop = true; audio.join(); onMain([&] { close(); p->removeListener(this); p = nullptr; return 0; }); }
  void open() {
    onMain([&] {
      e.reset(p->createEditorAndMakeActive());
      w = std::make_unique<juce::DocumentWindow>("Test", juce::Colours::black, 0);
      w->setUsingNativeTitleBar(true); w->setContentNonOwned(e.get(), true); w->setTopLeftPosition(0, 0); w->setVisible(true); w->toFront(true);
      return 0;
    });
  }
  int close() { if (w) w->clearContentComponent(); w = nullptr; if (e) p->editorBeingDeleted(e.get()); e = nullptr; return 0; }
  void audioProcessorParameterChanged(juce::AudioProcessor*, int, float) override { values++; }
  void audioProcessorChanged(juce::AudioProcessor*, const ChangeDetails& c) override { data += c.nonParameterStateChanged; }
  void audioProcessorParameterChangeGestureBegin(juce::AudioProcessor*, int) override { begins++; }
  void audioProcessorParameterChangeGestureEnd(juce::AudioProcessor*, int) override { ends++; }
  void note(int n, bool on) { const juce::ScopedLock l(lock); midi.push_back(on ? juce::MidiMessage::noteOn(1, n, (juce::uint8) 110) : juce::MidiMessage::noteOff(1, n)); }
  // value of a JavaScript expression in the page, as text
  std::string js(const std::string& code) {
    auto r = std::make_shared<std::pair<juce::WaitableEvent, std::string>>();
    const bool sent = onMain([&] {
      juce::WebBrowserComponent* page = nullptr;
      for (auto* c : e->getChildren()) if (auto* x = dynamic_cast<juce::WebBrowserComponent*>(c)) page = x;
      if (!page) return false;
      page->evaluateJavascript("String((()=>{try{return " + juce::String::fromUTF8(code.c_str()) + "}catch(e){return 'error: '+e}})())", [r](const juce::WebBrowserComponent::EvaluationResult& v) { r->second = v.getResult() ? v.getResult()->toString().toStdString() : "no result"; r->first.signal(); });
      return true;
    });
    if (!sent) return "no WebView";
    return r->first.wait(3000. * slow()) ? r->second : "no answer";
  }
  bool until(const std::string& code, const std::string& want = "true", int ms = 6000) {
    std::string v;
    const auto t0 = std::chrono::steady_clock::now();
    while (std::chrono::steady_clock::now() - t0 < std::chrono::milliseconds(ms * slow())) { v = js(code); if (v == want) return true; std::this_thread::sleep_for(std::chrono::milliseconds(50)); }
    std::cout << "    " << code << " is " << v << ", not " << want << std::endl;
    return false;
  }
  bool becomes(const std::function<bool()>& f, int ms = 4000) { for (int t = 0; t < ms * slow(); t += 20) { if (f()) return true; std::this_thread::sleep_for(std::chrono::milliseconds(20)); } return false; }
};
static const std::string TEMPTEXT = "document.querySelector('#c-temp output').textContent";

// selects a design in the menu
static std::string design(const std::string& d) { return "(()=>{const s=document.getElementById('dsg');s.value='" + d + "';s.dispatchEvent(new Event('change'));return document.body.dataset.d})()"; }
static const std::string STEPS = "document.getElementById('play').textContent+' '+document.getElementById('play').getAttribute('aria-pressed')";

static void start(Host& h) { h.open(); EXPECT(h.until("!!document.getElementById('grip')", "true", 25000)); } // the page has the data of the instrument
static void choose(Host& h, const char* v) { h.js(std::string("(()=>{const e=document.getElementById('preset');e.value='") + v + "';e.dispatchEvent(new Event('change'))})()"); }
static void rust(Host& h) { // pattern with modulation and effects: data that are not parameters
  choose(h, "15");
  EXPECT(h.becomes([&] { const auto o = h.p->preset(); return o["fx"]["dType"].str() == "fold" && o["mod"]["con"].size() == 3 && o["form"].str() == "saw"; }));
  EXPECT(h.becomes([&] { return std::fabs(h.p->par(parOf("fCut")).value() - 420) < 1e-6; }));
  std::this_thread::sleep_for(std::chrono::milliseconds(300 * slow()));
}
TEST("controls: automation in both directions, notes, steps with the host") {
  Host h;
  start(h);
  EXPECT(h.js(STEPS) == "Steps false");
  // host → page
  onMain([&] { h.p->par(P_TEMP).setValueNotifyingHost(.9f); return 0; });
  EXPECT(h.until(TEMPTEXT, parText(P_TEMP, h.p->par(P_TEMP).value())));
  // page → host, with the marks for the automation
  const int b0 = h.begins;
  const double v0 = h.p->par(P_PICK).value();
  h.js("document.getElementById('c-pick').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}))");
  EXPECT(h.becomes([&] { return h.p->par(P_PICK).value() > v0; }));
  EXPECT(h.becomes([&] { return h.begins == b0 + 1 && h.ends == h.begins; }));
  EXPECT(h.until("document.querySelector('#c-pick output').textContent", parText(P_PICK, h.p->par(P_PICK).value())));
  // a note that stays. The host stands still for a moment, and the page begins its preview: after that, it shows the sound again and not the preview
  onMain([&] { h.p->par(P_FORGET).put(0); h.p->par(P_HALT).put(parInfo(P_HALT).hi); return 0; });
  h.note(57, true);
  EXPECT(h.until("document.getElementById('state').textContent", "sound"));
  onMain([] { std::this_thread::sleep_for(std::chrono::milliseconds(2500)); return 0; });
  EXPECT_MSG(h.level > .02, std::to_string(h.level));
  EXPECT(h.until("document.getElementById('state').textContent", "sound"));
  h.note(57, false);
  EXPECT(h.becomes([&] { return h.level < 1e-3; }, 9000));
  // a pattern: its data come to the instrument, and the sequencer stays off
  choose(h, "1");
  EXPECT(h.becomes([&] { return h.p->preset()["bpm"].num() == 125; }));
  EXPECT(h.becomes([&] { return std::fabs(h.p->par(P_TEMP).value() - 2.2) < 1e-9; }));
  EXPECT(h.p->preset()["steps"][0]["a"].num() == 9 && h.p->preset()["root"].num() == 36 && h.p->par(PAR_SEQ).value() == 0);
  // note: sound, and the picture shows this note
  EXPECT(h.level < 1e-3);
  h.note(69, true);
  EXPECT(h.becomes([&] { return h.level > .02; }));
  EXPECT(h.until("document.getElementById('state').textContent", "sound"));
  h.note(69, false);
  EXPECT(h.until("document.getElementById('state').textContent!=='sound'", "true", 9000));
  // steps with the transport of the host
  h.js("document.getElementById('play').click()");
  EXPECT(h.becomes([&] { return h.p->par(PAR_SEQ).value() == 1; }));
  EXPECT(h.until(STEPS, "Steps true"));
  EXPECT(h.becomes([&] { return h.level < .02; })); // the host does not play
  h.play = true;
  EXPECT(h.until("!!document.querySelector('.st.now')"));
  EXPECT(h.until("+document.getElementById('bpm').value", "120"));
  h.bpm = 90;
  EXPECT(h.until("+document.getElementById('bpm').value", "90"));
  // the automation switches the steps off
  onMain([&] { h.p->par(PAR_SEQ).setValueNotifyingHost(0); return 0; });
  EXPECT(h.until(STEPS, "Steps false"));
  h.play = false;
  std::printf("    longest block %.2f ms of 5.33 ms\n", h.longest.load());
}
TEST("edits: pitch and steps with the sequencer off, a held control, the panel during automation") {
  Host h;
  start(h);
  // the page has no other reason to send these two
  h.js("document.getElementById('up').click()");
  EXPECT(h.becomes([&] { return h.p->preset()["root"].num() == 49; }));
  h.js("document.querySelectorAll('.st')[5].click()");
  EXPECT(h.becomes([&] { return h.p->preset()["steps"][5].isObject(); }));
  // one control after the other: the automation goes on as long as you hold the second one, also without a movement
  h.js("(()=>{const E=Element.prototype;E.setPointerCapture=()=>{};E.hasPointerCapture=()=>true;window.ev=(t,y)=>document.getElementById('c-temp').dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,button:0,pointerId:1,clientX:60,clientY:y}));document.getElementById('c-pick').focus();ev('pointerdown',300);ev('pointermove',260)})()");
  EXPECT(h.becomes([&] { return h.begins == 1; }));
  std::this_thread::sleep_for(std::chrono::milliseconds(1200));
  EXPECT_MSG(h.ends == 0, std::to_string(h.ends));
  h.js("ev('pointerup',260)");
  EXPECT(h.becomes([&] { return h.ends == 1; }));
  // automation: new values, but the same buttons and lists
  h.js("(()=>{document.getElementById('modt').click();window.kept=[...document.querySelectorAll('#modb button,#modb select')]})()");
  EXPECT(h.until("document.querySelectorAll('#modb button,#modb select').length>3"));
  const std::string rate = "document.querySelector('#modb [data-k=rate] output').textContent";
  const int i = parOf("lfo1.rate");
  for (const float v : {.2f, .8f}) { onMain([&] { h.p->par(i).setValueNotifyingHost(v); return 0; }); EXPECT(h.until(rate, parText(i, h.p->par(i).value()))); }
  EXPECT(h.js("kept.length>3&&kept.every(e=>e.isConnected)") == "true");
}
TEST("open: the density moves again in a new window, a project changes nothing, melodies with the same name") {
  Host h;
  start(h);
  choose(h, "15");
  EXPECT(h.becomes([&] { return h.p->preset()["form"].str() == "saw"; }));
  onMain([&] { h.p->par(PAR_SEQ).setValueNotifyingHost(1); return 0; });
  h.play = true;
  std::this_thread::sleep_for(std::chrono::milliseconds(7000)); // now all tables of the steps are in the store
  onMain([&] { return h.close(); });
  start(h);
  EXPECT(h.until("(()=>{const c=document.querySelector('#w-bars canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]>40;return(window.seen||=new Set).add(n).size>4})()", "true", 8000));
  h.play = false;
  // the host opens two projects with different melodies of the same name. The page must not answer with a change
  const auto project = [&](int key) {
    juce::MemoryBlock m;
    onMain([&] {
      Processor p;
      p.setPreset(Json::parse("{\"set\":{\"temp\":0.3},\"form\":\"saw\",\"mask\":\"va\",\"root\":" + std::to_string(key) + "}"), Json::parse("{\"name\":\"Piano\",\"bpm\":100,\"len\":4,\"bar\":4,\"ev\":[{\"t\":0,\"d\":1,\"ring\":0,\"n\":" + std::to_string(key) + ",\"a\":3,\"v\":0.5}]}"), true, false);
      p.setUi(Json::parse(R"({"design":"glass","preset":"m0"})"));
      p.getStateInformation(m);
      return 0;
    });
    std::this_thread::sleep_for(std::chrono::milliseconds(300 * slow()));
    const int data = h.data, begins = h.begins;
    onMain([&] { h.p->setStateInformation(m.getData(), (int) m.getSize()); return 0; });
    EXPECT(h.until("document.getElementById('root').textContent", key > 48 ? "+" + std::to_string(key - 48) : "\xe2\x88\x92" + std::to_string(48 - key)));
    std::this_thread::sleep_for(std::chrono::milliseconds(500 * slow()));
    EXPECT_MSG(h.data == data && h.begins == begins, std::to_string(h.data - data) + " " + std::to_string(h.begins - begins));
  };
  project(50); project(45);
  const std::string v = h.js("document.getElementById('preset').value");
  EXPECT(h.js("document.getElementById('preset').selectedOptions[0].textContent") == "Piano");
  choose(h, "m0");
  EXPECT(h.becomes([&] { return h.p->song()["name"].str() != "Piano"; }));
  choose(h, v.c_str());
  EXPECT(h.becomes([&] { return h.p->song()["name"].str() == "Piano"; }));
  EXPECT_MSG(h.p->song()["ev"][0]["n"].num() == 45, h.p->song().write());
}
TEST("presets: file of the user") {
  Host h;
  start(h);
  rust(h);
  // own preset → file, in the format of the web version
  h.js("(()=>{document.getElementById('lib').click();document.getElementById('lbname').value='Test \\u00e4 \\ud83d\\ude00';document.getElementById('lbform').requestSubmit();document.getElementById('lb').close()})()");
  const auto file = juce::File(juce::SystemStats::getEnvironmentVariable("PES_PRESETS", {})).getChildFile("phase-echo-presets.json");
  EXPECT(h.becomes([&] { return file.existsAsFile() && file.loadFileAsString().contains(juce::String::fromUTF8("Test ä \xf0\x9f\x98\x80\"")); }));
  {
    const Json l = Json::parse(file.loadFileAsString().toStdString());
    EXPECT(l["app"].str() == "PhaseEchoSynth" && l["presets"].size() == 1);
    const Json p = cleanPreset(l["presets"][0]), q = h.p->preset();
    for (const char* k : {"set", "mod", "fx", "steps", "form", "mask", "kind", "root", "bpm"}) EXPECT_MSG(p[k] == q[k], k + (": " + p[k].write()) + "\n" + q[k].write());
  }
  // another program changes the file
  file.replaceWithText(file.loadFileAsString().replace("Test ", "Other "));
  EXPECT(h.until("[...document.querySelectorAll('#mine option')].some(o=>o.textContent==='Other \\u00e4 \\ud83d\\ude00')"));
  // another instance saves a preset at the same moment: both stay
  {
    const std::string one = R"({"id":"zz1","name":"Second window","set":{}})";
    onMain([&] {
      file.replaceWithText(file.loadFileAsString().replace("\"presets\":[", juce::String("\"presets\":[") + juce::String(one) + ","));
      return 0;
    });
    h.js("(()=>{document.getElementById('lib').click();document.getElementById('lbname').value='First window';document.getElementById('lbform').requestSubmit();document.getElementById('lb').close()})()");
    EXPECT(h.becomes([&] { return file.loadFileAsString().contains("First window"); }));
    EXPECT(file.loadFileAsString().contains("Second window"));
    EXPECT(h.until("['First window','Second window'].every(n=>[...document.querySelectorAll('#mine option')].some(o=>o.textContent===n))"));
  }
}
TEST("designs: pictures, close and open, project of the host") {
  Host h;
  start(h);
  rust(h);
  juce::MemoryBlock state;
  onMain([&] { h.p->getStateInformation(state); return 0; });
  std::cout << "    graphics: " << h.js("(()=>{const g=document.createElement('canvas').getContext('webgl2'),x=g&&g.getExtension('WEBGL_debug_renderer_info');return g?g.getParameter(x?x.UNMASKED_RENDERER_WEBGL:g.RENDERER):'no WebGL'})()") << std::endl;
  // four designs
  for (const char* d : {"accel", "orbit", "pins", "glass"}) {
    h.js(design(d));
    EXPECT(h.until("document.body.dataset.d", d)); EXPECT(h.until("!!document.querySelector('#c-temp output')"));
    h.note(57, true);
    std::this_thread::sleep_for(std::chrono::milliseconds(3000 * slow()));
    // the 3D scene is in the page: many different colours (an empty canvas has one)
    EXPECT(h.until("(()=>{const c=document.createElement('canvas'),s=document.getElementById('cv');c.width=120;c.height=80;const x=c.getContext('2d');x.drawImage(s,0,0,120,80);return new Set(new Uint32Array(x.getImageData(0,0,120,80).data.buffer)).size>200})()", "true", 10000));
    EXPECT(picture(d).empty());
    h.note(57, false);
  }
  // presets first, designs in a menu; the host sets the tempo; no value touches its ring; the panel shows most of the effects beside the picture
  EXPECT(h.js("[...document.getElementById('pick').children].map(e=>e.id||e.className).join()") == "lib,dsg,info");
  EXPECT(h.js("document.getElementById('bpm').disabled+' '+document.querySelector('.bpm').textContent.trim()") == "true Host tempo  BPM");
  h.js("document.getElementById('modt').click(),document.getElementById('mt-fx').click()");
  for (const char* d : {"glass", "orbit", "pins", "accel"}) {
    h.js(design(d));
    EXPECT_MSG(h.until("(()=>{const b=document.getElementById('modb').getBoundingClientRect(),p=document.getElementById('modp').getBoundingClientRect(),f=document.querySelector('.free').getBoundingClientRect();return[...document.querySelectorAll('.fx')].filter(e=>e.getBoundingClientRect().bottom<=b.bottom+8).length>=3&&f.width>200&&f.right<=p.left+1})()"), d);
    EXPECT_MSG(h.js("[...document.querySelectorAll('.dial')].every(e=>{const r=document.createRange();r.selectNodeContents(e.querySelector('output'));return r.getBoundingClientRect().width<e.querySelector('.t').getBoundingClientRect().width-8})") == "true", d);
  }
  h.js("document.getElementById('mt-lfo').click()");
  EXPECT(h.js("getComputedStyle(document.getElementById('modp'),'::after').content").find("More targets") != std::string::npos);
  h.js("document.getElementById('modt').click()");
  // small window: all controls are there without scrolling, and the picture comes back after the new size
  const auto size = onMain([&] { const juce::Point<int> s(h.e->getWidth(), h.e->getHeight()); h.e->setSize(900, 600); return s; });
  EXPECT(h.until("innerWidth", "900"));
  for (const char* d : {"accel", "orbit", "pins", "glass"}) {
    h.js(design(d));
    EXPECT_MSG(h.until("document.documentElement.scrollHeight<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth"), d);
  }
  EXPECT(picture("small").empty());
  onMain([&] { h.e->setSize(size.x, size.y); return 0; });
  // information page and back
  h.js(design("orbit"));
  h.js("document.getElementById('info').click()");
  EXPECT(h.until("!!document.getElementById('back')", "true", 9000));
  h.js("document.getElementById('back').click()");
  EXPECT(h.until("!!document.getElementById('grip')&&document.body.dataset.d", "orbit", 15000));
  // close and open: the window has the same design. Then the host opens a project
  onMain([&] { return h.close(); });
  h.open();
  EXPECT(h.until("!!document.getElementById('grip')&&document.body.dataset.d", "orbit", 25000));
  onMain([&] { h.p->par(P_TEMP).put(.5); h.p->setStateInformation(state.getData(), (int) state.getSize()); return 0; });
  EXPECT(h.until(TEMPTEXT, "0.30 Hz"));
  EXPECT(h.until("document.body.dataset.d", "glass"));
  EXPECT(h.js("document.getElementById('preset').selectedOptions[0].textContent") == "Rust drive");
  juce::MemoryBlock again;
  std::this_thread::sleep_for(std::chrono::milliseconds(700 * slow()));
  onMain([&] { h.p->getStateInformation(again); return 0; });
  EXPECT_MSG(state == again, state.toString().toStdString() + "\n" + again.toString().toStdString()); // the page changes nothing by itself
}
#if JUCE_LINUX
extern "C" int juce_gtkWebkitMain(int argc, const char* const* argv); // the WebView runs in a second process of this program
#endif
int main(int argc, char** argv) {
#if JUCE_LINUX
  if (argc >= 2 && std::string(argv[1]) == "--juce-gtkwebkitfork-child") return juce_gtkWebkitMain(argc, argv);
  juce::JUCEApplicationBase::createInstance = []() -> juce::JUCEApplicationBase* { return nullptr; }; // JUCE starts the second process only for a program of its own
#endif
  if (!juce::File::isAbsolutePath(juce::SystemStats::getEnvironmentVariable("PES_PRESETS", {})) || juce::File(juce::SystemStats::getEnvironmentVariable("PES_PRESETS", {})).getChildFile("phase-echo-presets.json").exists()) {
    std::printf("Set PES_PRESETS to an empty folder for the test, so that it does not touch your presets.\n");
    return 1;
  }
  const juce::ScopedJuceInitialiser_GUI gui;
  int result = 1;
  std::thread t([&] { result = check::run(argc, argv); juce::MessageManager::getInstance()->stopDispatchLoop(); });
  juce::MessageManager::getInstance()->runDispatchLoop();
  t.join();
  return result;
}

# PhaseEchoSynth for Windows: VST3 and program

The same synthesizer as in the browser, as a VST3 instrument and as a program (EXE) for Windows 10 and 11, 64 bit. Both come from the same C++ code. The user interface is the page of the web version in a WebView2; the page is in the file, and there is no server and no internet access.

Licences: [LICENSES.md](LICENSES.md). Read it before you pass on a build.

## Download

GitHub → **Actions → Native** → newest run → **Artifacts**:

| Artifact | Content |
|---|---|
| `PhaseEchoSynth-Setup` | Installer for the plugin and the program |
| `PhaseEchoSynth-VST3` | Plugin. Put the folder `PhaseEchoSynth.vst3` into `C:\Program Files\Common Files\VST3` |
| `PhaseEchoSynth-EXE` | Program, runs without an installation |
| `pictures` | Pictures of the windows from the test machine |

The files have no signature. Windows SmartScreen shows a warning at the first start: **More info → Run anyway**.

## Build on your computer

1. Install [Visual Studio 2022](https://visualstudio.microsoft.com/downloads/) (Community is enough) or its **Build Tools**, with the workload **Desktop development with C++**. It contains CMake.
2. Install [Git](https://git-scm.com/download/win) and [Node.js](https://nodejs.org/) 22 or newer.
3. Open **x64 Native Tools Command Prompt for VS 2022** from the Start menu and get the source code:
   ```
   git clone https://github.com/lords1m/PhaseEchoSynth.git
   cd PhaseEchoSynth
   ```
4. Get the parts of the page (three.js, fonts, esbuild):
   ```
   npm ci
   ```
5. Configure. The first time, CMake loads JUCE 8.0.15 and the WebView2 library:
   ```
   cmake -S native -B build -A x64
   ```
6. Build:
   ```
   cmake --build build --config Release --parallel
   ```
7. Test:
   ```
   npm test
   ctest --test-dir build -C Release --output-on-failure
   set PES_PRESETS=%TEMP%\pes-check-%RANDOM%
   build\Release\pes-check-window.exe
   ```
   The last program opens the window of the plugin in a small host and uses it for about one minute. Do not use the mouse in it. `PES_PRESETS` is a new folder for its presets; without it the program does not start, so that your own presets are safe.

The results are in `build\PhaseEchoSynth_artefacts\Release`:

- `VST3\PhaseEchoSynth.vst3`: copy this folder to `C:\Program Files\Common Files\VST3` (as administrator), then start the search for plugins in the DAW
- `Standalone\PhaseEchoSynth.exe`: start it

Installer: install [Inno Setup 6.3](https://jrsoftware.org/isinfo.php) or newer, then

```
"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" native\installer\PhaseEchoSynth.iss
```

The result is `native\installer\Output\PhaseEchoSynth-Setup.exe`.

Options for step 5:

| Option | Function |
|---|---|
| `-DFETCHCONTENT_SOURCE_DIR_JUCE=C:\path\to\JUCE` | uses your copy of JUCE |
| `-DPES_PLUGIN=OFF` | only the engine, its tests and `pes-render`, without JUCE |
| `-DPES_ASIO=ON` | ASIO in the program; [read this first](LICENSES.md#asio) |

## Play

- **Notes**: note on and off, velocity, sustain pedal (CC 64), pitch bend with the range from the controller (RPN 0), MPE with the message that switches it on (RPN 6) or the parameter **MPE**. Twelve voices. CC 120 and 123 stop the sound.
- **Steps**: off in a new instance, so that the 16 steps do not play over your MIDI notes. The switch **Steps** in the window or the parameter **Sequencer** starts them. In the DAW, the steps, the melody and all LFOs in time with the tempo follow the host: start, stop, jump, loop and tempo. The field **Tempo** then shows the tempo of the host.
- **Program**: has its own tempo and **Start**. **Options** at the top has the sound device (Windows Audio, also exclusive and low latency, or DirectSound) and the MIDI inputs. At the first start all MIDI inputs are on.
- **Automation**: 39 parameters: the 12 controls, all other targets of the modulation, the four macros, **Sequencer** and **MPE**, with the same ranges, names and texts as in the window. Their ids never change.
- **Presets**: in `%APPDATA%\PhaseEchoSynth\phase-echo-presets.json`. All instances and the program use the same file. It has the format of **Export all** in the web version, and both can read the files of the other. Two open windows do not overwrite the presets of each other. The project of the DAW stores the whole sound, also without a preset.
- **Window**: the first size fits on your screen, and the project keeps a size that you choose. From 900 × 600, all controls are there without scrolling; the smallest size is 640 × 460. The menu **Design** at the top changes the look.
- **Bypass** in the DAW stops all notes.
- **Without WebView2**: the window shows a message, a link and simple controls. The sound is complete.

## Latency

The engine calculates the tables of a note in a thread of its own. The player waits a fixed time for them: 128 samples at 48 kHz, 2.5 ms at each sample rate. With the grid of 16 samples the plugin reports 136 samples (2.83 ms) to the host, and the host corrects it. A note comes out at the reported time, ±8 samples. If a part of a table is not ready, the player calculates it in the audio thread; there is no gap. In an offline export the player waits for the thread, so two exports are the same to the bit.

Live playing in the program adds the time of the sound device.

## Differences from the browser

- The browser prepares the notes of a MIDI file with all later notes known. The instrument decides live: a new note gets a free voice; without one, the oldest note goes whose key is up, then the oldest note.
- Channel 10 plays as all others. In a MIDI file, the browser ignores it as drums.
- **MPE**: as in the browser, the pedal of the main channel acts on all notes, but its pitch bend, pressure and CC 74 act only on its own notes. The pitch wheel of some MPE keyboards uses the main channel: it then has no effect.
- A key that is pressed again on the same channel takes the place of its first note.
- The host cannot automate the switches and types of the effects and five of their values: the tone of the distortion and of the delay, and size, damping and pre-delay of the reverb. These are not targets of the modulation. They are in the preset and in the project.
- **Clair de lune** is not in the list: its licence does not allow commercial use.

## Files

| File | Function |
|---|---|
| `engine/` | Engine in C++ without JUCE: kernel, player, modulation, effects, MIDI, steps, presets |
| `plugin/` | JUCE: parameters, state, window with the bridge to the page, program |
| `cli/main.cpp` | `pes-render`: writes a scene as WAV, measures the time (`bench`) and the lead (`lead`) |
| `check/` | Tests. `compare.mjs` compares the C++ engine with the JavaScript engine |
| `installer/` | Installer |
| `scripts/licenses.mjs` | writes `THIRD-PARTY-LICENSES.txt` again after an update of a library |
| `../src/native.css` | styles for the plugin only: the switch **Steps** and the small window |
| `../src/native.js` | the side of the page; `../src/sim.js` uses it in place of Web Audio |

`PLUGIN_MANUFACTURER_CODE`, `PLUGIN_CODE`, the name of the company and the ids of the parameters must stay as they are: projects of the DAW find the plugin and the automation with them.

# PhaseEchoSynth

Four designs for the Nachhall-Ring synthesizer (phase echo synthesis). The 3D scene shows the particles of the sound engine. The controls are 2D.

- `npm install`
- `npm run dev`: opens a server on http://localhost:5173 and builds again after each change
- `npm run build`: writes `dist/index.html` (one file, no server necessary) and `dist/info.html` (info page)
- `npm test`: tests of the sound engine, the modulation, the effects and the presets

## Controls and picture

Each control changes the part of the scene that does the same function.

| Control | Glass | Accelerator | Orbit | Pins |
|---|---|---|---|---|
| Speed spread | thickness of the bead layer | thickness of the beam | width of the ice ring | area of the raised pins |
| Speed groups | number of bead layers | number of beams | number of ice rings | number of pin circles |
| Group spacing | space between the layers | space between the beams | space between the rings | space between the circles |
| Echo strength, time, number | second impulse: beads gather again | second impulse: bunches come back | second impulse: peaks at the edge come back | second impulse: peaks in the pins come back |
| Partial shift | waves in the liquid change their form | bright parts of the beam change their form | peaks at the edge change their form | waves in the brass pins change their form |
| Diffusion | beads spread, liquid becomes flat | beam becomes wider and even | ice spreads, edge becomes flat | brass pins become level |
| Drift rate | beads move apart | fast (blue) and slow (orange) particles move apart | spiral winds | pattern winds |
| Hold strength | two electromagnets | two jaws | two shepherd moons | two brake shoes |
| Pickup width | microphone head | length of the monitor | size of the moon | microphone head |
| Output level | meter, knob, lamp | meter, knob, lamp | light of the moon | meter, knob, lamp |
| Impulse shape | curve of the beads around the axis after an impulse | which particles become fast and slow | curve of the ice after an impulse | curve of the pins after an impulse |
| Pickup shape | copper contour in the liquid ring | copper contour around the ring | orange contour at the edge | copper contour between the pins |

**Impulse shape** is the force curve for one turn of the ring. **Pickup shape** is the contour that reads the density all around the ring. Select a shape or draw it. For the pickup you can also open a sound file: the program uses one period of its loudest part. The voice shapes are correct near A3, because the contour stays the same for all notes.

**Speed groups** and **Group spacing** divide the particles into 2 to 5 clouds with different speeds. A small spacing makes beats, a large spacing makes a rough or metallic sound. The full pattern comes back after 1 / spacing seconds. One group is the same as a spacing of 0 Hz.

**Echo strength**, **Echo time** and **Echo number** give each note a second impulse. The first impulse puts an order into the speeds of the particles. The tone decays, but the order stays. The second impulse brings it back, and the tone returns.

- **Echo strength** 0 % switches it off. 100 % gives the strongest first echo for each echo time and number: the engine adapts the strength of the impulse (limit 10 Hz, as the triggers). Above 100 %, the energy goes to more echoes with a different colour.
- **Echo time** T is the time between the two impulses. **Echo number** n: the second impulse has n times the number of the first impulse. The echo comes around T / (n − 1) after the second impulse; its level is 0 at exactly this time, with a peak before and a peak after it. This is for a constant drift rate; the drift rate changes both times.
- While you hold a note, **Hold strength** brakes only at the echo, so that the note stays there.
- A new note on the same voice cancels the echo of the old note. The triggers and the steps use one voice; a melody has twelve, and its highest channel stays on one voice. For a fast melody, use a short echo time.
- The echo impulse does not start the envelopes and the LFOs again.
- This echo is not the **Delay** of the tab **Effects**: see [Delay and echo](#delay-and-echo).

**Partial shift** moves the partials from the harmonic series (0 %) to the partials of a body (100 %). The ratios of the metal bar (free ends), the metal plate (supported edges, sides 1.4 : 1) and the drumhead come from their equations. The stiff string uses the inharmonicity B = 0.002. The bell uses typical values of a tuned church bell; above partial 12 they are an estimate. The strike note is the pitch, and the hum is one octave lower. The liquid, the light, the edge and the brass pins show the wave that the pickup reads. The beads, the beam, the ice and the steel pins show the particles.

In **Glass**, the beads fill the inside of the vessel. The angle around the axis is the place on the ring, and the height is the speed. The distance from the axis has no function in the sound: the beads drift from the glass through the centre and back, in the slow motion of the ring. **Hold strength** brakes this drift too.

A pattern can use its own shapes. When you select a different pattern, your shapes come back.

The scene follows the sound that you hear: each impulse, the lights of the steps and the meter wait for the output delay that the browser reports (for example with a wireless headphone). In a melody, the scene shows the newest note, and of a chord the highest note. When this note is over, the scene shows the loudest note that you still hear. The meter shows the level of all notes together.

The sound of an impulse starts at once. The picture takes about 0.3 seconds to go from the old to the new order of the particles, and less when the impulses follow each other fast.

When there is no sound, the scene shows a silent preview with the current settings. The pin picture includes diffusion only after the last impulse.

## Modulation

A source moves a control. **Drag** a source from the list to a control, or select the source and then the control. The control shows the range of each connection in the colour of its source, and the value now as a point. Drag up or down on the control while the source is selected, or on the coloured point at the control, to set the depth.

| Source | Function |
|---|---|
| LFO 1–3 | Sine, triangle, saw up, saw down, square, sample & hold, smooth random. Rate in Hz or in time with the tempo (4/1 to 1/32, triplet, dotted), start phase, fade in, unipolar or bipolar. **Free** is the same for all notes, **Retrigger** starts at each impulse, **One shot** runs one time |
| Env 1–2 | Delay, attack, hold, decay, sustain, release and curve. Triggers and MIDI notes stay on the sustain level until the release. A step has no release: after the decay it fades out |
| Macro 1–4 | Controls with your own names |
| Velocity, Key, Random, Trigger no. | Strength, pitch (0 at C4), chance (bipolar) and trigger number of the note |
| Pressure, CC 74, Bend | MPE values of a MIDI file. Their fixed effect stays |

Targets are all controls, most controls of the [effects](#effects), and in the panel **Impulse strength**, **Pitch** (±24 semitones), **Note level**, **Brightness** and **Stereo width**. The rate of an LFO and the depth of a connection are targets too.

- **Depth** is a part of the range of the control, also for logarithmic controls. The sources of a target add up; the value stays in the range. The control keeps its own value.
- **Via** is a second source that controls the depth. **Curve** bends the source.
- **per impulse**: Speed spread, Speed groups, Group spacing, Impulse strength and the three echo controls take their value at the time of the impulse. An envelope or a retrigger LFO gives its value directly before the impulse. Speed spread and the groups have an effect only when the impulse starts a new cloud: the first impulse, a strength from 2 Hz, and each MIDI note. Impulse strength moves in 16 steps, as the triggers.
- **Output level**, the effects and the rate of a free LFO are the same for all notes. A source of a note (for example an envelope) uses the newest note there.
- A **feedback loop** is permitted. It uses the value of the last block (16 samples), and the matrix marks it.
- The same input gives the same sound: chance has a fixed start value, and the LFO phase comes from the sample time. A free LFO in Hz continues when you press **Start**; an LFO in time with the tempo follows the bar.

| Action | Mouse, touch | Keyboard |
|---|---|---|
| Connect | drag, or select source and control | **Enter** on the source, then on the control |
| Depth | drag the control (source selected) or the coloured point | arrow keys (source selected), or **Alt** + arrow keys |
| Menu: depth, on/off, remove | right click or long press | menu key or **Shift + F10** |
| Slow | **Shift** and drag | **Shift** + arrow keys |
| Default value | double click | |
| End, close | select the source again | **Esc** |
| Matrix: next line, remove | | **↑** **↓**, **Delete** on the name |

The **matrix** has one line for each connection: the number switches it on and off, the slider sets the depth, and the name opens source, target, via and curve. The two lists at the top show only the connections of one source or of one target. **Add** uses this source and this target. On a small screen, **All** at the bottom shows all sources at the same time.

The patterns **Slow lens**, **Slingshot**, **Hard and soft**, **One hand** and **Rust drive** use the modulation. A pattern, a melody or a preset replaces the current connections.

New sources and targets are entries in `REG` in `src/mod.js`. The matrix, the panel and the presets read this list. A new target also needs one line in `src/engine.js` at the place where it has its effect.

## Effects

**Modulation** opens the panel; its tab **Effects** has five effects in all four designs. Each one has a switch and its controls. An effect that is off stays in the list, but steps back. Drag, **Shift**, arrow keys and double click work as at the other controls of the panel.

The signal goes through the effects in this order:

sum of all notes → automatic level → **Filter** → **Distortion** → **Chorus/Phaser** → **Delay** → **Reverb** → Output level → limiter (0.9)

| Effect | Controls |
|---|---|
| Filter | Low-pass, high-pass or band-pass, 12 dB per octave. **Cutoff** 20 Hz to 20 kHz, **Resonance** |
| Distortion | Soft, hard or fold. **Drive** 0 to 40 dB with about the same loudness, **Tone** (low-pass after the distortion), **Mix**. It calculates with four times the sample rate against aliasing |
| Chorus/Phaser | One effect with two types, in stereo. **Rate** 0.02 to 10 Hz, **Depth**, **Feedback** up to 90 %, **Mix** |
| Delay | **Time** 1 ms to 2 s, or in time with the tempo (4/1 to 1/32, triplet, dotted). **Feedback** up to 95 %, **Tone** (low-pass for each repeat), **Ping-pong**, **Mix** |
| Reverb | **Size**, **Decay** 0.1 to 20 s (time until the level has fallen by 60 dB), **Damping** (shorter decay for high tones), **Pre-delay** up to 250 ms, **Mix** |

- **Mix** of the distortion and of the chorus/phaser goes from the direct sound to the effect. In the delay and the reverb, the direct sound keeps its level up to 50 %; above 50 %, it becomes quieter.
- Cutoff, Resonance, Drive, Rate, Depth, Time of the delay, both Feedbacks, Decay and each Mix are targets of the modulation. They have one value for all notes, as Output level. In time with the tempo, the modulation multiplies the time of the delay.
- After **Stop**, the delay and the reverb fade out. The silent preview starts after that. It has no effects.
- With all effects off, the sound is the same to the bit as without this part.
- The patterns **Far hall** and **Rust drive** use effects. A pattern, a melody or a preset replaces the current effects.

### Delay and echo

| | Echo strength, Echo time, Echo number | Delay |
|---|---|---|
| Place | in the ring, for each note | after the sum of all notes |
| Process | a second impulse brings the order of the particles back, and a tone comes again | the audio signal is stored and played again |
| Result | a new tone with its own colour. Speed spread, Diffusion and Drift rate change it, and the scene shows it | a copy of all that you hear, also of an echo. The scene does not show it |
| Repeats | the first echo, with more strength some weaker ones | as many as Feedback gives |

`makeFx(sr)` in `src/fx.js` calculates the effects without DOM and without Web Audio nodes: the worklet, the ScriptProcessor and the tests use the same function.

## Presets

**Presets** in the navigation opens your presets, the patterns and the melodies in all four designs. The small picture shows the strength of the 16 steps, or the number of notes in 16 parts of a melody. You can save, load, update, rename and delete your presets. “changed” marks a preset if the sound is different from the last load or save. **Undo** takes back an update or a deletion. The presets are also in the list next to **Start**.

A preset contains the controls, the shapes (also drawn curves and curves from a sound file), the pitch, the tempo, the 16 steps, the modulation (sources, macros, connections), the effects and the name of the melody. It does not contain the output level or the MIDI file. A preset without effects, for example from an older version, loads with all effects off. If the MIDI file is not open, the preset plays its 16 steps.

The browser keeps the presets on the device (`localStorage`, key `phase-echo-presets`). **Export all** writes `phase-echo-presets.json`; **Import…** adds the presets of such a file and ignores the ones that you have already.

## Info page

`info.html` explains the synthesizer in German (`info.html#de`) and in English (`info.html#en`). The link **Info** in the navigation opens it. A block `<!--if NAME-->…<!--end-->` in `src/info.html` is on the page only when the source code contains that name, for example a control or a pattern. With `<!--if no NAME-->`, the block is on the page only when the source code does not contain the name.

## Melodies (MIDI)

The list next to **Start** has six melodies. They are Standard MIDI Files in `midi/`. **Open a MIDI file…** plays your own file: twelve voices, sustain pedal, pitch bend and MPE; without MPE, channel 10 (drums) is ignored. The buttons − and + move the melody in semitones. `npm run midi` writes the example files again from `scripts/make-midi.mjs`.

- Bach: Prelude in C, BWV 846, complete (35 bars), MPE
- Debussy: Clair de lune, complete, MPE
- Beethoven: Ode to Joy
- Greensleeves (traditional)
- Night arpeggio and Low pulse: written for this synthesizer

### MPE

With MPE (MIDI Polyphonic Expression) each note has its own channel:

| Message | Effect on the note |
|---|---|
| Pitch bend | pitch (range 48 semitones, or the range that the file gives) |
| Channel pressure | loudness |
| CC 74 | brightness |

The reader uses MPE when the file has the MPE configuration message. The pressure, brightness and the small vibrato in the two MPE examples are calculated by `scripts/mpe.mjs`; they are not part of the compositions.

**Clair de lune** is a recorded piano performance (notes, velocity, pedal) from the [MAESTRO dataset v3.0.0](https://magenta.tensorflow.org/datasets/maestro) by Google Magenta, licence [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The file `midi/debussy-clair-de-lune.mid` is an excerpt with added MPE data and has the same licence: no commercial use. `scripts/make-clair-de-lune.mjs` makes it again from the original file.

## GitHub Pages

1. Open **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. Open **Actions → Pages** and start the workflow with **Run workflow**.

After that, each push to `main` builds and updates the page. Add `#glass`, `#accel`, `#orbit` or `#pins` to the address to open one design.

## Files

| File | Function |
|---|---|
| `src/engine.js` | Sound engine (worker and audio worklet) |
| `src/mod.js` | Modulation: registry, calculation, check of the data |
| `src/fx.js` | Effects: calculation, check of the data |
| `src/params.js` | Range, text and conversion of the controls and of the effects |
| `src/patterns.js` | Patterns |
| `src/sim.js` | Particle state, density, audio start |
| `src/kit.js` | Light, beads, glass, camera lens |
| `src/scenes.js` | The four 3D scenes |
| `src/notes.js` | Note for each control |
| `src/shapes.js` | Impulse shapes, pickup shapes and partials |
| `src/presets.js` | Storage, check, export and import of your presets |
| `src/midi.js` | Reader for MIDI files |
| `src/main.js`, `src/style.css` | 2D controls |
| `src/modui.js` | Panel for modulation and effects, display at the controls |
| `src/info.html` | Info page in German and English |
| `test/`, `scripts/reference.mjs` | Tests. `test/reference.json` is the sound of the engine without connections and without effects |
| `scripts/bench.mjs` | Time of the audio calculation |

Sources: light and textures from Poly Haven (CC0): studio_small_03, small_hangar_01, brown_photostudio_02, black_walnut_veneer_01, concrete_floor_worn_001, blue_metal_plate. Planet map: NASA/JPL/Space Science Institute, PIA07782. Moon map: NASA Scientific Visualization Studio (LROC). 3D library: three.js (MIT). Fonts: Archivo, Barlow Semi Condensed, Jost, Outfit (SIL Open Font License 1.1).

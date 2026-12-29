# PhaseEchoSynth

Four designs for the Nachhall-Ring synthesizer (phase echo synthesis). The 3D scene shows the particles of the sound engine. The controls are 2D.

- `npm install`
- `npm run dev`: opens a server on http://localhost:5173 and builds again after each change
- `npm run build`: writes `dist/index.html` (one file, no server necessary) and `dist/info.html` (info page)

## Controls and picture

Each control changes the part of the scene that does the same function.

| Control | Glass | Accelerator | Orbit | Pins |
|---|---|---|---|---|
| Speed spread | height of the bead band | thickness of the beam | width of the ice ring | area of the raised pins |
| Speed groups | number of bead bands | number of beams | number of ice rings | number of pin circles |
| Group spacing | space between the bands | space between the beams | space between the rings | space between the circles |
| Partial shift | waves in the liquid change their form | bright parts of the beam change their form | peaks at the edge change their form | waves in the brass pins change their form |
| Diffusion | beads spread, liquid becomes flat | beam becomes wider and even | ice spreads, edge becomes flat | brass pins become level |
| Drift rate | beads move apart | fast (blue) and slow (orange) particles move apart | spiral winds | pattern winds |
| Hold strength | two electromagnets | two jaws | two shepherd moons | two brake shoes |
| Pickup width | microphone head | length of the monitor | size of the moon | microphone head |
| Output level | meter, knob, lamp | meter, knob, lamp | light of the moon | meter, knob, lamp |
| Kick shape | curve of the beads after a kick | which particles become fast and slow | curve of the ice after a kick | curve of the pins after a kick |
| Pickup shape | copper contour in the liquid ring | copper contour around the ring | orange contour at the edge | copper contour between the pins |

**Kick shape** is the force curve for one turn of the ring. **Pickup shape** is the contour that reads the density all around the ring. Select a shape or draw it. For the pickup you can also open a sound file: the program uses one period of its loudest part. The voice shapes are correct near A3, because the contour stays the same for all notes.

**Speed groups** and **Group spacing** divide the particles into 2 to 5 clouds with different speeds. A small spacing makes beats, a large spacing makes a rough or metallic sound. The full pattern comes back after 1 / spacing seconds. One group is the same as a spacing of 0 Hz.

**Partial shift** moves the partials from the harmonic series (0 %) to the partials of a body (100 %). The ratios of the metal bar (free ends), the metal plate (supported edges, sides 1.4 : 1) and the drumhead come from their equations. The stiff string uses the inharmonicity B = 0.002. The bell uses typical values of a tuned church bell; above partial 12 they are an estimate. The strike note is the pitch, and the hum is one octave lower. The liquid, the light, the edge and the brass pins show the wave that the pickup reads. The beads, the beam, the ice and the steel pins show the particles.

A pattern can use its own shapes. When you select a different pattern, your shapes come back.

The scene follows the sound that you hear: each kick, the lights of the steps and the meter wait for the output delay that the browser reports (for example with a wireless headphone). In a melody, the scene shows the newest note, and of a chord the highest note. When this note is over, the scene shows the loudest note that you still hear. The meter shows the level of all notes together.

When there is no sound, the scene shows a silent preview with the current settings. The pin picture includes diffusion only after the last kick.

## Presets

**Presets** in the navigation opens your presets in all four designs. You can save, load, update, rename and delete them. **Undo** takes back an update or a deletion. The presets are also in the list next to **Start**.

A preset contains the controls, the shapes (also drawn curves and curves from a sound file), the pitch, the tempo, the 16 steps and the name of the melody. It does not contain the output level or the MIDI file. If the MIDI file is not open, the preset plays its 16 steps.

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
| `src/sim.js` | Particle state, density, audio start |
| `src/kit.js` | Light, beads, glass, camera lens |
| `src/scenes.js` | The four 3D scenes |
| `src/notes.js` | Note for each control |
| `src/shapes.js` | Kick shapes, pickup shapes and partials |
| `src/presets.js` | Storage, check, export and import of your presets |
| `src/midi.js` | Reader for MIDI files |
| `src/main.js`, `src/style.css` | 2D controls |
| `src/info.html` | Info page in German and English |

Sources: light and textures from Poly Haven (CC0): studio_small_03, small_hangar_01, brown_photostudio_02, black_walnut_veneer_01, concrete_floor_worn_001, blue_metal_plate. Planet map: NASA/JPL/Space Science Institute, PIA07782. Moon map: NASA Scientific Visualization Studio (LROC). 3D library: three.js (MIT). Fonts: Archivo, Barlow Semi Condensed, Jost, Outfit (SIL Open Font License 1.1).

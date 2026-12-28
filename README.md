# PhaseEchoSynth

Four designs for the Nachhall-Ring synthesizer (phase echo synthesis). The 3D scene shows the particles of the sound engine. The controls are 2D.

- `npm install`
- `npm run dev`: opens a server on http://localhost:5173 and builds again after each change
- `npm run build`: writes `dist/index.html` (one file, no server necessary)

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
| `src/main.js`, `src/style.css` | 2D controls |

Sources: light and textures from Poly Haven (CC0): studio_small_03, small_hangar_01, brown_photostudio_02, black_walnut_veneer_01, concrete_floor_worn_001, blue_metal_plate. Planet map: NASA/JPL/Space Science Institute, PIA07782. Moon map: NASA Scientific Visualization Studio (LROC). 3D library: three.js (MIT). Fonts: Archivo, Barlow Semi Condensed, Jost, Outfit (SIL Open Font License 1.1).

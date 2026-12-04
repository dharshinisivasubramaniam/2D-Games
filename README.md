# LASER VIADUCT

**Version:** `1.0.0` (`FINAL RELEASE`)  
**Platform:** HTML5 Canvas & Vanilla JavaScript (Zero runtime dependencies)

> *"Bridge abyssal laboratory chasms by routing coherent beams across precision angled reflectors."*

**LASER VIADUCT** is a futuristic 2D optical reflection puzzle game set inside **Sector 04 // Vacuum Optics Facility**. Calibrate multi-directional laser emitters, reposition and angle reflective bumpers across vacuum chasms, link the coherent beam into directional optical receivers, and keep sensitive tungsten glass anodes below thermal overload (`100°C`).

---

## Preview

| Laboratory Menu (`v1.0.0`) | Active Chamber (`v1.0.0`) |
| --- | --- |
| ![Laser Viaduct Main Menu](assets/images/menu-preview.png) | ![Laser Viaduct Gameplay](assets/images/gameplay-preview.png) |

---

## Key Features

- **5 Hand-Crafted Chambers (`CH-01` – `CH-05`)**:
  - **CH-01 — Tube Array I** *(Calibration)*: Single-turn reflection introducing movable bumpers and thermal awareness.
  - **CH-02 — Vacuum Relay** *(Standard)*: Twin-chasm relay routing into a horizontal LEFT-facing receiver.
  - **CH-03 — Diagonal Prism** *(Intermediate)*: Diagonal `UP_RIGHT` beam routing across two chasms using `0°`/`90°` mirrors.
  - **CH-04 — Cryo Conduit** *(Advanced)*: Elevated upper-bridge bypass weaving past three sensitive glass anodes.
  - **CH-05 — Core Singularity** *(Master)*: Six-reflection array spanning four chasms with three movable reflectors and rapid-heating anodes.
- **Precision Laser & Reflection Engine**: Continuous raytracing with sub-step intersection accuracy (`MAX_BOUNCES: 16`), live predicted outgoing bounce guide while selecting/dragging reflectors, animated energy pulses, spark impacts, and receiver activation cascades.
- **Thermal Containment Hazard**: Glass anodes heat (`22°C` → `100°C`) whenever exposed to a laser beam and cool when shielded; exceeding `100°C` triggers a containment breach (`ANODE OVERHEATED`) with instant retry.
- **Interactive Onboarding & Tactical Hints**: 7-step hands-on calibration training walkthrough, pre-chamber tactical briefings, and in-chamber contextual hints.
- **Synthesized Web Audio Acoustics**: Zero-dependency procedural Web Audio soundscape (`js/audio.js`) with ambient vacuum hum, tactile click/rotate/drag/reflection/victory cues, independent **Master / Ambience / Effects** volume sliders, and instant mute.
- **Medals, Statistics & Persistent Progression**: 10 unlockable achievements, lifetime attempt/failure/hint/score telemetry, sequential chamber unlocking, and `localStorage` persistence.
- **Responsive Desktop, Tablet & Touch Support**: Adaptive layouts across desktop, tablet, and mobile viewports with full pointer drag-and-drop and touch gesture support (`touchstart` / `touchmove` / `touchend`).

---

## Controls

| Action | Mouse / Touch | Keyboard |
| --- | --- | --- |
| Select Emitter or Bumper | Click / Tap entity | — |
| Move Movable Bumper | Drag & drop onto valid platform cell | — |
| Rotate Selected Bumper | — | `R` (`+45°`), `Shift + R` (`-45°`) |
| Rotate Selected Emitter | — | `Q` / `E` (`±45°`), `Arrow Keys` (aim direction) |
| Deselect / Cancel Drag / Pause | HUD `PAUSE` / `MENU` / `HINT` buttons | `Esc` |

---

## Quick Start & Setup

Because **LASER VIADUCT** is built with vanilla HTML5 Canvas, CSS3, and ES6 JavaScript modules using clean browser globals (`window.LaserViaduct`), **no build step or package installation is required**.

### Option 1: Open via Local HTTP Server (Recommended)

Serve the repository root with any static HTTP server:

```powershell
# Using Python (if installed)
python -m http.server 8080

# Or using Node.js
npx --yes serve . -l 8080
```

Then open **http://127.0.0.1:8080/** in any modern browser (Microsoft Edge, Chrome, Firefox, or Safari).

### Option 2: Direct Browser Open

Double-click `index.html` (or open `file:///.../index.html`) directly in your browser. Game saves, settings, and achievements persist in `localStorage`.

---

## Running Verification Tests

Requires **Node.js** (`node`) only for CLI syntax validation and the automated Node test suites:

```powershell
# Run syntax check across all JavaScript source and test files
Get-ChildItem js\*.js, tests\*.js | ForEach-Object { node --check $_.FullName }

# Run all 13 automated test suites
Get-ChildItem tests\*.test.js | Sort-Object Name | ForEach-Object { node $_.FullName }
```

---

## Project Structure

```text
.
├── assets/
│   ├── audio/                # Reserved audio directory (runtime uses Web Audio synthesizer)
│   └── images/               # SVG icon & README release preview screenshots
├── css/
│   └── style.css             # Vacuum laboratory theme, HUD, modals, and responsive breakpoints
├── js/
│   ├── achievements.js       # 10-medal unlock evaluator & lifetime statistics manager
│   ├── audio.js              # Centralized Web Audio synthesizer & volume/mute controller
│   ├── board.js              # Grid geometry, chasm/entity bounds & level config validator
│   ├── config.js             # Release metadata (v1.0.0), palettes, physics & 5 chambers
│   ├── effects.js            # Beam pulse, reflection spark & emission visual effects
│   ├── entities.js           # Emitter, Bumper (movable/fixed), Receiver & Glass Anode entities
│   ├── game.js               # Main engine state machine, loop, hints, modals & save wiring
│   ├── input.js              # Pointer, keyboard & touch input normalization
│   ├── laser.js              # Raytracing, reflection math & animated beam rendering
│   ├── main.js               # Bootstrapper wiring modules & UI callbacks
│   ├── scene.js              # Gameplay scene orchestration, collision & completion logic
│   ├── storage.js            # Versioned localStorage progress & settings persistence
│   ├── tutorial.js           # 7-step interactive calibration training controller
│   └── ui.js                 # DOM overlay synchronization, level cards & HUD binding
├── tests/                    # 13 standalone automated test suites covering all game systems
└── index.html                # Application shell, overlays & script bootstrap
```

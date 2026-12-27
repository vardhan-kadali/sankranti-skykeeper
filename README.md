# Sankranti Skykeeper

A vibrant, stylized **2.5D browser arcade game** celebrating Andhra Pradesh's **Makar Sankranti (Pedda Panduga)** kite-flying festival. Pilot your beveled diamond *patang* above Mangalore-tiled village rooftops, warm Bhogi sunrise skies, crackling Bhogi bonfires, Chukkala Muggu courtyards, and steaming Pongali pots — ride shifting harvest winds, complete 6 optional bonus missions, and balance your kite-string (*manja*) tension before it snaps!

**Play Live:** `https://vardhan-kadali.github.io/sankranti-skykeeper/`

**Project Objective:** Built as an original, zero-dependency, offline-ready festival game entry celebrating Andhra Pradesh Makar Sankranti — combining accessible arcade controls, authentic regional atmosphere, synthesized Raga Mohanam music, and responsive desktop/mobile playability.

Built with **pure HTML5, CSS3, Vanilla JavaScript, and HTML5 Canvas** — no frameworks, no external assets, no build step, and no backend required.

---

## Features

- **Authentic Kite-String Tension Mechanic**: Sharp steering reversals, pulling directly against strong winds, flying into squalls, and stretching near the edge raise tension. Ride tailwinds or hold **Space / Shift** (or the **SLACK** button on touch devices) to release line and cool tension quickly. The string visually drapes loose at low tension/Slack and pulls straight with red vibration in danger; inline **SAFE 0–51% / TAUT / DANGER 75%+** zone labels sit right inside the gauge. At 100%, a brief grace buffer gives you one last split-second to react before the string snaps!
- **Dynamic Shifting Wind System**: Winds smoothly change direction and intensity (`CALM`, `BREEZE`, `GUSTY`, `GALE`) with an animated **Wind Compass**, drifting clouds, wind streaks, and fluttering rooftop scarves/torans.
- **Festival Tokens & Combo System**:
  - **Til-Gul Laddu** — `+10 pts` & `-8%` tension relief
  - **Marigold Ring (*Genda Phool*)** — `+25 pts` & combo boost
  - **Sugarcane Star (*Ganna*)** — `+40 pts` & `+4s` timer bonus
  - **Diya Charm** — `+75 pts` & temporary **Calm Breeze Shield**
  - **Spare Firki** — `+1 life` (up to 4 lives, or `+100 pts` if full)
  - Chain pickups quickly to build multipliers up to **`x5`**!
- **5 Progressive Festival Stages + Final Celebration & Endless Mode**:
  1. **Bhogi · Prabhat** (*Bhogi Dawn Terrace*) — Bright dawn sky, crackling Bhogi bonfire & gentle breezes
  2. **Madhyahna** (*Village Courtyard*) — Shifting winds & swooping dove flocks
  3. **Dopahar** (*Rooftop Gusts*) — Wind squall bands & swaying marigold buntings
  4. **Sandhya** (*Golden Hour Derby*) — Rising glowing sky lanterns (*kandils*)
  5. **Uttarayan** (*Grand Sankranti Dusk*) — Twilight winds, lanterns & celebratory dusk fireworks
  - Clearing Stage 5 triggers the **Final Makar Sankranti Celebration** overlay (`శుభ మకర సంక్రాంతి!`) with live fireworks, bonus breakdown, and completed missions before seamlessly continuing into **Aakash Utsav (Endless Celebration)** keeping your exact score, lives, and progress!
- **6 Optional Bonus Missions & Rewards**:
  - **Sweet Collector** — Collect 4 Til-Gul Laddus within 45s (`+120 pts · -15% tension`)
  - **Master Kite Flyer** — Keep string tension below 55% for 10s (`+140 pts · Calm Shield`)
  - **Sky Explorer** — Collect 3 different token types in one run (`+150 pts · +6s time`)
  - **Muggu Master** — Fly through 4 glowing Muggu Rings without losing a life (`+180 pts · +6s time`)
  - **Wind Survivor** — Survive an active Wind Squall in Stage 3+ without snapping (`+160 pts · Shield`)
  - **Festival Champion** — Clear a stage (or Endless milestone) with ≥2 lives and tension `<65%` (`+220 pts · +1 Life`)
- **Stylized 2.5D Andhra Pradesh Sankranti Visuals & Audio (V3)**:
  - Warm **Bhogi dawn sunrise** Stage 1 sky with low horizon sun and drifting morning mist transitioning smoothly across 5 times of day into **Aakash Utsav** twilight fireworks.
  - Multi-layer parallax sky, feathered volumetric sunbeams, seamless shaded clouds, tiered Dravidian temple *gopuram*, coconut palms, extruded 2.5D Mangalore-tiled village houses with fluttering flags, respectful **Haridasu** & **Gangireddu** courtyard silhouettes, distant low-contrast kites, unobstructed **Chukkala Muggu** (*pasupu-kumkum* dotted rangoli) & **Gobbemmalu**, prominent **`2.4×` Bhogi bonfire** with flickering flames & wind-drifted smoke (respects **Reduced Particles**), overflowing **Pongali** pot with steam & sugarcane stalks, swaying mango-leaf/marigold torans, bright festive kite flier with expressive face & moving arm holding a spinning wooden *firki* spool, fast-flight motion trails, and 3 selectable kite liveries (**Surya**, **Mayur**, **Gulal**).
  - **Accessible Non-Color Shape & Outline Coding**: Collectibles feature bright ivory outer rims & dotted halos; hazards feature bold dark contours, caution diamond frames & sharp silhouettes so pickups and threats are distinguishable without relying on color alone.
  - **Original Procedural Sankranti Music & SFX System V2 (`js/audio.js`)**:
    - Motif-linked 64-step compositions in **Raga Mohanam / Bhupali** (D major pentatonic) with **stereo panning**, gentle synthesized **courtyard reverb**, soft **dynamics limiter**, breathing **tanpura shruti plucks**, and **Mohanam-harmonized SFX**:
    - **Main Menu (*Bhogi Morning*)**: Peaceful `74 BPM` flute introduction, breathing rests, sparse bells & distant nadaswaram echo.
    - **Gameplay (*Skykeeper Utsav*)**: Energetic `112 BPM` flute & nadaswaram call-and-response, Adi Tala mridangam with turnaround fills, alternate-loop micro-variations & gentle manjira.
    - **Stage Transitions**: Short celebratory D-pentatonic cues harmonized with the soundtrack.
    - **Aakash Utsav (*Grand Celebration*)**: Joyful `122 BPM` harmonized finale with festive *korvai* mridangam & sparkling temple bells.
    - **Game Over**: Smooth `1.3s` music fade-out & resolving cadence.
    - **Note**: Synthesized Web Audio instrument-inspired tones (not acoustic recordings of real instruments). Independent **Music / SFX ON/OFF + Volume sliders**, smooth Pause/Resume filter ducking, and `localStorage` persistence.
- **Complete UI, Settings & Cross-Device Controls**:
  - Start (with quick corner sound toggle & festive toran trim), skippable **3-step Quick Flight Guide** (`Steer` → `Hold Slack` → `Collect 1 Token`, remembered once completed), Pause, Settings (Independent Music & SFX toggles + Volume sliders, High-Contrast String, Reduced Particles, Touch Controls `Auto`/`On`/`Off`, Reset Best Score), visual How-to-Play guide (with 5 inline SVG token icons + Shape & Outline Guide), Stage Clear banners, Final Celebration, Game Over summary with **Flight Rank badge**, completed missions & total bonus points, and instant Restart screens.
  - Persistent High Score, mute state, independent audio preferences, chosen kite livery, tutorial completion, and visual Settings (`highContrastString`, `reducedEffects`, `touchMode`) saved safely in `localStorage`.
  - Auto-pause on tab switch (`visibilitychange`).
  - Full desktop keyboard support **and** multi-touch virtual joystick + Slack button on mobile/tablet devices.

---

## Controls

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| Steer Kite | `Arrow Keys` or `W A S D` | Left virtual thumb joystick |
| Give Slack (cool tension) | Hold `Space` or `Shift` | Hold **SLACK** button |
| Pause / Resume | `P` or `Esc` | Pause button (top-right) |
| Toggle Sound | `M` | Sound button (top-right) |
| Quick Restart (Start / Game Over) | `Enter` | **FLY NOW** / **PLAY AGAIN** button |

---

## Project Structure

```text
Sankranti Skykeeper/
├── index.html          # Semantic HTML5 shell, HUD, screens & touch controls
├── css/
│   └── style.css       # Responsive Sankranti UI theme, animations & modals
├── js/
│   ├── constants.js    # Physics tuning, stage palettes, liveries & tokens
│   ├── storage.js      # Error-safe localStorage wrapper
│   ├── audio.js        # Procedural Web Audio synthesizer (no external audio)
│   ├── entities.js     # Wind system, kite physics, tension & ribbon simulation
│   ├── renderer.js     # Original HTML5 Canvas 2D artwork & particle engine
│   └── game.js         # Core loop, input handling, collisions, HUD & state machine
├── assets/
│   └── favicon.svg     # Original SVG diamond kite favicon
├── .gitignore          # Excludes OS, editor, env, log & backup files
├── .nojekyll           # Ensures direct static serving on GitHub Pages
├── README.md
└── LICENSE             # MIT License
```

---

## Screenshots

Capture and place your gameplay screenshots in `assets/screenshots/` (not bundled yet — add actual captures from your browser before final submission):

- `assets/screenshots/start-screen.png` — Start screen with animated kite showcase & livery picker
- `assets/screenshots/stage-1-gameplay.png` — Bhogi Dawn Terrace gameplay with 2.5D village, Chukkala Muggu & Tension Gauge
- `assets/screenshots/aakash-utsav.png` — Final Makar Sankranti celebration & dusk fireworks
- `assets/screenshots/mobile-view.png` — Responsive `390×844` mobile layout with touch controls

---

## Running Locally

Because the game uses classic deferred scripts with zero build step and zero external dependencies, you can run it in either of two ways:

1. **Direct file open**: Double-click `index.html` in any modern browser.
2. **Local static server** (recommended for testing like GitHub Pages):
   ```bash
   python -m http.server 8000
   ```
   Then open `http://localhost:8000` in your browser.

---

## Deploying to GitHub Pages

1. Create a new GitHub repository (e.g., `sankranti-skykeeper`).
2. Initialize git locally (if not already a repo) and push the project files:
   ```bash
   git init
   git add .
   git commit -m "Initial release: Sankranti Skykeeper"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In GitHub, open **Settings → Pages**.
4. Under **Build and deployment → Source**, select **Deploy from a branch**.
5. Choose branch **`main`** and folder **`/ (root)`**, then click **Save**.
6. Your game will be live shortly at `https://<your-username>.github.io/<your-repo>/` (the included `.nojekyll` file ensures all files serve cleanly without Jekyll processing).

---

## Browser Compatibility & Notes

- **Offline & GitHub Pages ready**: Zero external dependencies, zero CDN fonts, zero build step, and works over both `file://` and `https://`.
- **Automated checks executed**: JS syntax (`node --check`), strict Canvas color/gradient/transform validation, static asset/ID/CSS audits, and multi-viewport simulation (`390×844`, `768×1024`, `1280×720`, `1792×858`, `1920×1080`). Live visual inspection in your target browsers is recommended before final competition submission.
- All artwork and audio are generated procedurally in Canvas 2D, SVG, CSS, and Web Audio API.
- If `localStorage` or Web Audio is restricted by browser privacy settings, the game degrades gracefully without errors.

---

## Audio Composition, Credits & License

All visuals, UI, and audio in **Sankranti Skykeeper** are **100% original procedural creations** — zero external libraries, zero copyrighted recordings, and zero third-party sprite/image assets.

- **Artwork & UI**: Original HTML5 Canvas 2D/2.5D procedural illustrations, inline SVGs (`assets/favicon.svg` and UI icons), and pure CSS3 styling with system fonts.
- **Audio & Scale**: Original background music and sound effects synthesized locally in real time via the browser's **Web Audio API** (`js/audio.js`), inspired by South Indian **Raga Mohanam / Bhupali** (D major pentatonic) and traditional Sankranti instruments (bansuri flute, nadaswaram, mridangam, tanpura shruti drone, and temple bells).
- **Audio Honesty Note**: All instrument voices are **synthesized Web Audio approximations** — not acoustic recordings of real instruments.
- **Source / Copyright**: No commercial movie songs, external audio streams, or third-party recordings are used anywhere in this repository.
- **License**: Distributed with the project under the [MIT License](LICENSE).

---

## License

Released under the [MIT License](LICENSE).

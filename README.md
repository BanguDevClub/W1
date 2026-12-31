# W1

**A browser-built Formula 1 race simulator.** Pick a circuit, read the weather, manage fuel, tyres and damage, then fight nineteen rivals across a fully procedural Three.js world — in a single race or a full Grand Prix weekend.

[Repository](https://github.com/BanguDevClub/W1) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

![W1 race setup on Interlagos](docs/screenshots/menu-interlagos.png)

## Highlights

- **Three handcrafted circuits** — Interlagos, Las Vegas and Monaco, each with its own spline, elevation, theme, landmarks, barriers and weather mood.
- **Two ways to race** — jump into a single 3, 5 or 8-lap race, or take on the Grand Prix weekend: three timed practice laps set your qualifying grid, then a five-lap sprint and a ten-lap feature race with grids carried forward stage by stage.
- **Complete race loop** — setup, five-light start sequence, timing tower, live minimap, session flags, pause overlay with live stats, and a full results screen with fastest lap.
- **Twenty-car grid and four difficulty levels** — nineteen AI rivals across eleven teams, with Baby, Rookie, Pro and Legend presets assigning each rival a weighted AI level, from gentle Baby cars to two guaranteed Legends on hard. Every level uses curvature-derived speed profiles, braking envelopes, racecraft avoidance and human-like mistakes.
- **Live race telemetry** — every one of the twenty drivers tracks average and top speed, three sector splits with personal bests, corner versus straight driving time and lap-by-lap history. Open the interactive telemetry dashboard from the pause or results screen for comparison charts, lap-time trends, driver filters and a sortable field table.
- **Arcade-sim driving** — grip-limited cornering, kerbs and runoff, wall impacts, bodywork damage, 8-speed auto or manual gearbox, shift lights, rev limiter and a recovery reset.
- **Fuel, tyres and damage** — every lap burns fuel, compounds wear and heat up differently, and contact or barriers bend the car and sap performance. Run dry or destroy the car and you retire.
- **Weather that changes the race** — dry and wet conditions, mandatory full-wet tyres in rain, reduced grip, rain streaks, spray and a dry Monaco tunnel.
- **Procedural everything** — cars, circuits, grandstands, skylines, hills, harbour, texture maps and engine/tyre/rain audio are generated in code. No external 3D models, images or sound files.
- **Four graphics presets** — Low, Medium, High and Ultra scale resolution, shadows, bloom, rain density, scenery detail and texture filtering, and can be switched mid-race from the pause menu.
- **Responsive glass UI** — bundled Barlow Condensed and Inter fonts, reduced-motion support, keyboard controls on desktop and a dedicated touch layout for phones and tablets in landscape.
- **Touch and tilt driving** — on-screen steering, throttle, brake, handbrake, camera, recovery and manual shift controls with multi-touch support. On devices with motion sensors, left/right tilt drives seven granular steering levels (three each side plus centre) with a touch-button fallback.

## Screenshots

| Las Vegas                                                    | Monaco                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------ |
| ![W1 menu on Las Vegas](docs/screenshots/menu-las-vegas.png) | ![W1 menu on Monaco](docs/screenshots/menu-monaco.png) |

| Monaco starting grid                                                              | Monaco in the rain                                              |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Monaco starting grid under the five red lights](docs/screenshots/race-grid.png) | ![Rain over the Monaco harbour](docs/screenshots/race-rain.png) |

## Quick start

**Requirements:** [Bun](https://bun.sh/) 1.3 or newer. A WebGL2-capable browser is required. Desktop players drive with the keyboard; phones and tablets in landscape use on-screen touch controls and, when motion sensors are available, tilt steering.

```bash
git clone https://github.com/BanguDevClub/W1.git
cd W1
bun install
bun run dev
```

Open `http://127.0.0.1:5173/` and press **Start Race**.

### Production build

```bash
bun run build       # bundles into dist/
bun run start       # serves dist/ with Bun on http://127.0.0.1:4173/
```

`start` accepts `--port` / `--host` or the `PORT` / `HOST` environment variables. The server has extensionless-route fallback, long-lived caching for hashed assets, `HEAD` support and path-traversal protection.

```bash
bun run start -- --port 8080
PORT=8080 HOST=0.0.0.0 bun run start
```

Production hosting works with any static host: upload the contents of `dist/` (the Vite `base` is relative, so it also runs from a subdirectory).

## Controls

| Action                                           | Keys                   |
| ------------------------------------------------ | ---------------------- |
| Throttle                                         | `W` or `↑`             |
| Brake                                            | `S` or `↓`             |
| Steer left / right                               | `A` / `D` or `←` / `→` |
| Handbrake                                        | `Space`                |
| Upshift (manual gearbox)                         | `E`                    |
| Downshift (manual gearbox)                       | `Q`                    |
| Cycle camera (chase / close / T-cam)             | `C`                    |
| Recover to the centreline (+2% damage, cooldown) | `R`                    |
| Pause / resume                                   | `Esc` or `P`           |
| Start race / race again / resume                 | `Enter`                |

On the starting grid you can rev the engine with throttle. The five red lights illuminate in sequence, hold for a short random delay, then go out.

### Touch and tilt controls (landscape)

On touch devices, rotate to landscape. The setup menu, HUD, pause/results overlays and telemetry dashboard adapt to phone and tablet landscape screens, and a rotate prompt appears in portrait.

| Action                    | Touch control                                                 |
| ------------------------- | ------------------------------------------------------------- |
| Steer left / right        | Hold the on-screen left / right buttons, or tilt left / right |
| Throttle                  | Hold the throttle pedal                                       |
| Brake                     | Hold the brake pedal                                          |
| Handbrake                 | Hold `HB`                                                     |
| Upshift / downshift       | Tap `+` / `−` (manual gearbox)                                |
| Cycle camera              | Tap `CAM`                                                     |
| Recover to the centreline | Tap `REC`                                                     |
| Pause / resume            | Tap the HUD pause button, then Resume                         |

At boot W1 checks the device for a motion sensor. Where permission is required (iOS), it is requested from the Start Race gesture; if granted, tilt steering is enabled automatically and the HUD replaces the steering buttons with a seven-segment level gauge. Tilt past the deadzone to select one of three levels per side (up to full lock) with hysteresis. If the sensor is unavailable, denied or stops reporting, the on-screen steering buttons remain available. Use the pause overlay's **Sensor steering** controls to switch between tilt and touch steering, recenter the neutral grip, or invert the tilt direction.

## Race setup

| Option        | Values                                                       | Notes                                                                                                                                     |
| ------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Circuit       | Interlagos, Las Vegas, Monaco                                | 15, 17 and 19 turns; 4.106 km, 4.923 km and 3.192 km                                                                                      |
| Mode          | Single Race, Grand Prix                                      | Single Race uses the selected distance; Grand Prix runs Q3 practice laps, a 5-lap sprint and a 10-lap feature                             |
| Difficulty    | Baby (Very Easy), Rookie (Easy), Pro (Medium), Legend (Hard) | Presets the RNG distribution of per-car AI levels; harder presets bias rivals toward Pro/Legend, and Legend guarantees two top-level cars |
| Weather       | Sunny, Rain                                                  | Rain enforces Full Wet tyres and lowers grip                                                                                              |
| Gearbox       | Auto, Manual                                                 | Manual requires `E` / `Q`; shift lights and a prompt guide you                                                                            |
| Race distance | 3, 5, 8 laps (Single Race)                                   | Start fuel scales with race distance plus a small reserve; the Grand Prix weekend uses fixed 3 + 5 + 10 lap stages                        |
| Tyres         | Soft, Medium, Hard, Full Wet                                 | Soft is fastest but wears quickly; Hard lasts longest; Full Wet is mandatory in rain                                                      |
| Graphics      | Low, Medium, High, Ultra                                     | Resolution scale, shadows, bloom, rain count, scenery factor, anisotropy                                                                  |

Preferences (setup, graphics, mute state and tilt steering status/invert) are saved in `localStorage` under `w1.preferences.v1`. Use the sound button in the top bar to toggle audio; Web Audio unlocks on the first click or key press.

### Circuits

| Circuit        | Location            | Length   | Turns | Character                                                                                 |
| -------------- | ------------------- | -------- | ----- | ----------------------------------------------------------------------------------------- |
| **Interlagos** | São Paulo, Brazil   | 4.106 km | 15    | Green hills, packed grandstands, city skyline and an uphill start straight.               |
| **Las Vegas**  | Las Vegas, USA      | 4.923 km | 17    | Desert night, neon barriers and skyline, a giant Ferris wheel and flat-out straights.     |
| **Monaco**     | Monte Carlo, Monaco | 3.192 km | 19    | Harbour yachts, promenade hotels, quay palms, a covered tunnel and zero margin for error. |

### Simulation notes

- **Driving model:** an approachable arcade-sim, tuned for keyboard, touch and tilt play while keeping braking points, racing lines and throttle discipline meaningful. The simulation runs at a fixed 120 Hz step with smoothed steering, grip-limited yaw, lateral tyre damping and kerb/off-track penalties. Keyboard, touch and sensor inputs merge into the same steering target; tilt steering quantizes to seven levels (`−3…+3`) with thresholds 6°, 16° and 26°, a 2.5° hysteresis band and a neutral calibration captured from the device's current grip.
- **Fuel:** consumption scales with circuit fuel-per-lap, engine load and time. The tank is filled for the race distance plus roughly one extra lap. Running dry cuts the engine; stop for too long and the car retires.
- **Tyres:** each compound trades dry grip against wear rate; rain uses wet grip and forces Full Wet. Tyre temperature and wear are shown live, and worn tyres warn you before grip falls away.
- **Damage:** barrier impacts and car-to-car contact add damage, reduce power and grip, and visibly tilt the front wing. Reaching 100% retires the car.
- **AI:** each of the nineteen rivals receives a seeded AI level (Baby, Rookie, Pro or Legend) from the chosen difficulty preset's weighted distribution, then builds its pace profile from that level's top speed, cornering, reaction time, mistake frequency, avoidance and a light rubber band. Hard guarantees two Legend cars; easier presets weight the RNG toward easier levels.
- **Grand Prix weekend:** qualifying runs three practice laps and ranks all twenty cars by best lap. The qualifying classification sets the sprint grid; the five-lap sprint classification sets the ten-lap feature grid. Each stage is deterministic from the weekend seed.
- **Telemetry:** sector splits use thirds of the lap, corner time uses track curvature above 1/400 m, and average speed is measured over the distance driven from the grid. The same metrics are recorded for all twenty drivers live and exposed through `getDriverMetrics()` and `RaceSummary.driverMetrics`.
- **Telemetry dashboard:** accessible from the pause and results overlays. Filter by search, team or classification scope; compare best lap, average speed, top speed, sectors, corners or straights; click a bar or row to select a driver; hover the lap-time trend for exact lap times; and sort the full field table.
- **Determinism:** race sessions accept a seed, and the simulation layer is pure TypeScript. Unit and simulation tests lock this behaviour down without needing a browser.

## Maintenance commands

Every workflow is a real Bun TypeScript script in [`scripts/`](scripts/), wired through `package.json`.

| Command                | What it does                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `bun run dev`          | Vite development server with hot reload                        |
| `bun run build`        | Vite production bundle into `dist/`                            |
| `bun run start`        | Serve `dist/` with Bun (`--port`, `--host`, `PORT`, `HOST`)    |
| `bun run preview`      | Alias for `bun run start`                                      |
| `bun run test`         | Run the Bun test suite                                         |
| `bun run test:watch`   | Re-run tests on change                                         |
| `bun run audit`        | Audit dependencies for known vulnerabilities                   |
| `bun run outdated`     | Report outdated dependencies                                   |
| `bun run lint`         | Biome lint (`--write` to auto-fix)                             |
| `bun run format`       | Biome formatting                                               |
| `bun run format:check` | Formatting check (no writes)                                   |
| `bun run typecheck`    | Strict `tsc --noEmit` across src, scripts and tests            |
| `bun run validate`     | Format check → lint → typecheck → tests → production build     |
| `bun run clean`        | Remove `dist/` and caches (`--all` also clears `node_modules`) |
| `bun run reinstall`    | Delete `node_modules` and reinstall from `bun.lock`            |
| `bun run doctor`       | Check Bun version, dependencies, docs and build state          |
| `bun run help`         | Print the command cheat sheet                                  |

Quality gate before opening a pull request:

```bash
bun run validate
```

Useful flags:

```bash
bun run validate -- --keep-going   # report every failing step
bun run validate -- --skip-build   # quality checks without the Vite build
bun run clean -- --all             # then: bun run reinstall
```

## Project structure

```text
W1/
├── index.html              # app shell mount
├── public/favicon.svg      # procedural mark
├── scripts/                # Bun maintenance scripts (dev, build, start, validate, ...)
├── src/
│   ├── main.ts             # boot, inputs, screen state machine, frame loop
│   ├── settings.ts         # localStorage preferences
│   ├── styles.css          # design system, HUD, overlays, responsive rules
│   ├── ui/                 # shell markup, setup menu, HUD, mobile controls, inline icons
│   └── game/
│       ├── config.ts       # types, drivers, tyres, difficulty, graphics presets
│       ├── steering.ts     # pure tilt-to-steer calibration, quantization and axis mapping
│       ├── tracks.ts       # circuit splines, themes, minimap projection, grid
│       ├── vehicle.ts      # player physics, gearbox, fuel, tyres, damage
│       ├── ai.ts           # speed profiles and rival driver logic
│       ├── race.ts         # fixed-step session, timing, sectors, collisions, results
│       ├── weekend.ts      # Grand Prix weekend stages, grids and results
│       ├── format.ts       # lap/gap/clock formatting
│       ├── world.ts        # renderer, composer, cameras, race/preview sync
│       ├── sky.ts          # atmosphere shaders, lighting, rain system
│       ├── trackScene.ts   # road ribbons, kerbs, walls, gantries, tunnel
│       ├── sceneryCore.ts  # grandstands, buildings, trees, palms, landmarks
│       ├── scenery.ts      # per-circuit scenery builders
│       ├── textures.ts     # cached procedural canvas textures
│       ├── carModel.ts     # procedural F1 car and livery materials
│       ├── effects.ts      # particle shaders (smoke, spray, dust, sparks)
│       └── audio.ts        # synthesized Web Audio engine and ambience
├── tests/                  # deterministic Bun tests for simulation & helpers
├── docs/screenshots/       # README captures
├── AGENTS.md               # architecture & contributor guide for agents
└── LICENSE                 # MIT
```

### Architecture at a glance

- **Simulation (`src/game/config.ts`, `tracks.ts`, `vehicle.ts`, `ai.ts`, `race.ts`, `weekend.ts`)** has no DOM dependency. It is deterministic, fixed-step and directly unit-tested.
- **Presentation (`world.ts`, `sky.ts`, `trackScene.ts`, `scenery*.ts`, `carModel.ts`, `textures.ts`, `effects.ts`, `audio.ts`)** builds the scene from the active config and rebuilds it when circuit, weather or graphics change, disposing old GPU resources.
- **UI (`src/ui/`, `styles.css`, `main.ts`)** owns the screen state machine (`menu → countdown → racing ⇄ paused → results`), Grand Prix stage transitions, keyboard input, HUD updates, preferences and modals.
- **Tooling (`scripts/`)** keeps every project command portable, typed and self-documenting.

## Browser support

- Desktop Chrome, Edge, Firefox and Safari with WebGL2 and Web Audio.
- Mobile Chrome, Safari and Firefox on phones and tablets in landscape: touch driving controls work everywhere; tilt steering activates when `DeviceOrientationEvent` is supported and motion access is granted, otherwise touch steering is used.
- WebGL1-only or software-blocked browsers show a friendly fatal screen with a link to the repository.
- High-DPI displays are capped at the selected preset's pixel-ratio limit (Ultra tops out at 2×).
- Desktop layouts adapt down to narrow windows; touch devices use the dedicated landscape layout and show a rotate prompt in portrait.

## Contributing

Pull requests are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, coding conventions, testing expectations and browser QA checklist. By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).

- Report bugs and propose features: [GitHub Issues](https://github.com/BanguDevClub/W1/issues)
- Report security vulnerabilities privately: [SECURITY.md](SECURITY.md)
- AI/coding agents: start with [AGENTS.md](AGENTS.md)

## License

W1 is released under the [MIT License](LICENSE). © 2026 BanguDevClub.

Bundled open-source components retain their own licenses: [Three.js](https://threejs.org/) (MIT), [Vite](https://vite.dev/) (MIT), [Bun](https://bun.sh/) (MIT), [Biome](https://biomejs.dev/) (MIT), [TypeScript](https://www.typescriptlang.org/) (Apache-2.0), and the [Inter](https://rsms.me/inter/) and [Barlow Condensed](https://fonts.google.com/specimen/Barlow+Condensed) fonts (SIL Open Font License 1.1, via Fontsource).

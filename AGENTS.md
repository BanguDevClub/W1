# AGENTS.md

Guide for AI coding agents and new contributors working in the W1 repository.

## What this project is

W1 is a client-only Formula 1 race simulator for the browser. It uses **Bun** for package management, tests and maintenance scripts, **Vite + TypeScript** for bundling, **Three.js** for rendering and **vanilla DOM/CSS** for the interface. There is no server runtime beyond the static production server in `scripts/start.ts`, no backend, no analytics and no external assets (models, textures, audio are procedural).

CI/CD and publishing workflows are intentionally out of scope for this repository. Validation happens locally through `bun run validate`.

## Quick commands

| Command             | Purpose                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `bun install`       | Install dependencies from `bun.lock`                                   |
| `bun run dev`       | Vite dev server at `http://127.0.0.1:5173/`                            |
| `bun run validate`  | Format check → lint → typecheck → tests → production build             |
| `bun run test`      | Run `tests/` with Bun's test runner                                    |
| `bun run typecheck` | Strict `tsc --noEmit` (covers `src`, `scripts`, `tests`, configs)      |
| `bun run lint`      | Biome lint (`--write` to auto-fix)                                     |
| `bun run format`    | Biome format (`--check` to verify only)                                |
| `bun run build`     | Production bundle into `dist/`                                         |
| `bun run start`     | Serve `dist/` on `127.0.0.1:4173` (`--port`, `--host`, `PORT`, `HOST`) |
| `bun run doctor`    | Check local toolchain, dependencies, docs and build state              |

All commands delegate to typed scripts in `scripts/`. Add new scripts there and wire them in `package.json`; never paste long shell one-liners into `package.json`.

## Repository map

- `src/main.ts` — boot, screen state machine (`menu → countdown → racing ⇄ paused → results`), keyboard/pointer wiring, frame loop, results/pause rendering.
- `src/settings.ts` — `localStorage` preferences (`w1.preferences.v1`), sanitized by `sanitizeConfig`; also stores tilt steering enable/invert flags.
- `src/styles.css` — complete visual system: glass panels, menus, HUD, start lights, overlays, responsive breakpoints, reduced-motion rules.
- `src/ui/shell.ts` — static markup for topbar, menu, HUD, pause and results overlays.
- `src/ui/menu.ts` — setup cards/options, hero stats and hints; emits config changes.
- `src/ui/hud.ts` — live HUD updates, timing tower, minimap, systems, toasts, lights overlay.
- `src/ui/mobileControls.ts` — touch driving controls (multi-touch holds and taps), sensor availability probe, permission request, tilt steering UI, pause sensor settings; emits input merged in `main.ts`.
- `src/ui/telemetryDashboard.ts` / `telemetryModel.ts` — all-driver telemetry dashboard, filters, charts and sorting helpers.
- `src/game/config.ts` — source of truth for types, modes, 20 drivers, difficulty presets, per-car AI levels, tyres, graphics presets, defaults and config sanitization.
- `src/game/steering.ts` — pure tilt-steering helpers: screen-angle axis/sign mapping, neutral calibration, seven-level quantization with deadzone and hysteresis, level-to-steer mapping.
- `src/game/tracks.ts` — circuit points, spline sampling (`sampleAt`), left-normal convention, bounds, themes, minimap projection, grid slots, integrity checks.
- `src/game/vehicle.ts` — player vehicle physics (`stepVehicle`), grip, gearbox, fuel, tyres, damage, recovery.
- `src/game/ai.ts` — curvature speed profile and rival driver step.
- `src/game/race.ts` — deterministic fixed-step race session, events, countdown, lap/sector timing, per-driver corner/straight/speed telemetry for all twenty cars, collisions, standings, qualifying and race summaries.
- `src/game/weekend.ts` — Grand Prix weekend orchestration: qualifying (3 practice laps), sprint (5 laps) and feature (10 laps) with classification-based grids.
- `src/game/format.ts` — lap/gap/clock formatting helpers.
- `src/game/world.ts` — `GameWorld`: renderer, EffectComposer, cameras, preview/race rendering, graphics switching, scene lifecycle.
- `src/game/sky.ts` — atmosphere gradients, sun/stars, PMREM environment, rain shader points.
- `src/game/trackScene.ts` — ribbons, kerbs, barriers, start gantry/lights, tunnel.
- `src/game/sceneryCore.ts` / `scenery.ts` — shared placement helpers and per-circuit scenery builders.
- `src/game/textures.ts` — cached procedural canvas textures.
- `src/game/carModel.ts` — shared-geometry procedural F1 car and liveries.
- `src/game/effects.ts` / `audio.ts` — particle shaders and synthesized Web Audio.
- `tests/` — Bun tests for config, tracks, format, steering, vehicle, race, telemetry and weekend logic.
- `scripts/` — project automation (`_shared.ts` contains shared logging/run helpers).

## Invariants and conventions

- **Simulation stays pure.** `config.ts`, `tracks.ts`, `format.ts`, `steering.ts`, `vehicle.ts`, `ai.ts`, `race.ts` and `weekend.ts` must not import DOM APIs. They run under `bun test` with no browser.
- **Fixed simulation step.** `RaceSession` advances at 120 Hz with an accumulator and bounded catch-up. Never make physics depend on render frame time.
- **Determinism.** `RaceSession` and `GrandPrixWeekend` use seeded `mulberry32` RNG streams. Tests rely on fixed seeds; do not introduce `Math.random()` or wall-clock time into simulation modules.
- **Grand Prix weekends.** Each stage is a normal `RaceSession` with a `laps` override, optional starting `gridOrder` and a session kind. Qualifying classifies all 20 cars by best lap; later grids come directly from the previous stage's classification rows.
- **Field size.** `DRIVERS` holds the player plus 19 rivals (`FIELD_SIZE = 20`); grids, timing UI and scene markings use that full field. Do not hardcode a 6-car grid.
- **All-driver telemetry.** `RaceSession` records speeds, sectors, corner/straight time and lap history for all 20 cars. Read live data with `getDriverMetrics()`; finished sessions expose `RaceSummary.driverMetrics`. Do not add dashboard metrics from player-only fields.
- **Timing tower layout.** `.hud-left` reserves space above the bottom HUD; the 20-row tower scrolls inside `.tower-rows` and compacts on short viewports. Never let the tower overlap the controls or speed cluster.
- **Difficulty presets assign AI levels.** `DIFFICULTIES` holds labels, weights and guaranteed top-car counts; per-car pace, mistakes and rubber-banding come from `AI_LEVELS`. `RaceSession` rolls each rival's level from the session RNG, so hard always fields two Legend-level cars while easier presets weight toward lower levels.
- **Track conventions.** `s` increases in the driving direction; tangent `(tx, tz)` is a unit vector; `(nx, nz)` points to the **left** of travel. Wall lateral limit is `halfWidth + runoff`. Track/scene groups use `yawForTangent()` where local `-Z` faces forward and local `+X` is the right-hand normal (so a grandstand on `side` faces local `side × +X` toward the track).
- **Graphics presets.** All quality scaling flows through `GRAPHICS_PRESETS` (`detail`, pixel ratio, shadows, bloom, rain count, scenery factor, anisotropy). Read the active preset; never hardcode visual density elsewhere.
- **Procedural assets only.** Add textures to `textures.ts` (cached by key with repeat/filter settings) and geometry in existing builders. Do not add binary models, images or audio without an explicit requirement and license review.
- **Dispose GPU resources on scene rebuilds.** `GameWorld.loadScene()` rebuilds track/scenery when circuit, weather or graphics change. Use the existing `disposeGroup`/`disposeScenery` paths and shared materials instead of leaking geometries or render targets.
- **No debug globals in commits.** Remove any temporary `window.__W1*` handles or debug logs used during browser QA.
- **Config validation.** New config fields must be optional-safe in `sanitizeConfig` and validated against local storage values.
- **Mobile landscape and tilt steering.** Touch layout is gated by `#app.is-touch` in landscape; touch controls live in `#touch-controls` and only show on countdown/racing. Sensor detection probes `deviceorientation` events (requesting iOS permission on Start), and `steering.ts` stays DOM-free. Positive steer is left, so tilt levels map `+3` left to `-3` right. Touch/tilt input must keep merging through `currentInput()` with keyboard taking precedence.
- **UI markup hygiene.** Use `textContent`/safe DOM APIs for user- or data-driven strings where practical; interpolate only trusted static config into the existing small HTML templates. Keep buttons as real `<button type="button">` elements with `aria-pressed` for option groups and keyboard focus styles intact.
- **Formatting is enforced.** Biome uses single quotes, semicolons, trailing commas, 2-space indent and line width 100. Imports are organized automatically. Avoid `any` (lint error).
- **TypeScript is strict.** `noUncheckedIndexedAccess`, `verbatimModuleSyntax` (use `import type`), `noImplicitOverride`, `allowImportingTsExtensions` (relative imports include `.ts`). Scripts may rely on Bun globals (`@types/bun`).

## Testing expectations

- Simulation/helper changes: add or update a test in `tests/` when behaviour intentionally changes. Tests must be deterministic (fixed seeds), isolated and meaningful — assert observable mechanics/outputs, not implementation trivialities.
- Rendering/UI changes: run `bun run typecheck` and `bun run lint`, then verify the affected screen in a real browser (`bun run dev` or after `bun run build && bun run start`). Check the browser console for errors.
- Browser QA checklist for mobile landscape/touch changes (emulate touch + landscape):
  1. Menu fits phone landscape (e.g. 844×390, 667×375) and tablet landscape (1024×768) with internal setup scroll, visible Start button, footer input-mode status and no horizontal overflow.
  2. During countdown/racing, steering/throttle/brake/handbrake/aux controls do not overlap the centered speed cluster, minimap or HUD top bar; multi-touch holds set and clear `aria-pressed`/`.is-pressed`; manual gearbox reveals shift buttons.
  3. With synthetic `deviceorientation` events, the probe reaches ready, shows the seven-segment tilt gauge, quantizes left/right tilt into levels (with hysteresis), and exposes recenter/toggle/invert in the pause overlay. Without sensor events, it falls back to touch steering.
  4. Pause, results and telemetry overlays fit or scroll cleanly on phone/tablet landscape; portrait touch shows the rotate prompt.
  5. Verify desktop layout and keyboard input remain unaffected.
- Browser QA checklist for gameplay/UI changes:
  1. Menu: circuit/mode/difficulty/weather/gearbox/laps/tyre/graphics options update hero stats, tyre lock and hints; Grand Prix mode swaps race distance for the Q3/sprint/feature plan; menu fits 1440×900; mobile widths scroll properly.
  2. Start race: countdown lights match 2D overlay and 3D gantry; `LIGHTS OUT` banner appears; HUD populates.
  3. Driving: throttle/brake/steer, auto/manual shifts, camera cycle, recover, wrong-way warning, pause/resume/restart/garage.
  4. Pause: graphics switching rebuilds the scene without leaks/errors; resume continues the same race.
  5. Results: finished and retired overlays render 20 rows, fastest lap, telemetry stats; Grand Prix qualifying advances to Sprint and Sprint advances to Feature; final Race Again resets to countdown; Back to Garage returns to menu preview.
  6. Weather: sunny and rain render correctly on all three circuits; Monaco tunnel hides rain; no WebGL errors.
  7. Telemetry: open the dashboard from pause and results; verify all 20 drivers, search/team/scope filters, metric switching, bar/row selection, lap-trend hover tooltip, sorting and Escape/backdrop close. Verify the timing tower does not overlap the bottom HUD at 1440×900, 1280×800 and shorter heights.
- Before finishing, run the narrowest checks covering your edits, then `bun run validate` for a full pass.

## Performance notes

- Scenery uses shared geometries/materials and instancing for trees/palms. Prefer extending those patterns over adding per-object meshes.
- Rain uses a single `Points` shader; particle effects use one `Points` system. Keep counts driven by the graphics preset.
- Canvas textures are cached in `textures.ts`; avoid regenerating them per frame.
- Avoid per-frame allocations in `world.ts` render loops and `hud.ts` where cached elements/vectors already exist.

## When in doubt

- Prefer the boring, safe, consistent choice that matches existing patterns.
- Keep user-facing copy clear and concise; keyboard controls must be documented in `README.md` and reflected in the UI.
- If a change affects setup options, controls, commands or scripts, update `README.md` and `AGENTS.md` together. Record notable user-visible changes in `CHANGELOG.md`.

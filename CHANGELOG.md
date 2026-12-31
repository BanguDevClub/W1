# Changelog

All notable changes to W1 are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Community feedback and balance tuning.

## [2.1.0] - 2026-12-30

### Added

- Mobile landscape layout for smartphones and tablets: a compact two-column setup menu, touch-friendly HUD, pause and results overlays, telemetry dashboard, safe-area insets and a portrait rotate prompt.
- On-screen touch driving controls with multi-touch hold steering, throttle, brake and handbrake, plus tap controls for camera, recovery and manual gearbox shifts.
- Device motion sensor detection for tilt steering: supported devices probe `DeviceOrientationEvent` (requesting permission on Start where required) and map left/right tilt to seven granular steering levels (three each side plus centre) with deadzone and hysteresis. Falls back to touch buttons when no sensor is available, with recenter and invert controls in the pause overlay.
- Tilt steering enabled/invert preferences persisted alongside setup, graphics and mute state.

## [2.0.1] - 2026-12-29

### Added

- All-driver telemetry: every car now records average and top speed, best sectors, corner and straight driving time, distance covered and lap-by-lap history alongside the player.
- Interactive telemetry dashboard in the pause and results overlays, with driver search, team and classification filters, selectable comparison metrics, hoverable lap-time trend chart, sortable table and selected-driver KPI panel.

### Fixed

- Live timing tower now reserves space above the controls and speed HUD, compacts on shorter viewports and scrolls internally instead of colliding with the HUD below when all twenty drivers are shown.

## [2.0.0] - 2026-12-29

### Added

- Grand Prix weekend mode: three timed practice laps set the qualifying order, followed by a five-lap sprint and a ten-lap feature race, with grids carried forward stage by stage.
- Full twenty-car field: nineteen AI rivals across eleven teams and four difficulty levels, with a 20-slot starting grid, taller live timing tower and full results classification.
- Race and car telemetry: live average speed, three sector splits with personal bests, and corner versus straight driving times, carried into the pause overlay and final results.
- Baby difficulty as the new easiest tier, with difficulty presets now assigning weighted per-car AI levels: hard guarantees two Legend rivals while the rest are rolled from the RNG and easier presets favor easier AI levels.

### Fixed

- Interpolated fixed-step rendering between frames and removed artificial camera vibration so the race camera stays smooth on high-refresh displays, kerbs and runoff.

## [1.0.0] - 2026-12-27

### Added

- Initial public release of W1, a browser-built Formula 1 simulator powered by Three.js, TypeScript, Vite and Bun.
- Three fully procedural circuits: Interlagos (4.106 km, 15 turns), Las Vegas (4.923 km, 17 turns) and Monaco (3.192 km, 19 turns), each with unique splines, elevation, themes, scenery, grandstands and landmarks.
- Sunny and rain conditions with wet grip, mandatory full-wet tyres, rain particles, spray, wet reflections and a covered Monaco tunnel.
- Five AI rivals with curvature-derived speed profiles, braking envelopes, racecraft avoidance, mistakes and light rubber-banding across Rookie (Easy), Pro (Medium) and Legend (Hard).
- Arcade-sim vehicle physics with fixed 120 Hz integration, grip-limited cornering, kerbs, runoff, wall impacts, aero damage, 8-speed auto and manual gearboxes, shift lights, rev limiter and track recovery.
- Race strategy systems for fuel consumption, tyre compounds (Soft, Medium, Hard, Full Wet) with wear and temperature, and damage with visual wing deformation and retirements.
- Full race loop: three-lap, five-lap and eight-lap races; five-light start sequence; live timing tower, minimap, lap timing, systems status and flags; pause overlay with live stats and graphics switching; results screen with classification, fastest lap and driver stats.
- Four graphics presets (Low, Medium, High, Ultra) scaling resolution, shadows, bloom, rain density, scenery detail and anisotropy, plus four camera modes (grid, chase, close, airbox T-cam) and results orbit.
- Procedural car models with six team liveries, procedural textures, animated flags, yachts, Ferris wheel, skyline, hills, trees and palms.
- Procedural Web Audio engine, wind, tyre, rain, shift and impact synthesis with mute control.
- Responsive glass UI with locally bundled Inter and Barlow Condensed fonts, reduced-motion support and persisted preferences in `localStorage`.
- Bun maintenance scripts in `scripts/`: dev, build, start/preview, test, test:watch, audit, outdated, lint, format, typecheck, validate, clean, reinstall, doctor and help.
- Deterministic Bun test suite covering config, circuit integrity, formatting, vehicle physics and race sessions.
- Open-source project documentation: README, MIT license, contributing guide, code of conduct, security policy, changelog and agent guide.

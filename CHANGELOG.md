# Changelog

All notable changes to W1 are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Baby difficulty as the new easiest tier, with difficulty presets now assigning weighted per-car AI levels: hard guarantees two Legend rivals while the rest are rolled from the RNG and easier presets favor easier AI levels.

### Fixed

- Interpolated fixed-step rendering between frames and removed artificial camera vibration so the race camera stays smooth on high-refresh displays, kerbs and runoff.

### Planned

- Community feedback and balance tuning.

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

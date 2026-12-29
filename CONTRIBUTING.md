# Contributing to W1

Thanks for wanting to make W1 faster, prettier and more fun. This guide covers the practical steps; [AGENTS.md](AGENTS.md) has a deeper architecture and invariant reference for contributors and coding agents alike.

By participating in this project you agree to uphold our [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Bug reports**: open a [GitHub issue](https://github.com/BanguDevClub/W1/issues) with what happened, what you expected, steps to reproduce, browser/OS/GPU and, if possible, a screenshot and the console output.
- **Driving feel & balance**: tell us which circuit, weather, difficulty and gearbox you used, plus lap times or observations about AI pace, tyre wear, fuel or damage.
- **Code & design**: fix bugs, improve the procedural scenes/UI, add tests, tune physics, polish accessibility.
- **Documentation**: clarify setup steps, controls, or architecture notes.

Please do **not** open public issues for security vulnerabilities; follow [SECURITY.md](SECURITY.md) instead.

## Development setup

1. Install [Bun](https://bun.sh/) 1.3 or newer.
2. Fork and clone the repository, then install dependencies:

   ```bash
   bun install
   ```

3. Start the dev server:

   ```bash
   bun run dev
   ```

   Open `http://127.0.0.1:5173/` in a WebGL2-capable desktop browser.

4. Check your environment at any time:

   ```bash
   bun run doctor
   ```

## Project workflow

- Keep changes focused; one pull request should solve one problem or deliver one cohesive feature.
- Simulation code (`src/game/config.ts`, `tracks.ts`, `format.ts`, `vehicle.ts`, `ai.ts`, `race.ts`) is pure TypeScript with deterministic fixed-step behaviour. Add or update tests under `tests/` when you change it.
- Rendering and UI code (`world.ts`, `sky.ts`, `trackScene.ts`, `scenery*.ts`, `carModel.ts`, `textures.ts`, `effects.ts`, `audio.ts`, `src/ui/`, `src/main.ts`) should be checked in a real browser.
- Follow existing patterns before adding new ones. New runtime dependencies need a clear justification; procedural assets are strongly preferred over binary assets.
- Never commit debug globals, temporary scripts or commented-out code.

## Coding standards

- **TypeScript strict mode**: `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `noImplicitOverride`. Use `import type` for type-only imports and include `.ts` extensions on relative imports.
- **Biome** owns formatting and linting: single quotes, semicolons, trailing commas, 2-space indent, line width 100, organized imports. `any` is an error.
- **Naming**: `PascalCase` for classes/types, `camelCase` for functions/variables, `SCREAMING_SNAKE_CASE` for module constants, kebab-case HTML ids and data attributes.
- **Simulation**: keep fixed-step logic free of DOM/Three.js imports and free of `Math.random()` / wall-clock time. Route randomness through the seeded RNG.
- **Rendering**: reuse shared geometries/materials, drive quality from `GRAPHICS_PRESETS`, and dispose resources when rebuilding scenes.
- **UI**: use real buttons with `aria-pressed` for option groups, preserve keyboard focus visibility, avoid layout overflow at 1440×900, 768×1024 and 390×844, and respect `prefers-reduced-motion`.

## Testing and verification

Run the full local gate before opening a pull request:

```bash
bun run format
bun run validate
```

`validate` runs formatting check, Biome lint, TypeScript typecheck, the Bun test suite and the production build. You can also run individual steps:

```bash
bun run format:check
bun run lint
bun run typecheck
bun run test
bun run build
```

### Adding tests

- Put tests in `tests/` using `bun:test` (`describe`, `test`, `expect`).
- Use fixed seeds for `RaceSession` so results are reproducible.
- Test observable behaviour and edge cases (fuel exhaustion, retirement, rain tyre resolution, lap timing, standings, damage, etc.) rather than incidental defaults.
- For bug fixes, add a regression test when feasible.

### Browser QA checklist

For changes that touch rendering or UI, verify in a browser at `1440×900` (and a narrow viewport when relevant):

- [ ] Menu loads with no console errors; circuit, difficulty, weather, gearbox, laps, tyres and graphics selections update the hero/hints.
- [ ] Starting a race shows the countdown lights (2D and 3D gantry), the `LIGHTS OUT` banner and a populated HUD.
- [ ] Throttle, brake, steering, manual shifts, camera cycle, recover and wrong-way warning behave as expected.
- [ ] Pause/resume, graphics switching while paused, restart and back-to-garage all work without errors.
- [ ] Results screens (finished and retired) render correct data; Race Again and Back to Garage work.
- [ ] Sunny and rainy scenes render on Interlagos, Las Vegas and Monaco; Monaco's tunnel hides rain.
- [ ] No WebGL errors or lost context; performance feels appropriate for the selected preset.

## Pull requests

A good pull request:

1. Has a clear title and description of the problem and approach.
2. Links related issues (`Fixes #123`).
3. Includes tests for simulation changes and browser QA notes for visual/UI changes.
4. Keeps unrelated refactors out.
5. Updates `README.md` / `AGENTS.md` / `CHANGELOG.md` when behaviour, commands or setup change.
6. Passes `bun run validate`.

Maintainers review for correctness, player experience, maintainability and consistency with the project's conventions. Be ready to iterate on feedback. Small, well-explained pull requests are merged fastest.

## Community

- Be respectful and constructive; see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Help newcomers by sharing concrete reproduction steps and browser details.
- Credit contributors in the changelog for notable features.

## License

By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE).

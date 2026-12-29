import { banner, paint, runStep } from './_shared.ts';

interface Step {
  label: string;
  cmd: string[];
}

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    `
W1 validation pipeline

Usage:
  bun run validate [--keep-going] [--skip-build]

Runs, in order:
  1. Formatting check   (biome format .)
  2. Lint               (biome lint .)
  3. Typecheck          (tsc --noEmit)
  4. Tests              (bun test)
  5. Production build   (vite build)

Options:
  --keep-going   Run the remaining steps after a failure
  --skip-build   Stop after tests (skip the Vite bundle)
  -h, --help     Show this help
`.trim(),
  );
  process.exit(0);
}

const keepGoing = args.includes('--keep-going');
const skipBuild = args.includes('--skip-build');

const steps: Step[] = [
  { label: 'Format check', cmd: ['bunx', 'biome', 'format', '.'] },
  { label: 'Lint', cmd: ['bunx', 'biome', 'lint', '.'] },
  { label: 'Typecheck', cmd: ['bunx', 'tsc', '--noEmit'] },
  { label: 'Tests', cmd: ['bun', 'test'] },
  { label: 'Production build', cmd: ['bunx', 'vite', 'build'] },
];
if (skipBuild) steps.pop();

banner('Full validation', 'Format, lint, typecheck, tests and production build in one pass.');

const results: { label: string; code: number; ms: number }[] = [];
for (const step of steps) {
  const started = performance.now();
  const code = await runStep(step.label, step.cmd);
  results.push({ label: step.label, code, ms: performance.now() - started });
  if (code !== 0 && !keepGoing) break;
}
const skipped = steps.slice(results.length).map((step) => step.label);
const failures = results.filter((result) => result.code !== 0);

console.log(`\n${paint.bold('Validation summary')}`);
for (const result of results) {
  const icon = result.code === 0 ? paint.green('✔') : paint.red('✖');
  const status =
    result.code === 0
      ? paint.dim(`— ${(result.ms / 1000).toFixed(2)}s`)
      : paint.red(`— exit ${result.code}`);
  console.log(`  ${icon} ${result.label.padEnd(18)} ${status}`);
}
for (const label of skipped) {
  console.log(`  ${paint.dim('–')} ${label.padEnd(18)} ${paint.dim('— skipped')}`);
}

if (failures.length > 0) {
  console.error(
    `\n${paint.red('✖')} Validation failed: ${failures.map((failure) => failure.label).join(', ')}\n`,
  );
  process.exit(1);
}

console.log(`\n${paint.green('●')} All ${results.length} checks passed.\n`);

import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

banner('Test suite', 'Bun test runner with deterministic simulation coverage.');
if (extra.includes('--watch')) {
  console.log(paint.dim('Watch mode enabled — re-running changed tests.'));
  console.log(`${paint.dim('Press Ctrl+C to stop.')}\n`);
}

process.exit(await runStep('Bun tests', ['bun', 'test', ...extra]));

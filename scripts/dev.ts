import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

banner('Development server', 'Vite hot-reload server for the W1 race simulator.');
console.log(`${paint.dim('Local:')} ${paint.cyan('http://127.0.0.1:5173/')}`);
if (extra.length > 0) {
  console.log(`${paint.dim('Extra Vite args:')} ${extra.join(' ')}`);
}
console.log(`${paint.dim('Press Ctrl+C to stop.')}\n`);

process.exit(await runStep('Vite dev server', ['bunx', 'vite', ...extra]));

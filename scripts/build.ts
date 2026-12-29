import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { banner, paint, rootDir, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

banner('Production build', 'Bundling the UI, simulation and Three.js scene into dist/.');

const code = await runStep('Vite production build', ['bunx', 'vite', 'build', ...extra]);
if (code !== 0) process.exit(code);

const indexFile = join(rootDir, 'dist', 'index.html');
if (!existsSync(indexFile)) {
  console.error(paint.red('\nBuild finished without a dist/index.html output.'));
  process.exit(1);
}

console.log(
  `\n${paint.green('●')} Bundle ready in ${paint.bold('dist/')}. Serve it with ${paint.cyan('bun run start')}.\n`,
);

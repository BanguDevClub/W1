import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

banner('Typecheck', 'Strict TypeScript validation across src, scripts, tests and Vite config.');

const code = await runStep('TypeScript (tsc --noEmit)', ['bunx', 'tsc', '--noEmit', ...extra]);
if (code === 0) console.log(`\n${paint.green('●')} No type errors.\n`);
process.exit(code);

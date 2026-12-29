import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);
const write = extra.includes('--write');
const rest = extra.filter((arg) => arg !== '--write');

banner('Code lint', 'Biome static analysis for src, tests and tooling scripts.');

const cmd = ['bunx', 'biome', 'lint', ...(write ? ['--write'] : []), '.', ...rest];
const code = await runStep(write ? 'Biome lint (auto-fix)' : 'Biome lint', cmd);
if (code === 0) console.log(`\n${paint.green('●')} Lint clean.\n`);
process.exit(code);

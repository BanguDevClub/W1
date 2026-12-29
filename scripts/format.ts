import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);
const check = extra.includes('--check');
const rest = extra.filter((arg) => arg !== '--check');

banner(
  check ? 'Format check' : 'Code format',
  check ? 'Verifying formatting without changing files.' : 'Formatting project files with Biome.',
);

const cmd = check
  ? ['bunx', 'biome', 'format', '.', ...rest]
  : ['bunx', 'biome', 'format', '--write', '.', ...rest];
const code = await runStep(check ? 'Biome format check' : 'Biome format', cmd);
if (code === 0) {
  console.log(`\n${paint.green('●')} ${check ? 'Formatting is clean.' : 'Formatting complete.'}\n`);
}
process.exit(code);

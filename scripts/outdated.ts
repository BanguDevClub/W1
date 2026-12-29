import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

banner('Outdated packages', 'Comparing installed dependencies against the registry.');

const code = await runStep('Bun outdated', ['bun', 'outdated', ...extra]);
if (code === 0) console.log(`\n${paint.green('●')} Dependency report complete.\n`);
process.exit(code);

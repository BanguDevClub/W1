import { banner, paint, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

banner('Security audit', 'Checking installed packages for known vulnerabilities.');

const code = await runStep('Bun audit', ['bun', 'audit', ...extra]);
if (code === 0) console.log(`\n${paint.green('●')} Audit complete.\n`);
process.exit(code);

import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { banner, paint, rootDir, runStep } from './_shared.ts';

const extra = process.argv.slice(2);

if (extra.includes('--help') || extra.includes('-h')) {
  console.log(
    `
W1 dependency reinstall

Usage:
  bun run reinstall

Deletes node_modules and reinstalls dependencies from bun.lock using
"bun install --frozen-lockfile". Extra arguments are forwarded to bun install.
`.trim(),
  );
  process.exit(0);
}

banner('Reinstall dependencies', 'Clean node_modules and install from the lockfile.');

const modules = join(rootDir, 'node_modules');
if (existsSync(modules)) {
  try {
    await rm(modules, { recursive: true, force: true });
    console.log(`${paint.green('✔')} Removed node_modules`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(paint.red(`Could not remove node_modules: ${message}`));
    process.exit(1);
  }
} else {
  console.log(paint.dim('– node_modules not present'));
}

const hasLockfile = existsSync(join(rootDir, 'bun.lock'));
const cmd = ['bun', 'install', ...(hasLockfile ? ['--frozen-lockfile'] : []), ...extra];
const code = await runStep('Bun install', cmd);
if (code === 0) console.log(`\n${paint.green('●')} Dependencies restored.\n`);
process.exit(code);

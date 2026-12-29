import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { banner, paint, rootDir } from './_shared.ts';

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    `
W1 cleanup

Usage:
  bun run clean [--all]

Removes build output and local caches:
  dist/, coverage/, .vite/, node_modules/.vite/, node_modules/.cache/

Options:
  --all   Also remove node_modules (run "bun run reinstall" afterwards)
  -h      Show this help
`.trim(),
  );
  process.exit(0);
}

const all = args.includes('--all');
const targets = ['dist', 'coverage', '.vite', 'node_modules/.vite', 'node_modules/.cache'];
if (all) targets.push('node_modules');

banner(
  'Workspace cleanup',
  all ? 'Removing build output, caches and node_modules.' : 'Removing build output and caches.',
);

let removed = 0;
for (const target of targets) {
  const absolute = join(rootDir, target);
  if (!existsSync(absolute)) {
    console.log(`${paint.dim('–')} ${target} ${paint.dim('(not present)')}`);
    continue;
  }
  try {
    await rm(absolute, { recursive: true, force: true });
    removed++;
    console.log(`${paint.green('✔')} Removed ${paint.bold(target)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`${paint.red('✖')} Could not remove ${target}: ${message}`);
    process.exit(1);
  }
}

console.log(
  `\n${paint.green('●')} Cleanup complete — ${removed} target${removed === 1 ? '' : 's'} removed.${all ? ` Run ${paint.cyan('bun run reinstall')} to restore dependencies.` : ''}\n`,
);

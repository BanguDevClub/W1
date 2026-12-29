import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { banner, paint, rootDir } from './_shared.ts';

interface Check {
  label: string;
  status: 'ok' | 'warn' | 'fail';
  detail: string;
}

const checks: Check[] = [];

function add(label: string, status: Check['status'], detail: string): void {
  checks.push({ label, status, detail });
}

function compareSemver(actual: string, minimum: readonly [number, number, number]): boolean {
  const parts = actual.split('.').map((part) => Number.parseInt(part, 10));
  for (let i = 0; i < 3; i++) {
    const a = parts[i] ?? 0;
    const b = minimum[i] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

banner('Environment doctor', 'Checking the W1 runtime, dependencies and project files.');

add(
  'Bun runtime',
  compareSemver(Bun.version, [1, 3, 0]) ? 'ok' : 'fail',
  `v${Bun.version} on ${process.platform}/${process.arch}${compareSemver(Bun.version, [1, 3, 0]) ? '' : ' — W1 requires Bun >= 1.3'}`,
);

add(
  'Lockfile',
  existsSync(join(rootDir, 'bun.lock')) ? 'ok' : 'warn',
  existsSync(join(rootDir, 'bun.lock')) ? 'bun.lock present' : 'bun.lock missing — run bun install',
);

const deps = ['three', 'vite', 'typescript', '@biomejs/biome'];
const missingDeps = deps.filter((dep) => !existsSync(join(rootDir, 'node_modules', dep)));
add(
  'Dependencies',
  missingDeps.length === 0 ? 'ok' : 'fail',
  missingDeps.length === 0
    ? `${deps.length} core packages installed`
    : `missing: ${missingDeps.join(', ')} — run ${'bun install'}`,
);

const entries = ['index.html', 'src/main.ts', 'vite.config.ts', 'tsconfig.json', 'biome.json'];
const missingEntries = entries.filter((entry) => !existsSync(join(rootDir, entry)));
add(
  'Project files',
  missingEntries.length === 0 ? 'ok' : 'fail',
  missingEntries.length === 0
    ? 'entrypoints and configs present'
    : `missing: ${missingEntries.join(', ')}`,
);

const docs = [
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'AGENTS.md',
];
const missingDocs = docs.filter((doc) => !existsSync(join(rootDir, doc)));
add(
  'Docs & license',
  missingDocs.length === 0 ? 'ok' : 'warn',
  missingDocs.length === 0
    ? `${docs.length} community files present`
    : `missing: ${missingDocs.join(', ')}`,
);

const scriptsDir = join(rootDir, 'scripts');
const scriptCount = existsSync(scriptsDir)
  ? readdirSync(scriptsDir).filter((name) => name.endsWith('.ts') && !name.startsWith('_')).length
  : 0;
add(
  'Maintenance scripts',
  scriptCount >= 13 ? 'ok' : 'warn',
  `${scriptCount} runnable scripts in scripts/`,
);

const hasBuild = existsSync(join(rootDir, 'dist', 'index.html'));
add(
  'Production build',
  hasBuild ? 'ok' : 'warn',
  hasBuild ? 'dist/index.html present' : 'not built yet — run bun run build',
);

const icon = { ok: paint.green('✔'), warn: paint.yellow('!'), fail: paint.red('✖') } as const;
for (const check of checks) {
  console.log(`${icon[check.status]} ${paint.bold(check.label.padEnd(20))} ${check.detail}`);
}

const failures = checks.filter((check) => check.status === 'fail');
const warnings = checks.filter((check) => check.status === 'warn');
console.log('');

if (failures.length > 0) {
  console.error(
    `${paint.red('✖')} ${failures.length} critical issue${failures.length === 1 ? '' : 's'} found.`,
  );
  console.error(paint.dim('Try: bun install && bun run doctor'));
  process.exit(1);
}

if (warnings.length > 0) {
  console.log(
    `${paint.yellow('!')} Ready with ${warnings.length} warning${warnings.length === 1 ? '' : 's'}.`,
  );
} else {
  console.log(`${paint.green('●')} Environment looks healthy.`);
}
console.log(`${paint.dim('Next steps:')} bun run dev  ${paint.dim('·')}  bun run validate\n`);

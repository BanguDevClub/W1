import { paint } from './_shared.ts';

const version = (await Bun.file(new URL('../package.json', import.meta.url)).json()) as {
  version?: string;
};

const sections: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Develop & build',
    rows: [
      ['bun run dev', 'Start the Vite dev server with hot reload'],
      ['bun run build', 'Build the production bundle into dist/'],
      ['bun run start', 'Serve dist/ with Bun (PORT / HOST supported)'],
      ['bun run preview', 'Alias for bun run start'],
      ['bun run doctor', 'Check runtime, dependencies, docs and build output'],
      ['bun run clean', 'Remove dist/ and caches (--all also clears node_modules)'],
      ['bun run reinstall', 'Delete node_modules and install from bun.lock'],
    ],
  },
  {
    title: 'Quality & maintenance',
    rows: [
      ['bun run test', 'Run deterministic unit and simulation tests'],
      ['bun run test:watch', 'Re-run tests on change'],
      ['bun run lint', 'Biome static analysis (pass --write to auto-fix)'],
      ['bun run format', 'Format files with Biome'],
      ['bun run format:check', 'Check formatting without writing'],
      ['bun run typecheck', 'Strict TypeScript check (tsc --noEmit)'],
      ['bun run validate', 'Format, lint, typecheck, test and build in one pass'],
      ['bun run audit', 'Audit installed packages for vulnerabilities'],
      ['bun run outdated', 'List dependencies with newer versions'],
    ],
  },
];

const width = Math.max(...sections.flatMap((section) => section.rows.map(([cmd]) => cmd.length)));

console.log(`
${paint.bold(paint.red('W1'))} ${paint.dim('·')} Formula 1 browser simulator ${paint.dim(`v${version.version ?? '1.0.0'}`)}

${paint.bold('Usage:')} bun run <command> ${paint.dim('[-- extra args]')}
`);

for (const section of sections) {
  console.log(paint.cyan(paint.bold(section.title)));
  for (const [cmd, description] of section.rows) {
    console.log(`  ${paint.bold(cmd.padEnd(width))}  ${description}`);
  }
  console.log('');
}

console.log(paint.cyan(paint.bold('Useful options')));
console.log(
  `  ${paint.bold('bun run start -- --port 8080')}       ${paint.dim('Serve the bundle on a custom port')}`,
);
console.log(
  `  ${paint.bold('bun run validate -- --keep-going')}   ${paint.dim('Report every failing check')}`,
);
console.log(
  `  ${paint.bold('bun run validate -- --skip-build')}   ${paint.dim('Run quality checks only')}`,
);
console.log(
  `  ${paint.bold('bun run format -- --check')}         ${paint.dim('Check formatting only')}`,
);
console.log(
  `  ${paint.bold('bun run clean -- --all')}            ${paint.dim('Also remove node_modules')}`,
);
console.log(`
${paint.dim('Repository:')} ${paint.cyan('https://github.com/BanguDevClub/W1')}
${paint.dim('Guide:')}      README.md ${paint.dim('·')} CONTRIBUTING.md ${paint.dim('·')} AGENTS.md
`);

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const rootDir = resolve(here, '..');

const colorEnabled = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const wrap =
  (code: string) =>
  (text: string): string =>
    colorEnabled ? `\x1b[${code}m${text}\x1b[0m` : text;

export const paint = {
  red: wrap('31'),
  green: wrap('32'),
  yellow: wrap('33'),
  magenta: wrap('35'),
  cyan: wrap('36'),
  dim: wrap('2'),
  bold: wrap('1'),
};

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
}

export function banner(title: string, subtitle?: string): void {
  console.log(`\n${paint.bold(paint.red('W1'))} ${paint.dim('/')} ${paint.bold(title)}`);
  if (subtitle) console.log(paint.dim(subtitle));
  console.log();
}

export async function run(cmd: string[], options: RunOptions = {}): Promise<number> {
  try {
    const proc = Bun.spawn(cmd, {
      cwd: options.cwd ?? rootDir,
      env: { ...process.env, FORCE_COLOR: colorEnabled ? '1' : '0', ...options.env },
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
    return await proc.exited;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(paint.red(`Failed to launch ${cmd[0]}: ${message}`));
    return 1;
  }
}

export async function runStep(
  label: string,
  cmd: string[],
  options: RunOptions = {},
): Promise<number> {
  console.log(`${paint.cyan('▸')} ${paint.bold(label)} ${paint.dim(`(${cmd.join(' ')})`)}\n`);
  const started = performance.now();
  const code = await run(cmd, options);
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  if (code === 0) {
    console.log(`\n${paint.green('✔')} ${paint.bold(label)} ${paint.dim(`— ${seconds}s`)}`);
  } else {
    console.error(
      `${paint.red('✖')} ${paint.bold(label)} ${paint.red(`failed (exit ${code})`)} ${paint.dim(`— ${seconds}s`)}`,
    );
  }
  return code;
}

export function hasFlag(name: string, argv = process.argv.slice(2)): boolean {
  return argv.includes(name) || argv.includes(`--${name}`);
}

export function withoutFlags(flags: readonly string[], argv = process.argv.slice(2)): string[] {
  const blocked = new Set(flags.flatMap((flag) => [flag, `--${flag}`]));
  return argv.filter((arg) => !blocked.has(arg));
}

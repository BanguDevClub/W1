import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { banner, paint, rootDir } from './_shared.ts';

const args = process.argv.slice(2);

function optionValue(names: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg) continue;
    for (const name of names) {
      if (arg === name) return args[i + 1];
      if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
    }
  }
  return undefined;
}

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    `
W1 production server

Usage:
  bun run start [--port 4173] [--host 127.0.0.1]

Options:
  -p, --port <port>   Port to listen on (default: PORT env or 4173)
  -H, --host <host>   Host interface (default: HOST env or 127.0.0.1)
  -h, --help          Show this help

Serves the production bundle from dist/. Run "bun run build" first.
`.trim(),
  );
  process.exit(0);
}

banner('Production server', 'Serving the built W1 bundle with Bun.');

const distDir = resolve(rootDir, 'dist');
const indexFile = join(distDir, 'index.html');
if (!existsSync(indexFile)) {
  console.error(paint.red('No production build found in dist/.'));
  console.error(`Run ${paint.cyan('bun run build')} first, then start the server again.`);
  process.exit(1);
}

const rawPort = optionValue(['--port', '-p']) ?? process.env.PORT ?? '4173';
const port = Number.parseInt(rawPort, 10);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(paint.red(`Invalid port: ${rawPort}`));
  process.exit(1);
}
const host = optionValue(['--host', '-H']) ?? process.env.HOST ?? '127.0.0.1';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.wasm': 'application/wasm',
};

function contentType(filePath: string): string {
  return MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function resolveRequestPath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  const candidate = resolve(distDir, relative);
  if (candidate !== distDir && !candidate.startsWith(`${distDir}${sep}`)) return null;
  return candidate;
}

function isHashedAsset(pathname: string): boolean {
  return pathname.startsWith('/assets/') && /-[A-Za-z0-9_-]{6,}\.[A-Za-z0-9]+$/.test(pathname);
}

function fetchAsset(request: Request): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const url = new URL(request.url);
  const candidate = resolveRequestPath(url.pathname);
  if (!candidate) {
    return new Response('Bad Request', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  let filePath = candidate;
  let present = existsSync(filePath);
  if (present && statSync(filePath).isDirectory()) {
    filePath = join(filePath, 'index.html');
    present = existsSync(filePath);
  }

  if (!present) {
    const extension = extname(url.pathname);
    if (extension && extension !== '.html') {
      return new Response('Not Found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (url.pathname !== '/' && url.pathname !== '/index.html') {
      // Relative asset paths only resolve correctly from the bundle root.
      return new Response(null, { status: 302, headers: { Location: '/' } });
    }
    filePath = indexFile;
  }

  const servingIndex = filePath === indexFile;
  const cacheControl = isHashedAsset(url.pathname)
    ? 'public, max-age=31536000, immutable'
    : servingIndex
      ? 'no-cache'
      : 'public, max-age=3600';
  const headers = {
    'Content-Type': contentType(filePath),
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  };

  if (request.method === 'HEAD') return new Response(null, { headers });
  return new Response(Bun.file(filePath), { headers });
}

let server: ReturnType<typeof Bun.serve>;
try {
  server = Bun.serve({
    port,
    hostname: host,
    development: false,
    fetch: fetchAsset,
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(paint.red(`Could not start server: ${message}`));
  process.exit(1);
}

const displayHost = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
console.log(
  `${paint.green('●')} Serving ${paint.bold('dist/')} at ${paint.cyan(`http://${displayHost}:${server.port}/`)}`,
);
console.log(paint.dim('Press Ctrl+C to stop.\n'));

const shutdown = (): void => {
  server.stop(true);
  console.log(`\n${paint.dim('Server stopped.')}`);
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await new Promise<void>(() => {});

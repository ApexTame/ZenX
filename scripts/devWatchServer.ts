import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { DevelopmentBuild } from '../src/types/development.js';

function fingerprint(files: Map<string, Buffer>, includes: (name: string) => boolean): string {
  const hash = createHash('sha256');
  for (const [name, contents] of [...files].sort(([left], [right]) => left.localeCompare(right))) {
    if (includes(name)) hash.update(name).update(contents);
  }
  return hash.digest('hex');
}

export function createDevWatchServer(endpoint: string): Plugin {
  const clients = new Set<ServerResponse>();
  const server = createServer((request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET') {
      response.writeHead(405).end();
      return;
    }

    const pathname = new URL(request.url ?? '/', endpoint).pathname;
    if (pathname === '/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
      response.write('retry: 1000\n\n');
      clients.add(response);
      if (latest) response.write(`data: ${JSON.stringify(latest)}\n\n`);
      request.on('close', () => clients.delete(response));
      return;
    }

    if (pathname === '/status') {
      response.writeHead(latest ? 200 : 503, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(latest ?? { error: 'Waiting for a successful build.' }));
      return;
    }

    response.writeHead(404).end();
  });
  const state = { watching: false, started: false, heartbeat: null as NodeJS.Timeout | null };
  let latest: DevelopmentBuild | null = null;
  let next: DevelopmentBuild | null = null;

  return {
    name: 'zenx-dev-watch-server',
    apply: 'build',
    // Vite emits the combined stylesheet before post plugins generate their assets.
    enforce: 'post',
    configResolved(config): void {
      state.watching = config.build.watch != null;
    },
    async buildStart(): Promise<void> {
      next = null;
      if (!state.watching || state.started) return;
      const address = new URL(endpoint);
      await new Promise<void>((complete, reject) => {
        server.once('error', reject);
        server.listen(Number(address.port), address.hostname, () => {
          server.removeListener('error', reject);
          complete();
        });
      });
      state.started = true;
      state.heartbeat = setInterval(() => {
        for (const client of clients) client.write(': heartbeat\n\n');
      }, 15_000);
      state.heartbeat.unref();
      this.info(`Dev updates: ${endpoint} (styles update live; code refreshes Kick tabs).`);
    },
    generateBundle(_options, bundle): void {
      if (!state.watching) return;
      const files = new Map(
        Object.entries(bundle).map(([name, file]) => [
          name,
          Buffer.from(file.type === 'chunk' ? file.code : file.source),
        ]),
      );
      next = {
        revision: randomUUID(),
        scripts: fingerprint(files, (name) => name.endsWith('.js') && name !== 'entry/content.js'),
        styles: fingerprint(files, (name) => name.endsWith('.css')),
        extension: fingerprint(
          files,
          (name) => name === 'manifest.json' || name === 'entry/content.js' || name === 'entry/background.js',
        ),
      };
      // A disconnected page can identify its bundled build before the watcher reconnects.
      this.emitFile({ type: 'asset', fileName: 'assets/development.json', source: JSON.stringify(next) });
    },
    writeBundle(): void {
      if (!next) return;
      // Announce only completed output, never a failed or partially written rebuild.
      latest = next;
      for (const client of clients) client.write(`data: ${JSON.stringify(latest)}\n\n`);
    },
    closeWatcher(): void {
      if (state.heartbeat) clearInterval(state.heartbeat);
      for (const client of clients) client.end();
      clients.clear();
      server.close();
      server.closeAllConnections();
    },
  };
}

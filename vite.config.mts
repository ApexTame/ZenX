import { cp, mkdir, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, relative } from 'node:path';
import { build, defineConfig } from 'vite';
import type { Connect, Plugin, UserConfig } from 'vite';
import type { ChunkingContext } from 'rolldown';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { createManifest } from './manifest.ts';
import {
  getBrowserTarget,
  devPort,
  devServerUrl,
  getDevReloadPath,
  getOutDir,
  isDevMode,
  r,
  sourceAlias,
  version,
} from './vite.utils.ts';
import type { BrowserTarget } from './vite.utils.ts';

const DevEntryPath = '/@zenx/dev.js';
const ResolvedDevEntryId = '\0zenx-dev-entry';
const AllowedDevOrigins = /^(?:https:\/\/(?:dashboard\.)?kick\.com|(?:chrome|moz)-extension:\/\/[^/]+)$/u;

// Core bootstrap and database files reload the Kick tab cleanly instead of hot-patching globals.
const ignoreHmrFiles = new Set(['main.ts', 'main.tsx', 'idb.ts', 'moduleSettings.ts', 'updateNotices.ts']);

function getSourceChunkName(moduleId: string, context: ChunkingContext): string | null {
  const sourcePath = moduleId.replaceAll('\\', '/').split('/src/')[1];
  if (!sourcePath || context.getModuleInfo(moduleId)?.isEntry) return null;

  const app = sourcePath.match(/^app\/(chat|settings)\//u);
  if (app) return app[1] === 'chat' ? 'chat' : 'settings-ui';

  const feature = sourcePath.match(/^modules\/(?:(?:appearance|chat|video|layout)\/)?(?:sidebars\/)?([^/]+)\//u);
  if (feature) return `feature-${feature[1]}`;

  return 'shared';
}

function createManifestPlugin(target: BrowserTarget, dev: boolean): Plugin {
  return {
    name: 'zenx-manifest',
    apply: 'build',
    generateBundle(): void {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify(createManifest(target, dev), null, 2),
      });
    },
  };
}

function createDevPagePlugin(): Plugin {
  return {
    name: 'zenx-dev-page',
    apply: 'serve',
    resolveId(id): string | null {
      return id === DevEntryPath ? ResolvedDevEntryId : null;
    },
    load(id): string | null {
      if (id !== ResolvedDevEntryId) return null;
      return [
        "import '/src/modules/early.ts';",
        "import '/@vite/client';",
        "import RefreshRuntime from '/@react-refresh';",
        'RefreshRuntime.injectIntoGlobalHook(window);',
        'window.$RefreshReg$ = () => {};',
        'window.$RefreshSig$ = () => (type) => type;',
        'window.__vite_plugin_react_preamble_installed__ = true;',
        "await import('/src/modules/main.ts');",
      ].join('\n');
    },
    configureServer(server): void {
      // Prepend Private Network Access header before Vite's CORS middleware so OPTIONS preflights receive it.
      server.middlewares.stack.unshift({
        route: '',
        handle: (request: IncomingMessage, response: ServerResponse, next: Connect.NextFunction) => {
          if (request.headers['access-control-request-private-network']) {
            response.setHeader('Access-Control-Allow-Private-Network', 'true');
          }
          next();
        },
      });
    },
    handleHotUpdate(context): [] | void {
      const rel = relative(r(), context.file).replaceAll('\\', '/');
      if (rel.startsWith('src/background/') || rel.startsWith('src/content/')) return [];
      if (ignoreHmrFiles.has(basename(context.file))) {
        context.server.ws.send({ type: 'full-reload' });
        return [];
      }
    },
  };
}

function createDevExtensionPlugin(target: BrowserTarget): Plugin {
  type Entry = 'background' | 'content' | 'devloader';
  const dependencies = new Map<Entry, Set<string>>();
  const outDir = r(getOutDir(target, true));
  const reloadClients = new Set<ServerResponse>();
  let pendingBuild = Promise.resolve();

  const buildEntry = async (configName: Entry): Promise<void> => {
    const inputs = new Set<string>();
    await build({
      configFile: r(`vite.config.${configName}.mts`),
      mode: `${target}-dev`,
      logLevel: 'warn',
      plugins: [
        {
          name: 'zenx-dev-entry-inputs',
          generateBundle(_, bundle) {
            for (const chunk of Object.values(bundle)) {
              if (chunk.type !== 'chunk') continue;
              for (const id of chunk.moduleIds) inputs.add(relative(r(), id.split('?')[0]).replaceAll('\\', '/'));
            }
          },
        },
      ],
    });
    dependencies.set(configName, inputs);
  };

  const prepareExtensionShell = async (): Promise<void> => {
    await mkdir(outDir, { recursive: true });
    await cp(r('public'), outDir, { recursive: true, force: true });
    await writeFile(r(getOutDir(target, true), 'manifest.json'), JSON.stringify(createManifest(target, true), null, 2));
    await buildEntry('background');
    await buildEntry('content');
    if (target === 'firefox') await buildEntry('devloader');
  };

  const notifyExtensionReload = (): void => {
    for (const client of reloadClients) {
      if (!client.writableEnded) client.write('data: reload\n\n');
    }
  };

  return {
    name: `zenx-dev-${target}`,
    apply: 'serve',
    async configureServer(server): Promise<void> {
      // Lightweight SSE stream for background.ts auto-reload (avoids Vite 8's tokenized HMR WebSocket).
      server.middlewares.use(getDevReloadPath(target), (_request, response) => {
        response.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
        });
        response.write(': connected\n\n');
        reloadClients.add(response);
        response.on('close', () => reloadClients.delete(response));
      });

      const heartbeat = setInterval(() => {
        for (const client of reloadClients) {
          if (!client.writableEnded) client.write(': ping\n\n');
        }
      }, 20_000);
      heartbeat.unref();

      server.httpServer?.once('close', () => {
        clearInterval(heartbeat);
        for (const client of reloadClients) client.end();
        reloadClients.clear();
      });

      await prepareExtensionShell();
      server.config.logger.info(
        `  ZenX (${target}) dev shell ready in ${getOutDir(target, true)} -> ${devServerUrl}${DevEntryPath}`,
      );

      const enqueueRebuild = (entries: Entry[]): void => {
        pendingBuild = pendingBuild
          .then(async () => {
            for (const entry of entries) await buildEntry(entry);
            notifyExtensionReload();
          })
          .catch((error: unknown) => {
            server.config.logger.error(
              `ZenX failed to rebuild ${entries.join(', ')}: ${error instanceof Error ? error.message : String(error)}`,
            );
          });
      };

      server.watcher.on('change', (file) => {
        const rel = relative(r(), file).replaceAll('\\', '/');
        const entries = [...dependencies.keys()].filter((entry) => dependencies.get(entry)?.has(rel));
        if (entries.length) enqueueRebuild(entries);
      });
    },
  };
}

export default defineConfig(({ command, mode }): UserConfig => {
  const target = command === 'build' ? getBrowserTarget(mode) : undefined;
  const dev = command === 'serve' || isDevMode(mode);

  return {
    base: dev ? `${devServerUrl}/` : './',
    define: {
      'import.meta.env.VITE_ZENX_VERSION': JSON.stringify(version),
      'import.meta.env.VITE_ZENX_DEV_SERVER': JSON.stringify(dev ? devServerUrl : ''),
    },
    resolve: {
      alias: sourceAlias,
    },
    server: {
      host: '127.0.0.1',
      port: devPort,
      strictPort: true,
      origin: devServerUrl,
      cors: { origin: AllowedDevOrigins },
      headers: {
        'Access-Control-Allow-Private-Network': 'true',
      },
      hmr: {
        protocol: 'ws',
        host: '127.0.0.1',
        port: devPort,
      },
    },
    plugins: [
      react({
        reactRefreshHost: dev ? devServerUrl : undefined,
      }),
      babel({
        presets: [reactCompilerPreset()],
        // Kick renders these with its own React instance; compiler-inserted hooks would use ZenX's instance.
        exclude: [
          /[\\/]node_modules[\\/]|\0rolldown[\\/]runtime\.js/u,
          /[\\/]src[\\/]assets[\\/]Icons[\\/]/u,
          /[\\/]sidebars[\\/]components[\\/]Native[^\\/]*\.tsx$/u,
        ],
      }),
      ...(target
        ? [createManifestPlugin(target, dev)]
        : [createDevPagePlugin(), createDevExtensionPlugin('chromium'), createDevExtensionPlugin('firefox')]),
    ],
    build: target && {
      outDir: getOutDir(target, dev),
      emptyOutDir: true,
      cssCodeSplit: false,
      modulePreload: false,
      sourcemap: dev,
      rolldownOptions: {
        checks: { pluginTimings: false },
        input: {
          site: r('src/modules/main.ts'),
        },
        output: {
          // Folder-based chunks can contain cycles; preserve source initialization order.
          strictExecutionOrder: true,
          entryFileNames: 'site.js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: 'assets/[name][extname]',
          codeSplitting: {
            groups: [
              {
                name: 'mux',
                test: /node_modules[\\/]mux\.js[\\/]/u,
                priority: 20,
              },
              {
                name: 'audio-encoder',
                test: /node_modules[\\/]wasm-media-encoders[\\/]/u,
                priority: 20,
              },
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/u,
                priority: 20,
              },
              {
                name: 'vendor',
                test: /node_modules[\\/]/u,
                priority: 10,
              },
              {
                name: getSourceChunkName,
                test: /[\\/]src[\\/]/u,
                priority: 5,
                minSize: 10_000,
                maxSize: 400_000,
                entriesAware: true,
                includeDependenciesRecursively: false,
              },
            ],
          },
        },
      },
    },
  };
});

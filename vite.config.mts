import { cp, mkdir, writeFile } from 'node:fs/promises';
import { basename, relative } from 'node:path';
import { build, defineConfig } from 'vite';
import type { Plugin, UserConfig } from 'vite';
import type { ChunkingContext } from 'rolldown';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { createManifest } from './manifest.ts';
import {
  getBrowserTarget,
  getDevPort,
  getDevServerUrl,
  getOutDir,
  isDevMode,
  r,
  sourceAlias,
  version,
} from './vite.utils.ts';
import type { BrowserTarget } from './vite.utils.ts';

const DevEntryPath = '/@zenx/dev.js';
const ResolvedDevEntryId = '\0zenx-dev-entry';
const KickOriginPattern = /^https:\/\/(?:dashboard\.)?kick\.com$/u;

// Core bootstrap and database files reload the Kick tab cleanly instead of hot-patching globals.
const ignoreHmrFiles = new Set(['main.ts', 'main.tsx', 'idb.ts', 'versions.idb.ts', 'moduleSettings.ts']);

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

function createDevExtensionPlugin(mode: string, target: BrowserTarget): Plugin {
  const outDir = r(getOutDir(target, true));
  const devServerUrl = getDevServerUrl(target);
  let pendingBuild = Promise.resolve();

  const buildEntry = async (configName: 'background' | 'content'): Promise<void> => {
    await build({
      configFile: r(`vite.config.${configName}.mts`),
      mode,
      logLevel: 'warn',
    });
  };

  const prepareExtensionShell = async (): Promise<void> => {
    await mkdir(outDir, { recursive: true });
    await cp(r('public'), outDir, { recursive: true, force: true });
    await writeFile(r(getOutDir(target, true), 'manifest.json'), JSON.stringify(createManifest(target, true), null, 2));
    await buildEntry('background');
    await buildEntry('content');
  };

  return {
    name: 'zenx-dev-extension',
    apply: 'serve',
    resolveId(id): string | null {
      return id === DevEntryPath ? ResolvedDevEntryId : null;
    },
    load(id): string | null {
      if (id !== ResolvedDevEntryId) return null;
      return [
        "import '/@vite/client';",
        "import RefreshRuntime from '/@react-refresh';",
        'RefreshRuntime.injectIntoGlobalHook(window);',
        'window.$RefreshReg$ = () => {};',
        'window.$RefreshSig$ = () => (type) => type;',
        'window.__vite_plugin_react_preamble_installed__ = true;',
        "await import('/src/modules/main.ts');",
      ].join('\n');
    },
    async configureServer(server): Promise<void> {
      // Allow Chromium Private Network Access preflights from Kick to the local Vite server.
      server.middlewares.use((request, response, next) => {
        if (request.headers['access-control-request-private-network']) {
          response.setHeader('Access-Control-Allow-Private-Network', 'true');
        }
        next();
      });

      await prepareExtensionShell();
      server.config.logger.info(
        `  ZenX (${target}) dev shell ready in ${getOutDir(target, true)} -> ${devServerUrl}${DevEntryPath}`,
      );

      const enqueueRebuild = (entry: 'background' | 'content'): void => {
        pendingBuild = pendingBuild
          .then(async () => {
            await buildEntry(entry);
            server.ws.send({ type: 'custom', event: 'zenx:reload-extension', data: { entry } });
          })
          .catch((error: unknown) => {
            server.config.logger.error(
              `ZenX failed to rebuild ${entry}.js: ${error instanceof Error ? error.message : String(error)}`,
            );
          });
      };

      server.watcher.on('change', (file) => {
        const rel = relative(r(), file).replaceAll('\\', '/');
        if (rel.startsWith('src/background/')) enqueueRebuild('background');
        else if (rel.startsWith('src/content/')) enqueueRebuild('content');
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

export default defineConfig(({ mode }): UserConfig => {
  const target = getBrowserTarget(mode);
  const dev = isDevMode(mode);
  const port = getDevPort(target);
  const devServerUrl = getDevServerUrl(target);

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
      host: 'localhost',
      port,
      strictPort: true,
      origin: devServerUrl,
      cors: { origin: KickOriginPattern },
      hmr: {
        protocol: 'ws',
        host: 'localhost',
        port,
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
      createManifestPlugin(target, dev),
      createDevExtensionPlugin(mode, target),
    ],
    build: {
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

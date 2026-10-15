import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { build, defineConfig } from 'vite';
import type { Plugin, UserConfig } from 'vite';
import type { ChunkingContext } from 'rolldown';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { createManifest } from './manifest.js';
import type { BrowserTarget } from './manifest.js';
import { createDevWatchServer } from './scripts/devWatchServer.js';

const sourceAlias = { '~': fileURLToPath(new URL('./src', import.meta.url)) };

export function getBrowserTarget(mode: string): BrowserTarget {
  const browser = mode.split('-')[0];
  if (browser === 'chrome') return 'chromium';
  if (browser === 'firefox') return 'firefox';
  throw new Error(`Unsupported browser build mode: ${mode}`);
}

function createManifestPlugin(target: BrowserTarget, development: boolean): Plugin {
  const rulesPath = fileURLToPath(new URL('./src/modules/ad-blocker/rules/ad-domains.json', import.meta.url));
  return {
    name: 'zenx-manifest',
    buildStart(): void {
      this.addWatchFile(rulesPath);
    },
    generateBundle(): void {
      const rulesSource = readFileSync(rulesPath, 'utf8');
      const manifest = createManifest(target, development);
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify(manifest, null, 2),
      });
      this.emitFile({
        type: 'asset',
        fileName: manifest.declarative_net_request.rule_resources[0].path,
        source: rulesSource,
      });
    },
  };
}

function createModuleWatchPlugin(): Plugin {
  const modulesDirectory = fileURLToPath(new URL('./src/modules', import.meta.url));

  return {
    name: 'zenx-watch-modules',
    buildStart(): void {
      this.addWatchFile(modulesDirectory);
    },
  };
}

function getEntryFileName(name: string): string {
  if (name === 'main') return 'modules/main.js';
  return `entry/${name}.js`;
}

function getOutputDirectory(target: BrowserTarget, development: boolean): string {
  const outputName = target === 'firefox' ? 'firefox-mv3' : 'chrome-mv3';
  return `dist/${outputName}${development ? '-dev' : ''}`;
}

function createContentScriptPlugin(mode: string, development: boolean, endpoint: string): Plugin {
  const entry = fileURLToPath(new URL('./src/content/content.ts', import.meta.url));

  return {
    name: 'zenx-content-script',
    buildStart(): void {
      this.addWatchFile(entry);
    },
    async generateBundle(): Promise<void> {
      // Chrome loads content scripts as classic scripts, so their helpers must be bundled inline.
      const result = await build({
        configFile: false,
        mode,
        publicDir: false,
        logLevel: 'warn',
        resolve: { alias: sourceAlias },
        define: { 'import.meta.env.VITE_ZENX_DEV_ENDPOINT': JSON.stringify(endpoint) },
        build: {
          write: false,
          sourcemap: development,
          lib: { entry, formats: ['iife'], name: 'ZenXContent' },
          rolldownOptions: { output: { entryFileNames: 'entry/content.js' } },
        },
      });

      for (const bundle of Array.isArray(result) ? result : [result]) {
        if (!('output' in bundle)) {
          await bundle.close();
          this.error('Content script build unexpectedly entered watch mode.');
        }
        for (const output of bundle.output) {
          if (output.type === 'chunk') {
            this.emitFile({ type: 'prebuilt-chunk', fileName: output.fileName, code: output.code });
            for (const id of Object.keys(output.modules)) this.addWatchFile(id);
          } else {
            this.emitFile({ type: 'asset', fileName: output.fileName, source: output.source });
          }
        }
      }
    },
  };
}

function getSourceChunkName(moduleId: string, context: ChunkingContext): string | null {
  const sourcePath = moduleId.replaceAll('\\', '/').split('/src/')[1];
  if (!sourcePath || context.getModuleInfo(moduleId)?.isEntry) return null;

  // Keep background dependencies out of page feature chunks.
  const pending = [moduleId];
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const module = context.getModuleInfo(id);
    if (!module) continue;
    if (module.isEntry && /[\\/]src[\\/]background[\\/]/u.test(id)) return null;
    pending.push(...module.importers);
  }

  const app = sourcePath.match(/^app\/(chat|settings)\//u);
  if (app) return app[1] === 'chat' ? 'chat' : 'settings-ui';

  const feature = sourcePath.match(/^modules\/(?:sidebars\/)?([^/]+)\//u);
  if (feature) return `feature-${feature[1]}`;

  return 'shared';
}

export default defineConfig(({ mode }): UserConfig => {
  const target = getBrowserTarget(mode);
  const development = mode.endsWith('-dev');
  const endpoint = development ? `http://127.0.0.1:${target === 'firefox' ? 5174 : 5173}` : '';

  return {
    base: './',
    define: {
      'import.meta.env.VITE_ZENX_VERSION': JSON.stringify(createManifest(target).version),
      'import.meta.env.VITE_ZENX_DEV_ENDPOINT': JSON.stringify(endpoint),
    },
    resolve: {
      alias: sourceAlias,
    },
    plugins: [
      react(),
      babel({
        presets: [reactCompilerPreset()],
        // Kick renders these with its own React instance; compiler-inserted hooks would use ZenX's instance.
        exclude: [
          /[\\/]node_modules[\\/]|\0rolldown[\\/]runtime\.js/u,
          /[\\/]src[\\/]assets[\\/]Icons[\\/]/u,
          /[\\/]sidebar-(?:favorites|following-tools)[\\/]components[\\/]Native[^\\/]*\.tsx$/u,
          /[\\/]sidebars[\\/]components[\\/]Native[^\\/]*\.tsx$/u,
        ],
      }),
      createModuleWatchPlugin(),
      createContentScriptPlugin(mode, development, endpoint),
      createManifestPlugin(target, development),
      ...(development ? [createDevWatchServer(endpoint)] : []),
    ],
    build: {
      outDir: getOutputDirectory(target, development),
      emptyOutDir: true,
      cssCodeSplit: false,
      modulePreload: false,
      sourcemap: development,
      rolldownOptions: {
        checks: { pluginTimings: false },
        input: {
          settings: fileURLToPath(new URL('./index.html', import.meta.url)),
          background: fileURLToPath(new URL('./src/background/background.ts', import.meta.url)),
          main: fileURLToPath(new URL('./src/modules/main.ts', import.meta.url)),
        },
        output: {
          // Folder-based chunks can contain cycles; preserve source initialization order.
          strictExecutionOrder: true,
          entryFileNames: (chunk): string => getEntryFileName(chunk.name),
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

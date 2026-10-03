import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import type { Plugin, UserConfig } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { createManifest } from './manifest.js';
import type { BrowserTarget } from './manifest.js';

export function getBrowserTarget(mode: string): BrowserTarget {
  const browser = mode.split('-')[0];
  if (browser === 'chrome') return 'chromium';
  if (browser === 'firefox') return 'firefox';
  throw new Error(`Unsupported browser build mode: ${mode}`);
}

function createManifestPlugin(target: BrowserTarget): Plugin {
  return {
    name: 'zenx-manifest',
    generateBundle(): void {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify(createManifest(target), null, 2),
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
  if (target === 'firefox') return 'dist/firefox-mv3';
  return development ? 'dist/chrome-mv3-dev' : 'dist/chrome-mv3';
}

export default defineConfig(({ mode }): UserConfig => {
  const target = getBrowserTarget(mode);
  const development = mode.endsWith('-dev');

  return {
    base: './',
    define: {
      'import.meta.env.VITE_ZENX_VERSION': JSON.stringify(createManifest(target).version),
    },
    resolve: {
      alias: {
        '~': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    plugins: [
      react(),
      babel({
        presets: [reactCompilerPreset()],
        // Kick renders these with its own React instance; compiler-inserted hooks would use ZenX's instance.
        exclude: [
          /[\\/]node_modules[\\/]|\0rolldown[\\/]runtime\.js/u,
          /[\\/]src[\\/]assets[\\/]Icons[\\/]/u,
          /[\\/]sidebar-favorites[\\/]components[\\/]Native[^\\/]*\.tsx$/u,
        ],
      }),
      createModuleWatchPlugin(),
      createManifestPlugin(target),
    ],
    build: {
      outDir: getOutputDirectory(target, development),
      emptyOutDir: true,
      cssCodeSplit: false,
      modulePreload: false,
      sourcemap: development,
      rolldownOptions: {
        input: {
          settings: fileURLToPath(new URL('./index.html', import.meta.url)),
          background: fileURLToPath(new URL('./src/background/background.ts', import.meta.url)),
          content: fileURLToPath(new URL('./src/content/content.ts', import.meta.url)),
          main: fileURLToPath(new URL('./src/modules/main.ts', import.meta.url)),
        },
        output: {
          entryFileNames: (chunk): string => getEntryFileName(chunk.name),
          chunkFileNames: development ? 'chunks/[name].js' : 'chunks/[name]-[hash].js',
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
            ],
          },
        },
      },
    },
  };
});

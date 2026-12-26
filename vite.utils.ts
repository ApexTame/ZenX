import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { UserConfigFnObject } from 'vite';
import packageJson from './package.json' with { type: 'json' };

export type BrowserTarget = 'chromium' | 'firefox';

const rootDirectory = fileURLToPath(new URL('.', import.meta.url));

export const version = packageJson.version;

export const r = (...paths: string[]): string => resolve(rootDirectory, ...paths);

export const sourceAlias = { '~': r('src') };

export function getBrowserTarget(mode: string): BrowserTarget {
  const browser = mode.split('-')[0];
  if (browser === 'chrome' || browser === 'chromium') return 'chromium';
  if (browser === 'firefox') return 'firefox';
  throw new Error(`Unsupported browser build mode: ${mode}`);
}

export function isDevMode(mode: string): boolean {
  return mode.endsWith('-dev');
}

export function getOutDir(target: BrowserTarget, dev: boolean): string {
  const name = target === 'firefox' ? 'firefox-mv3' : 'chrome-mv3';
  return `dist/${name}${dev ? '-dev' : ''}`;
}

export const devPort = 5173;
export const devServerUrl = `http://127.0.0.1:${devPort}`;

export function getDevReloadPath(target: BrowserTarget): string {
  return `/@zenx/reload/${target}`;
}

interface ExtensionEntry {
  entry: string;
  name: string;
  fileName: string;
  define: (target: BrowserTarget, dev: boolean) => Record<string, string>;
}

export function extensionConfig({ entry, name, fileName, define }: ExtensionEntry): UserConfigFnObject {
  return ({ mode }) => {
    const target = getBrowserTarget(mode);
    const dev = isDevMode(mode);
    return {
      publicDir: false,
      resolve: { alias: sourceAlias },
      define: define(target, dev),
      build: {
        outDir: getOutDir(target, dev),
        emptyOutDir: false,
        sourcemap: dev,
        lib: { entry: r(entry), formats: ['iife'], name },
        rolldownOptions: { output: { entryFileNames: fileName } },
      },
    };
  };
}

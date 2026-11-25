import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

export function getDevPort(target: BrowserTarget): number {
  return target === 'firefox' ? 5174 : 5173;
}

export function getDevServerUrl(target: BrowserTarget): string {
  return `http://localhost:${getDevPort(target)}`;
}

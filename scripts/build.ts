import { build } from 'vite';
import { pathToFileURL } from 'node:url';
import { getBrowserTarget, getOutDir, isDevMode, r } from '../vite.utils.ts';

export async function buildExtensionMode(mode: string): Promise<string> {
  const target = getBrowserTarget(mode);
  const dev = isDevMode(mode);

  for (const configFile of ['vite.config.mts', 'vite.config.background.mts', 'vite.config.content.mts']) {
    await build({ configFile: r(configFile), mode });
  }

  return r(getOutDir(target, dev));
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'chrome';
  await buildExtensionMode(mode);
}

const entryPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryPath) main();

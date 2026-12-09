import { defineConfig } from 'vite';
import type { UserConfig } from 'vite';
import {
  devServerUrl,
  getBrowserTarget,
  getDevReloadPath,
  getOutDir,
  isDevMode,
  r,
  sourceAlias,
  version,
} from './vite.utils.ts';

export default defineConfig(({ mode }): UserConfig => {
  const target = getBrowserTarget(mode);
  const dev = isDevMode(mode);

  return {
    publicDir: false,
    resolve: {
      alias: sourceAlias,
    },
    define: {
      'import.meta.env.VITE_ZENX_VERSION': JSON.stringify(version),
      'import.meta.env.VITE_ZENX_DEV_RELOAD_URL': JSON.stringify(dev ? devServerUrl + getDevReloadPath(target) : ''),
    },
    build: {
      outDir: getOutDir(target, dev),
      emptyOutDir: false,
      sourcemap: dev,
      lib: {
        entry: r('src/background/background.ts'),
        formats: ['iife'],
        name: 'ZenXBackground',
      },
      rolldownOptions: {
        output: {
          entryFileNames: 'background.js',
        },
      },
    },
  };
});

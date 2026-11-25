import { defineConfig } from 'vite';
import type { UserConfig } from 'vite';
import { getBrowserTarget, getDevPort, getOutDir, isDevMode, r, sourceAlias, version } from './vite.utils.ts';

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
      'import.meta.env.VITE_ZENX_DEV_PORT': JSON.stringify(dev ? String(getDevPort(target)) : ''),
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

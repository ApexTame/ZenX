import { defineConfig } from 'vite';
import type { UserConfig } from 'vite';
import { getBrowserTarget, getDevServerUrl, getOutDir, isDevMode, r, sourceAlias, version } from './vite.utils.ts';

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
      'import.meta.env.VITE_ZENX_DEV_SERVER': JSON.stringify(dev ? getDevServerUrl(target) : ''),
      'import.meta.env.VITE_ZENX_DEV_LOADER': JSON.stringify(dev && target === 'firefox'),
    },
    build: {
      outDir: getOutDir(target, dev),
      emptyOutDir: false,
      sourcemap: dev,
      lib: {
        entry: r('src/content/content.ts'),
        formats: ['iife'],
        name: 'ZenXContent',
      },
      rolldownOptions: {
        output: {
          entryFileNames: 'content.js',
        },
      },
    },
  };
});

import { devServerUrl, extensionConfig, getDevReloadPath } from './vite.utils.ts';

export default extensionConfig({
  entry: 'src/background/background.ts',
  name: 'ZenXBackground',
  fileName: 'background.js',
  define: (target, dev) => ({
    'import.meta.env.VITE_ZENX_DEV_RELOAD_URL': JSON.stringify(dev ? devServerUrl + getDevReloadPath(target) : ''),
  }),
});

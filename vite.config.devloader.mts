import { devServerUrl, extensionConfig } from './vite.utils.ts';

export default extensionConfig({
  entry: 'src/content/devLoader.ts',
  name: 'ZenXDevLoader',
  fileName: 'dev-loader.js',
  define: (_target, dev) => ({
    'import.meta.env.VITE_ZENX_DEV_SERVER': JSON.stringify(dev ? devServerUrl : ''),
  }),
});

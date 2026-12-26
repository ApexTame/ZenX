import { devServerUrl, extensionConfig } from './vite.utils.ts';

export default extensionConfig({
  entry: 'src/content/content.ts',
  name: 'ZenXContent',
  fileName: 'content.js',
  define: (target, dev) => ({
    'import.meta.env.VITE_ZENX_DEV_SERVER': JSON.stringify(dev ? devServerUrl : ''),
    'import.meta.env.VITE_ZENX_DEV_LOADER': JSON.stringify(dev && target === 'firefox'),
  }),
});

import { log } from '~/lib/logger';

const devServer = import.meta.env.VITE_ZENX_DEV_SERVER;
export const devEntry = devServer && `${devServer}/@zenx/dev.js`;

export function appendSiteScript(src: string): void {
  const script = document.createElement('script');
  script.id = 'zenx-extension';
  script.type = 'module';
  script.src = src;
  if (devServer) {
    script.addEventListener(
      'error',
      () => log.info(`ZenX dev server is unavailable at ${devServer}. Start it with npm run dev.`),
      { once: true },
    );
  }
  (document.head ?? document.documentElement).append(script);
}

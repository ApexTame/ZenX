import { log } from '~/lib/logger';

const devServer = import.meta.env.VITE_ZENX_DEV_SERVER;

// Runs in the page's MAIN world in dev mode so Firefox evaluates `/@zenx/dev.js` under Kick's principal.
if (devServer && !document.getElementById('zenx-extension')) {
  const script = document.createElement('script');
  script.id = 'zenx-extension';
  script.type = 'module';
  script.src = `${devServer}/@zenx/dev.js`;
  script.addEventListener(
    'error',
    () => log.info(`ZenX dev server is unavailable at ${devServer}. Start it with npm run dev:firefox.`),
    { once: true },
  );
  (document.head ?? document.documentElement).append(script);
}

import { hydratePage } from '~/background/messages';
import { loadDevelopment } from '~/content/development';
import { log } from '~/lib/logger';

function inject(source = chrome.runtime.getURL('modules/main.js')): void {
  if (document.getElementById('zenx-page-script')) return;
  const script = document.createElement('script');
  script.id = 'zenx-page-script';
  script.src = source;
  script.type = 'module';
  script.addEventListener(
    'load',
    (): void => {
      script.remove();
      hydratePage();
    },
    { once: true },
  );
  script.addEventListener('error', () => script.remove(), { once: true });
  document.documentElement.append(script);
}

if (import.meta.env.VITE_ZENX_DEV_ENDPOINT) {
  void loadDevelopment(inject).catch((error: unknown) => {
    if (!chrome.runtime.id) return;
    log.warn('Could not start the development bridge; using the bundled build.', error);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('assets/style.css');
    document.documentElement.append(link);
    inject();
  });
} else {
  inject();
}

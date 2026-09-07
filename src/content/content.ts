import { hydratePage } from '~/background/messages';

function inject(): void {
  if (document.getElementById('zenx-page-script')) return;
  const script = document.createElement('script');
  script.id = 'zenx-page-script';
  script.src = chrome.runtime.getURL('modules/main.js');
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

inject();

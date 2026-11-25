import { asRecord } from '~/common/objects';
import { isSettingValue, parseSettingValues } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { log } from '~/lib/logger';

const StorageChannel = 'zenx:storage';
const MigratedKey = '__migrated';

function postToPage(payload: Record<string, unknown>): void {
  window.postMessage({ channel: StorageChannel, from: 'content', ...payload }, window.location.origin);
}

function extractSettings(raw: Record<string, unknown>): Record<string, SettingValue> {
  const settings: Record<string, SettingValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith('__') && isSettingValue(value)) settings[key] = value;
  }
  return settings;
}

function inject(): void {
  // Firefox dev injects `/@zenx/dev.js` from `dev-loader.js` in the page's MAIN world.
  if (import.meta.env.VITE_ZENX_DEV_LOADER || document.getElementById('zenx-extension')) return;

  const devServer = import.meta.env.VITE_ZENX_DEV_SERVER;

  if (!devServer) {
    const style = document.createElement('link');
    style.id = 'zenx-stylesheet';
    style.rel = 'stylesheet';
    style.href = chrome.runtime.getURL('assets/style.css');
    (document.head ?? document.documentElement).append(style);
  }

  const script = document.createElement('script');
  script.id = 'zenx-extension';
  script.type = 'module';
  script.src = devServer ? `${devServer}/@zenx/dev.js` : chrome.runtime.getURL('site.js');
  script.dataset.extensionOrigin = chrome.runtime.getURL('');

  if (devServer) {
    script.addEventListener(
      'error',
      () => log.info(`ZenX dev server is unavailable at ${devServer}. Start it with npm run dev.`),
      { once: true },
    );
  }

  (document.head ?? document.documentElement).append(script);
}

function startStorageBridge(): void {
  window.addEventListener('message', (event: MessageEvent): void => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = asRecord(event.data);
    if (!message || message.channel !== StorageChannel || message.from !== 'page') return;

    switch (message.type) {
      case 'init': {
        const fallback = parseSettingValues(message.fallback) ?? {};
        chrome.storage.local
          .get(null)
          .then(async (raw) => {
            const migrated = raw[MigratedKey] === true;
            const stored = extractSettings(raw);
            if (!migrated) {
              const merged = { ...fallback, ...stored };
              await chrome.storage.local.set({ ...merged, [MigratedKey]: true });
              postToPage({ type: 'snapshot', settings: merged });
              return;
            }
            postToPage({ type: 'snapshot', settings: stored });
          })
          .catch(() => postToPage({ type: 'snapshot', settings: fallback }));
        break;
      }

      case 'set': {
        const { id, value } = message;
        if (typeof id !== 'string' || !id || id.startsWith('__') || !isSettingValue(value)) return;
        chrome.storage.local.set({ [id]: value }).catch(() => undefined);
        break;
      }

      case 'replace': {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        const settings = parseSettingValues(message.settings);
        if (!settings) {
          postToPage({ type: 'replaced', requestId, error: 'Invalid ZenX settings backup.' });
          return;
        }
        chrome.storage.local
          .clear()
          .then(() => chrome.storage.local.set({ ...settings, [MigratedKey]: true }))
          .then(
            () => postToPage({ type: 'replaced', requestId, settings }),
            (error: unknown) =>
              postToPage({
                type: 'replaced',
                requestId,
                error: error instanceof Error ? error.message : 'Settings could not be imported.',
              }),
          );
        break;
      }
    }
  });

  chrome.storage.onChanged.addListener((changes, area): void => {
    if (area !== 'local') return;
    const updated: Record<string, SettingValue> = {};
    const removed: string[] = [];

    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key.startsWith('__')) continue;
      if (newValue === undefined) removed.push(key);
      else if (isSettingValue(newValue)) updated[key] = newValue;
    }

    if (Object.keys(updated).length || removed.length) {
      postToPage({ type: 'changed', updated, removed });
    }
  });
}

startStorageBridge();
inject();

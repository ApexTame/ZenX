import { asRecord } from '~/common/objects';
import { isSettingValue } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { log } from '~/lib/logger';

const LegacyRestoreChannel = 'zenx:legacy-storage';
const LegacyRestoredKey = `__idb_restored:${window.location.origin}`;
const LegacyAttemptKey = `__idb_restore_started:${window.location.origin}`;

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

// One-time import of settings saved in extension storage during v1.0.2 back into page IndexedDB.
function restoreLegacyExtensionStorage(): void {
  const storage = (globalThis as { browser?: typeof chrome }).browser?.storage?.local ?? chrome.storage?.local;
  if (!storage) return;

  storage
    .get(null)
    .then(async (raw) => {
      if (raw[LegacyRestoredKey] === true) return;

      const settings: Record<string, SettingValue> = {};
      for (const [key, value] of Object.entries(raw)) {
        if (key.length > 0 && !key.startsWith('__') && isSettingValue(value)) {
          settings[key] = value;
        }
      }

      if (!Object.keys(settings).length) {
        storage.set({ [LegacyRestoredKey]: true }).catch(() => undefined);
        return;
      }

      const retry = raw[LegacyAttemptKey] === true;
      if (!retry) await storage.set({ [LegacyAttemptKey]: true });
      const send = (): void => {
        window.postMessage(
          {
            channel: LegacyRestoreChannel,
            type: 'restore',
            settings,
            previousRestore: raw.__idb_restored === true,
            retry,
          },
          window.location.origin,
        );
      };

      const onMessage = (event: MessageEvent): void => {
        if (event.origin !== window.location.origin || (event.source && event.source !== window)) return;
        const message = asRecord(event.data);
        if (!message || message.channel !== LegacyRestoreChannel) return;
        if (message.type === 'ready') send();
        else if (message.type === 'restored') {
          window.removeEventListener('message', onMessage);
          storage.set({ [LegacyRestoredKey]: true }).catch(() => undefined);
        }
      };

      window.addEventListener('message', onMessage);
      send();
    })
    .catch(() => undefined);
}

inject();
restoreLegacyExtensionStorage();

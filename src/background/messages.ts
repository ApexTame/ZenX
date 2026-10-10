import {
  handleAdBlockerPermissionMessage,
  openAdBlockerPermissionFrame,
} from '~/modules/ad-blocker/adBlockerPermissionFrame';

function asMessage(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function synchronizeSetting(message: Record<string, unknown>): void {
  window.postMessage(message, location.origin);
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (!chrome.runtime.id) return;
  if (handleAdBlockerPermissionMessage(event)) return;
  if (event.source !== window || event.origin !== location.origin) return;

  const message = asMessage(event.data);
  if (!message) return;

  switch (message.type) {
    case 'settings-read':
      void hydrateSettings(message);
      break;
    case 'permission-request':
      if (message.permission === 'ad-blocker') openAdBlockerPermissionFrame();
      break;
    case 'settings-update':
      void chrome.runtime.sendMessage(message).catch(() => undefined);
      break;
    case 'settings-replace':
      void chrome.runtime.sendMessage(message).then(
        (result: unknown) =>
          synchronizeSetting({ type: 'settings-replaced', requestId: message.requestId, ...asMessage(result) }),
        () =>
          synchronizeSetting({
            type: 'settings-replaced',
            requestId: message.requestId,
            error: 'ZenX could not reach its background process. Reload the extension and try again.',
          }),
      );
      break;
  }
});

chrome.runtime.onMessage.addListener((message: unknown): false => {
  const record = asMessage(message);
  if (!record) return false;
  switch (record.type) {
    case 'settings-sync':
    case 'settings-replaced':
      synchronizeSetting(record);
      break;
  }
  return false;
});

async function hydrateSettings(message: Record<string, unknown>): Promise<void> {
  try {
    const result: unknown = await chrome.runtime.sendMessage(message);
    const records = asMessage(result);
    if (!records) return;
    synchronizeSetting({ type: 'settings-loaded', ...records });
  } catch {
    // Keep the site's saved preferences if the background process is unavailable.
  } finally {
    window.postMessage({ type: 'settings-hydrated' }, location.origin);
  }
}

export function hydratePage(): void {
  synchronizeSetting({ type: 'settings-read-request' });
}

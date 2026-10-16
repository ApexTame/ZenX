import { asRecord } from '~/common/objects';

function synchronizeSetting(message: Record<string, unknown>): void {
  window.postMessage(message, location.origin);
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (event.source !== window || event.origin !== location.origin) return;

  const message = asRecord(event.data);
  if (!message) return;

  switch (message.type) {
    case 'settings-replace':
      void sendBackground(message).then(
        (result: unknown) =>
          synchronizeSetting({
            type: 'settings-replaced',
            requestId: message.requestId,
            ...(asRecord(result) ?? { error: 'ZenX received no response. Try again.' }),
          }),
        () =>
          synchronizeSetting({
            type: 'settings-replaced',
            requestId: message.requestId,
            error: 'ZenX could not reach its background process. Reload the extension and try again.',
          }),
      );
      break;
    case 'settings-read':
      void hydrateSettings(message);
      break;
    case 'settings-update':
      void sendBackground(message).catch(() => undefined);
      break;
  }
});

async function sendBackground(message: Record<string, unknown>): Promise<unknown> {
  if (!chrome.runtime.id) throw new Error('Extension context is unavailable.');
  return chrome.runtime.sendMessage(message);
}

chrome.runtime.onMessage.addListener((message: unknown): false => {
  const record = asRecord(message);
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
    const result = await sendBackground(message);
    const records = asRecord(result);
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

import { asRecord } from '~/common/objects';

const eventName = 'zenx-settings';

export function sendSettingsMessage(message: object): void {
  // Firefox only exposes string event details across the page/content boundary.
  window.dispatchEvent(new CustomEvent(eventName, { detail: JSON.stringify(message) }));
}

export function receiveSettingsMessages(receive: (message: Record<string, unknown>) => void): void {
  window.addEventListener(eventName, (event: Event): void => {
    if (event.target !== window || !(event instanceof CustomEvent) || typeof event.detail !== 'string') return;
    let value: unknown;
    try {
      value = JSON.parse(event.detail);
    } catch {
      return;
    }
    const message = asRecord(value);
    if (message) receive(message);
  });
}

export function initializeSettingsMessages(): void {
  receiveSettingsMessages((message): void => {
    switch (message.type) {
      case 'settings-replace':
        void sendBackground(message).then(
          (result: unknown) =>
            sendSettingsMessage({
              type: 'settings-replaced',
              requestId: message.requestId,
              ...(asRecord(result) ?? { error: 'ZenX received no response. Try again.' }),
            }),
          () =>
            sendSettingsMessage({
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

  chrome.runtime.onMessage.addListener((message: unknown): false => {
    const record = asRecord(message);
    if (!record) return false;
    switch (record.type) {
      case 'settings-sync':
      case 'settings-replaced':
        sendSettingsMessage(record);
        break;
    }
    return false;
  });
}

async function sendBackground(message: Record<string, unknown>): Promise<unknown> {
  if (!chrome.runtime.id) throw new Error('Extension context is unavailable.');
  return chrome.runtime.sendMessage(message);
}

async function hydrateSettings(message: Record<string, unknown>): Promise<void> {
  try {
    const result = await sendBackground(message);
    const records = asRecord(result);
    if (!records) return;
    sendSettingsMessage({ type: 'settings-loaded', ...records });
  } catch {
    // Keep the site's saved preferences if the background process is unavailable.
  } finally {
    sendSettingsMessage({ type: 'settings-hydrated' });
  }
}

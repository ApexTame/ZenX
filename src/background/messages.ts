// Runs in the isolated content script, not the background worker.
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (event.source !== window || event.origin !== location.origin || !isRecord(event.data)) return;
  switch (event.data.type) {
    case 'settings-update':
      void chrome.runtime.sendMessage(event.data).catch(() => undefined);
      break;
  }
});

chrome.runtime.onMessage.addListener((message: unknown): false => {
  if (!isRecord(message)) return false;
  switch (message.type) {
    case 'settings-sync':
      window.postMessage(message, location.origin);
      break;
  }
  return false;
});

async function hydrateSettings(): Promise<void> {
  try {
    const settings: unknown = await chrome.runtime.sendMessage({ type: 'settings-read' });
    if (!isRecord(settings)) return;
    for (const [id, value] of Object.entries(settings)) {
      window.postMessage({ type: 'settings-sync', id, value }, location.origin);
    }
  } finally {
    window.postMessage({ type: 'settings-hydrated' }, location.origin);
  }
}

export function hydratePage(): void {
  void hydrateSettings().catch(() => undefined);
}

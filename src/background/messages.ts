function asMessage(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function synchronizeSetting(message: Record<string, unknown>): void {
  window.postMessage(message, location.origin);
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (event.source !== window || event.origin !== location.origin) return;

  const message = asMessage(event.data);
  if (!message) return;

  switch (message.type) {
    case 'settings-update':
      void chrome.runtime.sendMessage(message).catch(() => undefined);
      break;
  }
});

chrome.runtime.onMessage.addListener((message: unknown): false => {
  const record = asMessage(message);
  if (!record) return false;
  switch (record.type) {
    case 'settings-sync':
      synchronizeSetting(record);
      break;
  }
  return false;
});

async function hydrateSettings(): Promise<void> {
  try {
    const settings: unknown = await chrome.runtime.sendMessage({ type: 'settings-read' });
    const records = asMessage(settings);
    if (!records) return;
    for (const [id, value] of Object.entries(records)) {
      synchronizeSetting({ type: 'settings-sync', id, value });
    }
  } finally {
    window.postMessage({ type: 'settings-hydrated' }, location.origin);
  }
}

export function hydratePage(): void {
  void hydrateSettings().catch(() => undefined);
}

import { handleModulePermissionMessage, openModulePermission } from '~/content/modulePermissionFrame';

const AdBlockerSettingId = 'ad-blocker';
const AdBlockerStateKey = 'zenx-ad-blocker-enabled';

function asMessage(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function synchronizeSetting(message: Record<string, unknown>): void {
  if (message.id === AdBlockerSettingId && typeof message.value === 'boolean') {
    try {
      window.localStorage.setItem(AdBlockerStateKey, String(message.value));
    } catch {
      // Ad blocking continues with the current session state when site storage is unavailable.
    }
  }
  window.postMessage(message, location.origin);
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (handleModulePermissionMessage(event)) return;
  if (event.source !== window || event.origin !== location.origin) return;

  const message = asMessage(event.data);
  if (!message) return;

  switch (message.type) {
    case 'permission-request':
      if (message.permission === 'ad-blocker') openModulePermission(message.permission);
      break;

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

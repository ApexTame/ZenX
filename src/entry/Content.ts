const pageScriptId = 'zenx-page-script';

type SettingValue = boolean | number | string;

interface SettingMessage {
  type: 'zenx-setting-update' | 'zenx-setting-sync' | 'settings-update';
  id: string;
  value: SettingValue;
}

function isSettingValue(value: unknown): value is SettingValue {
  return (
    typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
  );
}

function isSettingMessage(value: unknown, type: SettingMessage['type']): value is SettingMessage {
  if (!value || typeof value !== 'object') return false;
  return (
    'type' in value &&
    value.type === type &&
    'id' in value &&
    typeof value.id === 'string' &&
    'value' in value &&
    isSettingValue(value.value)
  );
}

function parseStoredModuleSettings(value: unknown): Record<string, SettingValue> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, setting]) => id.length > 0 && isSettingValue(setting)));
}

export function injectPageScript(pageDocument: Document, scriptUrl: string, onLoad?: () => void): void {
  if (pageDocument.getElementById(pageScriptId)) return;

  const script = pageDocument.createElement('script');
  script.id = pageScriptId;
  script.src = scriptUrl;
  script.type = 'module';
  script.addEventListener(
    'load',
    () => {
      script.remove();
      onLoad?.();
    },
    { once: true },
  );
  script.addEventListener('error', () => script.remove(), { once: true });
  pageDocument.documentElement.append(script);
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (
    event.source !== window ||
    event.origin !== window.location.origin ||
    !isSettingMessage(event.data, 'zenx-setting-update')
  ) {
    return;
  }

  const message: SettingMessage = { type: 'settings-update', id: event.data.id, value: event.data.value };
  void chrome.runtime.sendMessage(message);
});

chrome.runtime.onMessage.addListener((message: unknown): false => {
  if (isSettingMessage(message, 'settings-update')) {
    window.postMessage({ type: 'zenx-setting-sync', id: message.id, value: message.value }, window.location.origin);
  }
  return false;
});

async function hydrateModuleSettings(): Promise<void> {
  try {
    const storedSettings = (await chrome.runtime.sendMessage({ type: 'settings-read' })) as unknown;
    const settings = parseStoredModuleSettings(storedSettings);

    Object.entries(settings).forEach(([id, value]) => {
      window.postMessage({ type: 'zenx-setting-sync', id, value }, window.location.origin);
    });
  } finally {
    window.postMessage({ type: 'zenx-settings-hydrated' }, window.location.origin);
  }
}

injectPageScript(document, chrome.runtime.getURL('modules/main.js'), () => {
  void hydrateModuleSettings();
});

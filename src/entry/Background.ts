const installationKey = 'zenx-installed';
const moduleSettingsStorageKey = 'zenx-module-settings';
let settingUpdates = Promise.resolve();

type SettingValue = boolean | number | string;

interface SettingMessage {
  type: 'settings-update';
  id: string;
  value: SettingValue;
}

function isSettingValue(value: unknown): value is SettingValue {
  return (
    typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
  );
}

function isSettingMessage(value: unknown): value is SettingMessage {
  if (!value || typeof value !== 'object') return false;
  return (
    'type' in value &&
    value.type === 'settings-update' &&
    'id' in value &&
    typeof value.id === 'string' &&
    'value' in value &&
    isSettingValue(value.value)
  );
}

function mergeStoredModuleSetting(settings: unknown, id: string, value: SettingValue): Record<string, SettingValue> {
  const entries =
    settings && typeof settings === 'object' && !Array.isArray(settings)
      ? Object.entries(settings).filter(([key, setting]) => key.length > 0 && isSettingValue(setting))
      : [];
  return { ...Object.fromEntries(entries), [id]: value };
}

async function synchronizeSetting(message: SettingMessage, sourceTabId?: number): Promise<void> {
  const stored = await chrome.storage.local.get(moduleSettingsStorageKey);
  const settings = mergeStoredModuleSetting(stored[moduleSettingsStorageKey], message.id, message.value);
  await chrome.storage.local.set({ [moduleSettingsStorageKey]: settings });

  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs.map((tab) =>
      typeof tab.id === 'number' && tab.id !== sourceTabId
        ? chrome.tabs.sendMessage(tab.id, message)
        : Promise.resolve(),
    ),
  );
}

function queueSettingUpdate(message: SettingMessage, sourceTabId?: number): Promise<void> {
  const update = settingUpdates.then(() => synchronizeSetting(message, sourceTabId));
  settingUpdates = update.catch(() => undefined);
  return update;
}

chrome.runtime.onInstalled.addListener((): void => {
  void chrome.storage.local.set({ [installationKey]: true });
});

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse): boolean => {
  if (sender.id === chrome.runtime.id && isSettingMessage(message)) {
    void queueSettingUpdate(message, sender.tab?.id).finally(sendResponse);
    return true;
  }
  return false;
});

type SettingValue = boolean | number | string;

interface SettingMessage {
  type: 'settings-update';
  id: string;
  value: SettingValue;
}

interface SettingsReadMessage {
  type: 'settings-read';
}

const databaseModule = import('~/db/idb');
let settingUpdates = Promise.resolve();

function isSettingsReadMessage(value: unknown): value is SettingsReadMessage {
  return Boolean(value && typeof value === 'object' && 'type' in value && value.type === 'settings-read');
}

function isSettingMessage(value: unknown): value is SettingMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Partial<SettingMessage>;
  return (
    message.type === 'settings-update' &&
    typeof message.id === 'string' &&
    ['boolean', 'number', 'string'].includes(typeof message.value)
  );
}

async function broadcastSetting(message: SettingMessage, sourceTabId?: number): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs.map((tab) =>
      typeof tab.id === 'number' && tab.id !== sourceTabId
        ? chrome.tabs.sendMessage(tab.id, message)
        : Promise.resolve(),
    ),
  );
}

async function synchronizeSetting(message: SettingMessage, sourceTabId?: number): Promise<void> {
  const { writeExtensionSetting } = await databaseModule;
  await writeExtensionSetting(message.id, message.value);
  await broadcastSetting(message, sourceTabId);
}

function queueSettingUpdate(message: SettingMessage, sourceTabId?: number): Promise<void> {
  const update = settingUpdates.then(() => synchronizeSetting(message, sourceTabId));
  settingUpdates = update.catch(() => undefined);
  return update;
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse): boolean => {
  if (sender.id !== chrome.runtime.id) return false;

  if (isSettingsReadMessage(message)) {
    void databaseModule
      .then(({ readExtensionSettings }) => readExtensionSettings())
      .then(sendResponse)
      .catch(() => sendResponse({}));
    return true;
  }

  if (isSettingMessage(message)) {
    void queueSettingUpdate(message, sender.tab?.id)
      .then(() => sendResponse(undefined))
      .catch(() => sendResponse(undefined));
    return true;
  }

  return false;
});

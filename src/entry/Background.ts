import { log } from '~/common/logger';

const installationKey = 'zenx-installed';

type SettingValue = boolean | number | string;

interface SettingUpdate {
  type: 'settings-update';
  id: string;
  value: SettingValue;
}

function isSettingUpdate(value: unknown): value is SettingUpdate {
  if (!value || typeof value !== 'object') return false;
  return (
    'type' in value &&
    value.type === 'settings-update' &&
    'id' in value &&
    typeof value.id === 'string' &&
    'value' in value &&
    (typeof value.value === 'boolean' ||
      typeof value.value === 'string' ||
      (typeof value.value === 'number' && Number.isFinite(value.value)))
  );
}

async function synchronizeSetting(message: SettingUpdate, sourceTabId?: number): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs.map((tab) =>
      typeof tab.id === 'number' && tab.id !== sourceTabId
        ? chrome.tabs.sendMessage(tab.id, message)
        : Promise.resolve(),
    ),
  );
}

chrome.runtime.onInstalled.addListener((): void => {
  void chrome.storage.local.set({ [installationKey]: true });
  log.info('Extension installed (background)');
});

chrome.runtime.onMessage.addListener((message: unknown, sender): false => {
  if (sender.id === chrome.runtime.id && isSettingUpdate(message)) {
    void synchronizeSetting(message, sender.tab?.id);
  }
  return false;
});

log.info('Background synchronization initialized (extension)');

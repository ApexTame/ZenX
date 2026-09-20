import { asRecord } from '~/common/objects';
import { isSettingValue } from '~/common/settings';
import { log } from '~/lib/logger';
import { openExtensionDatabase, readExtensionSettings, writeExtensionSetting } from '~/db/extensionData';
import { AdBlockerSettingId, updateAdBlockerRules } from '~/modules/ad-blocker/adBlockerRules';
import { hasAdBlockerPermission, removeAdBlockerPermission } from '~/modules/ad-blocker/adBlockerPermissions';

let updates = Promise.resolve();

async function synchronizeAdBlockerRules(): Promise<void> {
  const settings = await readExtensionSettings();
  await applyAdBlockerSetting(settings[AdBlockerSettingId] === true);
}

async function reloadKickTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['https://kick.com/*', 'https://dashboard.kick.com/*'] });
  await Promise.allSettled(tabs.flatMap((tab) => (typeof tab.id === 'number' ? [chrome.tabs.reload(tab.id)] : [])));
}

async function openAdBlockerPermission(): Promise<void> {
  await chrome.windows.create({
    url: chrome.runtime.getURL('index.html?permission=ad-blocker'),
    type: 'popup',
    width: 400,
    height: 300,
    focused: true,
  });
}

async function applyAdBlockerSetting(requestedEnabled: boolean, sourceTabId?: number): Promise<boolean> {
  const permissionGranted = await hasAdBlockerPermission();
  const enabled = requestedEnabled && permissionGranted;

  if (permissionGranted) {
    await updateAdBlockerRules(enabled);
    if (!enabled) await removeAdBlockerPermission();
  }

  await writeExtensionSetting(AdBlockerSettingId, enabled);
  await broadcastMessage({ type: 'settings-sync', id: AdBlockerSettingId, value: enabled }, sourceTabId);
  return enabled;
}

function initializeBackground(): void {
  updates = updates
    .then(openExtensionDatabase)
    .then(synchronizeAdBlockerRules)
    .catch((error: unknown) => log.warn('Could not initialize extension storage.', error));
}

chrome.runtime.onInstalled.addListener(initializeBackground);
chrome.runtime.onStartup.addListener(initializeBackground);
initializeBackground();

chrome.permissions.onRemoved.addListener((): void => {
  updates = updates
    .then(synchronizeAdBlockerRules)
    .catch((error: unknown) => log.warn('Could not synchronize AdBlocker permissions.', error));
});

chrome.runtime.onMessage.addListener((value: unknown, sender, reply): boolean => {
  if (sender.id !== chrome.runtime.id) return false;
  const message = asRecord(value);
  if (!message) return false;

  switch (message.type) {
    case 'ad-blocker-open-permission':
      void openAdBlockerPermission().catch((error: unknown) => log.warn('Could not open AdBlocker permission.', error));
      return false;

    case 'ad-blocker-permission-result': {
      if (typeof message.granted !== 'boolean') return false;
      const granted = message.granted;
      const update = updates.then(() => applyAdBlockerSetting(granted));
      updates = update.then(
        (): void => undefined,
        (error: unknown): void => log.warn('Could not update AdBlocker permission.', error),
      );
      void update.then(
        (enabled) => reply({ enabled }),
        () => reply({ enabled: false }),
      );
      break;
    }

    case 'ad-blocker-reload-tabs':
      void reloadKickTabs().catch((error: unknown) => log.warn('Could not refresh Kick tabs.', error));
      return false;

    case 'settings-read': {
      void updates.then(readExtensionSettings).then(reply, () => reply({}));
      break;
    }

    case 'settings-update': {
      const { id, value } = message;
      if (typeof id !== 'string' || !id || !isSettingValue(value)) return false;
      updates = updates
        .then(async (): Promise<void> => {
          if (id === AdBlockerSettingId && typeof value === 'boolean') {
            await applyAdBlockerSetting(value, sender.tab?.id);
            return;
          }
          await writeExtensionSetting(id, value);
          await broadcastMessage({ type: 'settings-sync', id, value }, sender.tab?.id);
        })
        .catch((error: unknown) => log.warn('Could not synchronize settings.', error));
      void updates.then(() => reply(undefined));
      break;
    }

    default:
      return false;
  }
  return true;
});

async function broadcastMessage(message: object, sourceTabId?: number): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs
      .filter((tab) => typeof tab.id === 'number' && tab.id !== sourceTabId)
      .map((tab) => chrome.tabs.sendMessage(tab.id!, message)),
  );
}

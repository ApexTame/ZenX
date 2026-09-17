import { asRecord } from '~/common/objects';
import { isSettingValue } from '~/common/settings';
import { log } from '~/lib/logger';
import { openExtensionDatabase, readExtensionSettings, writeExtensionSetting } from '~/db/extensionData';
import { AdBlockerSettingId, updateAdBlockerRules } from '~/modules/ad-blocker/adBlockerRules';

let updates = Promise.resolve();

async function synchronizeAdBlockerRules(): Promise<void> {
  const settings = await readExtensionSettings();
  await updateAdBlockerRules(settings[AdBlockerSettingId] === true);
}

async function reloadKickTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['https://kick.com/*', 'https://dashboard.kick.com/*'] });
  await Promise.allSettled(tabs.flatMap((tab) => (typeof tab.id === 'number' ? [chrome.tabs.reload(tab.id)] : [])));
}

function initializeBackground(): void {
  void openExtensionDatabase()
    .then(synchronizeAdBlockerRules)
    .catch((error: unknown) => log.warn('Could not initialize extension storage.', error));
}

chrome.runtime.onInstalled.addListener(initializeBackground);
chrome.runtime.onStartup.addListener(initializeBackground);
initializeBackground();

chrome.runtime.onMessage.addListener((value: unknown, sender, reply): boolean => {
  if (sender.id !== chrome.runtime.id) return false;
  const message = asRecord(value);
  if (!message) return false;

  switch (message.type) {
    case 'settings-read': {
      void updates.then(readExtensionSettings).then(reply, () => reply({}));
      break;
    }

    case 'settings-update': {
      const { id, value } = message;
      if (typeof id !== 'string' || !id || !isSettingValue(value)) return false;
      updates = updates
        .then(async (): Promise<void> => {
          await writeExtensionSetting(id, value);
          if (id === AdBlockerSettingId && typeof value === 'boolean') await updateAdBlockerRules(value);
          await broadcastMessage({ type: 'settings-sync', id, value }, sender.tab?.id);
          if (id === AdBlockerSettingId && value === true) await reloadKickTabs();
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

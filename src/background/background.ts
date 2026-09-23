import { asRecord } from '~/common/objects';
import { isSettingValue } from '~/common/settings';
import { log } from '~/lib/logger';
import { openExtensionDatabase, readExtensionSettings, writeExtensionSetting } from '~/db/extensionData';

let updates = Promise.resolve();

chrome.runtime.onInstalled.addListener((): void => {
  void openExtensionDatabase().catch((error: unknown) => log.warn('Could not initialize extension storage.', error));
});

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

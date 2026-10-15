import { asRecord } from '~/common/objects';
import { connectDevelopment } from '~/background/development';
import { isSettingValue, parseSettingValues } from '~/common/settings';
import { log } from '~/lib/logger';
import {
  hydrateExtensionSettings,
  readExtensionSettings,
  replaceExtensionSettings,
  writeExtensionSetting,
} from '~/db/extensionData';
import { AdBlockerSettingId } from '~/modules/ad-blocker/adBlockerConfig';
import {
  setAdBlockerEnabled,
  synchronizeAdBlocker,
  initializeAdBlocker,
  updateAdBlockerStats,
} from '~/modules/ad-blocker/adBlockerBackground';

let updates = Promise.resolve();
let statsBroadcasts = Promise.resolve();

if (import.meta.env.VITE_ZENX_DEV_ENDPOINT) connectDevelopment();

function queueUpdate<Result>(operation: () => Promise<Result>): Promise<Result> {
  const result = updates.then(operation);
  updates = result.then(
    () => undefined,
    (error: unknown) => log.warn('Could not update extension settings.', error),
  );
  return result;
}

function publishAdBlocker(enabled: boolean): void {
  void broadcastMessage({ type: 'settings-sync', id: AdBlockerSettingId, value: enabled });
}

async function updateAdBlocker(enabled: boolean): Promise<boolean> {
  const applied = await setAdBlockerEnabled(enabled);
  publishAdBlocker(applied);
  return applied;
}

void queueUpdate(async () => publishAdBlocker(await initializeAdBlocker())).catch(() => undefined);

chrome.runtime.onMessage.addListener((value: unknown, sender, reply): boolean => {
  if (sender.id !== chrome.runtime.id) return false;
  const message = asRecord(value);
  if (!message) return false;

  switch (message.type) {
    case 'ad-stats-read':
    case 'ad-stats-record':
      void updateAdBlockerStats(message).then(
        (stats) => {
          reply({ stats });
          if (message.type === 'ad-stats-record') {
            statsBroadcasts = statsBroadcasts.then(() => broadcastMessage({ type: 'ad-stats-sync', stats }));
          }
        },
        (error: unknown) =>
          reply({ error: error instanceof Error ? error.message : 'Ad stats could not be loaded. Try again.' }),
      );
      break;

    case 'settings-read': {
      const legacy = parseSettingValues(message.settings);
      if (!legacy) return false;
      void queueUpdate(async () => {
        const loaded = await hydrateExtensionSettings(legacy);
        const enabled = await synchronizeAdBlocker();
        publishAdBlocker(enabled);
        return { ...loaded, settings: { ...loaded.settings, [AdBlockerSettingId]: enabled } };
      }).then(reply, () => reply(undefined));
      break;
    }

    case 'settings-replace': {
      const settings = parseSettingValues(message.settings);
      if (!settings) return false;
      void queueUpdate(async () => {
        const previous = await readExtensionSettings();
        // Clear active blocking rules before replacing a saved enabled setting.
        if (settings[AdBlockerSettingId] !== true && previous[AdBlockerSettingId] === true) {
          await setAdBlockerEnabled(false);
        }
        await replaceExtensionSettings(settings);
        await synchronizeAdBlocker();
        const applied = await readExtensionSettings();
        await broadcastMessage({ type: 'settings-replaced', settings: applied }, sender.tab?.id);
        return { settings: applied };
      }).then(reply, (error: unknown) =>
        reply({ error: error instanceof Error ? error.message : 'Settings could not be imported.' }),
      );
      break;
    }

    case 'settings-update': {
      const { id, value } = message;
      if (typeof id !== 'string' || !id || id.startsWith('__') || !isSettingValue(value)) return false;
      if (id === AdBlockerSettingId && typeof value === 'boolean') {
        void updateAdBlocker(value).then(
          (enabled) => reply({ enabled }),
          (error: unknown) => {
            log.warn('Could not update AdBlocker.', error);
            reply({ error: error instanceof Error ? error.message : 'AdBlocker could not be updated.' });
          },
        );
        break;
      }
      void queueUpdate(async (): Promise<void> => {
        await writeExtensionSetting(id, value);
        await broadcastMessage({ type: 'settings-sync', id, value }, sender.tab?.id);
      }).then(
        () => reply(undefined),
        () => reply(undefined),
      );
      break;
    }

    default:
      return false;
  }
  return true;
});

async function broadcastMessage(message: object, sourceTabId?: number): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['https://kick.com/*', 'https://dashboard.kick.com/*'] }).catch(() => []);
  await Promise.allSettled(
    tabs
      .filter((tab) => typeof tab.id === 'number' && tab.id !== sourceTabId)
      .map((tab) => chrome.tabs.sendMessage(tab.id!, message)),
  );
}

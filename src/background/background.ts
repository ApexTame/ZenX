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
  openAdBlockerPermission,
  reloadAdBlockerTabs,
} from '~/modules/ad-blocker/adBlockerBackground';

let updates = Promise.resolve();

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
  try {
    const applied = await setAdBlockerEnabled(enabled);
    publishAdBlocker(applied);
    return applied;
  } catch (error: unknown) {
    publishAdBlocker(false);
    throw error;
  }
}

void queueUpdate(async () => publishAdBlocker(await initializeAdBlocker())).catch(() => undefined);

chrome.permissions.onRemoved.addListener((): void => {
  void queueUpdate(async () => publishAdBlocker(await synchronizeAdBlocker())).catch(() => undefined);
});

chrome.runtime.onMessage.addListener((value: unknown, sender, reply): boolean => {
  if (sender.id !== chrome.runtime.id) return false;
  const message = asRecord(value);
  if (!message) return false;

  switch (message.type) {
    case 'ad-blocker-open-permission':
      void openAdBlockerPermission().then(
        () => reply({ opened: true }),
        () => reply({ opened: false }),
      );
      break;

    case 'ad-blocker-permission-result': {
      if (message.granted !== true || sender.url?.split('?')[0] !== chrome.runtime.getURL('index.html')) return false;
      void queueUpdate(async () => ({ enabled: await updateAdBlocker(true) })).then(reply, (error: unknown) =>
        reply({ enabled: false, error: error instanceof Error ? error.message : 'Could not enable AdBlocker.' }),
      );
      break;
    }

    case 'ad-blocker-reload-tabs':
      void updates.then(reloadAdBlockerTabs).then(
        () => reply({ reloaded: true }),
        () => reply({ reloaded: false }),
      );
      break;

    case 'settings-read': {
      const legacy = parseSettingValues(message.settings);
      if (!legacy) return false;
      void queueUpdate(() => hydrateExtensionSettings(legacy)).then(reply, () => reply(undefined));
      break;
    }

    case 'settings-replace': {
      const settings = parseSettingValues(message.settings);
      if (!settings) return false;
      void queueUpdate(async () => {
        const previous = await readExtensionSettings();
        // Imports cannot grant optional permissions or leave old blocking rules active.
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
      void queueUpdate(async (): Promise<void> => {
        if (id === AdBlockerSettingId && typeof value === 'boolean') {
          await updateAdBlocker(value);
          await reloadAdBlockerTabs();
          return;
        }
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
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs
      .filter((tab) => typeof tab.id === 'number' && tab.id !== sourceTabId)
      .map((tab) => chrome.tabs.sendMessage(tab.id!, message)),
  );
}

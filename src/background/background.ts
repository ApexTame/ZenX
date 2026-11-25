import { isSettingValue } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { log } from '~/lib/logger';

const LegacyExtensionDbName = 'ZenXExtension';
const LegacySettingsStore = 'moduleSettings';
const LegacyMigratedKey = '__legacy_idb_migrated';
const MigratedKey = '__migrated';

let migrationPromise: Promise<void> | null = null;

function connectDevReload(port: string): void {
  const connect = (): void => {
    const socket = new WebSocket(`ws://localhost:${port}`, 'vite-hmr');

    socket.onmessage = (event): void => {
      try {
        const message = JSON.parse(String(event.data)) as { type?: string; event?: string };
        if (message.type === 'custom' && message.event === 'zenx:reload-extension') {
          log.info('Extension entry changed; reloading ZenX...');
          setTimeout(() => chrome.runtime.reload(), 100);
        }
      } catch {
        // Ignore non-JSON HMR frames.
      }
    };

    socket.onclose = (): void => {
      setTimeout(connect, 1_000);
    };
  };

  connect();
}

async function readLegacyExtensionSettings(): Promise<Record<string, SettingValue> | null> {
  if (typeof indexedDB === 'undefined') return null;

  if (typeof indexedDB.databases === 'function') {
    const databases = await indexedDB.databases().catch(() => []);
    if (!databases.some((database) => database.name === LegacyExtensionDbName)) return null;
  }

  return new Promise((resolve) => {
    const request = indexedDB.open(LegacyExtensionDbName);

    request.onerror = (): void => resolve(null);
    request.onsuccess = (): void => {
      const database = request.result;
      if (!database.objectStoreNames.contains(LegacySettingsStore)) {
        database.close();
        resolve(null);
        return;
      }

      const transaction = database.transaction(LegacySettingsStore, 'readonly');
      const getAll = transaction.objectStore(LegacySettingsStore).getAll();
      getAll.onerror = (): void => {
        database.close();
        resolve(null);
      };
      getAll.onsuccess = (): void => {
        const settings: Record<string, SettingValue> = {};
        for (const record of getAll.result as unknown[]) {
          if (
            record &&
            typeof record === 'object' &&
            'id' in record &&
            'value' in record &&
            typeof record.id === 'string' &&
            record.id &&
            !record.id.startsWith('__') &&
            isSettingValue(record.value)
          ) {
            settings[record.id] = record.value;
          }
        }
        database.close();
        resolve(Object.keys(settings).length ? settings : null);
      };
    };
  });
}

function migrateLegacySettings(): Promise<void> {
  migrationPromise ??= (async (): Promise<void> => {
    const existing = await chrome.storage.local.get(null);
    if (existing[LegacyMigratedKey] === true) return;

    const legacy = await readLegacyExtensionSettings();
    if (!legacy) {
      await chrome.storage.local.set({ [LegacyMigratedKey]: true });
      return;
    }

    const merged: Record<string, unknown> = { [LegacyMigratedKey]: true, [MigratedKey]: true };
    let added = 0;
    for (const [id, value] of Object.entries(legacy)) {
      if (!(id in existing)) {
        merged[id] = value;
        added += 1;
      }
    }

    await chrome.storage.local.set(merged);
    if (added) log.info(`Migrated ${added} settings from legacy extension storage.`);
  })().catch((error: unknown) => {
    log.warn('Could not migrate legacy extension settings.', error);
  });

  return migrationPromise;
}

if (import.meta.env.VITE_ZENX_DEV_PORT) {
  connectDevReload(import.meta.env.VITE_ZENX_DEV_PORT);
}

chrome.runtime.onInstalled.addListener(() => {
  migrateLegacySettings();
});

migrateLegacySettings();

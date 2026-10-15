import { asRecord } from '~/common/objects';
import { FavoriteEmotesSettingId, isSettingValue, parseFavoriteEmotes } from '~/common/settings';
import type { SettingValue } from '~/common/settings';

interface ExtensionSettingRecord {
  id: string;
  value: SettingValue;
}

const extensionDatabaseName = 'ZenXExtension';
const extensionDatabaseVersion = 7;
const moduleSettingsStore = 'moduleSettings';
const favoriteEmotesStore = 'favoriteEmotes';
const legacyUpdatesStore = 'updates';
const settingsReplacedId = '__settings-replaced';
let extensionDatabasePromise: Promise<IDBDatabase> | null = null;

function upgradeExtensionDatabase(request: IDBOpenDBRequest): void {
  const database = request.result;
  const transaction = request.transaction;
  if (!transaction) return;

  if (!database.objectStoreNames.contains(moduleSettingsStore)) {
    database.createObjectStore(moduleSettingsStore, { keyPath: 'id' });
  }
  if (database.objectStoreNames.contains(favoriteEmotesStore)) {
    const favoritesRequest = transaction.objectStore(favoriteEmotesStore).get('favorites');
    favoritesRequest.onsuccess = (): void => {
      const favorites = asRecord(favoritesRequest.result);
      const settings = transaction.objectStore(moduleSettingsStore);
      const existingRequest = settings.get(FavoriteEmotesSettingId);
      existingRequest.onsuccess = (): void => {
        if (!existingRequest.result && Array.isArray(favorites?.keys)) {
          settings.put({
            id: FavoriteEmotesSettingId,
            value: JSON.stringify(parseFavoriteEmotes(favorites.keys)),
          } satisfies ExtensionSettingRecord);
        }
        database.deleteObjectStore(favoriteEmotesStore);
      };
    };
  }
  if (!database.objectStoreNames.contains(legacyUpdatesStore)) return;

  const legacyRequest = transaction.objectStore(legacyUpdatesStore).get('seen-updates');
  legacyRequest.onsuccess = (): void => {
    const legacyRecord = legacyRequest.result as unknown;
    if (
      legacyRecord &&
      typeof legacyRecord === 'object' &&
      'value' in legacyRecord &&
      isSettingValue(legacyRecord.value)
    ) {
      transaction
        .objectStore(moduleSettingsStore)
        .put({ id: 'zenx-seen-updates', value: legacyRecord.value } satisfies ExtensionSettingRecord);
    }
    database.deleteObjectStore(legacyUpdatesStore);
  };
}

export function openExtensionDatabase(): Promise<IDBDatabase> {
  if (extensionDatabasePromise) return extensionDatabasePromise;

  const opening = new Promise<IDBDatabase>((resolve, reject): void => {
    const request = indexedDB.open(extensionDatabaseName, extensionDatabaseVersion);
    let settled = false;
    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    };
    const timeout = setTimeout(() => fail(new Error('Opening the extension settings database timed out.')), 5_000);
    request.onupgradeneeded = (): void => {
      if (settled) request.transaction?.abort();
      else upgradeExtensionDatabase(request);
    };
    request.onblocked = (): void => fail(new Error('Another extension page is blocking the settings database update.'));
    request.onerror = (): void => fail(request.error ?? new Error('Unable to open the extension settings database.'));
    request.onsuccess = (): void => {
      const database = request.result;
      if (settled) {
        database.close();
        return;
      }
      settled = true;
      clearTimeout(timeout);
      database.onversionchange = (): void => {
        database.close();
        extensionDatabasePromise = null;
      };
      resolve(database);
    };
  });

  extensionDatabasePromise = opening;
  void opening.catch((): void => {
    if (extensionDatabasePromise === opening) extensionDatabasePromise = null;
  });
  return opening;
}

export async function readExtensionSettings(): Promise<Record<string, SettingValue>> {
  const database = await openExtensionDatabase();
  return new Promise((resolve, reject): void => {
    const transaction = database.transaction(moduleSettingsStore, 'readonly');
    const request = transaction.objectStore(moduleSettingsStore).getAll();
    request.onerror = (): void => reject(request.error ?? new Error('Unable to read extension settings.'));
    request.onsuccess = (): void => {
      const records = (request.result as unknown[]).filter((record): record is ExtensionSettingRecord =>
        Boolean(
          record &&
          typeof record === 'object' &&
          'id' in record &&
          typeof record.id === 'string' &&
          'value' in record &&
          isSettingValue(record.value),
        ),
      );
      resolve(Object.fromEntries(records.filter(({ id }) => !id.startsWith('__')).map(({ id, value }) => [id, value])));
    };
  });
}

export async function readExtensionSetting(id: string): Promise<SettingValue | undefined> {
  const database = await openExtensionDatabase();
  return new Promise((resolve, reject): void => {
    const request = database.transaction(moduleSettingsStore, 'readonly').objectStore(moduleSettingsStore).get(id);
    request.onsuccess = (): void => {
      const record = asRecord(request.result);
      resolve(isSettingValue(record?.value) ? record.value : undefined);
    };
    request.onerror = (): void => reject(request.error);
  });
}

export async function consumeExtensionSetting(id: string): Promise<SettingValue | undefined> {
  const database = await openExtensionDatabase();
  return new Promise((resolve, reject): void => {
    const transaction = database.transaction(moduleSettingsStore, 'readwrite');
    const store = transaction.objectStore(moduleSettingsStore);
    const request = store.get(id);
    store.delete(id);
    transaction.oncomplete = (): void => {
      const record = asRecord(request.result);
      resolve(isSettingValue(record?.value) ? record.value : undefined);
    };
    transaction.onerror = (): void => reject(transaction.error);
    transaction.onabort = (): void => reject(transaction.error);
  });
}

export async function hydrateExtensionSettings(legacy: Record<string, SettingValue>): Promise<{
  settings: Record<string, SettingValue>;
  replace: boolean;
}> {
  const database = await openExtensionDatabase();
  return new Promise((resolve, reject): void => {
    const transaction = database.transaction(moduleSettingsStore, 'readwrite');
    const store = transaction.objectStore(moduleSettingsStore);
    const request = store.getAll();
    let settings: Record<string, SettingValue> = {};
    let replace = false;
    request.onsuccess = (): void => {
      const records = request.result as ExtensionSettingRecord[];
      replace = records.some(({ id, value }) => id === settingsReplacedId && value === true);
      settings = Object.fromEntries(
        records
          .filter(({ id, value }) => !id.startsWith('__') && isSettingValue(value))
          .map(({ id, value }) => [id, value]),
      );
      // Keep older site preferences until the user explicitly replaces them with an import.
      if (replace) return;
      for (const [id, value] of Object.entries(legacy)) {
        if (Object.hasOwn(settings, id)) continue;
        settings[id] = value;
        store.put({ id, value } satisfies ExtensionSettingRecord);
      }
    };
    transaction.oncomplete = (): void => resolve({ settings, replace });
    transaction.onerror = (): void => reject(transaction.error ?? new Error('Unable to load extension settings.'));
    transaction.onabort = (): void => reject(transaction.error ?? new Error('Loading extension settings was aborted.'));
  });
}

export async function writeExtensionSetting(id: string, value: SettingValue): Promise<void> {
  const database = await openExtensionDatabase();
  await new Promise<void>((resolve, reject): void => {
    const transaction = database.transaction(moduleSettingsStore, 'readwrite');
    transaction.objectStore(moduleSettingsStore).put({ id, value } satisfies ExtensionSettingRecord);
    transaction.oncomplete = (): void => resolve();
    transaction.onerror = (): void => reject(transaction.error ?? new Error('Unable to save an extension setting.'));
    transaction.onabort = (): void =>
      reject(transaction.error ?? new Error('Saving an extension setting was aborted.'));
  });
}

export async function replaceExtensionSettings(settings: Record<string, SettingValue>): Promise<void> {
  const database = await openExtensionDatabase();
  await new Promise<void>((resolve, reject): void => {
    const transaction = database.transaction(moduleSettingsStore, 'readwrite');
    const store = transaction.objectStore(moduleSettingsStore);
    const request = store.getAll();
    request.onsuccess = (): void => {
      const internal = (request.result as ExtensionSettingRecord[]).filter(({ id }) => id.startsWith('__'));
      store.clear();
      for (const record of internal) store.put(record);
      store.put({ id: settingsReplacedId, value: true } satisfies ExtensionSettingRecord);
      for (const [id, value] of Object.entries(settings)) store.put({ id, value } satisfies ExtensionSettingRecord);
    };
    transaction.oncomplete = (): void => resolve();
    transaction.onerror = (): void => reject(transaction.error ?? new Error('Unable to import extension settings.'));
    transaction.onabort = (): void =>
      reject(transaction.error ?? new Error('Importing extension settings was aborted.'));
  });
}

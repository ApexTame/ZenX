type SettingValue = boolean | number | string;

interface ExtensionSettingRecord {
  id: string;
  value: SettingValue;
}

interface SettingMessage {
  type: 'settings-update';
  id: string;
  value: SettingValue;
}

interface SettingsReadMessage {
  type: 'settings-read';
}

interface FavoriteEmotesRecord {
  id: string;
  keys: string[];
}

interface FavoriteEmotesUpdateMessage {
  type: 'favorite-emotes-update';
  keys: string[];
}

interface FavoriteEmotesReadMessage {
  type: 'favorite-emotes-read';
}

const extensionDatabaseName = 'ZenXExtension';
const extensionDatabaseVersion = 6;
const moduleSettingsStore = 'moduleSettings';
const favoriteEmotesStore = 'favoriteEmotes';
const favoriteEmotesRecordId = 'favorites';
const legacyUpdatesStore = 'updates';
let extensionDatabasePromise: Promise<IDBDatabase> | null = null;
let settingUpdates = Promise.resolve();
let favoriteEmoteUpdates = Promise.resolve();

function isSettingValue(value: unknown): value is SettingValue {
  return (
    typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
  );
}

function isFavoriteEmoteKeys(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((key) => typeof key === 'string' && key.length > 0);
}

function upgradeExtensionDatabase(request: IDBOpenDBRequest): void {
  const database = request.result;
  const transaction = request.transaction;
  if (!transaction) return;

  if (!database.objectStoreNames.contains(moduleSettingsStore)) {
    database.createObjectStore(moduleSettingsStore, { keyPath: 'id' });
  }
  if (!database.objectStoreNames.contains(favoriteEmotesStore)) {
    database.createObjectStore(favoriteEmotesStore, { keyPath: 'id' });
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

function openExtensionDatabase(): Promise<IDBDatabase> {
  if (extensionDatabasePromise) return extensionDatabasePromise;

  const opening = new Promise<IDBDatabase>((resolve, reject): void => {
    const request = indexedDB.open(extensionDatabaseName, extensionDatabaseVersion);
    request.onupgradeneeded = (): void => upgradeExtensionDatabase(request);
    request.onerror = (): void => reject(request.error ?? new Error('Unable to open the extension settings database.'));
    request.onsuccess = (): void => {
      const database = request.result;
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

async function readExtensionSettings(): Promise<Record<string, SettingValue>> {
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
      resolve(Object.fromEntries(records.map(({ id, value }) => [id, value])));
    };
  });
}

async function writeExtensionSetting(id: string, value: SettingValue): Promise<void> {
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

async function readExtensionFavoriteEmotes(): Promise<string[] | null> {
  const database = await openExtensionDatabase();
  return new Promise((resolve, reject): void => {
    const transaction = database.transaction(favoriteEmotesStore, 'readonly');
    const request = transaction.objectStore(favoriteEmotesStore).get(favoriteEmotesRecordId);
    request.onerror = (): void => reject(request.error ?? new Error('Unable to read favorite emotes.'));
    request.onsuccess = (): void => {
      const record = request.result as unknown;
      if (!record || typeof record !== 'object' || !('keys' in record) || !isFavoriteEmoteKeys(record.keys)) {
        resolve(null);
        return;
      }
      resolve(Array.from(new Set(record.keys)));
    };
  });
}

async function writeExtensionFavoriteEmotes(keys: string[]): Promise<void> {
  const database = await openExtensionDatabase();
  await new Promise<void>((resolve, reject): void => {
    const transaction = database.transaction(favoriteEmotesStore, 'readwrite');
    transaction.objectStore(favoriteEmotesStore).put({
      id: favoriteEmotesRecordId,
      keys: Array.from(new Set(keys)),
    } satisfies FavoriteEmotesRecord);
    transaction.oncomplete = (): void => resolve();
    transaction.onerror = (): void => reject(transaction.error ?? new Error('Unable to save favorite emotes.'));
    transaction.onabort = (): void => reject(transaction.error ?? new Error('Saving favorite emotes was aborted.'));
  });
}

function isSettingsReadMessage(value: unknown): value is SettingsReadMessage {
  return Boolean(value && typeof value === 'object' && 'type' in value && value.type === 'settings-read');
}

function isFavoriteEmotesReadMessage(value: unknown): value is FavoriteEmotesReadMessage {
  return Boolean(value && typeof value === 'object' && 'type' in value && value.type === 'favorite-emotes-read');
}

function isFavoriteEmotesUpdateMessage(value: unknown): value is FavoriteEmotesUpdateMessage {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'type' in value &&
    value.type === 'favorite-emotes-update' &&
    'keys' in value &&
    isFavoriteEmoteKeys(value.keys),
  );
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
  await writeExtensionSetting(message.id, message.value);
  await broadcastSetting(message, sourceTabId);
}

function queueSettingUpdate(message: SettingMessage, sourceTabId?: number): Promise<void> {
  const update = settingUpdates.then(() => synchronizeSetting(message, sourceTabId));
  settingUpdates = update.catch(() => undefined);
  return update;
}

async function synchronizeFavoriteEmotes(message: FavoriteEmotesUpdateMessage, sourceTabId?: number): Promise<void> {
  await writeExtensionFavoriteEmotes(message.keys);
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs.map((tab) =>
      typeof tab.id === 'number' && tab.id !== sourceTabId
        ? chrome.tabs.sendMessage(tab.id, message)
        : Promise.resolve(),
    ),
  );
}

function queueFavoriteEmoteUpdate(message: FavoriteEmotesUpdateMessage, sourceTabId?: number): Promise<void> {
  const update = favoriteEmoteUpdates.then(() => synchronizeFavoriteEmotes(message, sourceTabId));
  favoriteEmoteUpdates = update.catch(() => undefined);
  return update;
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse): boolean => {
  if (sender.id !== chrome.runtime.id) return false;

  if (isSettingsReadMessage(message)) {
    void readExtensionSettings()
      .then(sendResponse)
      .catch(() => sendResponse({}));
    return true;
  }

  if (isFavoriteEmotesReadMessage(message)) {
    void readExtensionFavoriteEmotes()
      .then(sendResponse)
      .catch(() => sendResponse(null));
    return true;
  }

  if (isSettingMessage(message)) {
    void queueSettingUpdate(message, sender.tab?.id)
      .then(() => sendResponse(undefined))
      .catch(() => sendResponse(undefined));
    return true;
  }

  if (isFavoriteEmotesUpdateMessage(message)) {
    void queueFavoriteEmoteUpdate(message, sender.tab?.id)
      .then(() => sendResponse(undefined))
      .catch(() => sendResponse(undefined));
    return true;
  }

  return false;
});

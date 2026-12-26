import { liveQuery } from 'dexie';
import type { Subscription } from 'dexie';
import { asRecord } from '~/common/objects';
import { FavoriteEmotesSettingId, isSettingValue, parseFavoriteEmotes, parseSettingValues } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { createChangeNotifier, database } from '~/db/idb';
import type { ModuleSettingRecord } from '~/db/idb';
import { log } from '~/lib/logger';
import { runSettingPreview } from '~/store/settingPreview';

export type StoredSettingValue = SettingValue;
type ModuleSettingListener = (value: StoredSettingValue | undefined) => void;
type ModuleSettingPreviewListener = (value: StoredSettingValue) => void;

export interface SettingsBackup {
  version: 2;
  moduleSettings: Record<string, StoredSettingValue>;
}

const LegacyRestoreChannel = 'zenx:legacy-storage';
const LegacyRestoreId = '__legacy_restored';
const ReplacementId = '__settings_replacement';

const settingListeners = new Map<string, Set<ModuleSettingListener>>();
const previewListeners = new Map<string, Set<ModuleSettingPreviewListener>>();
const replaceNotifier = createChangeNotifier();
const settingValues = new Map<string, StoredSettingValue>();
const pendingWrites = new Map<string, number>();

let loadPromise: Promise<void> | null = null;
let liveSubscription: Subscription | null = null;
let replacement: StoredSettingValue | undefined;
let restorePromise: Promise<void> | null = null;
let retriedHydration = false;

function notifySetting(id: string, value: StoredSettingValue | undefined): void {
  settingListeners.get(id)?.forEach((listener) => {
    try {
      listener(value);
    } catch (error: unknown) {
      log.warn(`Setting listener failed for "${id}"`, error);
    }
  });
}

function applySetting(id: string, value: StoredSettingValue): void {
  if (settingValues.get(id) === value) return;
  settingValues.set(id, value);
  notifySetting(id, value);
}

function syncFromRecords(records: ModuleSettingRecord[], preservePending = true): void {
  const previous = new Map(settingValues);
  const next = new Map<string, StoredSettingValue>();
  const generation = records.find(({ id }) => id === ReplacementId)?.value;
  const replaced = generation !== replacement;
  replacement = generation;

  for (const { id, value } of records) {
    if (typeof id === 'string' && id.length > 0 && !id.startsWith('__') && isSettingValue(value)) {
      next.set(id, value);
    }
  }

  if (preservePending) {
    for (const [id, count] of pendingWrites) {
      if (count <= 0) continue;
      const optimistic = previous.get(id);
      if (optimistic !== undefined) next.set(id, optimistic);
    }
  }

  settingValues.clear();
  for (const [id, value] of next) settingValues.set(id, value);

  for (const id of new Set([...previous.keys(), ...settingValues.keys()])) {
    const updated = settingValues.get(id);
    if (previous.get(id) !== updated) notifySetting(id, updated);
  }
  if (replaced) replaceNotifier.notify();
}

function retryHydration(): void {
  loadPromise = null;
  if (retriedHydration) return;
  retriedHydration = true;
  setTimeout(loadModuleSettings, 1000);
}

function observeSettingsTable(): void {
  if (liveSubscription) return;
  liveSubscription = liveQuery(() => database.moduleSettings.toArray()).subscribe({
    next: (records) => {
      retriedHydration = false;
      syncFromRecords(records);
    },
    error: (error: unknown) => {
      liveSubscription?.unsubscribe();
      liveSubscription = null;
      log.warn('Live settings observer stopped (site/kick)', error);
      retryHydration();
    },
  });
}

async function importLegacyExtensionStorage(
  settings: Record<string, StoredSettingValue>,
  previousRestore: boolean,
  retry: boolean,
): Promise<void> {
  await loadModuleSettings();
  if (!(await database.ready())) throw new Error('Settings storage unavailable.');
  const table = database.moduleSettings;
  const entries = await database.transaction('rw', table, async () => {
    if ((await table.get(LegacyRestoreId)) || (await table.get(ReplacementId))) return [];
    // A global marker cannot distinguish a new origin from a user who intentionally removed settings.
    if (previousRestore && (await table.count()) > 0) return [];
    const existing = retry ? new Set(await table.toCollection().primaryKeys()) : null;
    const missing = Object.entries(settings)
      .filter(([id]) => !existing?.has(id) && !pendingWrites.has(id))
      .map(([id, value]) => ({ id, value }));
    await table.bulkPut([...missing, { id: LegacyRestoreId, value: true }]);
    return missing;
  });
  for (const { id, value } of entries) {
    if (!pendingWrites.has(id)) applySetting(id, value);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent): void => {
    if (event.origin !== window.location.origin || (event.source && event.source !== window)) return;
    const message = asRecord(event.data);
    if (!message || message.channel !== LegacyRestoreChannel || message.type !== 'restore') return;
    const settings = parseSettingValues(message.settings);
    if (!settings || !Object.keys(settings).length || restorePromise) return;

    restorePromise = importLegacyExtensionStorage(settings, message.previousRestore === true, message.retry === true)
      .then(() => {
        window.postMessage({ channel: LegacyRestoreChannel, type: 'restored' }, window.location.origin);
      })
      .catch((error: unknown) => {
        restorePromise = null;
        log.warn('Could not restore previous extension settings', error);
      });
  });
}

export function loadModuleSettings(): Promise<void> {
  loadPromise ??= (async (): Promise<void> => {
    try {
      if (!(await database.ready())) {
        retryHydration();
        return;
      }
      const records = await database.moduleSettings.toArray();
      syncFromRecords(records);
      observeSettingsTable();
      log.info(`User settings loaded (${settingValues.size} entries) (site/kick)`);
      if (typeof window !== 'undefined') {
        window.postMessage({ channel: LegacyRestoreChannel, type: 'ready' }, window.location.origin);
      }
    } catch (error: unknown) {
      retryHydration();
      log.warn('IndexedDB unavailable; using in-memory settings (site/kick)', error);
    }
  })();
  return loadPromise;
}

export function waitForModuleSettingsHydration(): Promise<void> {
  return loadModuleSettings();
}

export async function requireStoredSettings(): Promise<void> {
  await loadModuleSettings();
  if (!liveSubscription) throw new Error('Saved settings could not be loaded.');
}

export async function getModuleSetting(id: string): Promise<StoredSettingValue | undefined> {
  await loadModuleSettings();
  return readModuleSetting(id);
}

export function readModuleSetting(id: string): StoredSettingValue | undefined {
  return settingValues.get(id);
}

export function readToggleSetting(id: string, defaultValue = false): boolean {
  const value = settingValues.get(id);
  return typeof value === 'boolean' ? value : defaultValue;
}

export function readNumberSetting(id: string, defaultValue: number, min: number, max: number): number {
  const value = settingValues.get(id);
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultValue;
  return Math.min(max, Math.max(min, value));
}

export async function setModuleSetting(id: string, value: StoredSettingValue): Promise<void> {
  if (!id || id.startsWith('__') || !isSettingValue(value)) return;
  pendingWrites.set(id, (pendingWrites.get(id) ?? 0) + 1);
  try {
    applySetting(id, value);
    if (!(await database.ready())) return;
    await database.moduleSettings.put({ id, value });
  } catch (error: unknown) {
    log.warn(`Failed to save setting "${id}" to IndexedDB (site/kick)`, error);
  } finally {
    const remaining = (pendingWrites.get(id) ?? 0) - 1;
    if (remaining > 0) pendingWrites.set(id, remaining);
    else pendingWrites.delete(id);
  }
}

// Editors only close after a durable write. Ordinary controls keep the session fallback above.
export async function saveModuleSetting(id: string, value: StoredSettingValue): Promise<void> {
  if (!id || id.startsWith('__') || !isSettingValue(value)) throw new Error('Invalid setting.');
  if (!(await database.ready())) throw new Error('Settings storage unavailable.');
  await database.moduleSettings.put({ id, value });
  if (!pendingWrites.has(id)) applySetting(id, value);
}

export async function updateModuleSetting(
  id: string,
  update: (current: StoredSettingValue | undefined) => StoredSettingValue,
  skipAfterReplacement = false,
): Promise<void> {
  const generation = replacement;
  if (!id || id.startsWith('__')) throw new Error('Invalid setting.');
  if (!(await database.ready())) throw new Error('Settings storage unavailable.');
  const table = database.moduleSettings;
  const value = await database.transaction('rw', table, async () => {
    if (skipAfterReplacement && (await table.get(ReplacementId))?.value !== generation) return undefined;
    const current = (await table.get(id))?.value;
    const next = update(current);
    if (!isSettingValue(next)) throw new Error('Invalid setting.');
    if (current !== next) await table.put({ id, value: next });
    return next;
  });
  if (value !== undefined && !pendingWrites.has(id)) applySetting(id, value);
}

export function subscribeModuleSetting(id: string, listener: ModuleSettingListener): () => void {
  const listeners = settingListeners.get(id) ?? new Set<ModuleSettingListener>();
  listeners.add(listener);
  settingListeners.set(id, listeners);
  return (): void => {
    listeners.delete(listener);
    if (!listeners.size) settingListeners.delete(id);
  };
}

export function subscribeSettingsReplaced(listener: () => void): () => void {
  return replaceNotifier.subscribe(listener);
}

export function previewModuleSetting(id: string, value: StoredSettingValue): void {
  runSettingPreview(() => {
    previewListeners.get(id)?.forEach((listener) => listener(value));
  });
}

export function subscribeModuleSettingPreview(id: string, listener: ModuleSettingPreviewListener): () => void {
  const listeners = previewListeners.get(id) ?? new Set<ModuleSettingPreviewListener>();
  listeners.add(listener);
  previewListeners.set(id, listeners);
  return (): void => {
    listeners.delete(listener);
    if (!listeners.size) previewListeners.delete(id);
  };
}

export function parseSettingsBackup(value: unknown): SettingsBackup | null {
  const backup = asRecord(value);
  const rawSettings = asRecord(backup?.moduleSettings);
  const rawFavorites = backup?.favoriteEmotes;
  if (!rawSettings || (backup?.version !== 1 && backup?.version !== 2)) return null;
  if (backup.version === 1 && !Array.isArray(rawFavorites)) return null;

  const moduleSettings = parseSettingValues(rawSettings);
  if (!moduleSettings) return null;
  moduleSettings[FavoriteEmotesSettingId] = JSON.stringify(
    parseFavoriteEmotes(backup.version === 1 ? rawFavorites : moduleSettings[FavoriteEmotesSettingId]),
  );
  return { version: 2, moduleSettings };
}

export async function exportSettingsBackup(): Promise<SettingsBackup> {
  await requireStoredSettings();
  return {
    version: 2,
    moduleSettings: Object.fromEntries(settingValues),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  const settings = parseSettingValues(backup.moduleSettings);
  if (!settings) throw new Error('Invalid ZenX settings backup.');
  if (!(await database.ready())) throw new Error('Settings storage unavailable.');
  const records: ModuleSettingRecord[] = Object.entries(settings).map(([id, value]) => ({ id, value }));
  records.push({ id: ReplacementId, value: crypto.randomUUID() });
  await database.transaction('rw', database.moduleSettings, async () => {
    await database.moduleSettings.clear();
    await database.moduleSettings.bulkPut(records);
  });
  syncFromRecords(records, false);
}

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

const settingListeners = new Map<string, Set<ModuleSettingListener>>();
const previewListeners = new Map<string, Set<ModuleSettingPreviewListener>>();
const replaceNotifier = createChangeNotifier();
const settingValues = new Map<string, StoredSettingValue>();
const pendingWrites = new Map<string, number>();

let loadPromise: Promise<void> | null = null;
let liveSubscription: Subscription | null = null;

function notifySetting(id: string, value: StoredSettingValue | undefined): void {
  settingListeners.get(id)?.forEach((listener) => listener(value));
}

function applySetting(id: string, value: StoredSettingValue): void {
  if (settingValues.get(id) === value) return;
  settingValues.set(id, value);
  notifySetting(id, value);
}

function syncFromRecords(records: ModuleSettingRecord[], preservePending = true): void {
  const previous = new Map(settingValues);
  const next = new Map<string, StoredSettingValue>();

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
}

function observeSettingsTable(): void {
  if (liveSubscription) return;
  liveSubscription = liveQuery(() => database.moduleSettings.toArray()).subscribe({
    next: (records) => syncFromRecords(records),
    error: (error: unknown) => log.warn('Live settings observer stopped (site/kick)', error),
  });
}

async function importLegacyExtensionStorage(settings: Record<string, StoredSettingValue>): Promise<void> {
  const entries = Object.entries(settings).map(([id, value]) => ({ id, value }));
  if (!entries.length) return;
  for (const { id, value } of entries) applySetting(id, value);
  if (await database.ready()) {
    await database.moduleSettings.bulkPut(entries).catch(() => undefined);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent): void => {
    if (event.origin !== window.location.origin) return;
    const message = asRecord(event.data);
    if (!message || message.channel !== LegacyRestoreChannel || message.type !== 'restore') return;
    const settings = parseSettingValues(message.settings);
    if (!settings) return;

    loadModuleSettings()
      .then(() => importLegacyExtensionStorage(settings))
      .then(() => {
        window.postMessage({ channel: LegacyRestoreChannel, type: 'restored' }, window.location.origin);
      })
      .catch(() => undefined);
  });
}

export function loadModuleSettings(): Promise<void> {
  loadPromise ??= (async (): Promise<void> => {
    const opened = await database.ready();
    if (!opened) return;
    try {
      const records = await database.moduleSettings.toArray();
      syncFromRecords(records);
      observeSettingsTable();
      log.info(`User settings loaded (${settingValues.size} entries) (site/kick)`);
      if (typeof window !== 'undefined') {
        window.postMessage({ channel: LegacyRestoreChannel, type: 'ready' }, window.location.origin);
      }
    } catch (error: unknown) {
      log.warn('IndexedDB unavailable; using in-memory settings (site/kick)', error);
    }
  })();
  return loadPromise;
}

export function waitForModuleSettingsHydration(): Promise<void> {
  return loadModuleSettings();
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
  applySetting(id, value);
  if (!(await database.ready())) return;

  pendingWrites.set(id, (pendingWrites.get(id) ?? 0) + 1);
  try {
    await database.moduleSettings.put({ id, value });
  } catch (error: unknown) {
    log.warn(`Failed to save setting "${id}" to IndexedDB (site/kick)`, error);
  } finally {
    const remaining = (pendingWrites.get(id) ?? 0) - 1;
    if (remaining > 0) pendingWrites.set(id, remaining);
    else pendingWrites.delete(id);
  }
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

  const moduleSettings = Object.fromEntries(
    Object.entries(rawSettings).filter(
      ([id, setting]) => id.length > 0 && !id.startsWith('__') && isSettingValue(setting),
    ),
  ) as Record<string, StoredSettingValue>;
  moduleSettings[FavoriteEmotesSettingId] = JSON.stringify(
    parseFavoriteEmotes(backup.version === 1 ? rawFavorites : moduleSettings[FavoriteEmotesSettingId]),
  );
  return { version: 2, moduleSettings };
}

export async function exportSettingsBackup(): Promise<SettingsBackup> {
  await loadModuleSettings();
  return {
    version: 2,
    moduleSettings: Object.fromEntries(settingValues),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  const records: ModuleSettingRecord[] = Object.entries(backup.moduleSettings).map(([id, value]) => ({ id, value }));
  pendingWrites.clear();
  if (await database.ready()) {
    await database.transaction('rw', database.moduleSettings, async () => {
      await database.moduleSettings.clear();
      if (records.length) await database.moduleSettings.bulkPut(records);
    });
  }
  syncFromRecords(records, false);
  replaceNotifier.notify();
}

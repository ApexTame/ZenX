import { asRecord } from '~/common/objects';
import { log } from '~/common/logger';
import { isSettingMessage } from '~/common/settingMessages';
import type { SettingMessage, SettingValue } from '~/common/settingMessages';
import { database } from '~/db/idb';

export type StoredSettingValue = SettingValue;
type ModuleSettingListener = (value: StoredSettingValue) => void;

export interface SettingsBackup {
  version: number;
  moduleSettings: Record<string, StoredSettingValue>;
  favoriteEmotes: string[];
}

const settingListeners = new Map<string, Set<ModuleSettingListener>>();
const previewListeners = new Map<string, Set<ModuleSettingListener>>();
const pendingPreviews = new Map<string, StoredSettingValue>();
const scheduledPreviews = new Set<string>();
const settingValues = new Map<string, StoredSettingValue>();
let settingsPromise: Promise<void> | null = null;
let resolveHydration: (() => void) | null = null;
const hydration =
  typeof window === 'undefined'
    ? Promise.resolve()
    : new Promise<void>((resolve): void => {
        resolveHydration = resolve;
      });

function applySetting(id: string, value: StoredSettingValue): void {
  if (settingValues.get(id) === value) return;
  settingValues.set(id, value);
  settingListeners.get(id)?.forEach((listener) => listener(value));
}

async function synchronizeSetting(event: MessageEvent<unknown>): Promise<void> {
  if (
    event.source !== window ||
    event.origin !== window.location.origin ||
    !isSettingMessage(event.data, 'zenx-setting-sync')
  ) {
    return;
  }

  await loadModuleSettings();
  const { id, value } = event.data;
  applySetting(id, value);

  try {
    await database.moduleSettings.put({ id, value });
  } catch {
    // The synchronized value remains available in memory.
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent<unknown>): void => {
    if (
      event.source === window &&
      event.origin === window.location.origin &&
      event.data &&
      typeof event.data === 'object' &&
      'type' in event.data &&
      event.data.type === 'zenx-settings-hydrated'
    ) {
      resolveHydration?.();
      resolveHydration = null;
      return;
    }

    void synchronizeSetting(event);
  });
}

function broadcastSetting(id: string, value: StoredSettingValue): void {
  if (typeof window === 'undefined') return;
  const message: SettingMessage = { type: 'zenx-setting-update', id, value };
  window.postMessage(message, window.location.origin);
}

async function readSettings(): Promise<void> {
  try {
    const settings = await database.moduleSettings.toArray();
    settings.forEach(({ id, value }) => applySetting(id, value));
    log.info(`User settings loaded (${settings.length} entries) (site/kick)`);
  } catch (error: unknown) {
    log.warn('IndexedDB unavailable; using in-memory settings (site/kick)', error);
  }
}

export function loadModuleSettings(): Promise<void> {
  settingsPromise ??= readSettings();
  return settingsPromise;
}

export function waitForModuleSettingsHydration(): Promise<void> {
  return hydration;
}

export async function getModuleSetting(id: string): Promise<StoredSettingValue | undefined> {
  await loadModuleSettings();
  return readModuleSetting(id);
}

export function readModuleSetting(id: string): StoredSettingValue | undefined {
  return settingValues.get(id);
}

export async function setModuleSetting(id: string, value: StoredSettingValue): Promise<void> {
  await loadModuleSettings();
  pendingPreviews.delete(id);
  applySetting(id, value);

  try {
    await database.moduleSettings.put({ id, value });
  } catch {
    // The current value remains available in memory.
  }

  broadcastSetting(id, value);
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

export function previewModuleSetting(id: string, value: StoredSettingValue): void {
  if (typeof window === 'undefined') {
    previewListeners.get(id)?.forEach((listener) => listener(value));
    return;
  }

  pendingPreviews.set(id, value);
  if (scheduledPreviews.has(id)) return;
  scheduledPreviews.add(id);
  window.requestAnimationFrame((): void => {
    scheduledPreviews.delete(id);
    const nextValue = pendingPreviews.get(id);
    if (nextValue === undefined) return;
    pendingPreviews.delete(id);
    previewListeners.get(id)?.forEach((listener) => listener(nextValue));
  });
}

export function subscribeModuleSettingPreview(id: string, listener: ModuleSettingListener): () => void {
  const listeners = previewListeners.get(id) ?? new Set<ModuleSettingListener>();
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
  if (backup?.version !== 1 || !rawSettings || !Array.isArray(rawFavorites)) return null;

  const moduleSettings = Object.fromEntries(
    Object.entries(rawSettings).filter(
      ([id, setting]) => id.length > 0 && ['boolean', 'number', 'string'].includes(typeof setting),
    ),
  ) as Record<string, StoredSettingValue>;
  const favoriteEmotes = rawFavorites.filter((key): key is string => typeof key === 'string' && key.length > 0);
  return { version: 1, moduleSettings, favoriteEmotes };
}

export async function exportSettingsBackup(): Promise<SettingsBackup> {
  const [settings, favorites] = await Promise.all([
    database.moduleSettings.toArray(),
    database.favoriteEmotes.toArray(),
  ]);
  return {
    version: 1,
    moduleSettings: Object.fromEntries(settings.map(({ id, value }) => [id, value])),
    favoriteEmotes: favorites.map(({ key }) => key),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  await database.transaction('rw', database.moduleSettings, database.favoriteEmotes, async () => {
    await database.moduleSettings.clear();
    await database.favoriteEmotes.clear();
    await database.moduleSettings.bulkPut(Object.entries(backup.moduleSettings).map(([id, value]) => ({ id, value })));
    await database.favoriteEmotes.bulkPut(backup.favoriteEmotes.map((key) => ({ key })));
  });

  Object.entries(backup.moduleSettings).forEach(([id, value]) => {
    applySetting(id, value);
    broadcastSetting(id, value);
  });
}

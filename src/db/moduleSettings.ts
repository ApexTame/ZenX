import { liveQuery } from 'dexie';
import { asRecord } from '~/common/objects';
import { log } from '~/lib/logger';
import { FavoriteEmotesSettingId, isSettingValue, parseFavoriteEmotes } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { database } from '~/db/idb';
import { runSettingPreview } from '~/store/settingPreview';

export type StoredSettingValue = SettingValue;
type ModuleSettingListener = (value: StoredSettingValue) => void;

export interface SettingsBackup {
  version: 2;
  moduleSettings: Record<string, StoredSettingValue>;
}

const settingListeners = new Map<string, Set<ModuleSettingListener>>();
const previewListeners = new Map<string, Set<ModuleSettingListener>>();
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
  const message = asRecord(event.data);
  if (
    event.source !== window ||
    event.origin !== window.location.origin ||
    message?.type !== 'settings-sync' ||
    typeof message.id !== 'string' ||
    !message.id ||
    !isSettingValue(message.value)
  ) {
    return;
  }

  await loadModuleSettings();
  const { id, value } = message;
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
      event.data.type === 'settings-hydrated'
    ) {
      void loadModuleSettings().then((): void => {
        resolveHydration?.();
        resolveHydration = null;
      });
      return;
    }

    void synchronizeSetting(event);
  });
}

function broadcastSetting(id: string, value: StoredSettingValue): void {
  if (typeof window === 'undefined') return;
  const message = { type: 'settings-update', id, value };
  window.postMessage(message, window.location.origin);
}

function readSettings(): Promise<void> {
  return new Promise((resolve): void => {
    liveQuery(() => database.moduleSettings.toArray()).subscribe({
      next: (settings): void => {
        settings.forEach(({ id, value }) => applySetting(id, value));
        resolve();
      },
      error: (error: unknown): void => {
        log.warn('IndexedDB unavailable; using in-memory settings (site/kick)', error);
        resolve();
      },
    });
  });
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
  runSettingPreview(() => {
    previewListeners.get(id)?.forEach((listener) => listener(value));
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
  if (!rawSettings || (backup?.version !== 1 && backup?.version !== 2)) return null;
  if (backup.version === 1 && !Array.isArray(rawFavorites)) return null;

  const moduleSettings = Object.fromEntries(
    Object.entries(rawSettings).filter(([id, setting]) => id.length > 0 && isSettingValue(setting)),
  ) as Record<string, StoredSettingValue>;
  moduleSettings[FavoriteEmotesSettingId] = JSON.stringify(
    parseFavoriteEmotes(backup.version === 1 ? rawFavorites : moduleSettings[FavoriteEmotesSettingId]),
  );
  return { version: 2, moduleSettings };
}

export async function exportSettingsBackup(): Promise<SettingsBackup> {
  const settings = await database.moduleSettings.toArray();
  return {
    version: 2,
    moduleSettings: Object.fromEntries(settings.map(({ id, value }) => [id, value])),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  await loadModuleSettings();
  await database.transaction('rw', database.moduleSettings, async () => {
    await database.moduleSettings.clear();
    await database.moduleSettings.bulkPut(Object.entries(backup.moduleSettings).map(([id, value]) => ({ id, value })));
  });

  Object.entries(backup.moduleSettings).forEach(([id, value]) => {
    applySetting(id, value);
    broadcastSetting(id, value);
  });
}

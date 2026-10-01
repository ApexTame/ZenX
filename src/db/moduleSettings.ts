import { asRecord } from '~/common/objects';
import { log } from '~/lib/logger';
import { FavoriteEmotesSettingId, isSettingValue, parseFavoriteEmotes, parseSettingValues } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { database } from '~/db/idb';
import { runSettingPreview } from '~/store/settingPreview';

export type StoredSettingValue = SettingValue;
type ModuleSettingListener = (value: StoredSettingValue | undefined) => void;
type ModuleSettingPreviewListener = (value: StoredSettingValue) => void;

export interface SettingsBackup {
  version: 2;
  moduleSettings: Record<string, StoredSettingValue>;
}

const settingListeners = new Map<string, Set<ModuleSettingListener>>();
const previewListeners = new Map<string, Set<ModuleSettingPreviewListener>>();
const settingValues = new Map<string, StoredSettingValue>();
const imports = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
let settingsPromise: Promise<void> | null = null;
let synchronization = Promise.resolve();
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
  if (event.source !== window || event.origin !== window.location.origin) return;
  if (message?.type === 'settings-replaced' || message?.type === 'settings-loaded') {
    const pending = typeof message.requestId === 'string' ? imports.get(message.requestId) : undefined;
    const settings = parseSettingValues(message.settings);
    if (!settings) {
      pending?.reject(
        new Error(typeof message.error === 'string' ? message.error : 'Invalid settings import response.'),
      );
      return;
    }
    try {
      if (message.type === 'settings-replaced' || message.replace === true) {
        await replaceSettings(settings);
      } else {
        await loadModuleSettings();
        try {
          await database.moduleSettings.bulkPut(Object.entries(settings).map(([id, value]) => ({ id, value })));
        } catch {
          // The synchronized preferences remain available in memory.
        }
        for (const [id, value] of Object.entries(settings)) applySetting(id, value);
      }
      pending?.resolve();
    } catch (error: unknown) {
      pending?.reject(error instanceof Error ? error : new Error('Settings could not be imported.'));
      log.warn('Could not synchronize imported settings.', error);
    }
    return;
  }
  if (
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

async function replaceSettings(settings: Record<string, StoredSettingValue>): Promise<void> {
  await loadModuleSettings();
  await database.transaction('rw', database.moduleSettings, async () => {
    await database.moduleSettings.clear();
    await database.moduleSettings.bulkPut(Object.entries(settings).map(([id, value]) => ({ id, value })));
  });
  const previous = new Map(settingValues);
  settingValues.clear();
  for (const [id, value] of Object.entries(settings)) settingValues.set(id, value);
  for (const id of new Set([...previous.keys(), ...settingValues.keys()])) {
    const value = settingValues.get(id);
    if (previous.get(id) !== value) settingListeners.get(id)?.forEach((listener) => listener(value));
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent<unknown>): void => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = asRecord(event.data);
    if (message?.type === 'settings-read-request') {
      void synchronization.then(loadModuleSettings).then(() => {
        window.postMessage(
          { type: 'settings-read', settings: Object.fromEntries(settingValues) },
          window.location.origin,
        );
      });
      return;
    }
    if (message?.type === 'settings-hydrated') {
      void synchronization.then(loadModuleSettings).then((): void => {
        resolveHydration?.();
        resolveHydration = null;
      });
      return;
    }
    if (
      message?.type !== 'settings-sync' &&
      message?.type !== 'settings-replaced' &&
      message?.type !== 'settings-loaded'
    )
      return;
    synchronization = synchronization
      .then(() => synchronizeSetting(event))
      .catch((error: unknown) => {
        log.warn('Could not synchronize settings.', error);
      });
  });
}

function broadcastSetting(id: string, value: StoredSettingValue): void {
  if (typeof window === 'undefined') return;
  const message = { type: 'settings-update', id, value };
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
  const settings = await database.moduleSettings.toArray();
  return {
    version: 2,
    moduleSettings: Object.fromEntries(settings.map(({ id, value }) => [id, value])),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  const requestId = crypto.randomUUID();
  let timeout: number | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      imports.set(requestId, { resolve, reject });
      timeout = window.setTimeout(
        () => reject(new Error('Settings import timed out. Reload ZenX and try again.')),
        15_000,
      );
      window.postMessage(
        { type: 'settings-replace', requestId, settings: backup.moduleSettings },
        window.location.origin,
      );
    });
  } finally {
    window.clearTimeout(timeout);
    imports.delete(requestId);
  }
}

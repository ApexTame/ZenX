import { asRecord } from '~/common/objects';
import { FavoriteEmotesSettingId, isSettingValue, parseFavoriteEmotes, parseSettingValues } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import { database } from '~/db/idb';
import { log } from '~/lib/logger';
import { runSettingPreview } from '~/store/settingPreview';

export type StoredSettingValue = SettingValue;
type ModuleSettingListener = (value: StoredSettingValue | undefined) => void;
type ModuleSettingPreviewListener = (value: StoredSettingValue) => void;

export interface SettingsBackup {
  version: 2;
  moduleSettings: Record<string, StoredSettingValue>;
}

const StorageChannel = 'zenx:storage';
const settingListeners = new Map<string, Set<ModuleSettingListener>>();
const previewListeners = new Map<string, Set<ModuleSettingPreviewListener>>();
const settingValues = new Map<string, StoredSettingValue>();
const pendingImports = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();

let fallbackPromise: Promise<void> | null = null;
let resolveHydration: (() => void) | null = null;

const hydration =
  typeof window === 'undefined'
    ? Promise.resolve()
    : new Promise<void>((resolve): void => {
        resolveHydration = resolve;
      });

function completeHydration(): void {
  resolveHydration?.();
  resolveHydration = null;
}

function postToContent(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  window.postMessage({ channel: StorageChannel, from: 'page', ...payload }, window.location.origin);
}

function applySetting(id: string, value: StoredSettingValue): void {
  if (settingValues.get(id) === value) return;
  settingValues.set(id, value);
  settingListeners.get(id)?.forEach((listener) => listener(value));
}

function removeSetting(id: string): void {
  if (!settingValues.delete(id)) return;
  settingListeners.get(id)?.forEach((listener) => listener(undefined));
}

function replaceInMemorySettings(settings: Record<string, StoredSettingValue>): void {
  const previous = new Map(settingValues);
  settingValues.clear();
  for (const [id, value] of Object.entries(settings)) settingValues.set(id, value);
  for (const id of new Set([...previous.keys(), ...settingValues.keys()])) {
    const next = settingValues.get(id);
    if (previous.get(id) !== next) settingListeners.get(id)?.forEach((listener) => listener(next));
  }
}

async function readLocalFallback(): Promise<void> {
  try {
    const entries = await database.moduleSettings.toArray();
    for (const { id, value } of entries) {
      if (!settingValues.has(id) && isSettingValue(value)) applySetting(id, value);
    }
  } catch (error: unknown) {
    log.warn('IndexedDB unavailable; using extension storage settings (site/kick)', error);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent): void => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = asRecord(event.data);
    if (!message || message.channel !== StorageChannel || message.from !== 'content') return;

    switch (message.type) {
      case 'snapshot': {
        const settings = parseSettingValues(message.settings);
        if (settings) {
          replaceInMemorySettings(settings);
          log.info(`User settings loaded (${Object.keys(settings).length} entries) (site/kick)`);
        }
        completeHydration();
        break;
      }

      case 'changed': {
        const updated = parseSettingValues(message.updated);
        if (updated) {
          for (const [id, value] of Object.entries(updated)) applySetting(id, value);
        }
        if (Array.isArray(message.removed)) {
          for (const key of message.removed) {
            if (typeof key === 'string') removeSetting(key);
          }
        }
        break;
      }

      case 'replaced': {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        const pending = pendingImports.get(requestId);
        const settings = parseSettingValues(message.settings);
        if (settings) {
          replaceInMemorySettings(settings);
          pending?.resolve();
        } else {
          pending?.reject(
            new Error(typeof message.error === 'string' ? message.error : 'Settings could not be imported.'),
          );
        }
        break;
      }
    }
  });

  // Fall back cleanly if the content bridge is unavailable (e.g., standalone execution).
  const hydrationFallback = window.setTimeout(completeHydration, 2_000);
  hydration.then(() => window.clearTimeout(hydrationFallback));

  loadModuleSettings().then(() => {
    postToContent({ type: 'init', fallback: Object.fromEntries(settingValues) });
  });
}

export function loadModuleSettings(): Promise<void> {
  fallbackPromise ??= readLocalFallback();
  return fallbackPromise;
}

export function waitForModuleSettingsHydration(): Promise<void> {
  return hydration;
}

export async function getModuleSetting(id: string): Promise<StoredSettingValue | undefined> {
  await hydration;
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
  await loadModuleSettings();
  applySetting(id, value);
  postToContent({ type: 'set', id, value });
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
  await hydration;
  return {
    version: 2,
    moduleSettings: Object.fromEntries(settingValues),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  const requestId = crypto.randomUUID();
  let timeout: number | undefined;

  try {
    await new Promise<void>((resolve, reject) => {
      pendingImports.set(requestId, { resolve, reject });
      timeout = window.setTimeout(
        () => reject(new Error('Settings import timed out. Reload ZenX and try again.')),
        10_000,
      );
      postToContent({ type: 'replace', requestId, settings: backup.moduleSettings });
    });
  } finally {
    window.clearTimeout(timeout);
    pendingImports.delete(requestId);
  }
}

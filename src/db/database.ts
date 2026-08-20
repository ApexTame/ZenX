import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { KeywordModerationRule } from '~/types/moderation';
import type { VodProgressRecord } from '~/types/vod';
import { asRecord } from '~/common/objects';
import { log } from '~/common/logger';

export type StoredSettingValue = boolean | number | string;
type ModuleSettingListener = (value: StoredSettingValue) => void;

const moduleSettingListeners = new Map<string, Set<ModuleSettingListener>>();
const modulePreviewListeners = new Map<string, Set<ModuleSettingListener>>();
const pendingModulePreviews = new Map<string, StoredSettingValue>();
const scheduledModulePreviews = new Set<string>();
const moduleSettingValues = new Map<string, StoredSettingValue>();
const keywordRuleListeners = new Set<() => void>();
const moderatedChannelListeners = new Set<() => void>();
let moduleSettingsPromise: Promise<void> | null = null;

interface ModuleSettingRecord {
  id: string;
  value: StoredSettingValue;
}

interface ModuleSettingMessage {
  type: 'zenx-setting-update' | 'zenx-setting-sync';
  id: string;
  value: StoredSettingValue;
}

interface FavoriteEmoteRecord {
  key: string;
}

interface ModeratedChannelRecord {
  slug: string;
}

export interface UpdateStateRecord {
  id: string;
  version: string;
  moduleIds: string[];
}

export interface ModerationHideRecord {
  key: string;
  channelSlug: string;
  kind: 'message' | 'user';
  target: string;
  performedAt: number | null;
}

export interface SettingsBackup {
  version: number;
  moduleSettings: Record<string, StoredSettingValue>;
  favoriteEmotes: string[];
}

class ZenXDatabase extends Dexie {
  moduleSettings: Table<ModuleSettingRecord, string>;
  favoriteEmotes: Table<FavoriteEmoteRecord, string>;
  keywordRules: Table<KeywordModerationRule, string>;
  moderatedChannels: Table<ModeratedChannelRecord, string>;
  moderationHides: Table<ModerationHideRecord, string>;
  updateState: Table<UpdateStateRecord, string>;
  vodProgress: Table<VodProgressRecord, string>;

  constructor() {
    super('ZenX');
    this.version(2).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
    });
    this.version(3).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
    });
    this.version(4).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
      moderatedChannels: 'slug',
    });
    this.version(5).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
      moderatedChannels: 'slug',
      moderationHides: 'key, channelSlug, kind, expiresAt',
    });
    this.version(6).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
      moderatedChannels: 'slug',
      moderationHides: 'key, channelSlug, kind, performedAt',
    });
    this.version(7).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
      moderatedChannels: 'slug',
      moderationHides: 'key, channelSlug, kind, performedAt',
      updateNotices: 'id',
    });
    this.version(8).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
      moderatedChannels: 'slug',
      moderationHides: 'key, channelSlug, kind, performedAt',
      updateNotices: null,
      updateState: 'id',
    });
    this.version(9)
      .stores({
        moduleSettings: 'id',
        favoriteEmotes: 'key',
        keywordRules: 'id, enabled, scope, channelSlug',
        moderatedChannels: 'slug',
        moderationHides: 'key, channelSlug, kind, performedAt',
        updateState: 'id',
      })
      .upgrade((transaction) => transaction.table('updateState').clear());
    this.version(10).stores({
      moduleSettings: 'id',
      favoriteEmotes: 'key',
      keywordRules: 'id, enabled, scope, channelSlug',
      moderatedChannels: 'slug',
      moderationHides: 'key, channelSlug, kind, performedAt',
      updateState: 'id',
      vodProgress: 'videoId, updatedAt',
    });
    this.moduleSettings = this.table('moduleSettings');
    this.favoriteEmotes = this.table('favoriteEmotes');
    this.keywordRules = this.table('keywordRules');
    this.moderatedChannels = this.table('moderatedChannels');
    this.moderationHides = this.table('moderationHides');
    this.updateState = this.table('updateState');
    this.vodProgress = this.table('vodProgress');
  }
}

export const database = new ZenXDatabase();

function isStoredSettingValue(value: unknown): value is StoredSettingValue {
  return ['boolean', 'number', 'string'].includes(typeof value);
}

function applyModuleSettingValue(id: string, value: StoredSettingValue): void {
  if (moduleSettingValues.get(id) === value) return;
  moduleSettingValues.set(id, value);
  moduleSettingListeners.get(id)?.forEach((listener) => listener(value));
}

function isModuleSettingMessage(value: unknown, type: ModuleSettingMessage['type']): value is ModuleSettingMessage {
  const message = asRecord(value);
  return message?.type === type && typeof message.id === 'string' && isStoredSettingValue(message.value);
}

async function synchronizeModuleSetting(event: MessageEvent<unknown>): Promise<void> {
  if (
    event.source !== window ||
    event.origin !== window.location.origin ||
    !isModuleSettingMessage(event.data, 'zenx-setting-sync')
  ) {
    return;
  }

  await loadModuleSettings();
  const { id, value } = event.data;
  applyModuleSettingValue(id, value);

  try {
    await database.moduleSettings.put({ id, value });
  } catch {
    // Keep the synchronized value in memory when IndexedDB is unavailable.
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent<unknown>): void => {
    void synchronizeModuleSetting(event);
  });
}

function broadcastModuleSetting(id: string, value: StoredSettingValue): void {
  if (typeof window === 'undefined') return;

  const message: ModuleSettingMessage = { type: 'zenx-setting-update', id, value };
  window.postMessage(message, window.location.origin);
}

async function readModuleSettings(): Promise<void> {
  try {
    const settings = await database.moduleSettings.toArray();
    settings.forEach((setting) => applyModuleSettingValue(setting.id, setting.value));
    log.info(`User settings loaded (${settings.length} entries) (site/kick)`);
  } catch (error: unknown) {
    log.warn('IndexedDB unavailable; using in-memory settings (site/kick)', error);
  }
}

export function loadModuleSettings(): Promise<void> {
  moduleSettingsPromise ??= readModuleSettings();
  return moduleSettingsPromise;
}

export async function getModuleSetting(id: string): Promise<StoredSettingValue | undefined> {
  await loadModuleSettings();
  return readModuleSetting(id);
}

export function readModuleSetting(id: string): StoredSettingValue | undefined {
  return moduleSettingValues.get(id);
}

export async function setModuleSetting(id: string, value: StoredSettingValue): Promise<void> {
  await loadModuleSettings();
  pendingModulePreviews.delete(id);
  applyModuleSettingValue(id, value);

  try {
    await database.moduleSettings.put({ id, value });
  } catch {
    // Keep the current value in memory when IndexedDB is unavailable.
  }

  broadcastModuleSetting(id, value);
}

export function subscribeModuleSetting(id: string, listener: ModuleSettingListener): () => void {
  const listeners = moduleSettingListeners.get(id) ?? new Set<ModuleSettingListener>();
  listeners.add(listener);
  moduleSettingListeners.set(id, listeners);

  return (): void => {
    listeners.delete(listener);
    if (!listeners.size) moduleSettingListeners.delete(id);
  };
}

export function previewModuleSetting(id: string, value: StoredSettingValue): void {
  if (typeof window === 'undefined') {
    modulePreviewListeners.get(id)?.forEach((listener) => listener(value));
    return;
  }

  pendingModulePreviews.set(id, value);
  if (scheduledModulePreviews.has(id)) return;
  scheduledModulePreviews.add(id);
  window.requestAnimationFrame((): void => {
    scheduledModulePreviews.delete(id);
    const nextValue = pendingModulePreviews.get(id);
    if (nextValue === undefined) return;
    pendingModulePreviews.delete(id);
    modulePreviewListeners.get(id)?.forEach((listener) => listener(nextValue));
  });
}

export function subscribeModuleSettingPreview(id: string, listener: ModuleSettingListener): () => void {
  const listeners = modulePreviewListeners.get(id) ?? new Set<ModuleSettingListener>();
  listeners.add(listener);
  modulePreviewListeners.set(id, listeners);

  return (): void => {
    listeners.delete(listener);
    if (!listeners.size) modulePreviewListeners.delete(id);
  };
}

export async function getFavoriteEmotes(): Promise<Set<string>> {
  try {
    const records = await database.favoriteEmotes.toArray();
    return new Set(records.map((record) => record.key));
  } catch {
    return new Set();
  }
}

export async function setFavoriteEmote(key: string, favorite: boolean): Promise<void> {
  try {
    if (favorite) await database.favoriteEmotes.put({ key });
    else await database.favoriteEmotes.delete(key);
  } catch {
    // Keep favorites in memory when IndexedDB is unavailable.
  }
}

export async function getVodProgress(videoId: string): Promise<VodProgressRecord | null> {
  try {
    return (await database.vodProgress.get(videoId)) ?? null;
  } catch {
    return null;
  }
}

export async function getVodProgressEntries(updatedAfter: number): Promise<VodProgressRecord[]> {
  try {
    return await database.vodProgress.where('updatedAt').aboveOrEqual(updatedAfter).toArray();
  } catch {
    return [];
  }
}

export async function deleteVodProgressBefore(updatedBefore: number): Promise<void> {
  try {
    await database.vodProgress.where('updatedAt').below(updatedBefore).delete();
  } catch {
    // Ignore cleanup failures when IndexedDB is unavailable.
  }
}

export async function saveVodProgress(progress: VodProgressRecord): Promise<void> {
  try {
    await database.vodProgress.put(progress);
  } catch {
    // Resume remains available for the current page when IndexedDB is unavailable.
  }
}

export async function deleteVodProgress(videoId: string): Promise<void> {
  try {
    await database.vodProgress.delete(videoId);
  } catch {
    // Ignore cleanup failures when IndexedDB is unavailable.
  }
}

export async function getSeenUpdates(): Promise<UpdateStateRecord | null> {
  try {
    return (await database.updateState.get('settings')) ?? null;
  } catch {
    return null;
  }
}

export async function saveSeenUpdates(version: string, moduleIds: string[]): Promise<void> {
  try {
    await database.updateState.put({ id: 'settings', version, moduleIds });
  } catch {
    // The current session still remembers viewed updates when IndexedDB is unavailable.
  }
}

function notifyKeywordRules(): void {
  keywordRuleListeners.forEach((listener) => listener());
}

export function subscribeKeywordRules(listener: () => void): () => void {
  keywordRuleListeners.add(listener);
  return (): void => {
    keywordRuleListeners.delete(listener);
  };
}

export async function getKeywordRules(): Promise<KeywordModerationRule[]> {
  try {
    return await database.keywordRules.toArray();
  } catch {
    return [];
  }
}

export async function saveKeywordRule(rule: KeywordModerationRule): Promise<void> {
  await database.keywordRules.put(rule);
  notifyKeywordRules();
}

export async function deleteKeywordRule(id: string): Promise<void> {
  await database.keywordRules.delete(id);
  notifyKeywordRules();
}

export async function hasKeywordRules(): Promise<boolean> {
  try {
    return (await database.keywordRules.count()) > 0;
  } catch {
    return false;
  }
}

function notifyModeratedChannels(): void {
  moderatedChannelListeners.forEach((listener) => listener());
}

export function subscribeModeratedChannels(listener: () => void): () => void {
  moderatedChannelListeners.add(listener);
  return (): void => {
    moderatedChannelListeners.delete(listener);
  };
}

export async function getModeratedChannels(): Promise<string[]> {
  try {
    const channels = await database.moderatedChannels.toArray();
    return channels.map((channel) => channel.slug).sort();
  } catch {
    return [];
  }
}

export async function saveModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.put({ slug });
  notifyModeratedChannels();
}

export async function deleteModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.delete(slug);
  notifyModeratedChannels();
}

function getModerationHideKey(channelSlug: string, kind: ModerationHideRecord['kind'], target: string): string {
  return `${channelSlug.toLocaleLowerCase()}:${kind}:${target.toLocaleLowerCase()}`;
}

export async function hideModeratedMessage(channelSlug: string, messageId: string): Promise<void> {
  const normalizedChannel = channelSlug.toLocaleLowerCase();
  await database.moderationHides.put({
    key: getModerationHideKey(normalizedChannel, 'message', messageId),
    channelSlug: normalizedChannel,
    kind: 'message',
    target: messageId,
    performedAt: null,
  });
}

export async function hideModeratedUser(channelSlug: string, username: string): Promise<void> {
  const normalizedChannel = channelSlug.toLocaleLowerCase();
  const normalizedUsername = username.toLocaleLowerCase();
  await database.moderationHides.put({
    key: getModerationHideKey(normalizedChannel, 'user', normalizedUsername),
    channelSlug: normalizedChannel,
    kind: 'user',
    target: normalizedUsername,
    performedAt: Date.now(),
  });
}

export async function clearModeratedUser(channelSlug: string, username: string): Promise<void> {
  await database.moderationHides.delete(getModerationHideKey(channelSlug, 'user', username));
}

export async function getModerationHides(channelSlug: string): Promise<ModerationHideRecord[]> {
  try {
    const records = await database.moderationHides
      .where('channelSlug')
      .equals(channelSlug.toLocaleLowerCase())
      .toArray();
    const now = Date.now();
    const normalized = records.map((record) =>
      record.kind === 'user' && !Number.isFinite(record.performedAt) ? { ...record, performedAt: now } : record,
    );
    if (normalized.some((record, index) => record !== records[index])) {
      await database.moderationHides.bulkPut(normalized);
    }
    return normalized;
  } catch {
    return [];
  }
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
    moduleSettings: Object.fromEntries(settings.map((setting) => [setting.id, setting.value])),
    favoriteEmotes: favorites.map((favorite) => favorite.key),
  };
}

export async function importSettingsBackup(backup: SettingsBackup): Promise<void> {
  await database.transaction('rw', database.moduleSettings, database.favoriteEmotes, async () => {
    await database.moduleSettings.clear();
    await database.favoriteEmotes.clear();
    await database.moduleSettings.bulkPut(Object.entries(backup.moduleSettings).map(([id, value]) => ({ id, value })));
    await database.favoriteEmotes.bulkPut(backup.favoriteEmotes.map((key) => ({ key })));
  });

  for (const [id, value] of Object.entries(backup.moduleSettings)) {
    applyModuleSettingValue(id, value);
    broadcastModuleSetting(id, value);
  }
}

import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { SettingValue } from '~/common/settingMessages';
import type { KeywordModerationRule } from '~/types/moderation';
import type { VodProgressRecord } from '~/types/vod';
import { defineExtensionDatabaseVersions, definePageDatabaseVersions } from '~/db/versions.idb';

export interface ModuleSettingRecord {
  id: string;
  value: SettingValue;
}

export interface FavoriteEmoteRecord {
  key: string;
}

export interface ModeratedChannelRecord {
  slug: string;
}

export interface ModerationHideRecord {
  key: string;
  channelSlug: string;
  kind: 'message' | 'user';
  target: string;
  performedAt: number | null;
}

class ZenXDatabase extends Dexie {
  moduleSettings: Table<ModuleSettingRecord, string>;
  favoriteEmotes: Table<FavoriteEmoteRecord, string>;
  keywordRules: Table<KeywordModerationRule, string>;
  moderatedChannels: Table<ModeratedChannelRecord, string>;
  moderationHides: Table<ModerationHideRecord, string>;
  vodProgress: Table<VodProgressRecord, string>;

  constructor() {
    super('ZenX');
    definePageDatabaseVersions(this);
    this.moduleSettings = this.table('moduleSettings');
    this.favoriteEmotes = this.table('favoriteEmotes');
    this.keywordRules = this.table('keywordRules');
    this.moderatedChannels = this.table('moderatedChannels');
    this.moderationHides = this.table('moderationHides');
    this.vodProgress = this.table('vodProgress');
  }
}

class ExtensionDatabase extends Dexie {
  moduleSettings: Table<ModuleSettingRecord, string>;

  constructor() {
    super('ZenXExtension');
    defineExtensionDatabaseVersions(this);
    this.moduleSettings = this.table('moduleSettings');
  }
}

export const database = new ZenXDatabase();
export const extensionDatabase = new ExtensionDatabase();

export async function readExtensionSettings(): Promise<Record<string, SettingValue>> {
  const settings = await extensionDatabase.moduleSettings.toArray();
  return Object.fromEntries(settings.map(({ id, value }) => [id, value]));
}

export async function writeExtensionSetting(id: string, value: SettingValue): Promise<void> {
  await extensionDatabase.moduleSettings.put({ id, value });
}

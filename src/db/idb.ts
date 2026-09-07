import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { SettingValue } from '~/common/settings';
import type { KeywordModerationRule } from '~/types/moderation';
import type { VodProgressRecord } from '~/types/vod';
import { definePageDatabaseVersions } from '~/db/versions.idb';

export interface ModuleSettingRecord {
  id: string;
  value: SettingValue;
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
  keywordRules: Table<KeywordModerationRule, string>;
  moderatedChannels: Table<ModeratedChannelRecord, string>;
  moderationHides: Table<ModerationHideRecord, string>;
  vodProgress: Table<VodProgressRecord, string>;

  constructor() {
    super('ZenX');
    definePageDatabaseVersions(this);
    this.moduleSettings = this.table('moduleSettings');
    this.keywordRules = this.table('keywordRules');
    this.moderatedChannels = this.table('moderatedChannels');
    this.moderationHides = this.table('moderationHides');
    this.vodProgress = this.table('vodProgress');
  }
}

export const database = new ZenXDatabase();

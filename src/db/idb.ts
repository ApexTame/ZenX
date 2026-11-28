import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { SettingValue } from '~/common/settings';
import type { KeywordModerationRule } from '~/types/moderation';
import type { VodProgressRecord } from '~/types/playback';
import type { EmoteCacheRecord } from '~/types/emotes';
import type {
  AdBlockerHistoryRecord,
  AdBlockerSegmentReceipt,
  AdBlockerTotalsRecord,
} from '~/modules/video/ad-blocker/core/types';
import type { VodTranscriptCacheRecord } from '~/db/vodTranscripts';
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
  emoteCache: Table<EmoteCacheRecord, string>;
  adBlockerTotals: Table<AdBlockerTotalsRecord, string>;
  adBlockerHistory: Table<AdBlockerHistoryRecord, string>;
  adBlockerSegmentReceipts: Table<AdBlockerSegmentReceipt, string>;
  vodTranscripts: Table<VodTranscriptCacheRecord, string>;

  constructor() {
    super('ZenX');
    definePageDatabaseVersions(this);
    this.moduleSettings = this.table('moduleSettings');
    this.keywordRules = this.table('keywordRules');
    this.moderatedChannels = this.table('moderatedChannels');
    this.moderationHides = this.table('moderationHides');
    this.vodProgress = this.table('vodProgress');
    this.emoteCache = this.table('emoteCache');
    this.adBlockerTotals = this.table('adBlockerTotals');
    this.adBlockerHistory = this.table('adBlockerHistory');
    this.adBlockerSegmentReceipts = this.table('adBlockerSegmentReceipts');
    this.vodTranscripts = this.table('vodTranscripts');
  }
}

export const database = new ZenXDatabase();

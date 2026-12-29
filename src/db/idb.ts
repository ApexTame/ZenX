import Dexie from 'dexie';
import type { DexieError, Table } from 'dexie';
import { FavoriteEmotesSettingId, parseFavoriteEmotes } from '~/common/settings';
import type { SettingValue } from '~/common/settings';
import type { VodTranscriptCacheRecord } from '~/db/vodTranscripts';
import { log } from '~/lib/logger';
import { createStoreNotifier } from '~/store/changeNotifier';
import type {
  AdBlockerHistoryRecord,
  AdBlockerSegmentReceipt,
  AdBlockerTotalsRecord,
} from '~/modules/video/ad-blocker/core/types';
import type { EmoteCacheRecord } from '~/types/emotes';
import type { KeywordModerationRule } from '~/types/moderation';
import type { VodProgressRecord } from '~/types/playback';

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

const DatabaseVersion = 19;

const DatabaseSchema = {
  moduleSettings: 'id',
  keywordRules: 'id, enabled, scope, channelSlug',
  moderatedChannels: 'slug',
  moderationHides: 'key, channelSlug, kind, performedAt',
  vodProgress: 'videoId, updatedAt',
  emoteCache: 'key, updatedAt',
  adBlockerTotals: 'id',
  adBlockerHistory: 'id, occurredAt, channel, kind',
  adBlockerSegmentReceipts: 'fingerprint, occurredAt',
  vodTranscripts: 'key, updatedAt',
  // Drop legacy stores automatically when upgrading older installations.
  favoriteEmotes: null,
  updateNotices: null,
  updateState: null,
};

export class ZenXDatabase extends Dexie {
  private readyPromise: Promise<boolean> | null = null;

  declare moduleSettings: Table<ModuleSettingRecord, string>;
  declare keywordRules: Table<KeywordModerationRule, string>;
  declare moderatedChannels: Table<ModeratedChannelRecord, string>;
  declare moderationHides: Table<ModerationHideRecord, string>;
  declare vodProgress: Table<VodProgressRecord, string>;
  declare emoteCache: Table<EmoteCacheRecord, string>;
  declare adBlockerTotals: Table<AdBlockerTotalsRecord, string>;
  declare adBlockerHistory: Table<AdBlockerHistoryRecord, string>;
  declare adBlockerSegmentReceipts: Table<AdBlockerSegmentReceipt, string>;
  declare vodTranscripts: Table<VodTranscriptCacheRecord, string>;

  constructor() {
    super('ZenX');
    // Direct upgrades from v13 still need the copy before v19 drops the old store.
    this.version(14)
      .stores({ ...DatabaseSchema, favoriteEmotes: 'key' })
      .upgrade(async (transaction) => {
        const settings = transaction.table<ModuleSettingRecord, string>('moduleSettings');
        if (await settings.get(FavoriteEmotesSettingId)) return;
        const keys = await transaction.table<{ key: string }, string>('favoriteEmotes').toCollection().primaryKeys();
        await settings.put({ id: FavoriteEmotesSettingId, value: JSON.stringify(parseFavoriteEmotes(keys)) });
      });
    this.version(DatabaseVersion).stores(DatabaseSchema);
  }

  ready(): Promise<boolean> {
    if (this.isOpen()) return Promise.resolve(true);
    this.readyPromise ??= this.open()
      .then(() => true)
      .catch((error: unknown) => {
        if ((error as DexieError | null)?.name === 'VersionError') {
          log.error(`IndexedDB version mismatch for "${this.name}" (site/kick)`, error);
        } else {
          log.warn(`Failed to open IndexedDB "${this.name}" (site/kick)`, error);
        }
        return false;
      })
      .finally(() => {
        this.readyPromise = null;
      });
    return this.readyPromise;
  }
}

export const database = new ZenXDatabase();

export function createChangeNotifier(): ReturnType<typeof createStoreNotifier> {
  return createStoreNotifier((error) => log.warn('Database change listener failed', error));
}

export async function pruneOldestRecords<T, Key>(
  table: Table<T, Key>,
  index: string,
  maxRecords: number,
): Promise<void> {
  const excess = (await table.count()) - maxRecords;
  if (excess <= 0) return;
  const oldestKeys = await table.orderBy(index).limit(excess).primaryKeys();
  if (oldestKeys.length) await table.bulkDelete(oldestKeys);
}

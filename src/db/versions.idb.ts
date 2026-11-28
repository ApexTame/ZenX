import { FavoriteEmotesSettingId, parseFavoriteEmotes } from '~/common/settings';
import type Dexie from 'dexie';

const baseSchema = {
  moduleSettings: 'id',
  favoriteEmotes: 'key',
};

const moderationSchema = {
  ...baseSchema,
  keywordRules: 'id, enabled, scope, channelSlug',
  moderatedChannels: 'slug',
  moderationHides: 'key, channelSlug, kind, performedAt',
};

const currentSchema = {
  ...moderationSchema,
  updateState: null,
  vodProgress: 'videoId, updatedAt',
};

export function definePageDatabaseVersions(database: Dexie): void {
  database.version(2).stores(baseSchema);
  database.version(3).stores({ ...baseSchema, keywordRules: 'id, enabled, scope, channelSlug' });
  database.version(4).stores({
    ...baseSchema,
    keywordRules: 'id, enabled, scope, channelSlug',
    moderatedChannels: 'slug',
  });
  database.version(5).stores({
    ...baseSchema,
    keywordRules: 'id, enabled, scope, channelSlug',
    moderatedChannels: 'slug',
    moderationHides: 'key, channelSlug, kind, expiresAt',
  });
  database.version(6).stores(moderationSchema);
  database.version(7).stores({ ...moderationSchema, updateNotices: 'id' });
  database.version(8).stores({ ...moderationSchema, updateNotices: null, updateState: 'id' });
  database
    .version(9)
    .stores({ ...moderationSchema, updateState: 'id' })
    .upgrade((transaction) => transaction.table('updateState').clear());
  database.version(10).stores({ ...moderationSchema, updateState: 'id', vodProgress: 'videoId, updatedAt' });
  database.version(11).stores(currentSchema);
  database.version(12).stores(currentSchema);
  database.version(13).stores(currentSchema);
  database
    .version(14)
    .stores(currentSchema)
    .upgrade(async (transaction): Promise<void> => {
      const settings = transaction.table('moduleSettings');
      if (await settings.get(FavoriteEmotesSettingId)) return;
      const favorites: Array<{ key: string }> = await transaction.table('favoriteEmotes').toArray();
      await settings.put({
        id: FavoriteEmotesSettingId,
        value: JSON.stringify(parseFavoriteEmotes(favorites.map(({ key }) => key))),
      });
    });
  database.version(15).stores({ ...currentSchema, favoriteEmotes: null });
  database.version(16).stores({ ...currentSchema, favoriteEmotes: null, emoteCache: 'key, updatedAt' });
  database.version(17).stores({
    ...currentSchema,
    favoriteEmotes: null,
    emoteCache: 'key, updatedAt',
    adBlockerTotals: 'id',
    adBlockerHistory: 'id, occurredAt, channel, kind',
  });
  database.version(18).stores({
    adBlockerSegmentReceipts: 'fingerprint, occurredAt',
  });
  database.version(19).stores({
    vodTranscripts: 'key, updatedAt',
  });
}

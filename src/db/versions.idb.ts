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
}

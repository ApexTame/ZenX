import type Dexie from 'dexie';

interface LegacyUpdateRecord {
  id: string;
  value: string;
}

interface MigratedSettingRecord {
  id: string;
  value: string;
}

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
  database.version(11).stores({ ...moderationSchema, updateState: null, vodProgress: 'videoId, updatedAt' });
}

export function defineExtensionDatabaseVersions(database: Dexie): void {
  database.version(1).stores({ updates: 'id' });
  database.version(2).stores({ moduleSettings: 'id', updates: 'id' });
  database
    .version(3)
    .stores({ moduleSettings: 'id', updates: 'id' })
    .upgrade(async (transaction): Promise<void> => {
      const seenUpdates = await transaction.table<LegacyUpdateRecord, string>('updates').get('seen-updates');
      if (!seenUpdates) return;
      await transaction
        .table<MigratedSettingRecord, string>('moduleSettings')
        .put({ id: 'zenx-seen-updates', value: seenUpdates.value });
    });
  database.version(4).stores({ moduleSettings: 'id', updates: null });
}

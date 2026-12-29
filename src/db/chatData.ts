import { liveQuery } from 'dexie';
import type { Subscription } from 'dexie';
import { isKeywordModerationRule } from '~/common/chat/moderation';
import { FavoriteEmotesSettingId, parseFavoriteEmotes } from '~/common/settings';
import { database } from '~/db/idb';
import { updateModuleSetting } from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import type { KeywordModerationRule } from '~/types/moderation';

let favoriteWriteQueue = Promise.resolve();

export function setFavoriteEmote(key: string, favorite: boolean): Promise<void> {
  const update = favoriteWriteQueue.then(() =>
    updateModuleSetting(FavoriteEmotesSettingId, (current) => {
      const favorites = new Set(parseFavoriteEmotes(current));
      if (favorite) favorites.add(key);
      else favorites.delete(key);
      return JSON.stringify([...favorites]);
    }),
  );
  favoriteWriteQueue = update.catch(() => undefined);
  return update;
}

const listeners = new Set<() => void>();
let subscription: Subscription | undefined;
let retryTimer: number | undefined;
// Undefined while loading, null if a read failed. Only a verified list may drive moderation.
let snapshot: KeywordModerationRule[] | null | undefined;

export function readKeywordRules(): KeywordModerationRule[] | null | undefined {
  return snapshot;
}

export async function getKeywordRules(): Promise<KeywordModerationRule[]> {
  const records = await database.keywordRules.toArray();
  const rules = records.filter(isKeywordModerationRule);
  if (rules.length !== records.length)
    log.warn('Skipped malformed keyword moderation rules.', records.length - rules.length);
  return rules;
}

function publishRules(rules: KeywordModerationRule[] | null): void {
  window.clearTimeout(retryTimer);
  if (rules === null && snapshot !== null) {
    retryTimer = window.setTimeout(retryKeywordRules, 1_000);
  }
  snapshot = rules;
  listeners.forEach((listener) => listener());
}

export function retryKeywordRules(): void {
  window.clearTimeout(retryTimer);
  subscription?.unsubscribe();
  // Dexie liveQuery never emits a result when IndexedDB is unavailable.
  if (typeof indexedDB === 'undefined') {
    publishRules(null);
    return;
  }
  subscription = liveQuery(() =>
    getKeywordRules().catch((error: unknown) => {
      log.warn('Could not read keyword rules. Automatic moderation is paused.', error);
      return null;
    }),
  ).subscribe(publishRules);
}

export function subscribeKeywordRules(listener: () => void): () => void {
  listeners.add(listener);
  if (!subscription) retryKeywordRules();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    window.clearTimeout(retryTimer);
    subscription?.unsubscribe();
    subscription = undefined;
    snapshot = undefined;
  };
}

export async function saveKeywordRule(rule: KeywordModerationRule): Promise<void> {
  await database.keywordRules.put(rule);
}

export async function deleteKeywordRule(id: string): Promise<void> {
  await database.keywordRules.delete(id);
}

export async function hasKeywordRules(): Promise<boolean> {
  if (snapshot) return snapshot.length > 0;
  return (await database.keywordRules.count()) > 0;
}

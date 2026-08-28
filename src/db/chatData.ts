import { log } from '~/common/logger';
import { database } from '~/db/idb';
import type { KeywordModerationRule } from '~/types/moderation';

const keywordRuleListeners = new Set<() => void>();
const favoriteEmoteListeners = new Set<() => void>();
let favoriteEmotes = new Set<string>();
let favoriteEmotesPromise: Promise<void> | null = null;
let extensionFavoritesLoaded = false;

function notifyFavoriteEmotes(): void {
  favoriteEmoteListeners.forEach((listener) => listener());
}

function notifyKeywordRules(): void {
  keywordRuleListeners.forEach((listener) => listener());
}

function replaceFavoriteEmotes(keys: Iterable<string>): void {
  favoriteEmotes = new Set(keys);
  notifyFavoriteEmotes();
}

function broadcastFavoriteEmotes(): void {
  if (typeof window === 'undefined') return;
  window.postMessage({ type: 'zenx-favorite-emotes-update', keys: Array.from(favoriteEmotes) }, window.location.origin);
}

async function readFavoriteEmotes(): Promise<void> {
  try {
    const records = await database.favoriteEmotes.toArray();
    if (!extensionFavoritesLoaded) replaceFavoriteEmotes(records.map(({ key }) => key));
  } catch (error: unknown) {
    log.warn('IndexedDB unavailable; using in-memory favorite emotes (site/kick)', error);
  }
}

function loadFavoriteEmotes(): Promise<void> {
  favoriteEmotesPromise ??= readFavoriteEmotes();
  return favoriteEmotesPromise;
}

export async function getFavoriteEmotes(): Promise<Set<string>> {
  await loadFavoriteEmotes();
  return new Set(favoriteEmotes);
}

export async function setFavoriteEmote(key: string, favorite: boolean): Promise<void> {
  await loadFavoriteEmotes();
  if (favoriteEmotes.has(key) === favorite) return;

  const nextFavoriteEmotes = new Set(favoriteEmotes);
  if (favorite) nextFavoriteEmotes.add(key);
  else nextFavoriteEmotes.delete(key);
  favoriteEmotes = nextFavoriteEmotes;
  notifyFavoriteEmotes();
  broadcastFavoriteEmotes();

  try {
    if (favorite) await database.favoriteEmotes.put({ key });
    else await database.favoriteEmotes.delete(key);
  } catch {
    // The updated favorites remain available in memory.
  }
}

export function synchronizeFavoriteEmotes(keys: Iterable<string>): void {
  replaceFavoriteEmotes(keys);
  favoriteEmotesPromise = Promise.resolve();
  broadcastFavoriteEmotes();
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent<unknown>): void => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !event.data ||
      typeof event.data !== 'object' ||
      !('type' in event.data) ||
      event.data.type !== 'zenx-favorite-emotes-sync' ||
      !('keys' in event.data) ||
      !Array.isArray(event.data.keys) ||
      !event.data.keys.every((key) => typeof key === 'string' && key.length > 0)
    ) {
      return;
    }

    extensionFavoritesLoaded = true;
    favoriteEmotesPromise = Promise.resolve();
    replaceFavoriteEmotes(event.data.keys);
  });
}

export function subscribeFavoriteEmotes(listener: () => void): () => void {
  favoriteEmoteListeners.add(listener);
  return (): void => {
    favoriteEmoteListeners.delete(listener);
  };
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

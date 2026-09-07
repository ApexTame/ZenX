import { database } from '~/db/idb';
import { FavoriteEmotesSettingId, parseFavoriteEmotes } from '~/common/settings';
import { getModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { KeywordModerationRule } from '~/types/moderation';

const keywordRuleListeners = new Set<() => void>();
let favoriteUpdates = Promise.resolve();

function notifyKeywordRules(): void {
  keywordRuleListeners.forEach((listener) => listener());
}

export async function getFavoriteEmotes(): Promise<Set<string>> {
  return new Set(parseFavoriteEmotes(await getModuleSetting(FavoriteEmotesSettingId)));
}

export function setFavoriteEmote(key: string, favorite: boolean): Promise<void> {
  const update = favoriteUpdates.then(async (): Promise<void> => {
    const favorites = await getFavoriteEmotes();
    if (favorites.has(key) === favorite) return;
    if (favorite) favorites.add(key);
    else favorites.delete(key);
    await setModuleSetting(FavoriteEmotesSettingId, JSON.stringify([...favorites]));
  });
  favoriteUpdates = update.catch(() => undefined);
  return update;
}

export function subscribeFavoriteEmotes(listener: () => void): () => void {
  return subscribeModuleSetting(FavoriteEmotesSettingId, listener);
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

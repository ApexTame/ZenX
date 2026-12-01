import { FavoriteEmotesSettingId, parseFavoriteEmotes } from '~/common/settings';
import { createChangeNotifier, database } from '~/db/idb';
import { getModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import type { KeywordModerationRule } from '~/types/moderation';

const keywordRulesNotifier = createChangeNotifier();
let favoriteWriteQueue = Promise.resolve();

async function getFavoriteEmotes(): Promise<Set<string>> {
  return new Set(parseFavoriteEmotes(await getModuleSetting(FavoriteEmotesSettingId)));
}

export function setFavoriteEmote(key: string, favorite: boolean): Promise<void> {
  const update = favoriteWriteQueue.then(async (): Promise<void> => {
    const favorites = await getFavoriteEmotes();
    if (favorites.has(key) === favorite) return;
    if (favorite) favorites.add(key);
    else favorites.delete(key);
    await setModuleSetting(FavoriteEmotesSettingId, JSON.stringify([...favorites]));
  });
  favoriteWriteQueue = update.catch(() => undefined);
  return update;
}

export function subscribeKeywordRules(listener: () => void): () => void {
  return keywordRulesNotifier.subscribe(listener);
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
  keywordRulesNotifier.notify();
}

export async function deleteKeywordRule(id: string): Promise<void> {
  await database.keywordRules.delete(id);
  keywordRulesNotifier.notify();
}

export async function hasKeywordRules(): Promise<boolean> {
  try {
    return (await database.keywordRules.count()) > 0;
  } catch {
    return false;
  }
}

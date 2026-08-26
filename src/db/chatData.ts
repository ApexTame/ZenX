import { database } from '~/db/idb';
import type { KeywordModerationRule } from '~/types/moderation';

const keywordRuleListeners = new Set<() => void>();

function notifyKeywordRules(): void {
  keywordRuleListeners.forEach((listener) => listener());
}

export async function getFavoriteEmotes(): Promise<Set<string>> {
  try {
    const records = await database.favoriteEmotes.toArray();
    return new Set(records.map(({ key }) => key));
  } catch {
    return new Set();
  }
}

export async function setFavoriteEmote(key: string, favorite: boolean): Promise<void> {
  try {
    if (favorite) await database.favoriteEmotes.put({ key });
    else await database.favoriteEmotes.delete(key);
  } catch {
    // Favorites remain available for the current page.
  }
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

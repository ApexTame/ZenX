import { asRecord } from '~/common/objects';
import { tokenizeChatMessage } from '~/common/chat/tokenizeChatMessage';
import { getModuleSetting, saveModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { ChatMessage } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';

export interface BlockedContentSettings {
  users: string[];
  emotes: string[];
  phrases: string[];
}

export const BlockedContentSettingId = 'blocked-content-settings';
export const DefaultBlockedContentSettings: BlockedContentSettings = {
  users: [],
  emotes: [],
  phrases: [],
};

export function normalizeBlockedContent(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u200B\u2060\uFEFF]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function normalizeBlockedUsername(value: string): string {
  return normalizeBlockedContent(value).replace(/^@/u, '');
}

function parseBlockedList(value: unknown, kind: 'users' | 'emotes' | 'phrases'): string[] {
  if (!Array.isArray(value)) return [];
  const entries = new Map<string, string>();
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const normalized = kind === 'users' ? normalizeBlockedUsername(entry) : normalizeBlockedContent(entry);
    if (!normalized || (kind !== 'phrases' && /\s/u.test(normalized))) continue;
    if (kind === 'users' && !/^[\p{L}\p{N}_-]+$/u.test(normalized)) continue;
    entries.set(normalized.toLocaleLowerCase(), normalized);
  }
  return [...entries.values()];
}

export function parseBlockedContentSettings(value: unknown): BlockedContentSettings {
  if (typeof value !== 'string') return DefaultBlockedContentSettings;
  try {
    const stored = asRecord(JSON.parse(value));
    if (stored?.version !== 1) return DefaultBlockedContentSettings;
    return {
      users: parseBlockedList(stored.users, 'users'),
      emotes: parseBlockedList(stored.emotes, 'emotes'),
      phrases: parseBlockedList(stored.phrases, 'phrases'),
    };
  } catch {
    return DefaultBlockedContentSettings;
  }
}

export async function getBlockedContentSettings(): Promise<BlockedContentSettings> {
  return parseBlockedContentSettings(await getModuleSetting(BlockedContentSettingId));
}

export async function saveBlockedContentSettings(settings: BlockedContentSettings): Promise<void> {
  await saveModuleSetting(BlockedContentSettingId, JSON.stringify({ version: 1, ...settings }));
}

export async function hasBlockedContentSettings(): Promise<boolean> {
  const settings = await getBlockedContentSettings();
  return settings.users.length > 0 || settings.emotes.length > 0 || settings.phrases.length > 0;
}

export function subscribeBlockedContentSettings(listener: () => void): () => void {
  return subscribeModuleSetting(BlockedContentSettingId, listener);
}

export type BlockedContentMatcher = ((message: ChatMessage) => boolean) & { readonly empty?: boolean };

const noopBlockedContentMatcher: BlockedContentMatcher = Object.assign(() => false, { empty: true as const });

export function createBlockedContentMatcher(settings: BlockedContentSettings, emotes: EmoteMap): BlockedContentMatcher {
  if (!settings.users.length && !settings.emotes.length && !settings.phrases.length) {
    return noopBlockedContentMatcher;
  }
  const blockedUsers = new Set(settings.users.map((name) => normalizeBlockedUsername(name).toLocaleLowerCase()));
  const blockedEmotes = new Set(settings.emotes.map((name) => normalizeBlockedContent(name).toLocaleLowerCase()));
  const phrases = settings.phrases.map((phrase) => normalizeBlockedContent(phrase).toLocaleLowerCase());
  const matches = new WeakMap<ChatMessage, boolean>();

  return (message): boolean => {
    const cached = matches.get(message);
    if (cached !== undefined) return cached;
    if (
      blockedUsers.has(message.sender.username.toLocaleLowerCase()) ||
      blockedUsers.has(message.sender.slug.toLocaleLowerCase())
    ) {
      matches.set(message, true);
      return true;
    }
    if (!blockedEmotes.size && !phrases.length) return false;
    const tokens = tokenizeChatMessage(message.content, emotes);
    const blockedEmote = tokens.some(
      (token) => token.kind === 'emote' && blockedEmotes.has(normalizeBlockedContent(token.name).toLocaleLowerCase()),
    );
    const text = phrases.length
      ? normalizeBlockedContent(
          tokens.map((token) => (token.kind === 'emote' ? token.name : token.content)).join(''),
        ).toLocaleLowerCase()
      : '';
    const blocked = blockedEmote || phrases.some((phrase) => text.includes(phrase));
    matches.set(message, blocked);
    return blocked;
  };
}

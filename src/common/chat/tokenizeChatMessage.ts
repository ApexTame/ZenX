import type { ChatEmote, EmoteMap } from '~/types/emotes';
import { getNativeKickEmote } from '~/common/emotes';

type ChatToken =
  | { kind: 'text'; content: string }
  | {
      kind: 'emote';
      id: string;
      name: string;
      imageUrl?: string;
      zeroWidth: boolean;
      provider?: ChatEmote['provider'];
      setName?: string;
    }
  | { kind: 'link'; url: string; content: string }
  | { kind: 'mention'; username: string; content: string };

const emotePattern = /\[emote:(\d+):([^\]]+)]/g;

const linkPattern = /^(?:https?:\/\/|www\.)[^\s]+$/i;

const mentionPattern = /^@([\p{L}\p{N}_-]+)([.,!?;:]*)$/u;

// Preserve flag emoji sequences; remove stray invisible tags that can create blank lines.
const strayTagPattern = /(\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F})|[\u{E0000}-\u{E007F}]/gu;
const emptyEmotes: EmoteMap = new Map();
const tokenCaches = new WeakMap<EmoteMap, Map<string, ChatToken[]>>();
const maxTokenCacheEntries = 2_000;

export function tokenizeChatMessage(content: string, emotes: EmoteMap = emptyEmotes): ChatToken[] {
  let cache = tokenCaches.get(emotes);
  const cached = cache?.get(content);
  if (cached) return cached;

  const normalizedContent = content
    .replace(strayTagPattern, '$1')
    .replace(/[\u200B\u2060\uFEFF]/gu, '')
    .trim();
  const tokens: ChatToken[] = [];
  let cursor = 0;

  const pushEmote = (id: string, name: string, emote: ChatEmote | undefined): void => {
    const zeroWidth = emote?.zeroWidth === true;
    if (zeroWidth) {
      const spacing = tokens.at(-1);
      if (spacing?.kind === 'text' && !spacing.content.trim()) tokens.pop();
    }

    const overlaysPreviousEmote = zeroWidth && tokens.at(-1)?.kind === 'emote';
    tokens.push({
      kind: 'emote',
      id,
      name,
      imageUrl: emote?.imageUrl,
      zeroWidth: overlaysPreviousEmote,
      provider: emote?.provider,
      setName: emote?.setName,
    });
  };

  const tokenizeText = (text: string): void => {
    let textBuffer = '';
    const flushText = (): void => {
      if (!textBuffer) return;
      tokens.push({ kind: 'text', content: textBuffer });
      textBuffer = '';
    };

    for (const part of text.split(/(\s+)/u)) {
      if (!part) continue;

      const emote = emotes.get(part);
      if (emote) {
        flushText();
        pushEmote(emote.id, emote.name, emote);
        continue;
      }

      if (linkPattern.test(part)) {
        flushText();
        const url = part.startsWith('http') ? part : `https://${part}`;
        tokens.push({ kind: 'link', url, content: part });
        continue;
      }

      const mention = part.match(mentionPattern);
      if (mention?.[1]) {
        flushText();
        tokens.push({ kind: 'mention', username: mention[1], content: part });
        continue;
      }

      textBuffer += part;
    }

    flushText();
  };

  for (const match of normalizedContent.matchAll(emotePattern)) {
    const index = match.index;
    const id = match[1];
    const name = match[2];
    if (index === undefined || !id || !name) continue;

    if (index > cursor) {
      tokenizeText(normalizedContent.slice(cursor, index));
    }

    const emote = getNativeKickEmote(emotes, id);
    pushEmote(id, name, emote);
    cursor = index + match[0].length;
  }

  if (cursor < normalizedContent.length) {
    tokenizeText(normalizedContent.slice(cursor));
  }

  const firstToken = tokens[0];
  if (firstToken?.kind === 'text' && !firstToken.content.trim()) tokens.shift();

  const lastToken = tokens.at(-1);
  if (lastToken?.kind === 'text' && !lastToken.content.trim()) tokens.pop();

  if (!cache) {
    cache = new Map();
    tokenCaches.set(emotes, cache);
  }
  cache.set(content, tokens);
  if (cache.size > maxTokenCacheEntries) {
    cache.delete(cache.keys().next().value!);
  }
  return tokens;
}

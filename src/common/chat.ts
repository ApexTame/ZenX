import type { EmoteMap } from '~/types/emotes';
import type { ChatFeedItem } from '~/types/events';
import type { KickChatSender } from '~/types/chat';

type ChatToken =
  | { kind: 'text'; content: string }
  | { kind: 'emote'; id: string; name: string; imageUrl?: string }
  | { kind: 'link'; url: string; content: string }
  | { kind: 'mention'; username: string; content: string };

const emotePattern = /\[emote:(\d+):([^\]]+)]/g;
const linkPattern = /^(?:https?:\/\/|www\.)[^\s]+$/i;
const mentionPattern = /^@([\p{L}\p{N}_-]+)([.,!?;:]*)$/u;

export function getChannelSlug(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'popout') return parts[1] ?? null;
  return parts[0] ?? null;
}

export function createChatterMap(items: ChatFeedItem[]): Map<string, KickChatSender> {
  const chatters = new Map<string, KickChatSender>();
  items.forEach((item) => {
    if (item.kind === 'message') {
      chatters.set(item.message.sender.username.toLocaleLowerCase(), item.message.sender);
    }
  });
  return chatters;
}

export function tokenizeChatMessage(content: string, emotes: EmoteMap = new Map()): ChatToken[] {
  const normalizedContent = content.replace(/[\u200B\u2060\uFEFF]/gu, '').trim();
  const tokens: ChatToken[] = [];
  let cursor = 0;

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
        tokens.push({ kind: 'emote', id: emote.id, name: emote.name, imageUrl: emote.imageUrl });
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

    tokens.push({ kind: 'emote', id, name });
    cursor = index + match[0].length;
  }

  if (cursor < normalizedContent.length) {
    tokenizeText(normalizedContent.slice(cursor));
  }

  const firstToken = tokens[0];
  if (firstToken?.kind === 'text' && !firstToken.content.trim()) tokens.shift();

  const lastToken = tokens.at(-1);
  if (lastToken?.kind === 'text' && !lastToken.content.trim()) tokens.pop();
  return tokens;
}

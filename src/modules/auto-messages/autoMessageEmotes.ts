import type { ChatEmote } from '~/types/emotes';

export function isSubscriberEmote(emote: ChatEmote): boolean {
  return (
    emote.provider === 'kick' && !emote.locked && (emote.scope === 'other-channel' || emote.subscriberOnly === true)
  );
}

export interface AutoMessageEmote {
  id: string;
  name: string;
}

export function encodeAutoMessageEmotes(message: string, emotes: AutoMessageEmote[] = []): string {
  const byName = new Map(emotes.map((emote) => [emote.name, emote.id]));
  return message.replace(/\S+/gu, (name) => {
    const id = byName.get(name);
    return id ? `[emote:${id}:${name}]` : name;
  });
}

export function insertAutoMessageText(message: string, value: string, start: number, end: number) {
  const before = message.slice(0, start);
  const after = message.slice(end);
  const insertion = `${before && !/\s$/u.test(before) ? ' ' : ''}${value}${after && /^\s/u.test(after) ? '' : ' '}`;
  return { message: `${before}${insertion}${after}`, caret: before.length + insertion.length };
}

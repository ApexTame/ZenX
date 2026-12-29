import { parseChatEvent } from '~/common/chat/events';
import { isMessageTrigger } from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';
import type { RealtimeEvent } from '~/types/events';

export interface AutoMessageEvent {
  id: string;
  messageId?: string;
  kind: 'message' | 'subscription' | 'gift' | 'raid' | 'kicks' | 'reward';
  userId: number | null;
  username: string;
  message: string;
  count: number;
  createdAt: number | null;
}

const normalize = (value: string): string => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

export function parseAutoMessageEvent(event: RealtimeEvent): AutoMessageEvent | null {
  const message = event.message;
  if (message) {
    if (message.moderationState || message.moderationActive || message.autoModeration) return null;
    const createdAt = Date.parse(message.createdAt);
    return {
      id: message.id,
      messageId: message.id,
      kind: 'message',
      userId: message.sender.id,
      username: message.sender.username,
      message: message.content,
      count: 1,
      createdAt: Number.isFinite(createdAt) ? createdAt : null,
    };
  }
  const parsed = parseChatEvent(event.name, event.data);
  if (!parsed || !['sub', 'celebration', 'gift', 'raid', 'kicks', 'reward'].includes(parsed.kind)) return null;
  if (parsed.kind === 'sub' || parsed.kind === 'celebration')
    return {
      id: parsed.id,
      kind: 'subscription',
      userId: parsed.kind === 'celebration' ? parsed.sender.id : null,
      username: parsed.username,
      message: parsed.kind === 'celebration' ? parsed.message : '',
      count: parsed.months,
      createdAt: null,
    };
  if (parsed.kind === 'gift' || parsed.kind === 'raid')
    return {
      id: parsed.id,
      kind: parsed.kind,
      userId: null,
      username: parsed.username,
      message: '',
      count: parsed.kind === 'gift' ? parsed.count : parsed.viewers,
      createdAt: null,
    };
  if (parsed.kind === 'kicks')
    return {
      id: parsed.id,
      messageId: parsed.messageId ?? parsed.id,
      kind: 'kicks',
      userId: parsed.sender?.id ?? null,
      username: parsed.username,
      message: parsed.message,
      count: parsed.amount,
      createdAt: Date.parse(parsed.createdAt),
    };
  if (parsed.kind === 'reward')
    return {
      id: parsed.id,
      kind: 'reward',
      userId: null,
      username: parsed.username,
      message: parsed.input,
      count: 1,
      createdAt: null,
    };
  return null;
}

function nextCodePoint(text: string, index: number): number {
  return index + (text.codePointAt(index)! > 0xffff ? 2 : 1);
}

/** Wildcards use a bounded text walk; user patterns never execute as regular expressions. */
function matchesPattern(pattern: string, value: string): boolean {
  const cursor = { pattern: 0, value: 0, star: -1, retry: 0 };
  while (cursor.value < value.length) {
    if (pattern[cursor.pattern] === '*') {
      cursor.star = cursor.pattern++;
      cursor.retry = cursor.value;
    } else if (
      pattern[cursor.pattern] === '?' ||
      pattern.codePointAt(cursor.pattern) === value.codePointAt(cursor.value)
    ) {
      cursor.pattern = nextCodePoint(pattern, cursor.pattern);
      cursor.value = nextCodePoint(value, cursor.value);
    } else if (cursor.star >= 0) {
      cursor.pattern = cursor.star + 1;
      cursor.value = cursor.retry = nextCodePoint(value, cursor.retry);
    } else return false;
  }
  while (pattern[cursor.pattern] === '*') cursor.pattern += 1;
  return cursor.pattern === pattern.length;
}

export function matchesAutoMessageRule(rule: AutoMessageRule, event: AutoMessageEvent): boolean {
  if (rule.username && normalize(rule.username) !== normalize(event.username)) return false;
  if (!isMessageTrigger(rule.trigger)) return rule.trigger === event.kind;
  if (event.kind !== 'message') return false;
  const text = normalize(event.message.slice(0, 2000));
  const match = normalize(rule.match);
  if (rule.trigger === 'contains') return text.includes(match);
  if (rule.trigger === 'command') return text.split(' ', 1)[0] === match;
  if (rule.trigger === 'pattern') return matchesPattern(match, text);
  return text === match;
}

export function formatAutoMessage(
  template: string,
  context: Pick<AutoMessageEvent, 'username' | 'message' | 'count'> & { channel: string },
): string {
  const values = {
    user: context.username,
    channel: context.channel,
    message: context.message,
    count: String(context.count),
  };
  return template
    .replace(/\{(user|channel|message|count)\}/gu, (_, key: keyof typeof values) => values[key])
    .replace(/[\r\n]+/gu, ' ')
    .trim();
}

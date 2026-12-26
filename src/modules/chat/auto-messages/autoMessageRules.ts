import { asRecord } from '~/common/objects';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { encodeAutoMessageEmotes } from '~/modules/chat/auto-messages/autoMessageEmotes';
import type { AutoMessageEmote } from '~/modules/chat/auto-messages/autoMessageEmotes';

export const AutoMessagesSettingId = 'auto-messages';
export const AutoMessageRulesSettingId = 'auto-messages-rules';
export const AutoMessageLimit = 50;
export const autoMessageTimingDefaults = { intervalMinutes: 15, cooldownSeconds: 60 } as const;

export const autoMessageVariables = [
  {
    value: '{user}',
    label: 'Username',
    description: 'The person who triggered the reply.',
  },
  { value: '{channel}', label: 'Channel', description: 'The channel name.' },
  {
    value: '{message}',
    label: 'Their message',
    description: 'Their chat text or event message, if included.',
  },
  {
    value: '{count}',
    label: 'Amount',
    description: 'Sub months, gifted subs, raid viewers, or KICKs.',
  },
] as const;

export const autoMessageTriggers = [
  { value: 'interval', label: 'On a timer' },
  { value: 'contains', label: 'Message contains' },
  { value: 'exact', label: 'Exact message' },
  { value: 'command', label: 'Chat command' },
  { value: 'pattern', label: 'Text pattern' },
  { value: 'subscription', label: 'Subscription' },
  { value: 'gift', label: 'Gifted subscriptions' },
  { value: 'raid', label: 'Raids' },
  { value: 'kicks', label: 'KICKs gift' },
  { value: 'reward', label: 'Reward redeemed' },
] as const;

export type AutoMessageTrigger = (typeof autoMessageTriggers)[number]['value'];

export interface AutoMessageRule {
  id: string;
  name: string;
  channel: string;
  enabled: boolean;
  trigger: AutoMessageTrigger;
  match: string;
  username: string;
  message: string;
  emotes?: AutoMessageEmote[];
  intervalMinutes: number;
  cooldownSeconds: number;
}

export function isMessageTrigger(trigger: AutoMessageTrigger): boolean {
  return ['contains', 'exact', 'command', 'pattern'].includes(trigger);
}

export function getAutoMessageVariables(trigger: AutoMessageTrigger) {
  return autoMessageVariables.filter(({ value }) => {
    if (value === '{channel}') return true;
    if (trigger === 'interval') return false;
    if (value === '{user}') return true;
    if (value === '{message}')
      return isMessageTrigger(trigger) || ['subscription', 'kicks', 'reward'].includes(trigger);
    return ['subscription', 'gift', 'raid', 'kicks'].includes(trigger);
  });
}

export function getAutoMessageVariableError(rule: AutoMessageRule): string | null {
  const available = new Set(getAutoMessageVariables(rule.trigger).map(({ value }) => value));
  const unsupported = autoMessageVariables.filter(({ value }) => rule.message.includes(value) && !available.has(value));
  if (!unsupported.length) return null;
  const trigger = autoMessageTriggers.find(({ value }) => value === rule.trigger)?.label ?? rule.trigger;
  return `${unsupported.map(({ value }) => value).join(', ')} can't be used with ${trigger}. Change the trigger or remove these variables.`;
}

export function createAutoMessageRule(channel = ''): AutoMessageRule {
  return {
    id: crypto.randomUUID(),
    name: '',
    channel: normalizeChannelSlug(channel),
    enabled: true,
    trigger: 'interval',
    match: '',
    username: '',
    message: '',
    emotes: [],
    ...autoMessageTimingDefaults,
  };
}

function validateAutoMessageFields(rule: AutoMessageRule): string | null {
  if (!rule.id || rule.id.length > 80) return 'This saved message is invalid.';
  if (!rule.channel || normalizeChannelSlug(rule.channel) !== rule.channel) return 'Enter a Kick channel name or link.';
  if (rule.name.length > 60) return 'Keep the title under 60 characters.';
  if (!autoMessageTriggers.some(({ value }) => value === rule.trigger)) return 'Choose a trigger.';
  if (!rule.message.trim() || rule.message.length > 500) return 'Enter a message with up to 500 characters.';
  if (
    rule.emotes !== undefined &&
    (!Array.isArray(rule.emotes) ||
      rule.emotes.length > 50 ||
      rule.emotes.some(
        (emote) =>
          !emote ||
          typeof emote.id !== 'string' ||
          !/^\d{1,20}$/u.test(emote.id) ||
          typeof emote.name !== 'string' ||
          !emote.name ||
          emote.name.length > 100 ||
          /[\s[\]]/u.test(emote.name),
      ))
  )
    return 'This message has invalid emote data.';
  if (encodeAutoMessageEmotes(rule.message, rule.emotes).length > 500)
    return 'This message is too long with its emotes. Shorten it before saving.';
  if (/^\s*\//u.test(rule.message)) return 'Auto Messages sends chat text, not slash commands.';
  if (isMessageTrigger(rule.trigger) && (!rule.match.trim() || rule.match.length > 160))
    return 'Enter text to match, up to 160 characters.';
  if (rule.trigger === 'pattern' && !rule.match.replace(/[\s*?]/gu, '')) return 'Include some text in your pattern.';
  if (rule.trigger === 'command' && !/^![\w-]+$/u.test(rule.match)) return 'Use a command such as !discord.';
  if (rule.username && !/^[\w-]{1,50}$/u.test(rule.username)) return 'Enter a valid username, or leave it empty.';
  if (!Number.isFinite(rule.intervalMinutes) || rule.intervalMinutes < 1 || rule.intervalMinutes > 1440)
    return 'Set the interval between 1 and 1,440 minutes.';
  if (!Number.isFinite(rule.cooldownSeconds) || rule.cooldownSeconds < 10 || rule.cooldownSeconds > 86400)
    return 'Set the cooldown between 10 and 86,400 seconds.';
  return null;
}

export function validateAutoMessageRule(rule: AutoMessageRule): string | null {
  return validateAutoMessageFields(rule) ?? getAutoMessageVariableError(rule);
}

export function parseAutoMessageRules(value: unknown): AutoMessageRule[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.slice(0, AutoMessageLimit).flatMap((value) => {
      const rule = asRecord(value);
      if (
        !rule ||
        !['id', 'name', 'channel', 'trigger', 'match', 'username', 'message'].every(
          (key) => typeof rule[key] === 'string',
        ) ||
        typeof rule.enabled !== 'boolean' ||
        typeof rule.intervalMinutes !== 'number' ||
        typeof rule.cooldownSeconds !== 'number'
      )
        return [];
      const candidate = rule as unknown as AutoMessageRule;
      if (seen.has(candidate.id) || validateAutoMessageFields(candidate)) return [];
      seen.add(candidate.id);
      // Keep imported templates editable, but never activate unsupported variables.
      if (candidate.enabled && getAutoMessageVariableError(candidate)) candidate.enabled = false;
      return [candidate];
    });
  } catch {
    return [];
  }
}

import type { ChatFeedItem } from '~/types/events';
import type { KeywordModerationRule, KeywordRuleMatch } from '~/types/moderation';

export const moderationSliderMaximum = 300;

export type ModerationSliderAction =
  | { kind: 'none'; label: '' }
  | { kind: 'delete'; label: 'Delete' }
  | { kind: 'timeout'; label: string; minutes: number }
  | { kind: 'ban'; label: 'Ban' };

const timeoutStart = 96;
const timeoutEnd = 260;
const maximumTimeoutMinutes = 7 * 24 * 60;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getModerationSliderAction(position: number): ModerationSliderAction {
  const distance = clamp(position, 0, moderationSliderMaximum);
  if (distance < 40) return { kind: 'none', label: '' };
  if (distance < timeoutStart) return { kind: 'delete', label: 'Delete' };
  if (distance >= 275) return { kind: 'ban', label: 'Ban' };

  const progress = clamp((distance - timeoutStart) / (timeoutEnd - timeoutStart), 0, 1);
  const minutes = Math.round(Math.pow(maximumTimeoutMinutes, progress));
  return { kind: 'timeout', label: formatTimeoutMinutes(minutes), minutes };
}

function formatTimeoutMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m Timeout`;
  if (minutes < 1_440) return `${Math.round(minutes / 60)}h Timeout`;
  return `${Math.round(minutes / 1_440)}d Timeout`;
}

export type ModerationLogTab = 'deleted' | 'timeouts' | 'bans';

export interface ModerationLogEntry {
  id: string;
  username: string;
  detail: string;
  createdAt?: string;
}

export interface ModerationLogCollections {
  deleted: ModerationLogEntry[];
  timeouts: ModerationLogEntry[];
  bans: ModerationLogEntry[];
}

export function getModerationLogCollections(items: ChatFeedItem[]): ModerationLogCollections {
  const logs: ModerationLogCollections = { deleted: [], timeouts: [], bans: [] };

  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind === 'message' && item.message.moderationState === 'deleted') {
      logs.deleted.push({
        id: item.id,
        username: item.message.sender.username,
        detail: item.message.content || 'Empty message',
        createdAt: item.message.createdAt,
      });
    } else if (item.kind === 'event' && item.event.kind === 'timeout') {
      logs.timeouts.push({
        id: item.id,
        username: item.event.username,
        detail: `Timed out for ${formatLogDuration(item.event.duration)} by ${item.event.moderator || 'a moderator'}`,
      });
    } else if (item.kind === 'event' && item.event.kind === 'ban') {
      logs.bans.push({
        id: item.id,
        username: item.event.username,
        detail: `Permanently banned by ${item.event.moderator || 'a moderator'}`,
      });
    }
  }

  return logs;
}

function formatLogDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)}h`;
  return `${Math.round(seconds / 86_400)}d`;
}

export function normalizeKeywordText(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/\bhttps?:\/\//gu, '')
    .replace(/\bwww\./gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\/+$/gu, '')
    .trim();
}

export function validateKeywordRule(rule: KeywordModerationRule): string | null {
  const phrase = rule.phrase.trim();
  if (!phrase) return 'Enter a phrase or pattern.';
  if (rule.matchMode !== 'pattern' && normalizeKeywordText(phrase).length < 3) {
    return 'Use at least three characters so the rule is not overly broad.';
  }

  if (rule.matchMode === 'pattern') {
    try {
      const expression = new RegExp(phrase, 'iu');
      if (expression.test('')) return 'This pattern also matches empty messages.';
    } catch {
      return 'Enter a valid advanced pattern.';
    }
  }

  if (rule.scope === 'channel' && !getKeywordRuleChannels(rule).length) {
    return 'Enter at least one channel for this rule.';
  }
  if (rule.action === 'timeout' && (!Number.isFinite(rule.timeoutMinutes) || rule.timeoutMinutes < 1)) {
    return 'Timeout duration must be at least one minute.';
  }
  return null;
}

export function getKeywordRuleChannels(rule: KeywordModerationRule): string[] {
  return [
    ...new Set(
      rule.channelSlug
        .split(/[\s,]+/u)
        .map((channel) => channel.trim().toLocaleLowerCase())
        .filter(Boolean),
    ),
  ];
}

function ruleMatches(rule: KeywordModerationRule, content: string): boolean {
  if (rule.matchMode === 'pattern') {
    try {
      return new RegExp(rule.phrase, 'iu').test(content);
    } catch {
      return false;
    }
  }

  const message = normalizeKeywordText(content);
  const phrase = normalizeKeywordText(rule.phrase);
  return rule.matchMode === 'exact' ? message === phrase : message.includes(phrase);
}

function ruleAppliesToChannel(rule: KeywordModerationRule, channelSlug: string): boolean {
  if (rule.scope === 'shared') return rule.action === 'ban';
  return getKeywordRuleChannels(rule).includes(channelSlug);
}

export function findKeywordRuleMatch(
  rules: KeywordModerationRule[],
  content: string,
  channelSlug: string,
): KeywordRuleMatch | null {
  const normalizedChannel = channelSlug.toLocaleLowerCase();
  const rule = rules.find(
    (candidate) =>
      candidate.enabled &&
      !validateKeywordRule(candidate) &&
      ruleAppliesToChannel(candidate, normalizedChannel) &&
      ruleMatches(candidate, content),
  );

  if (!rule) return null;
  return {
    ruleId: rule.id,
    label: rule.note.trim() || rule.phrase,
    action: rule.action,
    timeoutMinutes: rule.timeoutMinutes,
    channelSlugs: rule.scope === 'channel' ? getKeywordRuleChannels(rule) : [],
    crossChannelBan: rule.action === 'ban' && rule.scope === 'shared',
  };
}

import type { ChatFeedItem } from '~/types/events';
import type { KeywordModerationRule, KeywordRuleAction, KeywordRuleMatch } from '~/types/moderation';

export const dragToModerateMaximum = 300;

export function getTrackpadDragDelta(deltaX: number, deltaY: number): number {
  if (deltaX === 0 && deltaY === 0) return 0;
  return Math.abs(deltaX) >= Math.abs(deltaY) && deltaX !== 0 ? -deltaX : deltaY;
}

export type DragToModerateAction =
  | { kind: 'none'; label: '' }
  | { kind: 'delete'; label: 'Delete' }
  | { kind: 'timeout'; label: string; minutes: number }
  | { kind: 'ban'; label: 'Ban' }
  | { kind: 'unban'; label: 'Unban' };

export const dragToModerateOptions: DragToModerateAction[] = [
  { kind: 'delete', label: 'Delete' },
  { kind: 'timeout', label: '1m', minutes: 1 },
  { kind: 'timeout', label: '5m', minutes: 5 },
  { kind: 'timeout', label: '10m', minutes: 10 },
  { kind: 'timeout', label: '1h', minutes: 60 },
  { kind: 'timeout', label: '12h', minutes: 720 },
  { kind: 'timeout', label: '24h', minutes: 1_440 },
  { kind: 'ban', label: 'Ban' },
];

const dragDeadzone = 8;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getDragToModerateOptions(banned: boolean): DragToModerateAction[] {
  if (!banned) return dragToModerateOptions;
  return dragToModerateOptions.map((option) => (option.kind === 'ban' ? { kind: 'unban', label: 'Unban' } : option));
}

export function getDragToModerateAction(position: number, banned = false): DragToModerateAction {
  const distance = clamp(position, 0, dragToModerateMaximum);
  if (distance < dragDeadzone) return { kind: 'none', label: '' };

  const options = getDragToModerateOptions(banned);
  const optionWidth = dragToModerateMaximum / options.length;
  const optionIndex = Math.min(options.length - 1, Math.floor(distance / optionWidth));
  return options[optionIndex] ?? { kind: 'none', label: '' };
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
  if (rule.scope === 'shared' && !supportsCrossChannelKeywordAction(rule.action)) {
    return 'All channels is only available for timeout and ban rules.';
  }
  if (rule.action === 'timeout' && (!Number.isFinite(rule.timeoutMinutes) || rule.timeoutMinutes < 1)) {
    return 'Timeout duration must be at least one minute.';
  }
  return null;
}

export function supportsCrossChannelKeywordAction(action: KeywordRuleAction): boolean {
  return action === 'timeout' || action === 'ban';
}

function getKeywordRuleChannels(rule: KeywordModerationRule): string[] {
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
  if (rule.scope === 'shared') return supportsCrossChannelKeywordAction(rule.action);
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
    crossChannelAction: supportsCrossChannelKeywordAction(rule.action) && rule.scope === 'shared',
  };
}

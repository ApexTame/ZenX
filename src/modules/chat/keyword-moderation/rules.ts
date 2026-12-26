import { compileFlexibleChatRegex, escapePattern, normalizeChatText } from '~/common/chat/chatPatterns';
import { isProtectedChatter } from '~/common/chat/protectedRoles';
import type { ProtectedRoleLevel } from '~/common/chat/protectedRoles';
import type { ChatMessage } from '~/types/chat';
import type { KeywordModerationRule, KeywordRuleAction, KeywordRuleMatchMode } from '~/types/moderation';

export const MaxKeywordTimeoutMinutes = 10_080; // 7 days
const MaxMessageLength = 2_000;

export interface KeywordRuleMatch {
  ruleId: string;
  label: string;
  action: KeywordRuleAction;
  timeoutMinutes: number;
  reason: string;
  sharedReason: string;
  protectRoles: ProtectedRoleLevel;
  channelSlugs: string[];
  crossChannelAction: boolean;
}

export interface KeywordTestResult {
  matched: boolean;
  excerpt: string | null;
}

export function supportsCrossChannelAction(action: KeywordRuleAction): boolean {
  return action === 'timeout' || action === 'ban';
}

export function normalizeRuleChannel(input: string): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(?:www\.)?kick\.com\//u, '')
    .replace(/^@+/u, '')
    .split(/[/?#]/u)[0];
  return /^[a-z0-9_-]{2,40}$/u.test(slug) ? slug : '';
}

export function normalizeChannelList(input: string): string[] {
  return [
    ...new Set(
      input
        .split(/[\s,]+/u)
        .map(normalizeRuleChannel)
        .filter(Boolean),
    ),
  ];
}

export function getRuleChannels(rule: KeywordModerationRule): string[] {
  return normalizeChannelList(rule.channelSlug);
}

export function getRuleProtectRoles(rule: KeywordModerationRule): ProtectedRoleLevel {
  return rule.protectRoles === 'vips' || rule.protectRoles === 'subs' ? rule.protectRoles : 'mods';
}

export function createKeywordRule(channelSlug: string): KeywordModerationRule {
  return {
    id: crypto.randomUUID(),
    phrase: '',
    matchMode: 'contains',
    action: 'delete',
    timeoutMinutes: 10,
    scope: 'channel',
    channelSlug: normalizeChannelList(channelSlug).join(', '),
    enabled: true,
    note: '',
    protectRoles: 'mods',
    reason: '',
  };
}

export function formatTimeoutLabel(minutes: number): string {
  const safe = Math.max(1, Math.floor(minutes));
  if (safe % 1440 === 0) return `${safe / 1440}d`;
  if (safe % 60 === 0) return `${safe / 60}h`;
  return `${safe}m`;
}

export function formatActionLabel(rule: Pick<KeywordModerationRule, 'action' | 'timeoutMinutes'>): string {
  if (rule.action === 'delete') return 'Delete';
  if (rule.action === 'ban') return 'Ban';
  return `${formatTimeoutLabel(rule.timeoutMinutes)} timeout`;
}

export function formatMatchModeLabel(mode: KeywordRuleMatchMode): string {
  if (mode === 'word') return 'Whole word';
  if (mode === 'exact') return 'Exact';
  if (mode === 'pattern') return 'Regex';
  return 'Contains';
}

export function buildKeywordRegex(phrase: string, mode: Exclude<KeywordRuleMatchMode, 'pattern'>): string {
  const source = phrase
    .trim()
    .split(/\s+/u)
    .map((word) => escapePattern(word))
    .join('\\s+');
  if (mode === 'exact') return `^\\s*${source}\\s*$`;
  if (mode === 'word') return `(?:^|[^\\p{L}\\p{N}_])${source}(?=$|[^\\p{L}\\p{N}_])`;
  return source;
}

export function getPhraseError(rule: Pick<KeywordModerationRule, 'phrase' | 'matchMode'>): string | null {
  const phrase = rule.phrase.trim();
  if (!phrase) return 'Enter a phrase or regex.';
  if (rule.matchMode === 'pattern') {
    try {
      compileFlexibleChatRegex(phrase);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'Enter a valid regex.';
    }
  }
  const normalized = normalizeChatText(phrase);
  if (normalized.length < 2) return 'Enter at least 2 characters.';
  if (normalized.length > MaxMessageLength) return 'Phrase can contain at most 2,000 characters.';
  return null;
}

export function validateKeywordRule(rule: KeywordModerationRule): string | null {
  const phraseError = getPhraseError(rule);
  if (phraseError) return phraseError;

  if (rule.scope === 'channel' && !getRuleChannels(rule).length) {
    return 'Add at least one channel.';
  }
  if (
    rule.action === 'timeout' &&
    (!Number.isInteger(rule.timeoutMinutes) ||
      rule.timeoutMinutes < 1 ||
      rule.timeoutMinutes > MaxKeywordTimeoutMinutes)
  ) {
    return 'Timeout must be between 1 minute and 7 days.';
  }
  if (rule.action !== 'delete' && (rule.reason?.trim().length ?? 0) > 200) {
    return 'Reason can contain at most 200 characters.';
  }
  return null;
}

function buildTextMatcher(
  rule: Pick<KeywordModerationRule, 'phrase' | 'matchMode'>,
): (content: string) => KeywordTestResult {
  if (getPhraseError(rule)) return () => ({ matched: false, excerpt: null });

  if (rule.matchMode === 'pattern') {
    const regex = compileFlexibleChatRegex(rule.phrase);
    return (content) => {
      if (content.length > MaxMessageLength) return { matched: false, excerpt: null };
      const result = regex.exec(content);
      return result ? { matched: true, excerpt: result[0] } : { matched: false, excerpt: null };
    };
  }

  const target = normalizeChatText(rule.phrase);

  if (rule.matchMode === 'exact') {
    return (content) => {
      if (content.length > MaxMessageLength) return { matched: false, excerpt: null };
      const normalized = normalizeChatText(content);
      return normalized === target ? { matched: true, excerpt: content.trim() } : { matched: false, excerpt: null };
    };
  }

  if (rule.matchMode === 'word') {
    const wordRegex = new RegExp(`(?:^|[^\\p{L}\\p{N}_])(${escapePattern(target)})(?=$|[^\\p{L}\\p{N}_])`, 'u');
    return (content) => {
      if (content.length > MaxMessageLength) return { matched: false, excerpt: null };
      const result = wordRegex.exec(normalizeChatText(content));
      return result ? { matched: true, excerpt: result[1] ?? target } : { matched: false, excerpt: null };
    };
  }

  return (content) => {
    if (content.length > MaxMessageLength) return { matched: false, excerpt: null };
    return normalizeChatText(content).includes(target)
      ? { matched: true, excerpt: target }
      : { matched: false, excerpt: null };
  };
}

export function testKeywordRule(
  rule: Pick<KeywordModerationRule, 'phrase' | 'matchMode'>,
  content: string,
): KeywordTestResult {
  if (!content.trim()) return { matched: false, excerpt: null };
  return buildTextMatcher(rule)(content);
}

function actionSeverity(rule: KeywordModerationRule): number {
  if (rule.action === 'ban') return 3_000_000;
  if (rule.action === 'timeout')
    return 1_000_000 + Math.min(MaxKeywordTimeoutMinutes, Math.max(1, rule.timeoutMinutes));
  return 1;
}

interface CompiledKeywordRule {
  matches: (content: string) => KeywordTestResult;
  shared: boolean;
  channels: Set<string>;
  protectRoles: ProtectedRoleLevel;
  match: KeywordRuleMatch;
}

/**
 * Compiles enabled keyword rules ordered by action severity (ban > longest timeout > delete)
 * so the strongest applicable rule always wins.
 */
export function createKeywordRuleEngine(rules: KeywordModerationRule[]) {
  const compiled: CompiledKeywordRule[] = rules
    .filter((rule) => rule.enabled && !validateKeywordRule(rule))
    .slice()
    .sort((first, second) => actionSeverity(second) - actionSeverity(first))
    .map((rule) => {
      const channels = getRuleChannels(rule);
      const protectRoles = getRuleProtectRoles(rule);
      const label = rule.note.trim() || rule.phrase.trim();
      return {
        matches: buildTextMatcher(rule),
        shared: rule.scope === 'shared',
        channels: new Set(channels),
        protectRoles,
        match: {
          ruleId: rule.id,
          label,
          action: rule.action,
          timeoutMinutes: rule.timeoutMinutes,
          reason: rule.reason?.trim() || label,
          sharedReason: rule.reason?.trim() ?? '',
          protectRoles,
          channelSlugs: rule.scope === 'channel' ? channels : [],
          crossChannelAction: rule.scope === 'shared' && supportsCrossChannelAction(rule.action),
        },
      };
    });

  return {
    ruleCount: compiled.length,

    matchMessage(
      message: ChatMessage,
      channelSlug: string,
    ): { match: KeywordRuleMatch | null; protectedSkip: boolean } {
      const channel = channelSlug.toLowerCase();
      let protectedSkip = false;

      for (const rule of compiled) {
        if (!rule.shared && !rule.channels.has(channel)) continue;
        if (!rule.matches(message.content).matched) continue;
        if (isProtectedChatter(message, rule.protectRoles)) {
          protectedSkip = true;
          continue;
        }
        return { match: rule.match, protectedSkip: false };
      }

      return { match: null, protectedSkip };
    },
  };
}

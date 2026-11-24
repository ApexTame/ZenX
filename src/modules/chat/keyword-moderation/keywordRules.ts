import { normalizeMessageText } from '~/common/messageText';
import type { KeywordModerationRule, KeywordRuleAction } from '~/types/moderation';

export interface KeywordRuleMatch {
  ruleId: string;
  label: string;
  action: KeywordRuleAction;
  timeoutMinutes: number;
  channelSlugs: string[];
  crossChannelAction: boolean;
}

export function supportsCrossChannelKeywordAction(action: KeywordRuleAction): boolean {
  return action === 'timeout' || action === 'ban';
}

export function getKeywordRuleChannels(rule: KeywordModerationRule): string[] {
  return [
    ...new Set(
      rule.channelSlug
        .toLocaleLowerCase()
        .split(/[\s,]+/u)
        .filter(Boolean),
    ),
  ];
}

export function createKeywordRule(channelSlug: string): KeywordModerationRule {
  return {
    id: crypto.randomUUID(),
    phrase: '',
    matchMode: 'contains',
    action: 'delete',
    timeoutMinutes: 10,
    scope: 'channel',
    channelSlug,
    enabled: true,
    note: '',
  };
}

export function generateKeywordRegex(phrase: string, exact = false): string {
  const source = phrase
    .trim()
    .split(/\s+/u)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&'))
    .join('\\s+');
  return exact ? `^\\s*${source}\\s*$` : source;
}

export function getKeywordPhraseError(rule: KeywordModerationRule): string | null {
  const phrase = rule.phrase.trim();
  if (!phrase) return 'Enter a phrase or regex.';
  if (rule.matchMode !== 'pattern') {
    return normalizeMessageText(phrase).length < 3 ? 'Use at least three characters.' : null;
  }
  try {
    const expression = new RegExp(phrase, 'iu');
    return expression.test('') ? 'This regex also matches empty messages.' : null;
  } catch {
    return 'Enter a valid regex.';
  }
}

export function validateKeywordRule(rule: KeywordModerationRule): string | null {
  const error = getKeywordPhraseError(rule);
  if (error) return error;
  if (rule.scope === 'channel' && !getKeywordRuleChannels(rule).length) return 'Enter at least one channel.';
  if (rule.scope === 'shared' && !supportsCrossChannelKeywordAction(rule.action)) {
    return 'Delete rules need selected channels.';
  }
  if (rule.action === 'timeout' && (!Number.isFinite(rule.timeoutMinutes) || rule.timeoutMinutes < 1)) {
    return 'Timeout must be at least one minute.';
  }
  return null;
}

export function createKeywordPhraseMatcher(rule: KeywordModerationRule): (content: string) => boolean {
  if (getKeywordPhraseError(rule)) return () => false;
  if (rule.matchMode === 'pattern') {
    const expression = new RegExp(rule.phrase.trim(), 'iu');
    return (content) => expression.test(content);
  }
  const phrase = normalizeMessageText(rule.phrase);
  return rule.matchMode === 'exact'
    ? (content) => normalizeMessageText(content) === phrase
    : (content) => normalizeMessageText(content).includes(phrase);
}

export function createKeywordRuleMatcher(rules: KeywordModerationRule[]) {
  const compiled = rules
    .filter((rule) => rule.enabled && !validateKeywordRule(rule))
    .map((rule) => ({
      matches: createKeywordPhraseMatcher(rule),
      shared: rule.scope === 'shared',
      channels: getKeywordRuleChannels(rule),
      match: {
        ruleId: rule.id,
        label: rule.note.trim() || rule.phrase,
        action: rule.action,
        timeoutMinutes: rule.timeoutMinutes,
        channelSlugs: rule.scope === 'channel' ? getKeywordRuleChannels(rule) : [],
        crossChannelAction: rule.scope === 'shared' && supportsCrossChannelKeywordAction(rule.action),
      } satisfies KeywordRuleMatch,
    }));
  return (content: string, channelSlug: string): KeywordRuleMatch | null => {
    const channel = channelSlug.toLocaleLowerCase();
    return (
      compiled.find((rule) => (rule.shared || rule.channels.includes(channel)) && rule.matches(content))?.match ?? null
    );
  };
}

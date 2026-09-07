import { normalizeMessageText } from '~/common/messageText';
import type { KeywordModerationRule, KeywordRuleAction, KeywordRuleMatch } from '~/types/moderation';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import { banUserAcrossChannels, timeoutUserAcrossChannels } from '~/lib/Kick/moderation';
import { getModeratedChannels } from '~/db/moderation';

export function validateKeywordRule(rule: KeywordModerationRule): string | null {
  const phrase = rule.phrase.trim();
  if (!phrase) return 'Enter a phrase or pattern.';
  if (rule.matchMode !== 'pattern' && normalizeMessageText(phrase).length < 3) {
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

  const message = normalizeMessageText(content);
  const phrase = normalizeMessageText(rule.phrase);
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

export type KeywordActionResult = 'applied' | 'blocked' | 'not-ready';

export function applyKeywordRuleAction(
  moderation: ModerationController,
  message: ChatMessage,
  match: KeywordRuleMatch,
  channelSlug: string,
): KeywordActionResult {
  if (!moderation.access.canModerate) return 'not-ready';

  if (match.action === 'delete') {
    moderation.delete(message);
    return 'applied';
  }

  if (!moderation.canModerate(message)) return 'blocked';
  if (match.action === 'timeout') moderation.timeout(message, match.timeoutMinutes);
  else moderation.ban(message);

  if (match.crossChannelAction) {
    const channels = match.channelSlugs.length ? Promise.resolve(match.channelSlugs) : getModeratedChannels();
    void channels.then((channelSlugs) => {
      if (match.action === 'timeout') {
        return timeoutUserAcrossChannels(
          channelSlugs,
          channelSlug,
          message.sender.id,
          message.sender.username,
          match.timeoutMinutes,
        );
      }
      return banUserAcrossChannels(channelSlugs, channelSlug, message.sender.id, message.sender.username);
    });
  }
  return 'applied';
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

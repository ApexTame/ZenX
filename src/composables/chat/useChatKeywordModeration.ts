import { useCallback, useEffect, useRef } from 'react';
import { applyKeywordRuleAction, findKeywordRuleMatch } from '~/modules/keyword-moderation/keywordModeration';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import type { KeywordModerationRule, KeywordRuleMatch } from '~/types/moderation';

export function useChatKeywordModeration(
  channelSlug: string,
  rules: KeywordModerationRule[],
  moderation: ModerationController,
) {
  const pending = useRef(new Map<string, { message: ChatMessage; match: KeywordRuleMatch }>());
  useEffect(() => {
    if (!moderation.access.canModerate) return;
    for (const [id, { message, match }] of pending.current) {
      applyKeywordRuleAction(moderation, message, match, channelSlug);
      pending.current.delete(id);
    }
  }, [channelSlug, moderation]);
  useEffect(() => {
    const actions = pending.current;
    return (): void => actions.clear();
  }, []);
  return useCallback(
    (message: ChatMessage): ChatMessage => {
      const match = findKeywordRuleMatch(rules, message.content, channelSlug);
      if (!match) return message;
      const prepared = { ...message, keywordMatch: { ruleId: match.ruleId, label: match.label } };
      if (applyKeywordRuleAction(moderation, prepared, match, channelSlug) === 'not-ready') {
        if (pending.current.size >= 1_000) pending.current.delete(pending.current.keys().next().value ?? '');
        pending.current.set(message.id, { message: prepared, match });
      }
      return prepared;
    },
    [channelSlug, moderation, rules],
  );
}

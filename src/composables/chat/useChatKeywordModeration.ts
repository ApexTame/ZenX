import { useCallback, useEffect, useMemo, useRef } from 'react';
import { applyKeywordRuleAction } from '~/modules/chat/keyword-moderation/keywordModeration';
import { createKeywordRuleMatcher } from '~/modules/chat/keyword-moderation/keywordRules';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import type { KeywordModerationRule } from '~/types/moderation';

export function useChatKeywordModeration(
  channelSlug: string,
  rules: KeywordModerationRule[],
  moderation: ModerationController,
) {
  const matchMessage = useMemo(() => createKeywordRuleMatcher(rules), [rules]);
  const pending = useRef(new Map<string, ChatMessage>());
  useEffect(() => {
    if (!moderation.access.canModerate) return;
    for (const [id, message] of pending.current) {
      const match = matchMessage(message.content, channelSlug);
      if (match) applyKeywordRuleAction(moderation, message, match, channelSlug);
      pending.current.delete(id);
    }
  }, [channelSlug, moderation, matchMessage]);
  useEffect(() => {
    const actions = pending.current;
    return (): void => actions.clear();
  }, [channelSlug]);
  return useCallback(
    (message: ChatMessage): ChatMessage => {
      const match = matchMessage(message.content, channelSlug);
      if (!match) return message;
      const prepared = { ...message, keywordMatch: { ruleId: match.ruleId, label: match.label } };
      if (applyKeywordRuleAction(moderation, prepared, match, channelSlug) === 'not-ready') {
        if (pending.current.size >= 1_000) pending.current.delete(pending.current.keys().next().value ?? '');
        pending.current.set(message.id, prepared);
      }
      return prepared;
    },
    [channelSlug, moderation, matchMessage],
  );
}

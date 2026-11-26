import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ModerationController } from '~/composables/useModeration';
import { createKeywordExecutor } from '~/modules/chat/keyword-moderation/executor';
import { createKeywordRuleEngine } from '~/modules/chat/keyword-moderation/rules';
import type { ChatMessage } from '~/types/chat';
import type { KeywordModerationRule } from '~/types/moderation';

const MaxPendingMessages = 500;

export function useChatKeywordModeration(
  channelSlug: string,
  rules: KeywordModerationRule[],
  moderation: ModerationController,
) {
  const engine = useMemo(() => createKeywordRuleEngine(rules), [rules]);
  const executor = useMemo(() => createKeywordExecutor(), []);
  const pending = useRef(new Map<string, ChatMessage>());

  useEffect(() => {
    if (!moderation.access.canModerate || !pending.current.size) return;
    for (const [id, message] of pending.current) {
      const { match } = engine.matchMessage(message, channelSlug);
      if (match) executor.apply(moderation, message, match, channelSlug);
      pending.current.delete(id);
    }
  }, [channelSlug, engine, executor, moderation]);

  useEffect(() => {
    const queued = pending.current;
    return (): void => {
      queued.clear();
      executor.clear();
    };
  }, [channelSlug, executor]);

  return useCallback(
    (message: ChatMessage): ChatMessage => {
      if (!engine.ruleCount) return message;

      const { match } = engine.matchMessage(message, channelSlug);
      if (!match) return message;

      const prepared: ChatMessage = { ...message, keywordMatch: { ruleId: match.ruleId, label: match.label } };
      if (executor.apply(moderation, prepared, match, channelSlug) === 'not-ready') {
        if (pending.current.size >= MaxPendingMessages) {
          pending.current.delete(pending.current.keys().next().value ?? '');
        }
        pending.current.set(message.id, prepared);
      }
      return prepared;
    },
    [channelSlug, engine, executor, moderation],
  );
}

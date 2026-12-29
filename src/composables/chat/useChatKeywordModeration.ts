import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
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
  timeline: ChatTimeline,
) {
  const engine = useMemo(() => createKeywordRuleEngine(rules), [rules]);
  const executor = useMemo(() => createKeywordExecutor(), []);
  const pending = useRef(new Map<string, ChatMessage>());

  useLayoutEffect(() => {
    const queued = pending.current;
    if (!engine.ruleCount) return;
    const cancelMessage = (id: string): void => {
      queued.delete(id);
      executor.cancelMessage(id);
    };
    // Events arrive before the delayed feed flush, including while access is still loading.
    const unsubscribe = timeline.subscribeModeration((action) => {
      if (action.kind === 'deleted') cancelMessage(action.messageId);
      else if (action.kind === 'clear' && !action.prevented) {
        queued.clear();
        executor.cancelPending();
      }
    });
    const stopLocal = timeline.subscribeMessageModeration((message, state) => {
      if (state === 'deleted') cancelMessage(message.id);
    });
    return () => {
      unsubscribe();
      stopLocal();
      queued.clear();
      executor.clear();
    };
  }, [channelSlug, engine, executor, moderation.access.signal, timeline]);

  useEffect(() => {
    const queued = pending.current;
    if (!queued.size) return;
    if (engine.ruleCount && moderation.access.status === 'loading') return;
    if (!engine.ruleCount || !moderation.access.canModerate) {
      queued.clear();
      return;
    }
    for (const message of queued.values()) {
      const { match } = engine.matchMessage(message, channelSlug);
      if (match) executor.apply(moderation, message, match, channelSlug);
    }
    queued.clear();
  }, [channelSlug, engine, executor, moderation]);

  return useCallback(
    (message: ChatMessage): ChatMessage => {
      if (!engine.ruleCount) return message;

      const { match } = engine.matchMessage(message, channelSlug);
      if (!match) return message;

      const prepared: ChatMessage = { ...message, keywordMatch: { label: match.label } };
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

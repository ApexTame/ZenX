import { useCallback, useEffect, useRef, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { setMessageModeration, setUserModeration } from '~/common/chat/chatFeed';
import { createNukeHistory } from './nukeHistory';
import type { NukeHistory } from './nukeHistory';
import { isNukeProtectedMessage, selectNukeMessages } from './nukeMatching';
import type { NukeArguments } from './nukeMatching';
import { createNukeRunner } from './nukeRunner';
import type { NukeSnapshot } from './nukeRunner';
import { getNukePatternSuggestions } from './nukePatterns';
import type { ChatMessage } from '~/types/chat';

export interface NukeDraft {
  id: number;
  args: NukeArguments;
  messages: ChatMessage[];
  historyCount: number;
}

export function useNuke(enabled: boolean) {
  const { timeline, moderation, state } = useChatContext();
  const [draft, setDraft] = useState<NukeDraft | null>(null);
  const [snapshot, setSnapshot] = useState<NukeSnapshot | null>(null);
  const [suggestions, setSuggestions] = useState<ReturnType<typeof getNukePatternSuggestions> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previousEnabled, setPreviousEnabled] = useState(enabled);
  if (enabled !== previousEnabled) {
    setPreviousEnabled(enabled);
    setDraft(null);
    setSnapshot(null);
    setSuggestions(null);
    setError(null);
  }
  const history = useRef<NukeHistory | null>(null);
  const runner = useRef<ReturnType<typeof createNukeRunner> | null>(null);
  const access = useRef(moderation);
  const excludedUsers = useRef(new Set<number>());
  const activeRun = useRef(false);
  const nextDraft = useRef(0);

  useEffect(() => {
    access.current = moderation;
  }, [moderation]);
  useEffect(() => {
    if (!enabled || state.replaySource || !state.chatroomId) return;
    const collected = createNukeHistory(timeline);
    history.current = collected;
    const controller = createNukeRunner({
      channelSlug: state.channelSlug,
      chatroomId: state.chatroomId,
      canModerate: (message) => {
        const latest = collected.getMessage(message.id) ?? message;
        return (
          !latest.moderationState &&
          !isNukeProtectedMessage(latest) &&
          access.current.canModerate(latest) &&
          !excludedUsers.current.has(latest.sender.id)
        );
      },
      onModerated: (message, next) => {
        timeline.update((items) =>
          next === 'deleted'
            ? setMessageModeration(items, message.id, next)
            : setUserModeration(items, message.sender, next),
        );
        const base = { id: `nuke-${message.id}`, receivedAt: Date.now() };
        if (next === 'deleted') timeline.recordModeration({ ...base, kind: 'deleted', messageId: message.id, message });
        else if (next === 'banned')
          timeline.recordModeration({
            ...base,
            kind: 'ban',
            username: message.sender.username,
            moderator: '',
            message,
          });
        else
          timeline.recordModeration({
            ...base,
            kind: 'timeout',
            username: message.sender.username,
            moderator: '',
            duration: 0,
            message,
          });
      },
      onUpdate: (next) => {
        activeRun.current = next.phase === 'running' || next.phase === 'watching';
        setSnapshot(next);
      },
    });
    runner.current = controller;
    return () => {
      controller.dispose();
      activeRun.current = false;
      collected.dispose();
      history.current = null;
      runner.current = null;
    };
  }, [enabled, timeline, state.channelSlug, state.chatroomId, state.replaySource]);

  const preview = useCallback((args: NukeArguments): void => {
    if (!history.current || !access.current.access.canModerate) {
      setError('Nuke is available to moderators in live channel chat.');
      return;
    }
    const messages = history.current.getMessages();
    const matches = selectNukeMessages(messages, args, Date.now(), access.current.canModerate);
    setDraft({ id: ++nextDraft.current, args, messages: matches, historyCount: messages.length });
    setSuggestions(null);
    setError(null);
  }, []);

  const confirm = useCallback(
    (selectedIds: Set<string>): void => {
      if (!draft || !runner.current) return;
      if (activeRun.current) {
        setError('A nuke is already active. Stop it before starting another.');
        return;
      }
      const chosen = draft.messages.flatMap((message) => {
        const latest = history.current?.getMessage(message.id);
        return selectedIds.has(message.id) && latest ? [latest] : [];
      });
      const selectedUsers = new Set(chosen.map((message) => message.sender.id));
      excludedUsers.current = new Set(
        draft.args.action === 'delete'
          ? []
          : draft.messages
              .filter((message) => !selectedUsers.has(message.sender.id))
              .map((message) => message.sender.id),
      );
      try {
        runner.current.run(draft.args, chosen, timeline.subscribeMessages);
        setDraft(null);
        setError(null);
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Could not start this nuke.');
      }
    },
    [draft, timeline],
  );

  const findPatterns = useCallback((): void => {
    setSuggestions(
      getNukePatternSuggestions((history.current?.getMessages() ?? []).filter(access.current.canModerate)),
    );
    setDraft(null);
    setError(null);
  }, []);

  const close = useCallback((): void => {
    setDraft(null);
    setSuggestions(null);
    setError(null);
    setSnapshot((current) => (current?.phase === 'running' || current?.phase === 'watching' ? current : null));
  }, []);
  const cancel = useCallback((): void => runner.current?.cancel(), []);
  return { draft, snapshot, suggestions, error, preview, confirm, findPatterns, close, cancel };
}

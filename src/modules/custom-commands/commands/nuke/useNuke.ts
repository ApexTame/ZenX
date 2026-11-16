import { useCallback, useEffect, useRef } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { appendChatEvent, setMessageModeration, setUserModeration } from '~/common/chat/chatFeed';
import { createNukeHistory } from './nukeHistory';
import type { NukeHistory } from './nukeHistory';
import { isNukeProtectedMessage } from './nukeMatching';
import type { NukeArguments } from './nukeMatching';
import { createNukeRunner } from './nukeRunner';
import { formatNukeResult } from './nukeResult';
import { getNukePatternSuggestions } from './nukePatterns';

export function useNuke(enabled: boolean) {
  const { timeline, moderation, state } = useChatContext();
  const history = useRef<NukeHistory | null>(null);
  const runner = useRef<ReturnType<typeof createNukeRunner> | null>(null);
  const access = useRef(moderation);
  const activeRun = useRef(false);
  const currentArgs = useRef<NukeArguments | null>(null);

  useEffect(() => {
    access.current = moderation;
  }, [moderation]);
  useEffect(() => {
    if (!enabled || state.replaySource || !state.chatroomId) return;
    const collected = createNukeHistory(timeline);
    history.current = collected;
    let announced = false;
    let finished = false;
    const notice = (text: string): void => {
      timeline.update((items) => appendChatEvent(items, { kind: 'system', id: `nuke-${crypto.randomUUID()}`, text }));
    };
    const controller = createNukeRunner({
      channelSlug: state.channelSlug,
      chatroomId: state.chatroomId,
      canModerate: (message) => {
        const latest = collected.getMessage(message.id) ?? message;
        return !latest.moderationState && !isNukeProtectedMessage(latest) && access.current.canModerate(latest);
      },
      canUndo: (message, restriction) => {
        const latest = collected.getMessage(message.id) ?? message;
        return (
          access.current.canModerate(latest) &&
          !isNukeProtectedMessage(latest) &&
          latest.moderationActive !== false &&
          (!(latest.moderationState === 'banned' || latest.moderationState === 'timedout') ||
            latest.moderationState === restriction.state)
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
        else if (next === 'timedout')
          timeline.recordModeration({
            ...base,
            kind: 'timeout',
            username: message.sender.username,
            moderator: '',
            duration: (currentArgs.current?.timeoutMinutes ?? 0) * 60,
            message,
          });
        else timeline.recordModeration({ ...base, kind: 'unban', username: message.sender.username, moderator: '' });
      },
      onUpdate: (next) => {
        activeRun.current = next.phase === 'running' || next.phase === 'watching';
        if (activeRun.current && finished) {
          announced = false;
          finished = false;
        }
        if (activeRun.current && !announced) {
          announced = true;
          notice(
            next.operation === 'undo'
              ? 'Undoing the last nuke. Use /nuke cancel to stop.'
              : `Nuke started: ${next.total} targets.${next.watchUntil ? ' Watching new messages too.' : ''} Use /nuke cancel to stop.`,
          );
        }
        if (
          !activeRun.current &&
          next.phase !== 'idle' &&
          !finished &&
          (currentArgs.current || next.operation === 'undo')
        ) {
          finished = true;
          notice(formatNukeResult(currentArgs.current, next));
        }
      },
    });
    const stopUndoOwnership = timeline.subscribeModeration((action) => {
      if (action.kind === 'unban' || action.kind === 'untimeout') controller.forgetUndo(action.username);
    });
    runner.current = controller;
    return () => {
      stopUndoOwnership();
      controller.dispose();
      collected.dispose();
      history.current = null;
      runner.current = null;
      activeRun.current = false;
    };
  }, [enabled, timeline, state.channelSlug, state.chatroomId, state.replaySource]);

  const run = useCallback(
    (args: NukeArguments): string | void => {
      if (!history.current || !runner.current || !access.current.access.canModerate)
        return 'Nuke is available to moderators in live channel chat.';
      if (activeRun.current) return 'A nuke is already running. Use /nuke cancel to stop it.';
      currentArgs.current = args;
      try {
        runner.current.run(args, history.current.getMessages(), timeline.subscribeMessages);
      } catch (error) {
        return error instanceof Error ? error.message : 'Could not start this nuke.';
      }
    },
    [timeline],
  );
  const cancel = useCallback((): void => runner.current?.cancel(), []);
  const undo = useCallback((): string | void => {
    if (!runner.current || !access.current.access.canModerate) return 'Moderator access is required.';
    try {
      runner.current.undo();
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not undo this nuke.';
    }
  }, []);
  const findPatterns = useCallback(
    () => getNukePatternSuggestions((history.current?.getMessages() ?? []).filter(access.current.canModerate)),
    [],
  );
  return { run, cancel, undo, findPatterns };
}

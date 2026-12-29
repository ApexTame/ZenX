import { useCallback, useEffect, useMemo, useState } from 'react';
import { banUser, deleteMessage, getModerationAccess, pinMessage, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import type { ModerationAccess } from '~/lib/Kick/moderation';
import { subscribeKickAuthorization } from '~/lib/Kick/request';
import { log } from '~/lib/logger';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import { getDefaultTimeoutMinutes } from '~/modules/chat/default-timeout/defaultTimeoutModule';

export interface ModerationController {
  access: ModerationAccess & {
    status: 'loading' | 'allowed' | 'denied' | 'error';
    signal: AbortSignal | null;
  };
  failure: { messageId: string; detail: string } | null;
  canModerate: (message: ChatMessage) => boolean;
  isBusy: (messageId: string) => boolean;
  ban: (message: ChatMessage, reason?: string, canDispatch?: () => boolean) => Promise<boolean>;
  delete: (message: ChatMessage, canDispatch?: () => boolean) => Promise<boolean>;
  pin: (message: ChatMessage) => Promise<boolean>;
  timeout: (message: ChatMessage, minutes?: number, reason?: string, canDispatch?: () => boolean) => Promise<boolean>;
  unban: (message: ChatMessage) => Promise<boolean>;
}

interface ModerationState {
  access: ModerationController['access'];
  failure: ModerationController['failure'];
  channelSlug: string | null;
  busyMessageIds: Set<string>;
}

const initialState: ModerationState = {
  access: { status: 'loading', signal: null, canModerate: false, broadcaster: false, userId: null },
  failure: null,
  channelSlug: null,
  busyMessageIds: new Set(),
};

export function useModeration(
  channelSlug: string,
  chatroomId: number | null,
  broadcasterId: number | null,
  onModerated: (message: ChatMessage, state: ChatModerationState | null) => void,
): ModerationController {
  const [session, setSession] = useState<ModerationState>(initialState);
  const state = session.channelSlug === channelSlug ? session : initialState;
  const { access, failure } = state;

  useEffect(() => {
    if (!channelSlug) return;

    let controller: AbortController;
    const load = (): void => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const loading = { ...initialState.access, signal };
      setSession({ ...initialState, channelSlug, access: loading });
      getModerationAccess(channelSlug, signal)
        .then((result) => {
          if (signal.aborted) return;
          setSession({
            ...initialState,
            channelSlug,
            access: { ...result, signal, status: result.canModerate ? 'allowed' : 'denied' },
          });
        })
        .catch((error: unknown) => {
          if (signal.aborted) return;
          log.warn('Could not check Kick moderation access.', error);
          setSession({ ...initialState, channelSlug, access: { ...loading, status: 'error' } });
        });
    };
    const unsubscribe = subscribeKickAuthorization(load);
    load();
    return () => {
      unsubscribe();
      controller.abort();
    };
  }, [channelSlug]);

  const run = useCallback(
    async (
      messageId: string,
      name: string,
      action: (signal: AbortSignal) => Promise<void>,
      onSuccess?: () => Promise<void>,
    ): Promise<boolean> => {
      const { signal } = access;
      if (!access.canModerate || !signal || signal.aborted) return false;
      setSession((current) => ({
        ...current,
        failure: current.failure?.messageId === messageId ? null : current.failure,
        busyMessageIds: new Set(current.busyMessageIds).add(messageId),
      }));

      let outcome: 'confirmed' | 'cancelled' | 'failed' = 'confirmed';
      try {
        await action(signal);
      } catch (error) {
        if (signal.aborted) return false;
        if (error instanceof DOMException && error.name === 'AbortError') outcome = 'cancelled';
        else {
          outcome = 'failed';
          log.warn(`Kick did not confirm the ${name} action.`, error);
        }
      }
      if (signal.aborted) return false;
      setSession((current) => {
        if (current.access.signal !== signal) return current;
        const busyMessageIds = new Set(current.busyMessageIds);
        busyMessageIds.delete(messageId);
        return {
          ...current,
          busyMessageIds,
          failure:
            outcome === 'failed' ? { messageId, detail: `Kick did not confirm the ${name} action.` } : current.failure,
        };
      });
      if (outcome !== 'confirmed') return false;

      try {
        onSuccess?.().catch((error: unknown) => log.warn('Could not save the local moderation state.', error));
      } catch (error) {
        log.warn('Could not update the local chat after moderation.', error);
      }
      return true;
    },
    [access],
  );

  const canModerate = useCallback(
    (message: ChatMessage): boolean =>
      access.canModerate &&
      message.sender.id > 0 &&
      message.sender.id !== access.userId &&
      message.sender.id !== broadcasterId,
    [access, broadcasterId],
  );

  const remove = useCallback(
    (message: ChatMessage, canDispatch?: () => boolean): Promise<boolean> => {
      if (!chatroomId) return Promise.resolve(false);
      return run(
        message.id,
        'delete',
        (signal) => deleteMessage(chatroomId, message.id, signal, canDispatch),
        () => {
          onModerated(message, 'deleted');
          return hideModeratedMessage(channelSlug, message.id);
        },
      );
    },
    [channelSlug, chatroomId, onModerated, run],
  );

  const timeout = useCallback(
    (
      message: ChatMessage,
      minutes = getDefaultTimeoutMinutes(),
      reason = '',
      canDispatch?: () => boolean,
    ): Promise<boolean> => {
      return run(
        message.id,
        'timeout',
        (signal) =>
          timeoutUser(channelSlug, message.sender.id, message.sender.username, minutes, signal, reason, canDispatch),
        () => {
          onModerated(message, 'timedout');
          return hideModeratedUser(channelSlug, message.sender.username);
        },
      );
    },
    [channelSlug, onModerated, run],
  );

  const pin = useCallback(
    (message: ChatMessage): Promise<boolean> => {
      return run(message.id, 'pin', (signal) => pinMessage(channelSlug, message.id, undefined, signal));
    },
    [channelSlug, run],
  );

  const ban = useCallback(
    (message: ChatMessage, reason = '', canDispatch?: () => boolean): Promise<boolean> => {
      return run(
        message.id,
        'ban',
        (signal) => banUser(channelSlug, message.sender.id, message.sender.username, signal, reason, canDispatch),
        () => {
          onModerated(message, 'banned');
          return hideModeratedUser(channelSlug, message.sender.username);
        },
      );
    },
    [channelSlug, onModerated, run],
  );

  const unban = useCallback(
    (message: ChatMessage): Promise<boolean> => {
      return run(
        message.id,
        'unban',
        (signal) => unbanUser(channelSlug, message.sender.id, message.sender.username, signal),
        () => {
          onModerated(message, null);
          return clearModeratedUser(channelSlug, message.sender.username);
        },
      );
    },
    [channelSlug, onModerated, run],
  );

  const isBusy = useCallback(
    (messageId: string): boolean => state.busyMessageIds.has(messageId),
    [state.busyMessageIds],
  );

  return useMemo(
    () => ({
      access,
      failure,
      canModerate,
      isBusy,
      ban,
      delete: remove,
      pin,
      timeout,
      unban,
    }),
    [access, ban, canModerate, failure, isBusy, pin, remove, timeout, unban],
  );
}

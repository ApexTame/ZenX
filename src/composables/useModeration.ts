import { useCallback, useEffect, useMemo, useState } from 'react';
import { banUser, deleteMessage, getModerationAccess, pinMessage, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { clearModeratedUser, hideModeratedMessage, hideModeratedUser } from '~/db/moderation';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import { getDefaultTimeoutMinutes } from '~/modules/chat/default-timeout/defaultTimeoutModule';

export interface ModerationController {
  access: {
    canModerate: boolean;
    broadcaster: boolean;
    userId: number | null;
  };
  canModerate: (message: ChatMessage) => boolean;
  isBusy: (messageId: string) => boolean;
  ban: (message: ChatMessage, reason?: string) => void;
  delete: (message: ChatMessage) => void;
  pin: (message: ChatMessage) => void;
  timeout: (message: ChatMessage, minutes?: number, reason?: string) => void;
  unban: (message: ChatMessage) => void;
}

interface ModerationState {
  allowed: boolean;
  broadcaster: boolean;
  channelSlug: string | null;
  currentUserId: number | null;
  busyMessageIds: Set<string>;
}

const initialState: ModerationState = {
  allowed: false,
  broadcaster: false,
  channelSlug: null,
  currentUserId: null,
  busyMessageIds: new Set(),
};

export function useModeration(
  channelSlug: string,
  chatroomId: number | null,
  broadcasterId: number | null,
  onModerated: (message: ChatMessage, state: ChatModerationState | null) => void,
): ModerationController {
  const [state, setState] = useState<ModerationState>(initialState);

  useEffect(() => {
    if (!channelSlug) return;

    const controller = new AbortController();

    getModerationAccess(channelSlug, controller.signal)
      .then((access) => {
        if (controller.signal.aborted) return;
        setState((current) => ({
          ...current,
          allowed: access.canModerate,
          broadcaster: access.broadcaster,
          channelSlug,
          currentUserId: access.userId,
        }));
      })
      .catch(() => undefined);

    return (): void => controller.abort();
  }, [channelSlug]);

  const run = useCallback((messageId: string, action: () => Promise<void>, onSuccess?: () => void): void => {
    setState((current) => ({
      ...current,
      busyMessageIds: new Set(current.busyMessageIds).add(messageId),
    }));

    action()
      .then(onSuccess)
      .catch(() => undefined)
      .finally(() => {
        setState((current) => {
          const busyMessageIds = new Set(current.busyMessageIds);
          busyMessageIds.delete(messageId);
          return { ...current, busyMessageIds };
        });
      });
  }, []);

  const canModerate = useCallback(
    (message: ChatMessage): boolean =>
      state.allowed &&
      state.channelSlug === channelSlug &&
      message.sender.id > 0 &&
      message.sender.id !== state.currentUserId &&
      message.sender.id !== broadcasterId,
    [broadcasterId, channelSlug, state.allowed, state.channelSlug, state.currentUserId],
  );

  const remove = useCallback(
    (message: ChatMessage): void => {
      if (!chatroomId) return;
      run(
        message.id,
        () => deleteMessage(chatroomId, message.id),
        () => {
          onModerated(message, 'deleted');
          hideModeratedMessage(channelSlug, message.id);
        },
      );
    },
    [channelSlug, chatroomId, onModerated, run],
  );

  const timeout = useCallback(
    (message: ChatMessage, minutes = getDefaultTimeoutMinutes(), reason = ''): void => {
      run(
        message.id,
        () => timeoutUser(channelSlug, message.sender.id, message.sender.username, minutes, undefined, reason),
        () => {
          onModerated(message, 'timedout');
          hideModeratedUser(channelSlug, message.sender.username);
        },
      );
    },
    [channelSlug, onModerated, run],
  );

  const pin = useCallback(
    (message: ChatMessage): void => {
      run(message.id, () => pinMessage(channelSlug, message.id));
    },
    [channelSlug, run],
  );

  const ban = useCallback(
    (message: ChatMessage, reason = ''): void => {
      run(
        message.id,
        () => banUser(channelSlug, message.sender.id, message.sender.username, undefined, reason),
        () => {
          onModerated(message, 'banned');
          hideModeratedUser(channelSlug, message.sender.username);
        },
      );
    },
    [channelSlug, onModerated, run],
  );

  const unban = useCallback(
    (message: ChatMessage): void => {
      run(
        message.id,
        () => unbanUser(channelSlug, message.sender.id, message.sender.username),
        () => {
          onModerated(message, null);
          clearModeratedUser(channelSlug, message.sender.username);
        },
      );
    },
    [channelSlug, onModerated, run],
  );

  const isBusy = useCallback(
    (messageId: string): boolean => state.busyMessageIds.has(messageId),
    [state.busyMessageIds],
  );

  const access = useMemo(
    () => ({ canModerate: state.allowed, broadcaster: state.broadcaster, userId: state.currentUserId }),
    [state.allowed, state.broadcaster, state.currentUserId],
  );

  return useMemo(
    () => ({
      access,
      canModerate,
      isBusy,
      ban,
      delete: remove,
      pin,
      timeout,
      unban,
    }),
    [access, ban, canModerate, isBusy, pin, remove, timeout, unban],
  );
}

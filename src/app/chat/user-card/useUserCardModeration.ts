import { useEffect, useMemo, useRef, useState } from 'react';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { banUser, banUserInAllModeratedChannels, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { clearModeratedUser, getModeratedChannels, hideModeratedUser } from '~/db/moderation';
import type { KickChatSender } from '~/types/chat';

type ModerationAction = 'ban' | 'cross-ban' | 'unban' | number;

interface ModerationState {
  key: { channelSlug: string; userId: number; signal: AbortSignal | null };
  initial: { banned: boolean };
  override: boolean | null;
  busyAction: ModerationAction | null;
  error: string;
}

export function useUserCardModeration(channelSlug: string, sender: KickChatSender, initiallyBanned: boolean) {
  const { access, restriction } = useUserCardContext();
  const { signal, userId: operatorId } = access;
  const key = useMemo(() => ({ channelSlug, userId: sender.id, signal }), [channelSlug, sender.id, signal]);
  const lifetime = useRef<{ key: ModerationState['key']; controller: AbortController; busy: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const session = { key, controller, busy: false };
    lifetime.current = session;
    return (): void => {
      controller.abort();
      if (lifetime.current === session) lifetime.current = null;
    };
  }, [key]);
  const [state, setState] = useState<ModerationState | null>(null);
  // Each explicit decision supersedes local overrides, even if the profile still reports the same value.
  const initial = useMemo(() => restriction ?? { banned: initiallyBanned }, [restriction, initiallyBanned]);
  const current: ModerationState =
    state?.key === key ? state : { key, initial, override: null, busyAction: null, error: '' };
  const banned = current.initial === initial ? (current.override ?? initial.banned) : initial.banned;

  const update = (controller: AbortController, changes: Partial<ModerationState>): void => {
    if (controller.signal.aborted || signal?.aborted) return;
    setState((previous) => (previous?.key === key ? { ...previous, ...changes } : previous));
  };

  const moderate = async (action: ModerationAction): Promise<void> => {
    const session = lifetime.current;
    if (!access.canModerate || !operatorId || !signal || signal.aborted) return;
    if (!session || session.key !== key || session.controller.signal.aborted || session.busy) return;
    session.busy = true;
    const controller = session.controller;
    setState({ ...current, initial, override: banned, busyAction: action, error: '' });
    try {
      if (action === 'cross-ban') {
        const channels = await getModeratedChannels().catch(() => null);
        if (controller.signal.aborted || signal.aborted) return;
        if (!channels) {
          update(controller, { error: 'Could not load moderated channels. No bans were attempted.' });
          return;
        }
        const results = await banUserInAllModeratedChannels(channels, channelSlug, sender.id, sender.username, {
          signal,
          operatorId,
        });
        if (signal.aborted) return;
        const failures = results.filter((result) => !result.success).length;
        if (failures > 0)
          update(controller, { error: `Could not ban ${sender.username} in ${failures} moderated channels.` });
        if (results.some((result) => result.channelSlug === channelSlug && result.success)) {
          await hideModeratedUser(channelSlug, sender.username);
          update(controller, { override: true });
        }
      } else if (action === 'unban') {
        await unbanUser(channelSlug, sender.id, sender.username, signal);
        if (signal.aborted) return;
        await clearModeratedUser(channelSlug, sender.username);
        update(controller, { override: false });
      } else {
        if (action === 'ban') await banUser(channelSlug, sender.id, sender.username, signal);
        else await timeoutUser(channelSlug, sender.id, sender.username, action, signal);
        if (signal.aborted) return;
        await hideModeratedUser(channelSlug, sender.username);
        update(controller, { override: true });
      }
    } catch {
      update(controller, {
        error: `Could not ${typeof action === 'number' ? 'timeout' : action.replace('-', ' ')} ${sender.username}.`,
      });
    } finally {
      session.busy = false;
      update(controller, { busyAction: null });
    }
  };

  return { banned, busy: current.busyAction !== null, busyAction: current.busyAction, error: current.error, moderate };
}

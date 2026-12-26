import { useEffect, useRef, useState } from 'react';
import { banUser, banUserInAllModeratedChannels, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { clearModeratedUser, getModeratedChannels, hideModeratedUser } from '~/db/moderation';
import type { KickChatSender } from '~/types/chat';

type ModerationAction = 'ban' | 'cross-ban' | 'unban' | number;

interface ModerationState {
  key: string;
  initial: boolean | null;
  override: boolean | null;
  busyAction: ModerationAction | null;
  error: string;
}

export function useUserCardModeration(channelSlug: string, sender: KickChatSender, initiallyBanned: boolean) {
  const key = `${channelSlug}:${sender.id}`;
  const lifetime = useRef<{ key: string; controller: AbortController; busy: boolean } | null>(null);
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
  const current: ModerationState =
    state?.key === key ? state : { key, initial: initiallyBanned, override: null, busyAction: null, error: '' };
  // A timeline update supersedes this action, even if the restriction later reverses.
  if (current.initial !== null && current.initial !== initiallyBanned) {
    setState({ ...current, initial: null, override: null });
  }
  const banned = current.initial === initiallyBanned ? (current.override ?? initiallyBanned) : initiallyBanned;

  const update = (controller: AbortController, changes: Partial<ModerationState>): void => {
    if (controller.signal.aborted) return;
    setState((previous) => (previous?.key === key ? { ...previous, ...changes } : previous));
  };

  const moderate = async (action: ModerationAction): Promise<void> => {
    const session = lifetime.current;
    if (!session || session.key !== key || session.controller.signal.aborted || session.busy) return;
    session.busy = true;
    const controller = session.controller;
    setState({ ...current, initial: initiallyBanned, override: banned, busyAction: action, error: '' });
    try {
      if (action === 'ban') {
        await banUser(channelSlug, sender.id, sender.username);
        await hideModeratedUser(channelSlug, sender.username);
        update(controller, { override: true });
      } else if (action === 'cross-ban') {
        const channels = await getModeratedChannels().catch(() => null);
        if (controller.signal.aborted) return;
        if (!channels) {
          update(controller, { error: 'Could not load moderated channels. No bans were attempted.' });
          return;
        }
        const results = await banUserInAllModeratedChannels(channels, channelSlug, sender.id, sender.username);
        const failures = results.filter((result) => !result.success).length;
        if (failures > 0)
          update(controller, { error: `Could not ban ${sender.username} in ${failures} moderated channels.` });
        if (results.some((result) => result.channelSlug === channelSlug && result.success)) {
          await hideModeratedUser(channelSlug, sender.username);
          update(controller, { override: true });
        }
      } else if (action === 'unban') {
        await unbanUser(channelSlug, sender.id, sender.username);
        await clearModeratedUser(channelSlug, sender.username);
        update(controller, { override: false });
      } else {
        await timeoutUser(channelSlug, sender.id, sender.username, action);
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

import { useEffect, useRef, useState } from 'react';
import { banUser, banUserInAllModeratedChannels, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { clearModeratedUser, getModeratedChannels, hideModeratedUser } from '~/db/moderation';
import type { KickChatSender } from '~/types/chat';

type ModerationAction = 'ban' | 'cross-ban' | 'unban' | number;

export function useUserCardModeration(channelSlug: string, sender: KickChatSender, initiallyBanned: boolean) {
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return (): void => controller.abort();
  }, [channelSlug, sender.id]);
  const [banOverride, setBanOverride] = useState<boolean | null>(null);
  const [previouslyBanned, setPreviouslyBanned] = useState(initiallyBanned);
  const [busyAction, setBusyAction] = useState<ModerationAction | null>(null);
  const [error, setError] = useState('');
  const banned = banOverride ?? initiallyBanned;
  const busy = busyAction !== null;

  if (previouslyBanned !== initiallyBanned) {
    setPreviouslyBanned(initiallyBanned);
    setBanOverride(null);
  }

  const moderate = async (action: ModerationAction): Promise<void> => {
    const controller = lifetime.current;
    if (!controller || controller.signal.aborted || busy) return;
    setBusyAction(action);
    setError('');
    try {
      if (action === 'ban') {
        await banUser(channelSlug, sender.id, sender.username);
        await hideModeratedUser(channelSlug, sender.username);
        if (!controller.signal.aborted) setBanOverride(true);
      } else if (action === 'cross-ban') {
        const channels = await getModeratedChannels();
        const results = await banUserInAllModeratedChannels(channels, channelSlug, sender.id, sender.username);
        const failures = results.filter((result) => !result.success).length;
        if (!controller.signal.aborted && failures > 0)
          setError(`Could not ban ${sender.username} in ${failures} moderated channels.`);
        if (results.some((result) => result.channelSlug === channelSlug && result.success)) {
          await hideModeratedUser(channelSlug, sender.username);
          if (!controller.signal.aborted) setBanOverride(true);
        }
      } else if (action === 'unban') {
        await unbanUser(channelSlug, sender.id, sender.username);
        await clearModeratedUser(channelSlug, sender.username);
        if (!controller.signal.aborted) setBanOverride(false);
      } else {
        await timeoutUser(channelSlug, sender.id, sender.username, action);
        await hideModeratedUser(channelSlug, sender.username);
        if (!controller.signal.aborted) setBanOverride(true);
      }
    } catch {
      if (!controller.signal.aborted)
        setError(`Could not ${typeof action === 'number' ? 'timeout' : action.replace('-', ' ')} ${sender.username}.`);
    } finally {
      if (!controller.signal.aborted) setBusyAction(null);
    }
  };

  return { banned, busy, busyAction, error, moderate };
}

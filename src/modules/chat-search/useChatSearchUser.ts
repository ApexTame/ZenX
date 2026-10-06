import { useEffect, useState } from 'react';
import { getChannelUser, getUserCardProfile } from '~/lib/Kick/getUser';
import type { KickChatSender } from '~/types/chat';
import type { UserCardProfile } from '~/types/user';

interface UserResult {
  sender: KickChatSender;
  profile: UserCardProfile;
}

type LookupState = { status: 'loading' } | { status: 'ready'; result: UserResult } | { status: 'error'; error: string };

export function useChatSearchUser(channel: string) {
  const [request, setRequest] = useState<{ username: string } | null>(null);
  const [lookup, setLookup] = useState<{ request: typeof request; channel: string; state: LookupState } | null>(null);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const load = async (): Promise<UserResult> => {
      const sender = await getChannelUser(channel, request.username, controller.signal);
      const profile = await getUserCardProfile(channel, sender, controller.signal);
      return { sender, profile };
    };
    void load().then(
      (result) => {
        if (!controller.signal.aborted) setLookup({ request, channel, state: { status: 'ready', result } });
      },
      () => {
        if (!controller.signal.aborted)
          setLookup({
            request,
            channel,
            state: { status: 'error', error: 'Could not find this user. Check the username and try again.' },
          });
      },
    );
    return (): void => controller.abort();
  }, [channel, request]);

  return {
    state: request
      ? lookup?.request === request && lookup.channel === channel
        ? lookup.state
        : { status: 'loading' as const }
      : null,
    search: (username: string): void => {
      const normalized = username.trim().replace(/^@/, '');
      setRequest(normalized ? { username: normalized } : null);
    },
    clear: (): void => setRequest(null),
  };
}

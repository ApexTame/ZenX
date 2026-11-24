import { useCallback, useEffect, useState } from 'react';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { getChannelUser, getUserCardProfile } from '~/lib/Kick/getUser';
import type { UserLookupScope } from '~/modules/chat/chat-search/core/searchTypes';
import type { KickChatSender } from '~/types/chat';
import type { UserCardProfile } from '~/types/user';

export interface UserLookupResult {
  sender: KickChatSender;
  profile: UserCardProfile;
  channel: string;
  isCurrentChannel: boolean;
}

type LookupState =
  { status: 'loading' } | { status: 'ready'; result: UserLookupResult } | { status: 'error'; error: string };

interface LookupRequest {
  username: string;
  targetChannel: string;
  scope: UserLookupScope;
}

export function useUserLookup(currentChannel: string) {
  const [request, setRequest] = useState<LookupRequest | null>(null);
  const [lookup, setLookup] = useState<{ request: LookupRequest; state: LookupState } | null>(null);
  const normalizedCurrent = normalizeChannelSlug(currentChannel);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const isCurrentChannel = request.targetChannel === normalizedCurrent;

    const load = async (): Promise<UserLookupResult> => {
      const sender = await getChannelUser(request.targetChannel, request.username, controller.signal);
      const profile = await getUserCardProfile(request.targetChannel, sender, controller.signal);
      return { sender, profile, channel: request.targetChannel, isCurrentChannel };
    };

    void load().then(
      (result) => {
        if (!controller.signal.aborted) setLookup({ request, state: { status: 'ready', result } });
      },
      () => {
        if (controller.signal.aborted) return;
        const error =
          request.scope === 'global'
            ? `Could not find "${request.username}" in "${request.targetChannel}". Check the channel and username and try again.`
            : `Could not find "${request.username}" in this channel. Check the username and try again.`;
        setLookup({ request, state: { status: 'error', error } });
      },
    );

    return (): void => controller.abort();
  }, [normalizedCurrent, request]);

  const search = useCallback(
    (username: string, scope: UserLookupScope, globalChannel?: string): void => {
      const normalizedUser = username.trim().replace(/^@/, '');
      const targetChannel = scope === 'global' ? normalizeChannelSlug(globalChannel ?? '') : normalizedCurrent;
      if (!normalizedUser || !targetChannel) {
        setRequest(null);
        return;
      }
      setRequest({ username: normalizedUser, targetChannel, scope });
    },
    [normalizedCurrent],
  );

  const clear = useCallback((): void => {
    setRequest(null);
  }, []);

  return {
    state: request ? (lookup?.request === request ? lookup.state : { status: 'loading' as const }) : null,
    search,
    clear,
  };
}

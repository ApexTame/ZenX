import { useCallback, useEffect, useState } from 'react';
import { HttpError } from '~/lib/http';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { getChannelUserProfile } from '~/lib/Kick/getUser';
import type { UserLookupScope } from '~/modules/chat/chat-search/core/searchTypes';
import type { KickChatSender } from '~/types/chat';
import type { UserCardProfile } from '~/types/user';

export interface UserLookupResult {
  sender: KickChatSender;
  profile: UserCardProfile;
  channel: string;
}

type LookupState =
  | { status: 'loading' }
  | { status: 'ready'; result: UserLookupResult }
  | { status: 'error'; title: string; error: string };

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
    getChannelUserProfile(request.targetChannel, request.username, controller.signal).then(
      ({ sender, profile }) => {
        if (controller.signal.aborted) return;
        const result = { sender, profile, channel: request.targetChannel };
        setLookup({ request, state: { status: 'ready', result } });
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return;
        const status = cause instanceof HttpError ? cause.status : null;
        if (status !== 404) {
          const error =
            status === 429
              ? 'Kick is limiting requests. Wait a moment and try again.'
              : 'Could not load the profile from Kick. Try again later.';
          setLookup({ request, state: { status: 'error', title: 'Lookup failed', error } });
          return;
        }
        const error =
          request.scope === 'global'
            ? `Could not find "${request.username}" in "${request.targetChannel}". Check the channel and username and try again.`
            : `Could not find "${request.username}" in this channel. Check the username and try again.`;
        setLookup({ request, state: { status: 'error', title: 'User not found', error } });
      },
    );

    return (): void => controller.abort();
  }, [request]);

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
    normalizedCurrent,
    state: request ? (lookup?.request === request ? lookup.state : { status: 'loading' as const }) : null,
    search,
    clear,
  };
}

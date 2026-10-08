import { useEffect, useEffectEvent, useState } from 'react';
import { getUserCardProfile } from '~/lib/Kick/getUser';
import type { KickChatSender } from '~/types/chat';
import type { UserCardProfile } from '~/types/user';

const emptyProfile: UserCardProfile = {
  profileImageUrl: null,
  bannerImageUrl: null,
  accountCreatedAt: null,
  followedAt: null,
  subscribedAt: null,
  monthsSubscribed: null,
  isSubscribed: null,
  isLive: false,
  banned: false,
};

export function useUserCardProfile(sender: KickChatSender, channelSlug: string) {
  const key = `${channelSlug}:${sender.id}:${sender.username}:${sender.slug}`;
  const [profile, setProfile] = useState<{ key: string; value: UserCardProfile } | null>(null);
  const loadProfile = useEffectEvent((signal: AbortSignal) => getUserCardProfile(channelSlug, sender, signal));
  useEffect(() => {
    const controller = new AbortController();
    void loadProfile(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setProfile({ key, value });
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfile({ key, value: emptyProfile });
      });
    return (): void => controller.abort();
  }, [key]);
  return { value: profile?.key === key ? profile.value : emptyProfile, loading: profile?.key !== key };
}

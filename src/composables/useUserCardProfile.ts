import { useEffect, useState } from 'react';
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
  const [profile, setProfile] = useState({ value: emptyProfile, loading: true });
  useEffect(() => {
    const controller = new AbortController();
    void getUserCardProfile(channelSlug, sender, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setProfile({ value, loading: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfile((current) => ({ ...current, loading: false }));
      });
    return (): void => controller.abort();
  }, [channelSlug, sender]);
  return profile;
}

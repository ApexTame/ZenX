import type { ReactNode } from 'react';
import { useState } from 'react';
import defaultAvatarTwo from '~/assets/images/default-avatar-2.png';
import defaultAvatarFour from '~/assets/images/default-avatar-4.jpg';
import defaultAvatar from '~/assets/images/default.jpeg';
import defaultAvatarSix from '~/assets/images/default6-medium.png';
import { getAvatarKey, getDefaultAvatarIndex } from '~/UI/avatarImages';

const defaultAvatars = [defaultAvatarTwo, defaultAvatarFour, defaultAvatar, defaultAvatarSix];
const bundledAvatars = new Map([
  ['default-avatar-2', defaultAvatarTwo],
  ['default-avatar-4', defaultAvatarFour],
  ['default', defaultAvatar],
  ['default6-medium', defaultAvatarSix],
]);

interface AvatarProps {
  className?: string;
  live?: boolean;
  userId: number;
  username: string;
  profileImageUrl: string | null;
  loading?: boolean;
  children?: ReactNode;
}

function getAvatarImages(profileImageUrl: string | null, userId: number): string[] {
  const fallback = defaultAvatars[getDefaultAvatarIndex(userId, defaultAvatars.length)] ?? defaultAvatar;
  if (!profileImageUrl) return [fallback];

  const normalizedUrl = profileImageUrl.startsWith('//') ? `https:${profileImageUrl}` : profileImageUrl;
  const preferred = bundledAvatars.get(getAvatarKey(normalizedUrl)) ?? normalizedUrl;
  return preferred === fallback ? [preferred] : [preferred, fallback];
}

export function Avatar({
  className,
  live = false,
  userId,
  username,
  profileImageUrl,
  loading = false,
  children,
}: AvatarProps): React.JSX.Element {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const avatarUrl = loading
    ? null
    : getAvatarImages(profileImageUrl, userId).find((url) => !failedImages.includes(url));

  return (
    <span className={className} data-live={live || undefined}>
      {avatarUrl ? (
        <img
          className={defaultAvatars.includes(avatarUrl) ? 'bundled' : undefined}
          src={avatarUrl}
          alt={username}
          referrerPolicy="no-referrer"
          onError={() => setFailedImages((current) => [...current, avatarUrl])}
        />
      ) : loading ? null : (
        username.slice(0, 1).toUpperCase()
      )}
      {children}
    </span>
  );
}

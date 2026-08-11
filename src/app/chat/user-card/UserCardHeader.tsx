import { ExternalLink, X } from 'lucide-react';
import type { PointerEventHandler } from 'react';
import { useState } from 'react';
import defaultAvatarTwo from '~/assets/images/default-avatar-2.png';
import defaultAvatarFour from '~/assets/images/default-avatar-4.jpg';
import defaultAvatar from '~/assets/images/default.jpeg';
import defaultAvatarSix from '~/assets/images/default6-medium.png';
import type { KickChatSender } from '~/types/chat';
import { Badges } from '~/app/chat/badges/Badges';

const defaultAvatars = [defaultAvatarTwo, defaultAvatarFour, defaultAvatar, defaultAvatarSix];
const bundledAvatars = new Map([
  ['default-avatar-2', defaultAvatarTwo],
  ['default-avatar-4', defaultAvatarFour],
  ['default', defaultAvatar],
  ['default6-medium', defaultAvatarSix],
]);

function getAvatarKey(value: string): string {
  const path = value.split(/[?#]/u, 1)[0].replace(/\\/gu, '/');
  const fileName = path.slice(path.lastIndexOf('/') + 1);
  const extension = fileName.lastIndexOf('.');
  return (extension > 0 ? fileName.slice(0, extension) : fileName).toLowerCase();
}

function getDefaultAvatar(userId: number): string {
  return defaultAvatars[Math.abs(Math.trunc(userId)) % defaultAvatars.length] ?? defaultAvatar;
}

function getProfileImages(profileImageUrl: string | null, userId: number): string[] {
  const fallback = getDefaultAvatar(userId);
  if (!profileImageUrl) return [fallback];
  const preferred = bundledAvatars.get(getAvatarKey(profileImageUrl)) ?? profileImageUrl;
  return preferred === fallback ? [preferred] : [preferred, fallback];
}

interface UserCardHeaderProps {
  sender: KickChatSender;
  profileImageUrl: string | null;
  bannerImageUrl: string | null;
  onClose: () => void;
  onDragStart: PointerEventHandler<HTMLElement>;
}

export function UserCardHeader({
  sender,
  profileImageUrl,
  bannerImageUrl,
  onClose,
  onDragStart,
}: UserCardHeaderProps): React.JSX.Element {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const avatarUrl = getProfileImages(profileImageUrl, sender.id).find((url) => !failedImages.includes(url));

  return (
    <div
      className={bannerImageUrl ? 'zenx-user-card-identity banner' : 'zenx-user-card-identity'}
      style={bannerImageUrl ? { backgroundImage: `url("${bannerImageUrl}")` } : undefined}
      onPointerDown={onDragStart}
    >
      <span className="zenx-user-card-avatar">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={sender.username}
            referrerPolicy="no-referrer"
            onError={() => setFailedImages((current) => [...current, avatarUrl])}
          />
        ) : (
          sender.username.slice(0, 1).toUpperCase()
        )}
      </span>
      <div className="zenx-user-card-user">
        <a
          href={`https://kick.com/${encodeURIComponent(sender.slug || sender.username)}`}
          target="_blank"
          rel="noreferrer"
          style={{ color: sender.identity.color || '#ffffff' }}
        >
          {sender.username}
          <ExternalLink />
        </a>
        <div className="zenx-user-card-badges">
          <Badges sender={sender} />
        </div>
      </div>
      <button className="zenx-user-card-close" aria-label="Close user card" onClick={onClose}>
        <X />
      </button>
    </div>
  );
}

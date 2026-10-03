import type { ReactNode } from 'react';

interface FavoriteChannelIdentityProps {
  username: string;
  profilePicture: string;
  children?: ReactNode;
}

export function FavoriteChannelIdentity({
  username,
  profilePicture,
  children,
}: FavoriteChannelIdentityProps): React.JSX.Element {
  return (
    <div className="zenx-favorite-channel-identity">
      <span className="zenx-favorite-channel-avatar">
        {profilePicture ? <img src={profilePicture} alt="" loading="lazy" /> : username.slice(0, 1).toUpperCase()}
      </span>
      <div className="zenx-favorite-channel-details">
        <span>{username}</span>
        {children}
      </div>
    </div>
  );
}

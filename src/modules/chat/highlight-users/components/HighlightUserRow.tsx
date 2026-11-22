import { useEffect, useRef, useState } from 'react';
import ColorPicker from '~/app/settings/components/inputs/color-picker/ColorPicker';
import type { getPublicUserProfile } from '~/lib/Kick/getUser';
import type { HighlightUser } from '~/types/highlight';
import type { CurrentUser } from '~/types/user';
import { Avatar } from '~/UI/Avatar';

interface HighlightUserRowProps {
  user: HighlightUser;
  loadProfile: typeof getPublicUserProfile;
  onEdit: () => void;
  onColorChange: (color: string) => void;
}

export function HighlightUserRow({
  user,
  loadProfile,
  onEdit,
  onColorChange,
}: HighlightUserRowProps): React.JSX.Element {
  const identity = useRef<HTMLButtonElement>(null);
  const [profile, setProfile] = useState<CurrentUser | null>(null);
  const { username } = user;

  useEffect(() => {
    const button = identity.current;
    if (!button) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void loadProfile(username, controller.signal)
        .then((resolved) => {
          if (!controller.signal.aborted) setProfile(resolved);
        })
        .catch(() => {
          // Avatar supplies a fallback if Kick's public profile is unavailable.
        });
    });
    observer.observe(button);
    return (): void => {
      observer.disconnect();
      controller.abort();
    };
  }, [loadProfile, username]);

  return (
    <div className="zenx-editor-list-row zenx-highlight-user-row">
      <button ref={identity} className="zenx-highlight-user-identity" aria-label={`Edit ${username}`} onClick={onEdit}>
        <Avatar
          className="zenx-highlight-user-avatar"
          userId={profile?.id ?? 0}
          username={username}
          profileImageUrl={profile?.profileImageUrl ?? null}
        />
        <span className="zenx-editor-list-title">{username}</span>
      </button>
      <ColorPicker
        compact
        value={user.color}
        label={`Change highlight color for ${username}`}
        onChange={onColorChange}
      />
    </div>
  );
}

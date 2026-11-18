import { useSettingsBackup } from '~/app/settings/useSettingsBackup';
import type { CurrentUser } from '~/types/user';
import { Avatar } from '~/UI/Avatar';

interface ProfileProps {
  user: CurrentUser | null;
}

export function Profile({ user }: ProfileProps): React.JSX.Element {
  const { message, exportSettings, importSettings } = useSettingsBackup();

  return (
    <div className="zenx-settings-profile">
      <div>
        <h2 className="zenx-settings-content-title">Profile</h2>
        <div className="zenx-settings-profile-user">
          <Avatar
            className="zenx-settings-profile-avatar"
            userId={user?.id ?? 0}
            username={user?.username ?? 'Kick user'}
            profileImageUrl={user?.profileImageUrl ?? null}
            loading={!user}
          />
          <div>
            <span className="zenx-settings-profile-name">{user?.username ?? 'Kick user'}</span>
            <span>{user ? `kick.com/${user.slug}` : 'Kick account unavailable'}</span>
          </div>
        </div>
      </div>

      <div className="zenx-settings-profile-buttons">
        <button type="button" onClick={importSettings}>
          Import
        </button>
        <button type="button" onClick={exportSettings}>
          Export
        </button>
      </div>
      {message && (
        <span className="zenx-settings-profile-message" role="status">
          {message}
        </span>
      )}
    </div>
  );
}

import { useSettingsBackup } from '~/app/settings/useSettingsBackup';
import type { CurrentUser } from '~/types/user';
import { ModeratedChannels } from '~/app/settings/components/ModeratedChannels';
import { Avatar } from '~/UI/Avatar';

interface ProfileProps {
  user: CurrentUser | null;
}

export function Profile({ user }: ProfileProps): React.JSX.Element {
  const { message, exportSettings, importSettings } = useSettingsBackup();

  return (
    <div className="zenx-settings-profile">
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

      <div className="zenx-settings-profile-actions">
        <div>
          <span className="zenx-settings-profile-title">Settings backup</span>
          <span>Move your ZenX settings and favorite emotes between browsers.</span>
        </div>
        <div className="zenx-settings-profile-buttons">
          <button onClick={exportSettings}>Export</button>
          <button onClick={importSettings}>Import</button>
        </div>
      </div>
      <ModeratedChannels />
      {message && <span className="zenx-settings-profile-message">{message}</span>}
    </div>
  );
}

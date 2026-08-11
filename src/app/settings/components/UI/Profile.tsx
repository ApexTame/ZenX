import { Download, Upload } from 'lucide-react';
import { useState } from 'react';
import { exportSettingsBackup, importSettingsBackup, parseSettingsBackup } from '~/db/database';
import type { CurrentUser } from '~/types/user';
import { ModeratedChannels } from '~/app/settings/components/UI/ModeratedChannels';

interface ProfileProps {
  user: CurrentUser | null;
}

function downloadBackup(content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `zenx-settings-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function Profile({ user }: ProfileProps): React.JSX.Element {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [message, setMessage] = useState('');

  const exportSettings = (): void => {
    void exportSettingsBackup()
      .then((backup) => downloadBackup(JSON.stringify(backup, null, 2)))
      .catch(() => setMessage('Settings could not be exported.'));
  };

  const importSettings = (): void => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = (): void => {
      const file = input.files?.[0];
      if (!file) return;

      void file
        .text()
        .then((content) => parseSettingsBackup(JSON.parse(content) as unknown))
        .then((backup) => {
          if (!backup) throw new Error('Invalid ZenX settings backup.');
          return importSettingsBackup(backup);
        })
        .then(() => window.location.reload())
        .catch(() => setMessage('Choose a valid ZenX settings backup.'));
    };
    input.click();
  };

  return (
    <div className="zenx-settings-profile">
      <div className="zenx-settings-profile-user">
        <span className="zenx-settings-profile-avatar">
          {user?.profileImageUrl && !avatarFailed ? (
            <img src={user.profileImageUrl} alt="" onError={() => setAvatarFailed(true)} />
          ) : (
            (user?.username.slice(0, 1).toUpperCase() ?? '?')
          )}
        </span>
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
          <button onClick={exportSettings}>
            <Download />
            Export
          </button>
          <button onClick={importSettings}>
            <Upload />
            Import
          </button>
        </div>
      </div>
      <ModeratedChannels />
      {message && <span className="zenx-settings-profile-message">{message}</span>}
    </div>
  );
}

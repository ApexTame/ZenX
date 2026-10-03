import { EditorActions } from '~/UI/EditorActions';
import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useState } from 'react';
import ColorPicker from '~/app/settings/components/inputs/color-picker/ColorPicker';
import { DefaultHighlightColor, normalizeHighlightUsername } from '~/modules/highlight-users/highlightUsers';
import type { HighlightUsersSettings } from '~/types/highlight';

interface HighlightUsersFormProps {
  settings: HighlightUsersSettings;
  onDone: () => void;
  onUpdate: (settings: HighlightUsersSettings) => void;
}

export function HighlightUsersForm({ settings, onDone, onUpdate }: HighlightUsersFormProps): React.JSX.Element {
  const [username, setUsername] = useState('');
  const normalizedUsername = normalizeHighlightUsername(username);
  const canAddUsername =
    normalizedUsername.length > 0 && !settings.users.some((user) => user.username === normalizedUsername);

  const addUsername = (): void => {
    if (!canAddUsername) return;
    onUpdate({
      ...settings,
      users: [...settings.users, { username: normalizedUsername, color: DefaultHighlightColor }],
    });
    setUsername('');
  };

  const updateUserColor = (usernameValue: string, color: string): void => {
    onUpdate({
      ...settings,
      users: settings.users.map((user) => (user.username === usernameValue ? { ...user, color } : user)),
    });
  };

  return (
    <div className="zenx-highlight-form zenx-editor-panel">
      <div className="zenx-highlight-user-field">
        <div className="zenx-highlight-user-add">
          <label>
            <span>Username</span>
            <span className="zenx-highlight-description">Add a Kick username to highlight in chat.</span>
            <input
              value={username}
              placeholder="username"
              onChange={(event) => setUsername(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                addUsername();
              }}
            />
          </label>
          <button disabled={!canAddUsername} onClick={addUsername}>
            <AddIcon aria-hidden="true" /> Add user
          </button>
        </div>

        <div className="zenx-highlight-users">
          {settings.users.length ? (
            settings.users.map((user) => (
              <div className="zenx-highlight-user" key={user.username}>
                <span>{user.username}</span>
                <div className="zenx-highlight-user-actions">
                  <ColorPicker
                    value={user.color}
                    compact
                    label={`${user.username} highlight color`}
                    onChange={(color) => updateUserColor(user.username, color)}
                  />
                  <button
                    className="zenx-highlight-user-delete"
                    aria-label={`Remove ${user.username}`}
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        users: settings.users.filter((item) => item.username !== user.username),
                      })
                    }
                  >
                    <CloseIcon />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <span className="zenx-highlight-empty">No highlighted users yet.</span>
          )}
        </div>
      </div>

      <EditorActions className="zenx-highlight-actions">
        <button className="primary" onClick={onDone}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}

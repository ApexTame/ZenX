import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useState } from 'react';
import ColorPicker from '~/app/settings/components/Inputs/ColorPicker/ColorPicker';
import { DefaultHighlightColor, normalizeHighlightUsername } from '~/modules/highlight-users/highlightUsers';
import type { HighlightUsersSettings } from '~/types/highlight';

interface HighlightColorControlProps {
  value: string;
  changed: boolean;
  compact?: boolean;
  label: string;
  resetLabel: string;
  onChange: (value: string) => void;
  onReset: () => void;
}

function HighlightColorControl({
  value,
  changed,
  compact = false,
  label,
  resetLabel,
  onChange,
  onReset,
}: HighlightColorControlProps): React.JSX.Element {
  return (
    <div className="zenx-highlight-color-control">
      <ColorPicker value={value} label={label} compact={compact} onChange={onChange} />
      {changed && !compact && (
        <button className="zenx-highlight-color-reset" aria-label={resetLabel} title="Reset color" onClick={onReset}>
          <CloseIcon aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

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
    const normalized = normalizeHighlightUsername(username);
    if (!normalized || settings.users.some((user) => user.username === normalized)) return;
    onUpdate({
      ...settings,
      users: [...settings.users, { username: normalized, color: DefaultHighlightColor }],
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
                  <HighlightColorControl
                    value={user.color}
                    changed={user.color.toLocaleLowerCase() !== DefaultHighlightColor.toLocaleLowerCase()}
                    compact
                    label={`${user.username} highlight color`}
                    resetLabel={`Reset ${user.username} highlight color`}
                    onChange={(color) => updateUserColor(user.username, color)}
                    onReset={() => updateUserColor(user.username, DefaultHighlightColor)}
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

      <div className="zenx-highlight-actions zenx-editor-actions">
        <button className="primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

import TrashIcon from '~/assets/Icons/global/TrashIcon';
import XIcon from '~/assets/Icons/global/XIcon';
import { useState } from 'react';
import ColorPicker from '~/app/settings/components/Inputs/ColorPicker';
import Toggle from '~/app/settings/components/Inputs/Toggle';
import {
  DefaultHighlightColor,
  DefaultMentionColor,
  normalizeHighlightUsername,
} from '~/modules/highlight-users/highlightUsers';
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
      {changed && (
        <button className="zenx-highlight-color-reset" aria-label={resetLabel} title="Reset color" onClick={onReset}>
          <XIcon aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

interface HighlightUsersFormProps {
  settings: HighlightUsersSettings;
  zenxAccentColor: string;
  onDone: () => void;
  onUpdate: (settings: HighlightUsersSettings) => void;
}

export function HighlightUsersForm({
  settings,
  zenxAccentColor,
  onDone,
  onUpdate,
}: HighlightUsersFormProps): React.JSX.Element {
  const [username, setUsername] = useState('');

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
    <div className="zenx-highlight-form">
      <div className="zenx-highlight-user-field">
        <label>
          <span>Users</span>
          <span className="zenx-highlight-description">Add a Kick username and press Enter.</span>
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
                    <TrashIcon aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <span className="zenx-highlight-empty">No highlighted users yet.</span>
          )}
        </div>
      </div>

      <div className="zenx-highlight-option">
        <div>
          <span className="zenx-highlight-option-title">Mention color</span>
          <span>Used when a message mentions your username, with or without @.</span>
        </div>
        <HighlightColorControl
          value={settings.mentionColor}
          changed={settings.mentionColor.toLocaleLowerCase() !== DefaultMentionColor.toLocaleLowerCase()}
          label="Mention color"
          resetLabel="Reset mention color"
          onChange={(mentionColor) => onUpdate({ ...settings, mentionColor })}
          onReset={() => onUpdate({ ...settings, mentionColor: DefaultMentionColor })}
        />
      </div>

      <div className="zenx-highlight-option">
        <div>
          <span className="zenx-highlight-option-title">Reply color</span>
          <span>Used when someone directly replies to one of your messages.</span>
        </div>
        <HighlightColorControl
          value={settings.replyColor ?? zenxAccentColor}
          changed={settings.replyColor !== null}
          label="Reply color"
          resetLabel="Use the ZenX accent for replies"
          onChange={(replyColor) => onUpdate({ ...settings, replyColor })}
          onReset={() => onUpdate({ ...settings, replyColor: null })}
        />
      </div>

      <div className="zenx-highlight-option">
        <div>
          <span className="zenx-highlight-option-title">Replies and mentions</span>
          <span>Highlight messages that reply to or mention your username, even without @.</span>
        </div>
        <Toggle
          value={settings.highlightReplies}
          label="Highlight replies and mentions"
          disabled={false}
          onChange={(highlightReplies) => onUpdate({ ...settings, highlightReplies })}
        />
      </div>

      <div className="zenx-highlight-option">
        <div>
          <span className="zenx-highlight-option-title">Play sound</span>
          <span>Play a short alert when a highlighted live message arrives.</span>
        </div>
        <Toggle
          value={settings.playSound}
          label="Play highlight sound"
          disabled={false}
          onChange={(playSound) => onUpdate({ ...settings, playSound })}
        />
      </div>

      <div className="zenx-highlight-actions">
        <button className="primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

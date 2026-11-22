import { useState } from 'react';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import ColorPicker from '~/app/settings/components/inputs/color-picker/ColorPicker';
import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import { normalizeHighlightUsername } from '~/modules/chat/highlight-users/highlightUsers';
import type { HighlightUser } from '~/types/highlight';

interface HighlightUsersFormProps {
  user: HighlightUser;
  users: HighlightUser[];
  onSave: (user: HighlightUser) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

function focusUsername(input: HTMLInputElement | null): void {
  input?.focus({ preventScroll: true });
}

export function HighlightUsersForm({
  user,
  users,
  onSave,
  onDelete,
  onCancel,
}: HighlightUsersFormProps): React.JSX.Element {
  const [username, setUsername] = useState(user.username);
  const [color, setColor] = useState(user.color);
  const normalizedUsername = normalizeHighlightUsername(username);
  const duplicate = normalizedUsername !== user.username && users.some((item) => item.username === normalizedUsername);
  const canSave = Boolean(normalizedUsername) && !duplicate;

  const save = (): void => {
    if (canSave) onSave({ username: normalizedUsername, color });
  };

  return (
    <div className="zenx-editor-form zenx-editor-panel">
      <EditorHeading title={onDelete ? 'Edit user' : 'Add user'} />
      <label>
        <span>Username</span>
        <input
          ref={focusUsername}
          value={username}
          placeholder="Kick username"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={duplicate || undefined}
          onChange={(event) => setUsername(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            save();
          }}
        />
      </label>
      {duplicate && <span role="status">That user is already highlighted.</span>}
      <div className="zenx-highlight-user-color-field">
        <span>Highlight color</span>
        <ColorPicker label="Highlight color" value={color} onChange={setColor} />
      </div>
      <EditorActions className="zenx-editor-form-actions">
        {onDelete && (
          <button className="zenx-settings-editor-button zenx-editor-delete" onClick={onDelete}>
            <DeleteIcon aria-hidden="true" /> Delete
          </button>
        )}
        <button className="zenx-settings-editor-button" onClick={onCancel}>
          Cancel
        </button>
        <button className="zenx-settings-editor-button primary" disabled={!canSave} onClick={save}>
          Save user
        </button>
      </EditorActions>
    </div>
  );
}

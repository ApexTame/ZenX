import { useState } from 'react';
import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorStatus } from '~/UI/EditorStatus';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import { getPublicUserProfile } from '~/lib/Kick/getUser';
import { HighlightUserRow } from '~/modules/chat/highlight-users/components/HighlightUserRow';
import { HighlightUsersForm } from '~/modules/chat/highlight-users/components/HighlightUsersForm';
import {
  DefaultHighlightColor,
  DefaultHighlightUsersSettings,
  getHighlightUsersSettings,
  saveHighlightUsersSettings,
} from '~/modules/chat/highlight-users/highlightUsers';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import type { HighlightUser } from '~/types/highlight';
import type { CurrentUser } from '~/types/user';

export function HighlightUsersEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultHighlightUsersSettings,
    load: getHighlightUsersSettings,
    save: saveHighlightUsersSettings,
    onClose,
  });
  const [draft, setDraft] = useState<HighlightUser | null>(null);
  const [loadProfile] = useState(() => {
    const profiles = new Map<string, CurrentUser | null>();
    return async (username: string, signal: AbortSignal): Promise<CurrentUser | null> => {
      if (profiles.has(username)) return profiles.get(username) ?? null;
      const profile = await getPublicUserProfile(username, signal);
      if (!signal.aborted) profiles.set(username, profile);
      return profile;
    };
  });

  const saveUser = (originalUsername: string, user: HighlightUser): void => {
    const users = originalUsername
      ? value.users.map((item) => (item.username === originalUsername ? user : item))
      : [...value.users, user];
    updateValue({ ...value, users });
  };

  const deleteUser = (username: string): void => {
    updateValue({ ...value, users: value.users.filter((user) => user.username !== username) });
    setDraft(null);
  };

  return (
    <div className="zenx-editor">
      <EditorStatus ready={ready} error={error} />
      {draft ? (
        <HighlightUsersForm
          user={draft}
          users={value.users}
          onSave={(user) => {
            saveUser(draft.username, user);
            setDraft(null);
          }}
          onDelete={draft.username ? () => deleteUser(draft.username) : undefined}
          onCancel={() => setDraft(null)}
        />
      ) : (
        <>
          <EditorHeading title="Highlighted users" description="Choose which Kick users stand out in chat.">
            <button
              className="zenx-settings-editor-button"
              disabled={!ready}
              onClick={() => setDraft({ username: '', color: DefaultHighlightColor })}
            >
              <AddIcon aria-hidden="true" /> Add user
            </button>
          </EditorHeading>
          {ready &&
            (value.users.length ? (
              <div className="zenx-editor-list">
                {value.users.map((user) => (
                  <HighlightUserRow
                    key={user.username}
                    user={user}
                    loadProfile={loadProfile}
                    onEdit={() => setDraft(user)}
                    onColorChange={(color) => saveUser(user.username, { ...user, color })}
                  />
                ))}
              </div>
            ) : (
              <p className="zenx-editor-list-empty">No highlighted users yet.</p>
            ))}
          {(ready || error) && (
            <EditorActions className="zenx-editor-form-actions">
              <button className="zenx-settings-editor-button" onClick={finishEditing}>
                Done
              </button>
            </EditorActions>
          )}
        </>
      )}
    </div>
  );
}

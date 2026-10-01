import Toggle from '~/app/settings/components/Inputs/Toggle';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import {
  DefaultHighlightMessageSettings,
  getHighlightMessageSettings,
  HighlightMessageRoles,
  saveHighlightMessageSettings,
} from '~/modules/highlight-messages/highlightMessages';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';

export function HighlightMessagesEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultHighlightMessageSettings,
    load: getHighlightMessageSettings,
    save: saveHighlightMessageSettings,
    onClose,
  });
  const settings = value;
  const selectedRoles = HighlightMessageRoles.filter(({ id }) => settings[id]).length;
  const selectedRolesLabel =
    selectedRoles === 0
      ? 'Choose which roles stand out in chat.'
      : `${selectedRoles} ${selectedRoles === 1 ? 'role' : 'roles'} selected`;

  return (
    <div className="zenx-highlight-message-editor">
      <div className="zenx-highlight-message-panel zenx-editor-panel">
        <div className="zenx-editor-panel-heading">
          <div>
            <span className="zenx-editor-panel-title">Message roles</span>
            <span className="zenx-editor-panel-description">{selectedRolesLabel}</span>
          </div>
        </div>

        <div className="zenx-highlight-message-roles" inert={!ready}>
          {HighlightMessageRoles.map((role) => (
            <div className={`zenx-highlight-message-role${settings[role.id] ? ' active' : ''}`} key={role.id}>
              <div>
                <span>{role.label}</span>
                <small>{role.description}</small>
              </div>
              <Toggle
                value={settings[role.id]}
                label={`Highlight ${role.label} messages`}
                disabled={false}
                onChange={(enabled) => updateValue({ ...settings, [role.id]: enabled })}
              />
            </div>
          ))}
        </div>

        {!ready && !error && <span>Loading your settings…</span>}
        {error && <span>{error}</span>}

        <div className="zenx-highlight-message-actions zenx-editor-actions">
          <button className="zenx-settings-editor-button zenx-highlight-message-done" onClick={finishEditing}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

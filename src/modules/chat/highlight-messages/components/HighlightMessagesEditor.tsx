import { EditorPanel } from '~/UI/EditorPanel';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import {
  DefaultHighlightMessageSettings,
  getHighlightMessageSettings,
  HighlightMessageRoles,
  saveHighlightMessageSettings,
} from '~/modules/chat/highlight-messages/highlightMessages';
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
    <EditorPanel
      className="zenx-highlight-message-editor"
      title="Message roles"
      description={selectedRolesLabel}
      ready={ready}
      error={error}
      onDone={finishEditing}
      doneTone="primary"
    >
      <div className="zenx-highlight-message-roles" inert={!ready}>
        {HighlightMessageRoles.map((role) => (
          <div className="zenx-highlight-message-role" data-active={settings[role.id] || undefined} key={role.id}>
            <div>
              <span>{role.label}</span>
              <span className="zenx-highlight-message-description">{role.description}</span>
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
    </EditorPanel>
  );
}

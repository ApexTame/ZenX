import { BlockedList } from '~/modules/chat/blocked-content/components/BlockedList';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import { EditorStatus } from '~/UI/EditorStatus';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import {
  DefaultBlockedContentSettings,
  getBlockedContentSettings,
  saveBlockedContentSettings,
} from '~/modules/chat/blocked-content/blockedContent';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';

export function BlockedContentEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultBlockedContentSettings,
    load: getBlockedContentSettings,
    save: saveBlockedContentSettings,
    onClose,
  });

  return (
    <div className="zenx-blocked-content-editor">
      <EditorHeading
        title="Hide matching messages"
        description="Applies to your chat in every channel. Changes save automatically."
      />
      <div className="zenx-blocked-content-editor" inert={!ready}>
        <BlockedList kind="users" entries={value.users} onChange={(users) => updateValue({ ...value, users })} />
        <BlockedList kind="emotes" entries={value.emotes} onChange={(emotes) => updateValue({ ...value, emotes })} />
        <BlockedList
          kind="phrases"
          entries={value.phrases}
          onChange={(phrases) => updateValue({ ...value, phrases })}
        />
      </div>
      <EditorStatus ready={ready} error={error} />
      <EditorActions className="zenx-blocked-content-actions">
        <button className="zenx-settings-editor-button" onClick={finishEditing}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}

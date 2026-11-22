import { BlockedList } from '~/modules/chat/blocked-content/components/BlockedList';
import { EditorPanel } from '~/UI/EditorPanel';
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
    <EditorPanel
      variant="plain"
      title="Hide matching messages"
      description="Applies to your chat in every channel. Changes save automatically."
      ready={ready}
      error={error}
      onDone={finishEditing}
    >
      <div className="zenx-editor" inert={!ready}>
        <BlockedList kind="users" entries={value.users} onChange={(users) => updateValue({ ...value, users })} />
        <BlockedList kind="emotes" entries={value.emotes} onChange={(emotes) => updateValue({ ...value, emotes })} />
        <BlockedList
          kind="phrases"
          entries={value.phrases}
          onChange={(phrases) => updateValue({ ...value, phrases })}
        />
      </div>
    </EditorPanel>
  );
}

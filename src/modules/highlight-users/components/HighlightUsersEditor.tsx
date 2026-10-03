import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import { HighlightUsersForm } from '~/modules/highlight-users/components/HighlightUsersForm';
import {
  DefaultHighlightUsersSettings,
  getHighlightUsersSettings,
  saveHighlightUsersSettings,
} from '~/modules/highlight-users/highlightUsers';

export function HighlightUsersEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultHighlightUsersSettings,
    load: getHighlightUsersSettings,
    save: saveHighlightUsersSettings,
    onClose,
  });

  return (
    <div className="zenx-highlight-editor">
      <div inert={!ready}>
        <HighlightUsersForm settings={value} onDone={finishEditing} onUpdate={updateValue} />
      </div>
      {!ready && !error && <span>Loading your settings…</span>}
      {error && <span>{error}</span>}
      {!ready && error && <button onClick={finishEditing}>Done</button>}
    </div>
  );
}

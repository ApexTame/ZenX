import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import { HighlightUsersForm } from '~/modules/highlight-users/components/HighlightUsersForm';
import {
  DefaultHighlightUsersSettings,
  getHighlightUsersSettings,
  saveHighlightUsersSettings,
} from '~/modules/highlight-users/highlightUsers';

export function HighlightUsersEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultHighlightUsersSettings,
    load: getHighlightUsersSettings,
    save: saveHighlightUsersSettings,
    onClose,
  });

  return (
    <div className="zenx-highlight-editor">
      <HighlightUsersForm settings={value} onDone={finishEditing} onUpdate={updateValue} />
    </div>
  );
}

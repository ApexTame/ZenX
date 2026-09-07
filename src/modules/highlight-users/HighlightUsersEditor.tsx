import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { useHighlightUsersEditor } from '~/composables/useHighlightUsersEditor';
import { HighlightUsersForm } from '~/modules/highlight-users/components/HighlightUsersForm';

export function HighlightUsersEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { settings, updateSettings, finishEditing } = useHighlightUsersEditor(onClose);

  return (
    <div className="zenx-highlight-editor">
      <HighlightUsersForm settings={settings} onDone={finishEditing} onUpdate={updateSettings} />
    </div>
  );
}

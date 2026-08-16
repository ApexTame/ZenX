import type { ModuleEditorProps } from '~/common/DefineModule';
import { useHighlightUsersEditor } from '~/composables/useHighlightUsersEditor';
import { HighlightUsersForm } from '~/modules/highlight-users/components/HighlightUsersForm';
import { useZenXAccentColor } from '~/composables/useZenXAccentColor';

export function HighlightUsersEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { settings, updateSettings, finishEditing } = useHighlightUsersEditor(onClose);
  const zenxAccentColor = useZenXAccentColor();

  return (
    <div className="zenx-highlight-editor">
      <HighlightUsersForm
        settings={settings}
        zenxAccentColor={zenxAccentColor}
        onDone={finishEditing}
        onUpdate={updateSettings}
      />
    </div>
  );
}

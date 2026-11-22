import { KicksAppearanceChoice } from '~/modules/chat/kicks-appearance/components/KicksAppearanceChoice';
import { EditorPanel } from '~/UI/EditorPanel';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import {
  DefaultKicksAppearanceSettings,
  getKicksAppearanceSettings,
  saveKicksAppearanceSettings,
} from '~/modules/chat/kicks-appearance/kicksAppearance';

export function KicksAppearanceEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultKicksAppearanceSettings,
    load: getKicksAppearanceSettings,
    save: saveKicksAppearanceSettings,
    onClose,
  });

  return (
    <EditorPanel
      className="zenx-kicks-editor"
      title="KICKs gifts"
      description="Keep gift cards, show compact chat lines, or hide them. Changes save automatically."
      ready={ready}
      error={error}
      onDone={finishEditing}
    >
      <div className="zenx-kicks-editor-choices" inert={!ready}>
        <KicksAppearanceChoice
          label="Smaller gifts"
          description="Under 500 KICKs"
          value={value.smallGifts}
          defaultValue={DefaultKicksAppearanceSettings.smallGifts}
          onChange={(smallGifts) => updateValue({ ...value, smallGifts })}
        />
        <KicksAppearanceChoice
          label="Larger gifts"
          description="500 KICKs or more"
          value={value.largeGifts}
          defaultValue={DefaultKicksAppearanceSettings.largeGifts}
          onChange={(largeGifts) => updateValue({ ...value, largeGifts })}
        />
      </div>
    </EditorPanel>
  );
}

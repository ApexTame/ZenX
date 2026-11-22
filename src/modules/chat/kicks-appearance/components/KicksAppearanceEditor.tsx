import { KicksAppearanceChoice } from '~/modules/chat/kicks-appearance/components/KicksAppearanceChoice';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import { EditorStatus } from '~/UI/EditorStatus';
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
    <div className="zenx-kicks-editor zenx-editor-panel">
      <EditorHeading
        title="KICKs gifts"
        description="Keep gift cards, show compact chat lines, or hide them. Changes save automatically."
      />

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

      <EditorStatus ready={ready} error={error} />

      <EditorActions>
        <button className="zenx-settings-editor-button" onClick={finishEditing}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}

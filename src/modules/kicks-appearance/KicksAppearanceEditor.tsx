import SelectBox from '~/app/settings/components/Inputs/SelectBox';
import ResetIcon from '~/assets/Icons/ActionIcons/ResetIcon';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import {
  DefaultKicksAppearanceSettings,
  getKicksAppearanceSettings,
  KicksDisplayOptions,
  saveKicksAppearanceSettings,
} from '~/modules/kicks-appearance/kicksAppearance';

export function KicksAppearanceEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultKicksAppearanceSettings,
    load: getKicksAppearanceSettings,
    save: saveKicksAppearanceSettings,
    onClose,
  });

  return (
    <div className="zenx-kicks-editor zenx-editor-panel">
      <div className="zenx-editor-panel-heading">
        <div>
          <span className="zenx-editor-panel-title">KICKs gifts</span>
          <span className="zenx-editor-panel-description">
            Keep gift cards, show compact chat lines, or hide them. Changes save automatically.
          </span>
        </div>
      </div>

      <div className="zenx-kicks-editor-choices" inert={!ready}>
        <div className="zenx-kicks-editor-choice">
          <div>
            <div className="zenx-kicks-editor-choice-title">
              <span>Smaller gifts</span>
              {value.smallGifts !== DefaultKicksAppearanceSettings.smallGifts && (
                <button
                  className="zenx-settings-option-reset"
                  aria-label="Reset smaller KICKs gifts to their default value"
                  title="Reset to default"
                  onClick={() => updateValue({ ...value, smallGifts: DefaultKicksAppearanceSettings.smallGifts })}
                >
                  <ResetIcon aria-hidden="true" />
                </button>
              )}
            </div>
            <small>Under 500 KICKs</small>
          </div>
          <SelectBox
            value={value.smallGifts}
            options={KicksDisplayOptions}
            ariaLabel="Smaller KICKs gifts"
            onChange={(smallGifts) => updateValue({ ...value, smallGifts })}
          />
        </div>
        <div className="zenx-kicks-editor-choice">
          <div>
            <div className="zenx-kicks-editor-choice-title">
              <span>Larger gifts</span>
              {value.largeGifts !== DefaultKicksAppearanceSettings.largeGifts && (
                <button
                  className="zenx-settings-option-reset"
                  aria-label="Reset larger KICKs gifts to their default value"
                  title="Reset to default"
                  onClick={() => updateValue({ ...value, largeGifts: DefaultKicksAppearanceSettings.largeGifts })}
                >
                  <ResetIcon aria-hidden="true" />
                </button>
              )}
            </div>
            <small>500 KICKs or more</small>
          </div>
          <SelectBox
            value={value.largeGifts}
            options={KicksDisplayOptions}
            ariaLabel="Larger KICKs gifts"
            onChange={(largeGifts) => updateValue({ ...value, largeGifts })}
          />
        </div>
      </div>

      {!ready && !error && <span>Loading your settings…</span>}
      {error && <span>{error}</span>}

      <div className="zenx-editor-actions">
        <button className="zenx-settings-editor-button" onClick={finishEditing}>
          Done
        </button>
      </div>
    </div>
  );
}

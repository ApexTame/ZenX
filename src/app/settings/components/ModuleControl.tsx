import { memo, useCallback, useState } from 'react';
import { ResetButton } from '~/app/settings/components/inputs/ResetButton';
import ColorPicker from '~/app/settings/components/inputs/color-picker/ColorPicker';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import Slider from '~/app/settings/components/inputs/Slider';
import TextInput from '~/app/settings/components/inputs/TextInput';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { ModuleWarning } from '~/app/settings/components/ModuleWarning';
import { formatSliderValue } from '~/modules/moduleDefinition';
import type { ModuleDefinition, ValueModuleDefinition } from '~/modules/moduleDefinition';
import { previewModuleSetting, readModuleSetting, saveModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import { AdBlockerSettingIds } from '~/modules/video/ad-blocker/core/types';
import { normalizeSliderValue } from '~/app/settings/components/inputs/sliderValue';
import type { StoredSettingValue } from '~/db/moduleSettings';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { useModuleDisabled } from '~/app/settings/useModuleDisabled';
import { SettingsOption } from '~/app/settings/components/SettingsOption';
import type { SettingsModule } from '~/app/settings/settings';

interface ModuleControlProps {
  module: Exclude<SettingsModule, { control: 'EDITOR' }>;
  definitions: Record<string, ModuleDefinition>;
  notice: boolean;
  parentDisabled?: boolean;
}

function isValidValue(
  control: ValueModuleDefinition['control'],
  value: StoredSettingValue | undefined,
): value is StoredSettingValue {
  if (control === 'TOGGLE') return typeof value === 'boolean';
  if (control === 'SLIDER') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === 'string';
}

export const ModuleControl = memo(function ModuleControl({
  module,
  definitions,
  notice,
  parentDisabled = false,
}: ModuleControlProps): React.JSX.Element {
  const [warningOpen, setWarningOpen] = useState(false);
  const storedValue = useModuleSetting(module.id);
  const storedDefault = useModuleSetting(module.defaultSetting);
  const value = isValidValue(module.control, storedValue) ? storedValue : module.defaultValue;
  const rawDefault = isValidValue(module.control, storedDefault) ? storedDefault : module.defaultValue;
  const conditionDisabled = useModuleDisabled(module, definitions);
  const disabled = parentDisabled || conditionDisabled;
  const warning = module.control === 'TOGGLE' ? module.enableWarning : undefined;
  const sliderOptions = module.control === 'SLIDER' ? module.options : null;
  const defaultValue = sliderOptions
    ? normalizeSliderValue(Number(rawDefault), sliderOptions.min, sliderOptions.max, sliderOptions.step)
    : rawDefault;

  const formatSlider = useCallback(
    (nextValue: number): string => (sliderOptions ? formatSliderValue(sliderOptions, nextValue) : String(nextValue)),
    [sliderOptions],
  );

  const previewValue = useCallback(
    (nextValue: StoredSettingValue): void => previewModuleSetting(module.id, nextValue),
    [module.id],
  );

  const updateValue = useCallback(
    (nextValue: StoredSettingValue): void => {
      if (
        nextValue === true &&
        warning &&
        (!warning.acceptedSetting || readModuleSetting(warning.acceptedSetting) !== true)
      ) {
        setWarningOpen(true);
        return;
      }
      setModuleSetting(module.id, nextValue);
    },
    [module.id, warning],
  );

  const resetValue = (): void => updateValue(defaultValue);
  const changed = !Object.is(value, defaultValue);

  return (
    <SettingsOption
      module={module}
      notice={notice}
      reset={changed ? <ResetButton label={module.label} disabled={disabled} onClick={resetValue} /> : null}
    >
      {module.control === 'TOGGLE' && (
        <Toggle value={Boolean(value)} label={module.label} disabled={disabled} onChange={updateValue} />
      )}

      {module.control === 'SLIDER' && (
        <Slider
          value={Number(value)}
          label={module.label}
          min={module.options.min}
          max={module.options.max}
          step={module.options.step}
          disabled={disabled}
          formatValue={formatSlider}
          onPreview={previewValue}
          onChange={updateValue}
        />
      )}

      {module.control === 'COLOR' && (
        <ColorPicker
          value={String(value)}
          label={module.label}
          disabled={disabled}
          onPreview={previewValue}
          onChange={updateValue}
        />
      )}

      {module.control === 'SELECT' && (
        <SelectBox
          value={String(value)}
          options={module.options}
          ariaLabel={module.label}
          disabled={disabled}
          onChange={updateValue}
        />
      )}

      {module.control === 'TEXT' &&
        (module.input ? (
          <module.input
            value={String(value)}
            label={module.label}
            placeholder={module.placeholder}
            disabled={disabled}
            onChange={(nextValue) =>
              module.id === AdBlockerSettingIds.whitelist
                ? saveModuleSetting(module.id, nextValue)
                : setModuleSetting(module.id, nextValue)
            }
          />
        ) : (
          <TextInput
            settingId={module.id}
            value={String(value)}
            label={module.label}
            placeholder={module.placeholder}
            unit={module.unit}
            disabled={disabled}
            onChange={updateValue}
          />
        ))}

      {warningOpen && warning && (
        <ModuleWarning
          warning={warning}
          onCancel={() => setWarningOpen(false)}
          onConfirm={() => {
            if (warning.acceptedSetting) setModuleSetting(warning.acceptedSetting, true);
            setModuleSetting(module.id, true);
            setWarningOpen(false);
          }}
        />
      )}
    </SettingsOption>
  );
});

import { useState } from 'react';
import { ResetButton } from '~/app/settings/components/inputs/ResetButton';
import ColorPicker from '~/app/settings/components/inputs/color-picker/ColorPicker';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import Slider from '~/app/settings/components/inputs/Slider';
import TextInput from '~/app/settings/components/inputs/TextInput';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { ModuleWarning } from '~/app/settings/components/ModuleWarning';
import { formatSliderValue } from '~/modules/moduleDefinition';
import type { ModuleDefinition, ValueModuleDefinition } from '~/modules/moduleDefinition';
import { previewModuleSetting, setModuleSetting } from '~/db/moduleSettings';
import type { StoredSettingValue } from '~/db/moduleSettings';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { SettingsOption } from '~/app/settings/components/SettingsOption';
import type { SettingsModule } from '~/app/settings/settings';

interface ModuleControlProps {
  module: Exclude<SettingsModule, { control: 'EDITOR' }>;
  definitions: Record<string, ModuleDefinition>;
  notice: boolean;
}

function isValidValue(
  control: ValueModuleDefinition['control'],
  value: StoredSettingValue | undefined,
): value is StoredSettingValue {
  if (control === 'TOGGLE') return typeof value === 'boolean';
  if (control === 'SLIDER') return typeof value === 'number';
  return typeof value === 'string';
}

export function ModuleControl({ module, definitions, notice }: ModuleControlProps): React.JSX.Element {
  const [warningOpen, setWarningOpen] = useState(false);
  const storedValue = useModuleSetting(module.id);
  const storedDefault = useModuleSetting(module.defaultSetting);
  const disabledSetting = useModuleSetting(module.disabledIf?.setting);
  const value = isValidValue(module.control, storedValue) ? storedValue : module.defaultValue;
  const defaultValue = isValidValue(module.control, storedDefault) ? storedDefault : module.defaultValue;
  const disabled = module.disabledIf
    ? (disabledSetting ?? definitions[module.disabledIf.setting]?.defaultValue) === module.disabledIf.equals
    : false;

  const updateValue = (nextValue: StoredSettingValue): void => {
    if (module.control === 'TOGGLE' && nextValue === true && module.enableWarning) {
      if (module.enableWarning.permissionRequest) {
        window.postMessage(
          { type: 'permission-request', permission: module.enableWarning.permissionRequest },
          window.location.origin,
        );
      } else setWarningOpen(true);
      return;
    }
    void setModuleSetting(module.id, nextValue);
  };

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
          formatValue={(nextValue): string => formatSliderValue(module.options, nextValue)}
          onPreview={(nextValue): void => previewModuleSetting(module.id, nextValue)}
          onChange={updateValue}
        />
      )}

      {module.control === 'COLOR' && (
        <ColorPicker
          value={String(value)}
          label={module.label}
          disabled={disabled}
          onPreview={(nextValue): void => previewModuleSetting(module.id, nextValue)}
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

      {module.control === 'TEXT' && (
        <TextInput
          value={String(value)}
          label={module.label}
          placeholder={module.placeholder}
          unit={module.unit}
          disabled={disabled}
          onChange={updateValue}
        />
      )}
      {warningOpen && module.control === 'TOGGLE' && module.enableWarning && (
        <ModuleWarning
          warning={module.enableWarning}
          onCancel={() => setWarningOpen(false)}
          onConfirm={() => {
            void setModuleSetting(module.id, true);
            setWarningOpen(false);
          }}
        />
      )}
    </SettingsOption>
  );
}

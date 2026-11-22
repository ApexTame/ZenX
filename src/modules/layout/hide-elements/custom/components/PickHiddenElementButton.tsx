import EyeSlashIcon from '~/assets/Icons/ControlIcons/EyeSlashIcon';
import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  addCustomHiddenRule,
  CustomHide,
  parseCustomHiddenRules,
} from '~/modules/layout/hide-elements/custom/customHiddenElements';
import { startElementPicker } from '~/modules/layout/hide-elements/custom/elementPicker';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import { closeSettings, openSettings } from '~/store/settings';

export function PickHiddenElementButton({ disabled }: ModuleTextInputProps): React.JSX.Element {
  const count = parseCustomHiddenRules(useModuleSetting(CustomHide.data)).length;
  const atLimit = count >= CustomHide.limit;

  const startPicking = (): void => {
    closeSettings();
    startElementPicker((candidate) => {
      if (candidate) addCustomHiddenRule(candidate.rule);
      openSettings();
    });
  };

  return (
    <button
      type="button"
      className="zenx-settings-editor-button zenx-custom-hide-pick"
      disabled={disabled || atLimit}
      title={atLimit ? `Maximum of ${CustomHide.limit} hidden elements reached` : undefined}
      onClick={startPicking}
    >
      <EyeSlashIcon aria-hidden="true" />
      <span>Pick element</span>
    </button>
  );
}

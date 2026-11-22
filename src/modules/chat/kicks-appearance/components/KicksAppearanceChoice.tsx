import SelectBox from '~/app/settings/components/inputs/SelectBox';
import { ResetButton } from '~/app/settings/components/inputs/ResetButton';
import { KicksDisplayOptions } from '~/modules/chat/kicks-appearance/kicksAppearance';
import type { KicksDisplay } from '~/modules/chat/kicks-appearance/kicksAppearance';

interface KicksAppearanceChoiceProps {
  label: string;
  description: string;
  value: KicksDisplay;
  defaultValue: KicksDisplay;
  onChange: (value: KicksDisplay) => void;
}

export function KicksAppearanceChoice({
  label,
  description,
  value,
  defaultValue,
  onChange,
}: KicksAppearanceChoiceProps): React.JSX.Element {
  return (
    <div className="zenx-kicks-editor-choice">
      <div>
        <div className="zenx-kicks-editor-choice-title">
          <span>{label}</span>
          {value !== defaultValue && <ResetButton label={label} onClick={() => onChange(defaultValue)} />}
        </div>
        <span className="zenx-kicks-editor-description">{description}</span>
      </div>
      <SelectBox value={value} options={KicksDisplayOptions} ariaLabel={`${label} display`} onChange={onChange} />
    </div>
  );
}

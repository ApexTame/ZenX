import type { FocusEvent, KeyboardEvent } from 'react';

interface TextInputProps {
  value: string;
  label: string;
  placeholder?: string;
  unit?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

export default function TextInput({
  value,
  label,
  placeholder,
  unit,
  disabled,
  onChange,
}: TextInputProps): React.JSX.Element {
  const persistDraft = (event: FocusEvent<HTMLInputElement>): void => {
    const nextValue = event.currentTarget.value.replace(/[^\d.]/gu, '').trim();
    event.currentTarget.value = nextValue;
    if (nextValue !== value) onChange(nextValue);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }

    if (event.key === 'Escape') {
      event.currentTarget.value = value;
      event.currentTarget.blur();
    }
  };

  return (
    <span className="zenx-text-input-wrapper" data-unit={unit ? '' : undefined}>
      <input
        key={value}
        className="zenx-text-input"
        defaultValue={value}
        aria-label={label}
        inputMode="decimal"
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        onBlur={persistDraft}
        onKeyDown={handleKeyDown}
      />
      {unit && <span>{unit}</span>}
    </span>
  );
}

interface ToggleProps {
  value: boolean;
  label: string;
  disabled: boolean;
  onChange: (value: boolean) => void;
}

export default function Toggle({ value, label, disabled, onChange }: ToggleProps): React.JSX.Element {
  return (
    <button
      type="button"
      className="zenx-toggle"
      aria-label={label}
      aria-pressed={value}
      disabled={disabled}
      onClick={() => onChange(!value)}
    >
      <span />
    </button>
  );
}

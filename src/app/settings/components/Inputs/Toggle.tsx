interface ToggleProps {
  value: boolean;
  label: string;
  disabled: boolean;
  onChange: (value: boolean) => void;
}

export default function Toggle({ value, label, disabled, onChange }: ToggleProps): React.JSX.Element {
  return (
    <button
      className={`zenx-toggle${value ? ' active' : ''}`}
      aria-label={label}
      aria-pressed={value}
      disabled={disabled}
      onClick={() => onChange(!value)}
    >
      <span />
    </button>
  );
}

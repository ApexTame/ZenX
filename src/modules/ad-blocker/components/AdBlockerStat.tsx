interface AdBlockerStatProps {
  label: string;
  value: string;
  description: string;
}

export function AdBlockerStat({ label, value, description }: AdBlockerStatProps): React.JSX.Element {
  return (
    <div className="zenx-settings-option">
      <div className="zenx-settings-option-label">
        <span className="zenx-settings-option-name">{label}</span>
        <span>{description}</span>
      </div>
      <span className="zenx-ad-stat-value">{value}</span>
    </div>
  );
}

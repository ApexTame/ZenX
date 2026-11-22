import ResetIcon from '~/assets/Icons/ActionIcons/ResetIcon';

interface ResetButtonProps {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

export function ResetButton({ label, disabled, onClick }: ResetButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className="zenx-settings-option-reset"
      disabled={disabled}
      aria-label={`Reset ${label} to its default value`}
      title="Reset to default"
      onClick={onClick}
    >
      <ResetIcon aria-hidden="true" />
    </button>
  );
}

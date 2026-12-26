import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';

interface ClearButtonProps {
  label: string;
  onClear: () => void;
}

export function ClearButton({ label, onClear }: ClearButtonProps): React.JSX.Element {
  return (
    <button type="button" className="clear-button" aria-label={label} onClick={onClear}>
      <CloseIcon aria-hidden="true" />
    </button>
  );
}

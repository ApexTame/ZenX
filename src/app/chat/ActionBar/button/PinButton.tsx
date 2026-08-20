import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface PinButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function PinButton({ disabled, onClick }: PinButtonProps): React.JSX.Element {
  return (
    <Tooltip content="Pin" variant="chat">
      <button className="zenx-button zenx-button-pin" aria-label="Pin message" disabled={disabled} onClick={onClick}>
        <PinIcon />
      </button>
    </Tooltip>
  );
}

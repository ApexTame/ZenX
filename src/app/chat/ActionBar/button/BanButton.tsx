import BanIcon from '~/assets/Icons/ActionIcons/BanIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface BanButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function BanButton({ disabled, onClick }: BanButtonProps): React.JSX.Element {
  return (
    <Tooltip content="Ban" variant="chat">
      <button className="zenx-button zenx-button-ban" aria-label="Ban user" disabled={disabled} onClick={onClick}>
        <BanIcon />
      </button>
    </Tooltip>
  );
}

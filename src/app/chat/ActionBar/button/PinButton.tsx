import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { Tooltip } from '~/UI/Tooltip';

interface PinButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function PinButton({ disabled, onClick }: PinButtonProps): React.JSX.Element {
  const delegated = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const button = (
    <button
      type="button"
      className="zenx-button zenx-button-pin"
      aria-label="Pin message"
      data-zenx-tip={delegated ? 'Pin' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <PinIcon />
    </button>
  );
  return delegated ? (
    button
  ) : (
    <Tooltip content="Pin" variant="chat">
      {button}
    </Tooltip>
  );
}

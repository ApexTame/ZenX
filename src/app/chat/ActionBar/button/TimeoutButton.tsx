import TimeoutIcon from '~/assets/Icons/ActionIcons/TimeoutIcon';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { Tooltip } from '~/UI/Tooltip';

interface TimeoutButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function TimeoutButton({ disabled, onClick }: TimeoutButtonProps): React.JSX.Element {
  const delegated = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const button = (
    <button
      type="button"
      className="zenx-button zenx-button-timeout"
      aria-label="Timeout user"
      data-zenx-tip={delegated ? 'Timeout' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <TimeoutIcon />
    </button>
  );
  return delegated ? (
    button
  ) : (
    <Tooltip content="Timeout" variant="chat">
      {button}
    </Tooltip>
  );
}

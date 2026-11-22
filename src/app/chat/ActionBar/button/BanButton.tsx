import BanIcon from '~/assets/Icons/ActionIcons/BanIcon';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { Tooltip } from '~/UI/Tooltip';

interface BanButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function BanButton({ disabled, onClick }: BanButtonProps): React.JSX.Element {
  const delegated = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const button = (
    <button
      type="button"
      className="zenx-button zenx-button-ban"
      aria-label="Ban user"
      data-zenx-tip={delegated ? 'Ban' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <BanIcon />
    </button>
  );
  return delegated ? (
    button
  ) : (
    <Tooltip content="Ban" variant="chat">
      {button}
    </Tooltip>
  );
}

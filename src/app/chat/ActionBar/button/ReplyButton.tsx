import ReplyIcon from '~/assets/Icons/ActionIcons/ReplyIcon';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { Tooltip } from '~/UI/Tooltip';

interface ReplyButtonProps {
  onClick: () => void;
}

export function ReplyButton({ onClick }: ReplyButtonProps): React.JSX.Element {
  const delegated = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const button = (
    <button
      type="button"
      className="zenx-button zenx-button-reply"
      aria-label="Reply to message"
      data-zenx-tip={delegated ? 'Reply' : undefined}
      onClick={onClick}
    >
      <ReplyIcon />
    </button>
  );
  return delegated ? (
    button
  ) : (
    <Tooltip content="Reply" variant="chat">
      {button}
    </Tooltip>
  );
}

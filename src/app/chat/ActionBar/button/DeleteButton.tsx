import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { Tooltip } from '~/UI/Tooltip';

interface DeleteButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function DeleteButton({ disabled, onClick }: DeleteButtonProps): React.JSX.Element {
  const delegated = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const button = (
    <button
      type="button"
      className="zenx-button zenx-button-delete"
      aria-label="Delete message"
      data-zenx-tip={delegated ? 'Delete' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <DeleteIcon />
    </button>
  );
  return delegated ? (
    button
  ) : (
    <Tooltip content="Delete" variant="chat">
      {button}
    </Tooltip>
  );
}

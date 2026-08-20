import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface DeleteButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function DeleteButton({ disabled, onClick }: DeleteButtonProps): React.JSX.Element {
  return (
    <Tooltip content="Delete" variant="chat">
      <button
        className="zenx-button zenx-button-delete"
        aria-label="Delete message"
        disabled={disabled}
        onClick={onClick}
      >
        <DeleteIcon />
      </button>
    </Tooltip>
  );
}

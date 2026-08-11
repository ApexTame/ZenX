import { Trash2 } from 'lucide-react';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface DeleteButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function DeleteButton({ disabled, onClick }: DeleteButtonProps): React.JSX.Element {
  return (
    <Tooltip content="Delete message" variant="chat">
      <button
        className="zenx-button zenx-button-delete"
        aria-label="Delete message"
        disabled={disabled}
        onClick={onClick}
      >
        <Trash2 />
      </button>
    </Tooltip>
  );
}

import { Clock3 } from 'lucide-react';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface TimeoutButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function TimeoutButton({ disabled, onClick }: TimeoutButtonProps): React.JSX.Element {
  return (
    <Tooltip content="Timeout" variant="chat">
      <button
        className="zenx-button zenx-button-timeout"
        aria-label="Timeout user"
        disabled={disabled}
        onClick={onClick}
      >
        <Clock3 />
      </button>
    </Tooltip>
  );
}

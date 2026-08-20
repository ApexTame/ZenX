import ReplyIcon from '~/assets/Icons/ActionIcons/ReplyIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface ReplyButtonProps {
  onClick: () => void;
}

export function ReplyButton({ onClick }: ReplyButtonProps): React.JSX.Element {
  return (
    <Tooltip content="Reply" variant="chat">
      <button className="zenx-button zenx-button-reply" aria-label="Reply to message" onClick={onClick}>
        <ReplyIcon />
      </button>
    </Tooltip>
  );
}

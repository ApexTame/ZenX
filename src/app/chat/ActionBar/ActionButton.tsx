import type { ReactNode } from 'react';
import BanIcon from '~/assets/Icons/ActionIcons/BanIcon';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import TimeoutIcon from '~/assets/Icons/ActionIcons/TimeoutIcon';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';

interface ActionButtonProps {
  label: string;
  tooltip: string;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function ActionButton({
  label,
  tooltip,
  className,
  disabled,
  onClick,
  children,
}: ActionButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={className ? `zenx-button ${className}` : 'zenx-button'}
      aria-label={label}
      data-zenx-tip={tooltip}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

interface ModerationButtonsProps {
  message: ChatMessage;
  moderation: ModerationController;
  onDelete?: () => void;
}

export function ModerationButtons({ message, moderation, onDelete }: ModerationButtonsProps): React.JSX.Element {
  const busy = moderation.isBusy(message.id);

  return (
    <>
      {onDelete && (
        <ActionButton label="Delete message" tooltip="Delete" disabled={busy} onClick={onDelete}>
          <DeleteIcon />
        </ActionButton>
      )}
      <ActionButton label="Timeout user" tooltip="Timeout" disabled={busy} onClick={() => moderation.timeout(message)}>
        <TimeoutIcon />
      </ActionButton>
      <ActionButton label="Ban user" tooltip="Ban" disabled={busy} onClick={() => moderation.ban(message)}>
        <BanIcon />
      </ActionButton>
    </>
  );
}

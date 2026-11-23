import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ReplyIcon from '~/assets/Icons/ActionIcons/ReplyIcon';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import { ActionButton, ModerationButtons } from '~/app/chat/ActionBar/ActionButton';
import { CopyButton } from '~/app/chat/ActionBar/CopyButton';
import { useToggleSetting } from '~/composables/useModuleSetting';

interface ActionBarProps {
  message: ChatMessage;
  moderation: ModerationController;
  onDelete?: () => void;
  onPin?: () => void;
  onReply?: () => void;
}

export function ActionBar({ message, moderation, onDelete, onPin, onReply }: ActionBarProps): React.JSX.Element {
  const canModerate = moderation.canModerate(message);
  const inlineModeration = useToggleSetting(canModerate ? 'inline-moderation' : undefined);
  const busy = moderation.isBusy(message.id);

  return (
    <span className="zenx-chat-message-buttons">
      {canModerate && !inlineModeration && (
        <ModerationButtons message={message} moderation={moderation} onDelete={onDelete} />
      )}
      {canModerate && onPin && (
        <ActionButton className="zenx-button-pin" label="Pin message" tooltip="Pin" disabled={busy} onClick={onPin}>
          <PinIcon />
        </ActionButton>
      )}
      <CopyButton content={message.content} />
      {onReply && (
        <ActionButton label="Reply to message" tooltip="Reply" onClick={onReply}>
          <ReplyIcon />
        </ActionButton>
      )}
    </span>
  );
}

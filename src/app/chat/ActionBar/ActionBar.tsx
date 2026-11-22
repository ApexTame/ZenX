import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import { BanButton } from '~/app/chat/ActionBar/button/BanButton';
import { CopyButton } from '~/app/chat/ActionBar/button/CopyButton';
import { DeleteButton } from '~/app/chat/ActionBar/button/DeleteButton';
import { PinButton } from '~/app/chat/ActionBar/button/PinButton';
import { ReplyButton } from '~/app/chat/ActionBar/button/ReplyButton';
import { TimeoutButton } from '~/app/chat/ActionBar/button/TimeoutButton';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { getChatFeature } from '~/store/chatFeatures';

interface ActionBarProps {
  message: ChatMessage;
  moderation: ModerationController;
  onDelete?: () => void;
  onPin?: () => void;
  onReply?: () => void;
}

export function ActionBar({ message, moderation, onDelete, onPin, onReply }: ActionBarProps): React.JSX.Element {
  const display = useOptionalChatDisplay();
  const canModerate = moderation.canModerate(message);
  const inlineModeration = display ? display.inlineModeration : getChatFeature('inlineModeration');
  const busy = moderation.isBusy(message.id);

  return (
    <span className="zenx-chat-message-buttons">
      {canModerate && !inlineModeration && (
        <>
          {onDelete && <DeleteButton disabled={busy} onClick={onDelete} />}
          <TimeoutButton disabled={busy} onClick={() => moderation.timeout(message)} />
          <BanButton disabled={busy} onClick={() => moderation.ban(message)} />
        </>
      )}
      {canModerate && onPin && <PinButton disabled={busy} onClick={onPin} />}
      <CopyButton content={message.content} />
      {onReply && <ReplyButton onClick={onReply} />}
    </span>
  );
}

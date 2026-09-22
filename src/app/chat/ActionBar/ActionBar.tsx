import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import { BanButton } from '~/app/chat/ActionBar/button/BanButton';
import { CopyButton } from '~/app/chat/ActionBar/button/CopyButton';
import { DeleteButton } from '~/app/chat/ActionBar/button/DeleteButton';
import { PinButton } from '~/app/chat/ActionBar/button/PinButton';
import { ReplyButton } from '~/app/chat/ActionBar/button/ReplyButton';
import { TimeoutButton } from '~/app/chat/ActionBar/button/TimeoutButton';
import { useChatFeature } from '~/composables/useChatFeature';

interface ActionBarProps {
  message: ChatMessage;
  moderation: ModerationController;
  onReply?: () => void;
}

export function ActionBar({ message, moderation, onReply }: ActionBarProps): React.JSX.Element {
  const canModerate = moderation.canModerate(message);
  const inlineModeration = useChatFeature('inlineModeration');
  const busy = moderation.isBusy(message.id);

  return (
    <span className="zenx-chat-message-buttons">
      {canModerate && !inlineModeration && (
        <>
          <DeleteButton disabled={busy} onClick={() => moderation.delete(message)} />
          <TimeoutButton disabled={busy} onClick={() => moderation.timeout(message)} />
          <BanButton disabled={busy} onClick={() => moderation.ban(message)} />
        </>
      )}
      {canModerate && <PinButton disabled={busy} onClick={() => moderation.pin(message)} />}
      <CopyButton content={message.content} />
      {onReply && <ReplyButton onClick={onReply} />}
    </span>
  );
}

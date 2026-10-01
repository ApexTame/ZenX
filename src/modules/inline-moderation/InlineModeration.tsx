import { BanButton } from '~/app/chat/ActionBar/button/BanButton';
import { DeleteButton } from '~/app/chat/ActionBar/button/DeleteButton';
import { TimeoutButton } from '~/app/chat/ActionBar/button/TimeoutButton';
import { useChatFeature } from '~/composables/useChatFeature';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import '~/assets/Scss/modules/inline-moderation.scss';

interface InlineModerationProps {
  message: ChatMessage;
  moderation: ModerationController;
  onDelete?: () => void;
}

export function InlineModeration({ message, moderation, onDelete }: InlineModerationProps): React.JSX.Element | null {
  const enabled = useChatFeature('inlineModeration');
  if (!enabled || !moderation.canModerate(message)) return null;
  const busy = moderation.isBusy(message.id);

  return (
    <span className="zenx-inline-moderation">
      {onDelete && <DeleteButton disabled={busy} onClick={onDelete} />}
      <TimeoutButton disabled={busy} onClick={() => moderation.timeout(message)} />
      <BanButton disabled={busy} onClick={() => moderation.ban(message)} />
    </span>
  );
}

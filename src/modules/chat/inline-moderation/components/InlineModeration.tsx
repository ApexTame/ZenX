import { ModerationButtons } from '~/app/chat/ActionBar/ActionButton';
import { useToggleSetting } from '~/composables/useModuleSetting';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import '~/assets/Scss/modules/inline-moderation.scss';

interface InlineModerationProps {
  message: ChatMessage;
  moderation: ModerationController;
  onDelete?: () => void;
}

export function InlineModeration({ message, moderation, onDelete }: InlineModerationProps): React.JSX.Element | null {
  const enabled = useToggleSetting('inline-moderation');
  if (!enabled || !moderation.canModerate(message)) return null;

  return (
    <span className="zenx-inline-moderation">
      <ModerationButtons message={message} moderation={moderation} onDelete={onDelete} />
    </span>
  );
}

import { ModerationButtons } from '~/app/chat/ActionBar/ActionButton';
import { useToggleSetting } from '~/composables/useModuleSetting';
import '~/assets/Scss/modules/inline-moderation.scss';

type InlineModerationProps = React.ComponentProps<typeof ModerationButtons>;

export function InlineModeration({ message, moderation, onDelete }: InlineModerationProps): React.JSX.Element | null {
  const enabled = useToggleSetting('inline-moderation');
  if (!enabled || !moderation.canModerate(message)) return null;

  return (
    <span className="zenx-inline-moderation">
      <ModerationButtons message={message} moderation={moderation} onDelete={onDelete} />
    </span>
  );
}

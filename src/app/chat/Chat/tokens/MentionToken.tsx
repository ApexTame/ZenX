import { useSyncExternalStore } from 'react';
import { useChatContext, useChatInteractions } from '~/app/chat/ChatContext';
import { normalizeChatUsername } from '~/common/chat/mentions';

export function MentionToken({ username, content }: { username: string; content: string }): React.JSX.Element {
  const { timeline, settings } = useChatContext();
  const { onMentionClick } = useChatInteractions();
  const participant = useSyncExternalStore(
    (listener) => timeline.subscribeParticipant(username, listener),
    () => timeline.getParticipantName(username),
    () => timeline.getParticipantName(username),
  );
  const name = participant?.username ?? username;
  const currentUsername = settings.currentUser?.username;
  const isSelf =
    Boolean(currentUsername) && normalizeChatUsername(username) === normalizeChatUsername(currentUsername ?? '');
  const style = participant?.color ? { color: participant.color } : undefined;
  return (
    <button
      className="zenx-mention-token"
      data-clickable=""
      data-self={isSelf || undefined}
      style={style}
      aria-label={`Open ${name} user card`}
      title={`@${name}`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        onMentionClick(name, event.clientX, event.clientY);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const bounds = event.currentTarget.getBoundingClientRect();
        onMentionClick(name, bounds.left, bounds.bottom);
      }}
    >
      {content}
    </button>
  );
}

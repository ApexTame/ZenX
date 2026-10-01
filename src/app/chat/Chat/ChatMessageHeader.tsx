import type { ChatMessage } from '~/types/chat';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { ChatTimestamp } from '~/app/chat/Chat/ChatTimestamp';

export function ChatMessageHeader({ message }: { message: ChatMessage }): React.JSX.Element {
  return (
    <>
      <ChatTimestamp createdAt={message.createdAt} />
      <ChatUser sender={message.sender} />
    </>
  );
}

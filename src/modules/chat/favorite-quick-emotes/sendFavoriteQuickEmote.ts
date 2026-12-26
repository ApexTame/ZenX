import { getChannel } from '~/lib/Kick/getChannel';
import { sendChatMessage } from '~/lib/Kick/chatSender';
import type { ChatEmote } from '~/types/emotes';

interface ChatroomRequest {
  id: Promise<number>;
  controller: AbortController;
  references: number;
}

const chatroomRequests = new Map<string, ChatroomRequest>();

function retainChatroom(channelSlug: string) {
  const normalizedSlug = channelSlug.toLocaleLowerCase();
  let request = chatroomRequests.get(normalizedSlug);
  if (!request) {
    const controller = new AbortController();
    const id = getChannel(channelSlug, controller.signal).then((channel) => channel.chatroom.id);
    request = { id, controller, references: 0 };
    chatroomRequests.set(normalizedSlug, request);
    id.catch(() => {
      if (chatroomRequests.get(normalizedSlug) === request) chatroomRequests.delete(normalizedSlug);
    });
  }
  request.references++;
  return {
    id: request.id,
    release: (): void => {
      if (--request.references || chatroomRequests.get(normalizedSlug) !== request) return;
      chatroomRequests.delete(normalizedSlug);
      request.controller.abort();
    },
  };
}

export function prepareFavoriteQuickEmoteSender(channelSlug: string): () => void {
  return retainChatroom(channelSlug).release;
}

export async function sendFavoriteQuickEmote(channelSlug: string, emote: ChatEmote): Promise<void> {
  // An actual click must outlive an unmounted quick-emote bar.
  const room = retainChatroom(channelSlug);
  const chatroomId = await room.id.finally(room.release);
  await sendChatMessage(chatroomId, emote.provider === 'kick' ? `[emote:${emote.id}:${emote.name}]` : emote.name);
}

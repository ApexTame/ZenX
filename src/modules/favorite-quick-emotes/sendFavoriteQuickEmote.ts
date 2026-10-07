import { getChannel } from '~/lib/Kick/getChannel';
import { sendChatMessage } from '~/lib/Kick/chatSender';
import type { ChatEmote } from '~/types/emotes';

const chatroomRequests = new Map<string, Promise<number>>();

function getChatroomId(channelSlug: string): Promise<number> {
  const normalizedSlug = channelSlug.toLocaleLowerCase();
  const existingRequest = chatroomRequests.get(normalizedSlug);
  if (existingRequest) return existingRequest;

  const request = getChannel(channelSlug)
    .then((channel) => channel.chatroom.id)
    .catch((error: unknown) => {
      chatroomRequests.delete(normalizedSlug);
      throw error;
    });
  chatroomRequests.set(normalizedSlug, request);
  return request;
}

export async function prepareFavoriteQuickEmoteSender(channelSlug: string): Promise<void> {
  await getChatroomId(channelSlug);
}

export async function sendFavoriteQuickEmote(channelSlug: string, emote: ChatEmote): Promise<void> {
  const chatroomId = await getChatroomId(channelSlug);
  await sendChatMessage(chatroomId, emote.provider === 'kick' ? `[emote:${emote.id}:${emote.name}]` : emote.name);
}

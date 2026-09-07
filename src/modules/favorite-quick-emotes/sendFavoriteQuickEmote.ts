import { getChannel } from '~/lib/Kick/getChannel';
import { kickApiRequest } from '~/lib/Kick/request';
import type { ChatEmote } from '~/types/emotes';

interface QuickEmoteMessage {
  content: string;
  type: 'message';
  message_ref: string;
}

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

export function createQuickEmoteMessage(emote: ChatEmote, messageReference = String(Date.now())): QuickEmoteMessage {
  return {
    content: emote.provider === 'kick' ? `[emote:${emote.id}:${emote.name}]` : emote.name,
    type: 'message',
    message_ref: messageReference,
  };
}

export async function prepareFavoriteQuickEmoteSender(channelSlug: string): Promise<void> {
  await getChatroomId(channelSlug);
}

export async function sendFavoriteQuickEmote(channelSlug: string, emote: ChatEmote): Promise<void> {
  const chatroomId = await getChatroomId(channelSlug);
  await kickApiRequest(`https://kick.com/api/v2/messages/send/${chatroomId}`, {
    method: 'POST',
    body: JSON.stringify(createQuickEmoteMessage(emote)),
  });
}

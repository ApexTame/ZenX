import { filterModeratedMessages } from '~/common/chat/chatFeed';
import { getActiveModerationHides } from '~/common/chat/moderationHides';
import { getChannel, getSubscriberBadges } from '~/lib/Kick/getChannel';
import { getChatHistory } from '~/lib/Kick/getChat';
import { getCurrentUser } from '~/lib/Kick/getUser';
import { getClipReplaySource, getVodReplaySource } from '~/lib/Kick/getVideo';
import { log } from '~/lib/logger';
import type { ChatMessage } from '~/types/chat';
import type { KickRoute } from '~/types/playback';

export async function loadChatChannel(route: KickRoute, signal: AbortSignal) {
  const clip = route.kind === 'clip' ? await getClipReplaySource(route.clipId, route.channelSlug, signal) : null;
  const currentUser = route.kind === 'dashboard' ? await getCurrentUser(signal) : null;
  const slug = clip?.channelSlug ?? currentUser?.slug ?? route.channelSlug;
  if (!slug && route.kind === 'dashboard') throw new Error('Could not find your Kick dashboard channel.');
  if (!slug) throw new Error('Could not resolve the Kick channel for this replay.');

  const channelRequest = getChannel(slug, signal);
  const [channel, replaySource, subscriberBadges] = await Promise.all([
    channelRequest,
    channelRequest.then((channel) =>
      route.kind === 'vod' ? getVodReplaySource(route.videoId, channel.id, channel.slug, signal) : clip,
    ),
    getSubscriberBadges(slug, signal),
  ]);
  signal.throwIfAborted();

  let messages: ChatMessage[] = [];
  let initialMessageIds: string[] = [];
  let error: string | null = null;
  if (!replaySource) {
    try {
      const [history, hides] = await Promise.all([
        getChatHistory(channel.chatroom.channel_id, signal),
        getActiveModerationHides(channel.slug, signal),
      ]);
      initialMessageIds = history.map((message) => message.id);
      messages = filterModeratedMessages(history, hides).sort(
        (first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt),
      );
      log.info(`Chat history loaded (${messages.length} messages) (site/kick)`);
    } catch (cause) {
      signal.throwIfAborted();
      error = cause instanceof Error ? cause.message : 'Could not load chat history.';
      log.warn('Chat history unavailable (site/kick)', cause);
    }
  }
  signal.throwIfAborted();
  return { channel, replaySource, subscriberBadges, messages, initialMessageIds, error };
}

export type ChatChannel = Awaited<ReturnType<typeof loadChatChannel>>;

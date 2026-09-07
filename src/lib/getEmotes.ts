import { mergeEmotes } from '~/common/emotes';
import { getKickEmotes } from '~/lib/Kick/getEmotes';
import { getSevenTvEmotes } from '~/lib/seventv/getEmotes';
import type { ChatEmote, EmoteLoadResult } from '~/types/emotes';

export async function getEmotesWithContext(
  channelSlug: string,
  channelId: number,
  channelUserId: number,
  signal: AbortSignal,
): Promise<EmoteLoadResult> {
  const [kick, seventv] = await Promise.all([
    getKickEmotes(channelSlug, channelId, channelUserId, signal),
    getSevenTvEmotes(channelSlug, channelUserId, signal),
  ]);
  return {
    emotes: mergeEmotes(
      kick.emotes,
      seventv.emotes.map((emote) =>
        emote.scope === 'channel' && kick.channelAvatarUrl ? { ...emote, avatarUrl: kick.channelAvatarUrl } : emote,
      ),
    ),
    seventvSetId: seventv.seventvSetId,
  };
}

export async function getEmotes(
  channelSlug: string,
  channelId: number,
  channelUserId: number,
  signal: AbortSignal,
): Promise<ChatEmote[]> {
  return (await getEmotesWithContext(channelSlug, channelId, channelUserId, signal)).emotes;
}

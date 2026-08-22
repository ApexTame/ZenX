import { useEffect, useState } from 'react';
import { getChannel } from '~/lib/channel';
import { getEmotesWithContext } from '~/lib/emotes';
import { connectSeventvEmoteUpdates } from '~/lib/SeventvEvents';
import {
  applyLoadedEmoteUpdate,
  getLoadedEmoteList,
  getLoadedEmotes,
  setLoadedEmotes,
  subscribeToEmoteList,
  subscribeToEmotes,
} from '~/store/emotes';
import type { ChatEmote, EmoteMap } from '~/types/emotes';
import { log } from '~/common/logger';

interface EmoteState {
  channelSlug: string;
  emotes: ChatEmote[];
  loading: boolean;
}

export function useChannelEmotes(channelSlug: string): EmoteState {
  const [state, setState] = useState<EmoteState>({ channelSlug, emotes: [], loading: true });

  useEffect(() => {
    const controller = new AbortController();
    let disconnectUpdates: (() => void) | null = null;

    if (!channelSlug) {
      setState({ channelSlug, emotes: [], loading: false });
      return (): void => controller.abort();
    }

    async function load(): Promise<void> {
      const channel = await getChannel(channelSlug, controller.signal);
      const result = await getEmotesWithContext(channelSlug, channel.id, channel.user_id, controller.signal);
      if (controller.signal.aborted) return;
      setLoadedEmotes(result.emotes);
      setState({ channelSlug, emotes: result.emotes, loading: false });
      const kickCount = result.emotes.filter((emote) => emote.provider === 'kick').length;
      const sevenTvCount = result.emotes.filter((emote) => emote.provider === 'seventv').length;
      log.info(
        `Loaded ${result.emotes.length} emotes for ${channelSlug} (Kick: ${kickCount}, 7TV: ${sevenTvCount}) (site/kick)`,
      );

      if (!result.seventvSetId) return;
      const channelSet = result.emotes.find(
        (emote) => emote.provider === 'seventv' && emote.scope === 'channel',
      );
      disconnectUpdates = connectSeventvEmoteUpdates({
        channelSlug,
        setId: result.seventvSetId,
        setName: channelSet?.setName ?? `${channel.slug} 7TV Emotes`,
        ...(channelSet?.avatarUrl ? { avatarUrl: channelSet.avatarUrl } : {}),
        onUpdate: (update) => {
          const emotes = applyLoadedEmoteUpdate(update);
          setState({ channelSlug, emotes, loading: false });
        },
      });
    }

    void load().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      log.warn(`Unable to load emotes for ${channelSlug} (site/kick)`, error);
      setState({ channelSlug, emotes: [], loading: false });
    });
    return (): void => {
      controller.abort();
      disconnectUpdates?.();
    };
  }, [channelSlug]);

  return state.channelSlug === channelSlug ? state : { channelSlug, emotes: [], loading: true };
}

export function useLoadedEmotes(): EmoteMap {
  const [emotes, setEmotes] = useState<EmoteMap>(getLoadedEmotes);

  useEffect(() => subscribeToEmotes(setEmotes), []);
  return emotes;
}

export function useLoadedEmoteList(): ChatEmote[] {
  const [emotes, setEmotes] = useState<ChatEmote[]>(getLoadedEmoteList);

  useEffect(() => subscribeToEmoteList(setEmotes), []);
  return emotes;
}

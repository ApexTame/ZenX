import { useEffect, useState } from 'react';
import { getChannel } from '~/lib/channel';
import { getEmotes } from '~/lib/emotes';
import { getLoadedEmotes, setLoadedEmotes, subscribeToEmotes } from '~/store/emotes';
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

    async function load(): Promise<void> {
      const channel = await getChannel(channelSlug, controller.signal);
      const emotes = await getEmotes(channelSlug, channel.id, channel.user_id, controller.signal);
      if (controller.signal.aborted) return;
      setLoadedEmotes(emotes);
      setState({ channelSlug, emotes, loading: false });
      const kickCount = emotes.filter((emote) => emote.provider === 'kick').length;
      const sevenTvCount = emotes.filter((emote) => emote.provider === 'seventv').length;
      log.info(
        `Loaded ${emotes.length} emotes for ${channelSlug} (Kick: ${kickCount}, 7TV: ${sevenTvCount}) (site/kick)`,
      );
    }

    void load().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      log.warn(`Unable to load emotes for ${channelSlug} (site/kick)`, error);
      setState({ channelSlug, emotes: [], loading: false });
    });
    return (): void => controller.abort();
  }, [channelSlug]);

  return state.channelSlug === channelSlug ? state : { channelSlug, emotes: [], loading: true };
}

export function useLoadedEmotes(): EmoteMap {
  const [emotes, setEmotes] = useState<EmoteMap>(getLoadedEmotes);

  useEffect(() => subscribeToEmotes(setEmotes), []);
  return emotes;
}

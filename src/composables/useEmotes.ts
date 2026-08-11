import { useEffect, useState } from 'react';
import { mergeEmotes } from '~/common/emotes';
import { getChannel } from '~/lib/channel';
import { getEmotes, getOtherChannelEmotes } from '~/lib/emotes';
import { getLoadedEmotes, setLoadedEmotes, subscribeToEmotes } from '~/store/emotes';
import type { ChatEmote, EmoteMap } from '~/types/emotes';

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

      const otherChannels = await getOtherChannelEmotes(channelSlug, controller.signal);
      if (controller.signal.aborted || !otherChannels.length) return;
      const allEmotes = mergeEmotes(emotes, otherChannels);
      setLoadedEmotes(allEmotes);
      setState({ channelSlug, emotes: allEmotes, loading: false });
    }

    void load().catch(() => {
      if (!controller.signal.aborted) setState({ channelSlug, emotes: [], loading: false });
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

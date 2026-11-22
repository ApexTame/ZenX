import { useEffect, useMemo, useState } from 'react';
import { useEmoteLoadState, useLoadedEmoteList } from '~/composables/useEmotes';
import { getChannel } from '~/lib/Kick/getChannel';
import { getKickEmotes } from '~/lib/Kick/getEmotes';
import { getSevenTvChannelEmotes, getSevenTvGlobalEmotes } from '~/lib/seventv/getEmotes';
import { isSubscriberEmote } from '~/modules/chat/auto-messages/autoMessageEmotes';
import type { ChatEmote } from '~/types/emotes';

type EmoteSource = 'kick' | 'seventvChannel' | 'seventvGlobal';

interface EmoteResult {
  channel: string;
  useCurrent: boolean;
  emotes: ChatEmote[];
  loading: boolean;
  error: string | null;
}

export function useAutoMessageEmotes(channel: string) {
  const loaded = useLoadedEmoteList();
  const current = useEmoteLoadState();
  const useCurrent = current.channelSlug === channel;
  const [result, setResult] = useState<EmoteResult>({
    channel,
    useCurrent,
    emotes: [],
    loading: true,
    error: null,
  });
  const available = result.channel === channel && result.useCurrent === useCurrent ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    const sources: Record<EmoteSource, ChatEmote[]> = { kick: [], seventvChannel: [], seventvGlobal: [] };
    const pending = new Set<EmoteSource>(['seventvChannel', 'seventvGlobal']);
    if (!useCurrent) pending.add('kick');
    const failures = new Set<EmoteSource>();
    const complete = (source: EmoteSource, emotes: ChatEmote[] = [], failed = false): void => {
      if (controller.signal.aborted) return;
      sources[source] = emotes;
      pending.delete(source);
      if (failed) failures.add(source);
      const availableEmotes = [...sources.kick, ...sources.seventvChannel, ...sources.seventvGlobal];
      setResult({
        channel,
        useCurrent,
        emotes: availableEmotes,
        loading: pending.size > 0,
        error:
          availableEmotes.length || pending.size
            ? null
            : failures.size
              ? 'Could not load emotes. Switch to Write and back to Emotes to try again.'
              : 'No emotes are available for this channel.',
      });
    };
    const timer = window.setTimeout(() => {
      void getSevenTvGlobalEmotes(signal).then(
        (data) => complete('seventvGlobal', data.emotes),
        () => complete('seventvGlobal', [], true),
      );
      void getChannel(channel, signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          void getSevenTvChannelEmotes(channel, data.user_id, signal).then(
            (data) => complete('seventvChannel', data.emotes),
            () => complete('seventvChannel', [], true),
          );
          if (!useCurrent) {
            void getKickEmotes(
              {
                fallbackScope: 'channel',
                channelSlug: channel,
                channelId: data.id,
                channelUserId: data.user_id,
                canUseSubscriberOnly: false,
              },
              signal,
            ).then(
              (data) => complete('kick', [...(data.globalEmotes ?? []), ...(data.channelEmotes ?? [])]),
              () => complete('kick', [], true),
            );
          }
        })
        .catch(() => {
          complete('seventvChannel', [], true);
          if (!useCurrent) complete('kick', [], true);
        });
    }, 250);
    return (): void => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [channel, useCurrent]);

  const emotes = useMemo(() => {
    const kick = (useCurrent ? loaded : (available?.emotes ?? [])).filter((emote) => emote.provider === 'kick');
    const fetchedKickIds = new Set(kick.map(({ id }) => id));
    const subscriptions = loaded.filter((emote) => isSubscriberEmote(emote) && !fetchedKickIds.has(emote.id));
    const seventv = available?.emotes.filter((emote) => emote.provider === 'seventv') ?? [];
    return [...kick, ...subscriptions, ...seventv].filter((emote) => !emote.locked);
  }, [useCurrent, loaded, available]);
  return {
    emotes,
    loading: !available || available.loading || (useCurrent && current.loading),
    error: emotes.length ? null : (available?.error ?? null),
  };
}

import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { loadChatChannel } from '~/common/chat/chatChannel';
import type { ChatChannel } from '~/common/chat/chatChannel';
import { createChatTimeline } from '~/common/chat/chatTimeline';
import { connectLiveChat } from '~/common/chat/liveChat';
import { setMessageModeration, setUserModeration } from '~/common/chat/chatFeed';
import { useChatSettings } from '~/composables/chat/useChatSettings';
import { useChatKeywordModeration } from '~/composables/chat/useChatKeywordModeration';
import { useModeration } from '~/composables/useModeration';
import { useReplayChat } from '~/composables/useReplayChat';
import { log } from '~/lib/logger';
import type { ChatConnectionStatus, ChatMessage, ChatModerationState } from '~/types/chat';
import type { KickRoute } from '~/types/playback';

export function useChatSession(route: KickRoute) {
  const [sessionRoute] = useState(route);
  const [timeline] = useState(createChatTimeline);
  const [loaded, setLoaded] = useState<ChatChannel | null>(null);
  const [channelAttempt, setChannelAttempt] = useState(0);
  const [status, setStatus] = useState<{ loading: boolean; error: string | null; connection: ChatConnectionStatus }>({
    loading: true,
    error: null,
    connection: 'idle',
  });
  const settings = useChatSettings();
  const retryChannel = useCallback((): void => {
    if (loaded || status.loading || !status.error) return;
    setStatus({ loading: true, error: null, connection: 'idle' });
    setChannelAttempt((attempt) => attempt + 1);
  }, [loaded, status.error, status.loading]);
  const channel = loaded?.channel;
  const channelSlug = loaded?.replaySource?.channelSlug ?? channel?.slug ?? route.channelSlug;
  const markModerated = useCallback(
    (message: ChatMessage, state: ChatModerationState | null): void => {
      timeline.update((items) =>
        state === 'deleted'
          ? setMessageModeration(items, message.id, state)
          : setUserModeration(items, message.sender, state),
      );
    },
    [timeline],
  );
  const moderation = useModeration(channelSlug, channel?.chatroom.id ?? null, channel?.user_id ?? null, markModerated);
  const prepareMessage = useChatKeywordModeration(channelSlug, settings.keywordRules, moderation);
  const handleMessage = useEffectEvent(prepareMessage);
  const handleReplayAppend = useCallback(
    (messages: ChatMessage[], limit: number): void => {
      timeline.appendMessages(messages, limit);
    },
    [timeline],
  );
  const handleReplayReplace = useCallback(
    (messages: ChatMessage[]): void => {
      timeline.replaceMessages(messages);
    },
    [timeline],
  );
  const handleReplayLoading = useCallback((loading: boolean): void => {
    // Cached rows can still arrive after a terminal fetch error. Only the request lifecycle clears it.
    setStatus((current) =>
      current.loading === loading && current.error === null ? current : { ...current, loading, error: null },
    );
  }, []);
  const handleReplayError = useCallback((error: string): void => {
    setStatus((current) => ({ ...current, loading: false, error }));
  }, []);
  const replay = useReplayChat({
    enabled: sessionRoute.kind === 'vod' || sessionRoute.kind === 'clip',
    isVod: sessionRoute.kind === 'vod',
    replayId:
      sessionRoute.kind === 'vod' ? sessionRoute.videoId : sessionRoute.kind === 'clip' ? sessionRoute.clipId : '',
    source: loaded?.replaySource ?? null,
    channelId: channel?.chatroom.channel_id ?? null,
    historyLimit: settings.performance.historyLimit,
    onAppend: handleReplayAppend,
    onReplace: handleReplayReplace,
    onLoadingChange: handleReplayLoading,
    onError: handleReplayError,
  });
  useEffect(() => {
    const controller = new AbortController();
    loadChatChannel(sessionRoute, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        timeline.replaceMessages(next.messages);
        setLoaded(next);
        setStatus({
          loading: Boolean(next.replaySource),
          error: next.error,
          connection: next.replaySource ? 'idle' : 'connecting',
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        log.error('Chat session failed to load (site/kick)', error);
        setStatus({
          loading: false,
          error: error instanceof Error ? error.message : 'Could not load chat.',
          connection: 'idle',
        });
      });
    return (): void => controller.abort();
  }, [channelAttempt, sessionRoute, timeline]);
  useEffect(() => {
    if (!loaded || loaded.replaySource) return;
    return connectLiveChat({
      channel: loaded,
      timeline,
      prepareMessage: handleMessage,
      onConnectionChange: (connection) =>
        setStatus((current) => ({
          ...current,
          connection,
          error: connection === 'connected' || connection === 'fallback' ? null : current.error,
        })),
      onRecovery: () => setStatus((current) => ({ ...current, error: null })),
    });
  }, [loaded, timeline]);
  const state = useMemo(
    () => ({
      loading: status.loading,
      error: status.error,
      connectionStatus: status.connection,
      channelSlug,
      chatroomId: channel?.chatroom.id ?? null,
      channelId: channel?.id ?? null,
      historyChannelId: channel?.chatroom.channel_id ?? null,
      broadcasterId: channel?.user_id ?? null,
      subscriptionEnabled: channel?.subscription_enabled === true,
      subscriberBadges: loaded?.subscriberBadges ?? [],
      replaySource: loaded?.replaySource ?? null,
    }),
    [channel, channelSlug, loaded, status.connection, status.error, status.loading],
  );
  return useMemo(
    () => ({
      state,
      timeline,
      settings,
      moderation,
      retryChannel,
      loadPreviousReplayMessages: replay.loadPrevious,
      replayVideo: replay.video,
      replayClock: replay.clock,
    }),
    [moderation, replay.clock, replay.loadPrevious, replay.video, retryChannel, settings, state, timeline],
  );
}

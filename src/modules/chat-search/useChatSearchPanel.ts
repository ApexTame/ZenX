import { useEffect, useState, useSyncExternalStore } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { asRecord } from '~/common/objects';
import { getNativePlayer } from '~/composables/usePlayerHost';
import type { ChatMessage } from '~/types/chat';
import type { ChatSearchStore } from '~/modules/chat-search/chatSearchStore';
import type { SearchQuery } from '~/modules/chat-search/chatSearchIndex';

interface SeekPlayer {
  seekTo: (seconds: number) => void;
  getHTMLVideoElement: () => HTMLVideoElement;
}

function isSeekPlayer(value: unknown): value is SeekPlayer {
  const player = asRecord(value);
  return typeof player?.seekTo === 'function' && typeof player.getHTMLVideoElement === 'function';
}

function seekVideo(video: HTMLVideoElement, seconds: number): void {
  const time = Math.max(0, Math.min(video.duration, seconds));
  const player = getNativePlayer(video, isSeekPlayer);
  if (player) player.seekTo(time);
  else video.currentTime = time;
}

function formatSearchTime(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function parseSearchTime(value: string): number | null {
  if (!value.trim()) return null;
  if (!/^\d+(?::[0-5]\d){0,2}$/.test(value.trim())) return NaN;
  return value
    .trim()
    .split(':')
    .reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

export interface SearchMessage {
  message: ChatMessage;
  time: string;
  seconds: number | null;
}

export type SearchTab = 'search' | 'users' | 'stats';

export function useChatSearchPanel(store: ChatSearchStore) {
  const { state, replayVideo, isVod, settings, host } = useChatContext();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [query, setQuery] = useState(store.getQuery);
  const [tab, setTab] = useState<SearchTab>('search');
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [duration, setDuration] = useState(replayVideo?.duration ?? 0);
  const [copyNotice, setCopyNotice] = useState<{ x: number; y: number; text: string } | null>(null);
  const [timestampFormatter] = useState(
    () => new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );
  const source = state.replaySource;
  const offset = source ? source.startedAt + source.offsetSeconds * 1_000 : 0;
  const from = parseSearchTime(fromInput) ?? 0;
  const to = parseSearchTime(toInput) ?? duration;
  const rangeValid =
    !isVod || (Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from && to <= duration);
  const ready =
    !isVod ||
    (!snapshot.loading &&
      (snapshot.limitReached ||
        (snapshot.range !== null &&
          snapshot.range.from <= offset + from * 1_000 &&
          snapshot.range.to >= offset + to * 1_000)));

  useEffect(() => {
    if (!replayVideo) return;
    const update = (): void => setDuration(replayVideo.duration);
    replayVideo.addEventListener('durationchange', update);
    update();
    return (): void => replayVideo.removeEventListener('durationchange', update);
  }, [replayVideo]);

  useEffect(() => {
    if (!rangeValid) return;
    store.setQuery({
      ...query,
      from: isVod ? offset + from * 1_000 : 0,
      to: isVod ? offset + to * 1_000 : Number.MAX_SAFE_INTEGER,
    });
  }, [query, store, from, to, offset, isVod, rangeValid]);

  useEffect(() => {
    if (!isVod || !rangeValid || !source || !state.historyChannelId) return;
    const channelId = state.historyChannelId;
    // Range edits settle before starting another background request.
    const timer = setTimeout(() => void store.loadVod(channelId, source, from, to), 300);
    return (): void => {
      clearTimeout(timer);
      store.cancel();
    };
  }, [store, isVod, rangeValid, state.historyChannelId, source, from, to]);

  useEffect(() => {
    if (!copyNotice) return;
    const timer = setTimeout(() => setCopyNotice(null), 1_800);
    const dismiss = (): void => setCopyNotice(null);
    document.addEventListener('pointerdown', dismiss);
    return (): void => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [copyNotice]);

  const changeQuery = (patch: Partial<SearchQuery>): void => {
    setQuery((current) => ({ ...current, ...patch, contextId: patch.contextId ?? null }));
  };
  const selectContext = (id: string | null): void => changeQuery({ contextId: id });
  const filterStat = (field: 'username' | 'emote', name: string): void => {
    changeQuery(field === 'emote' ? { text: name } : { username: name });
    setTab('search');
  };
  const seek = (seconds: number): void => {
    if (replayVideo && Number.isFinite(seconds)) seekVideo(replayVideo, seconds);
  };
  const copy = (message: ChatMessage, x: number, y: number): void => {
    const position = {
      x: Math.max(8, Math.min(x + 8, window.innerWidth - 180)),
      y: Math.max(8, Math.min(y + 8, window.innerHeight - 40)),
    };
    void navigator.clipboard.writeText(message.content).then(
      () => setCopyNotice({ ...position, text: 'Copied' }),
      () => setCopyNotice({ ...position, text: 'Could not copy' }),
    );
  };
  const getMessages = (ids: string[]): SearchMessage[] =>
    ids.flatMap((id) => {
      const message = store.getMessage(id);
      if (!message) return [];
      const seconds = source ? (Date.parse(message.createdAt) - offset) / 1_000 : null;
      const time =
        seconds === null ? timestampFormatter.format(new Date(message.createdAt)) : formatSearchTime(seconds);
      return [{ message, time, seconds }];
    });
  const retry = (): void => {
    if (rangeValid && source && state.historyChannelId) void store.loadVod(state.historyChannelId, source, from, to);
  };

  return {
    query,
    snapshot,
    tab,
    channel: state.channelSlug,
    emotes: settings.emotes,
    messages: getMessages(snapshot.results.ids),
    context: getMessages(snapshot.results.contextIds),
    copyNotice,
    pageDocument: host.ownerDocument,
    isVod,
    range: { from, to, valid: rangeValid },
    ready,
    vod: isVod
      ? {
          from: fromInput,
          to: toInput,
          endLabel: Number.isFinite(duration) ? formatSearchTime(duration) : 'hh:mm:ss',
          setFrom: (value: string): void => {
            store.cancel();
            setFromInput(value);
            changeQuery({});
          },
          setTo: (value: string): void => {
            store.cancel();
            setToInput(value);
            changeQuery({});
          },
        }
      : null,
    setTab,
    changeQuery,
    selectContext,
    filterStat,
    seek,
    copy,
    retry,
  };
}

export type ChatSearchPanelState = ReturnType<typeof useChatSearchPanel>;

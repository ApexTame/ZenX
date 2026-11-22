import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { createVodChatSearch } from '~/modules/chat/chat-search/vodChatSearch';
import {
  createChatSearchIndex,
  initialSearchQuery,
  runChatSearchWorker,
} from '~/modules/chat/chat-search/chatSearchIndex';
import type { SearchQuery, SearchRequest, SearchResults } from '~/modules/chat/chat-search/chatSearchIndex';

const messageLimit = 200_000;
const emptyResults: SearchResults = {
  ids: [],
  contextIds: [],
  total: 0,
  indexed: 0,
  start: 0,
  users: [],
  emotes: [],
  error: null,
};

export interface ChatSearchSnapshot {
  results: SearchResults;
  loading: boolean;
  progress: number;
  limitReached: boolean;
  error: string | null;
  range: { from: number; to: number } | null;
}

/** One chat session owns its corpus, worker and cancellable replay loader. */
export function createChatSearchStore() {
  const messages = new Map<string, ChatMessage>();
  const pending = new Map<string, ChatMessage>();
  const listeners = new Set<() => void>();
  const renderedMessages = new Map<string, ChatMessage | undefined>();
  let snapshot: ChatSearchSnapshot = {
    results: emptyResults,
    loading: false,
    progress: 0,
    limitReached: false,
    error: null,
    range: null,
  };
  let worker: Worker | null = null;
  let unsubscribe: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  let active = false;
  let inFlight = false;
  let failed = false;
  let query = initialSearchQuery;
  let queryChanged = true;
  let visibleRange = { start: 0, count: 40 };
  let windowRange = { start: 0, count: 256 };
  let buffered: SearchResults | null = null;
  let windowChanged = true;
  let emoteNames: string[] = [];
  let emotesChanged = true;
  let exporting = false;
  let fetching = false;
  let vodRange: { key: string; from: number; to: number } | null = null;

  const publish = (next: Partial<ChatSearchSnapshot>): void => {
    snapshot = { ...snapshot, ...next };
    listeners.forEach((listener) => listener());
  };
  const stopWorker = (): void => {
    worker?.terminate();
    worker = null;
    inFlight = false;
    if (watchdog) clearTimeout(watchdog);
    watchdog = null;
  };
  const failWorker = (): void => {
    stopWorker();
    failed = true;
    queryChanged = true;
    exporting = false;
    publish({ results: { ...snapshot.results, error: 'Search took too long. Try a shorter phrase.' } });
  };
  const download = (ids: string[]): void => {
    const records = ids.flatMap((id) => {
      const message = messages.get(id);
      return message ? [message] : [];
    });
    const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zenx-chat-search.json';
    link.click();
    URL.revokeObjectURL(url);
  };
  const retainRows = (ids: string[], previous: string[]): string[] =>
    ids.length === previous.length &&
    ids.every((id, index) => id === previous[index] && messages.get(id) === renderedMessages.get(id))
      ? previous
      : ids;
  const showRows = (results: SearchResults): SearchResults => {
    const last = Math.max(results.start, results.start + results.ids.length - visibleRange.count);
    const start = Math.min(Math.max(visibleRange.start, results.start), last);
    const offset = start - results.start;
    const ids = retainRows(results.ids.slice(offset, offset + visibleRange.count), snapshot.results.ids);
    const contextIds = retainRows(results.contextIds, snapshot.results.contextIds);
    renderedMessages.clear();
    for (const id of [...ids, ...contextIds]) renderedMessages.set(id, messages.get(id));
    return { ...results, start, ids, contextIds };
  };
  const createWorker = (): void => {
    const url = URL.createObjectURL(
      new Blob([`(${runChatSearchWorker.toString()})(${createChatSearchIndex.toString()});`], {
        type: 'text/javascript',
      }),
    );
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    queryChanged = true;
    emotesChanged = true;
    windowChanged = true;
    messages.forEach((message, id) => pending.set(id, message));
    worker.onmessage = (event: MessageEvent<SearchResults>): void => {
      if (watchdog) clearTimeout(watchdog);
      watchdog = null;
      inFlight = false;
      const { exportIds, ...results } = event.data;
      buffered = queryChanged ? null : results;
      if (exportIds && exporting) {
        download(exportIds);
        exporting = false;
      }
      if (!active) {
        if (exporting) schedule(0);
        return;
      }
      const finished = !fetching && !pending.size && !queryChanged && !windowChanged && !emotesChanged;
      publish({ results: showRows(results), ...(finished ? { loading: false } : {}) });
      if (pending.size || queryChanged || windowChanged || emotesChanged || exporting)
        schedule(windowChanged ? 0 : 200);
    };
    worker.onerror = failWorker;
  };
  const flush = (): void => {
    timer = null;
    if ((!active && !exporting) || inFlight) return;
    try {
      if (!worker) createWorker();
      const send = (request: SearchRequest): void => worker?.postMessage(request);
      if (pending.size) {
        send({
          type: 'ingest',
          documents: [...pending.values()].map((message) => ({
            id: message.id,
            content: message.content,
            username: message.sender.username,
            time: Date.parse(message.createdAt),
          })),
        });
        pending.clear();
        buffered = null;
      }
      if (emotesChanged) {
        send({ type: 'emotes', names: emoteNames });
        emotesChanged = false;
      }
      if (windowChanged) {
        send({ type: 'window', ...windowRange });
        windowChanged = false;
      }
      if (queryChanged) {
        send({ type: 'query', query });
        queryChanged = false;
      } else send({ type: exporting ? 'export' : 'results' });
      inFlight = true;
      watchdog = setTimeout(failWorker, 2_000);
    } catch {
      failWorker();
    }
  };
  const schedule = (delay = 200): void => {
    if (!active && !exporting) return;
    if (delay === 0 && timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!failed && !timer && !inFlight) timer = setTimeout(flush, delay);
  };
  const ingest = (next: ChatMessage[]): void => {
    for (const message of next) {
      if (vodRange) {
        const time = Date.parse(message.createdAt);
        if (!(time >= vodRange.from && time <= vodRange.to)) continue;
      }
      if (messages.get(message.id) === message) continue;
      if (!messages.has(message.id) && messages.size >= messageLimit) {
        if (!snapshot.limitReached) publish({ limitReached: true });
        continue;
      }
      messages.set(message.id, message);
      pending.set(message.id, message);
    }
    if (pending.size) schedule();
  };
  const replay = createVodChatSearch({
    onMessages: ingest,
    onProgress: (next) => {
      fetching = next.loading ?? fetching;
      publish({ ...next, loading: fetching || (!next.error && !failed && (pending.size > 0 || inFlight)) });
      if (!fetching && pending.size) schedule(0);
    },
    isFull: () => snapshot.limitReached,
  });

  return {
    getSnapshot: (): ChatSearchSnapshot => snapshot,
    getQuery: (): SearchQuery => query,
    getMessage: (id: string): ChatMessage | undefined => messages.get(id),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    start(timeline: ChatTimeline): () => void {
      unsubscribe = timeline.subscribeMessages(ingest);
      if (messages.size) schedule();
      return (): void => {
        active = false;
        unsubscribe?.();
        unsubscribe = null;
        replay.cancel();
        if (timer) clearTimeout(timer);
        timer = null;
        stopWorker();
        pending.clear();
        exporting = false;
      };
    },
    setActive(next: boolean): void {
      if (active === next) return;
      active = next;
      if (active) schedule(0);
      else {
        if (!exporting && timer) {
          clearTimeout(timer);
          timer = null;
        }
        replay.cancel();
      }
    },
    setQuery(next: SearchQuery): void {
      const filtersChanged =
        next.text !== query.text ||
        next.username !== query.username ||
        next.from !== query.from ||
        next.to !== query.to;
      if (filtersChanged || next.newestFirst !== query.newestFirst) {
        buffered = null;
        visibleRange = { start: 0, count: visibleRange.count };
        windowRange = { start: 0, count: 256 };
        windowChanged = true;
      }
      failed = false;
      query = next;
      queryChanged = true;
      schedule(filtersChanged ? 200 : 0);
    },
    setEmotes(names: string[]): void {
      emoteNames = names;
      emotesChanged = true;
      schedule();
    },
    setWindow(start: number, count: number): void {
      if (visibleRange.start === start && visibleRange.count === count) return;
      visibleRange = { start, count };
      const end = buffered ? buffered.start + buffered.ids.length : 0;
      if (buffered && start >= buffered.start && Math.min(buffered.total, start + count) <= end)
        publish({ results: showRows(buffered) });
      // Refill before scrolling reaches the edge, without mounting the extra rows.
      if (
        !buffered ||
        (start < buffered.start + 32 && buffered.start > 0) ||
        (start + count > end - 32 && end < buffered.total)
      ) {
        windowRange = { start: Math.max(0, start - 96), count: Math.max(256, count + 192) };
        windowChanged = true;
        schedule(0);
      }
    },
    export(): void {
      exporting = true;
      schedule();
    },
    cancel: replay.cancel,
    loadVod(channelId: number, source: ReplaySource, from: number, to: number): Promise<void> {
      if (!active) return Promise.resolve();
      const beginning = source.startedAt + (source.offsetSeconds + from) * 1_000;
      const ending = source.startedAt + (source.offsetSeconds + to) * 1_000;
      const key = `${channelId}:${beginning}:${ending}`;
      if (vodRange?.key !== key) {
        replay.reset();
        if (timer) clearTimeout(timer);
        timer = null;
        stopWorker();
        vodRange = { key, from: beginning, to: ending };
        messages.clear();
        pending.clear();
        renderedMessages.clear();
        buffered = null;
        exporting = false;
        failed = false;
        visibleRange = { start: 0, count: visibleRange.count };
        windowRange = { start: 0, count: 256 };
        publish({ results: emptyResults, range: null, progress: 0, error: null, limitReached: false });
      }
      return replay.load(channelId, source, from, to);
    },
  };
}

export type ChatSearchStore = ReturnType<typeof createChatSearchStore>;

import type { ChatTimeline } from '~/common/chat/chatTimeline';
import {
  EmptySearchResults,
  InitialSearchQuery,
  InitialSessionSnapshot,
} from '~/modules/chat/chat-search/core/searchTypes';
import type {
  SearchDocument,
  SearchQuery,
  SearchResults,
  SearchSessionSnapshot,
  SearchSyncRequest,
  SearchWindow,
  StoredMessage,
} from '~/modules/chat/chat-search/core/searchTypes';
import { SearchWorkerClient } from '~/modules/chat/chat-search/core/searchWorker';
import { VodChatLoader } from '~/modules/chat/chat-search/core/vodLoader';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

const MessageLimit = 200_000;
const QueryDebounceMs = 50;
const LiveBatchDebounceMs = 120;
const DefaultBufferCount = 256;
const BufferRefillMargin = 32;
const BufferOverscan = 96;

interface PendingSync {
  documents: Map<string, StoredMessage>;
  emotes: string[] | null;
  window: SearchWindow | null;
  query: SearchQuery | null;
  statsEnabled: boolean | null;
  export: boolean;
}

function createPendingSync(): PendingSync {
  return { documents: new Map(), emotes: null, window: null, query: null, statsEnabled: null, export: false };
}

function downloadMessagesAsJson(records: ChatMessage[]): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zenx-chat-search.json';
  link.click();
  URL.revokeObjectURL(url);
}

/** Keeps a prefetched slice of worker IDs so scrolling stays synchronous between refills. */
class ResultWindowCache {
  private visible: SearchWindow = { start: 0, count: 40 };
  private buffered: SearchResults | null = null;
  private readonly rendered = new Map<string, ChatMessage | undefined>();

  resetVisibleStart(): SearchWindow {
    this.buffered = null;
    this.visible = { start: 0, count: this.visible.count };
    return { start: 0, count: DefaultBufferCount };
  }

  clear(): void {
    this.buffered = null;
    this.rendered.clear();
    this.visible = { start: 0, count: this.visible.count };
  }

  storeBuffer(results: SearchResults | null): void {
    this.buffered = results;
  }

  updateVisible(
    next: SearchWindow,
    current: SearchResults,
    lookup: (id: string) => StoredMessage | undefined,
  ): { immediate: SearchResults | null; refill: SearchWindow | null } {
    if (this.visible.start === next.start && this.visible.count === next.count) {
      return { immediate: null, refill: null };
    }
    this.visible = next;

    const bufferEnd = this.buffered ? this.buffered.start + this.buffered.ids.length : 0;
    const covered =
      this.buffered !== null &&
      next.start >= this.buffered.start &&
      Math.min(this.buffered.total, next.start + next.count) <= bufferEnd;

    const immediate = covered ? this.project(this.buffered!, current, lookup) : null;
    const nearStart =
      this.buffered !== null && next.start < this.buffered.start + BufferRefillMargin && this.buffered.start > 0;
    const nearEnd =
      this.buffered !== null &&
      next.start + next.count > bufferEnd - BufferRefillMargin &&
      bufferEnd < this.buffered.total;

    const refill =
      !this.buffered || nearStart || nearEnd
        ? {
            start: Math.max(0, next.start - BufferOverscan),
            count: Math.max(DefaultBufferCount, next.count + BufferOverscan * 2),
          }
        : null;

    return { immediate, refill };
  }

  project(
    source: SearchResults,
    previous: SearchResults,
    lookup: (id: string) => StoredMessage | undefined,
  ): SearchResults {
    const maxStart = Math.max(source.start, source.start + source.ids.length - this.visible.count);
    const start = Math.min(Math.max(this.visible.start, source.start), maxStart);
    const offset = start - source.start;

    const ids = this.retain(source.ids.slice(offset, offset + this.visible.count), previous.ids, lookup);
    const contextIds = this.retain(source.contextIds, previous.contextIds, lookup);

    this.rendered.clear();
    for (const id of ids) this.rendered.set(id, lookup(id)?.message);
    for (const id of contextIds) this.rendered.set(id, lookup(id)?.message);

    return { ...source, start, ids, contextIds };
  }

  private retain(ids: string[], previous: string[], lookup: (id: string) => StoredMessage | undefined): string[] {
    const unchanged =
      ids.length === previous.length &&
      ids.every((id, index) => id === previous[index] && lookup(id)?.message === this.rendered.get(id));
    return unchanged ? previous : ids;
  }
}

/** Coordinates the chat corpus, worker search sync, virtualized result window, and VOD loader. */
export class ChatSearchSession {
  private readonly corpus = new Map<string, StoredMessage>();
  private readonly listeners = new Set<() => void>();
  private readonly windowCache = new ResultWindowCache();
  private readonly worker: SearchWorkerClient;
  private readonly vodLoader: VodChatLoader;

  private pending = createPendingSync();
  private snapshot: SearchSessionSnapshot = InitialSessionSnapshot;
  private query: SearchQuery = InitialSearchQuery;
  private emoteNames: string[] = [];
  private statsEnabled = false;
  private active = false;
  private failed = false;
  private vodFetching = false;
  private vodSpan: { key: string; from: number; to: number } | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.worker = new SearchWorkerClient({
      onResult: (results) => this.handleWorkerResult(results),
      onError: () => this.handleWorkerError(),
    });
    this.vodLoader = new VodChatLoader({
      onMessages: (batch) => this.ingest(batch),
      onProgress: (progress) => this.handleVodProgress(progress),
      isFull: () => this.snapshot.limitReached,
    });
  }

  readonly getSnapshot = (): SearchSessionSnapshot => this.snapshot;

  readonly getQuery = (): SearchQuery => this.query;

  readonly getMessage = (id: string): StoredMessage | undefined => this.corpus.get(id);

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  readonly attach = (timeline: ChatTimeline): (() => void) => {
    const unsubscribe = timeline.subscribeMessages((batch) => this.ingest(batch));
    if (this.corpus.size > 0 && this.active) this.schedule(0);
    return (): void => {
      this.active = false;
      unsubscribe();
      this.vodLoader.cancel();
      this.clearTimer();
      this.worker.terminate();
      this.pending = createPendingSync();
    };
  };

  readonly setActive = (active: boolean): void => {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      this.schedule(0);
      return;
    }
    if (!this.pending.export) this.clearTimer();
    this.vodLoader.cancel();
  };

  readonly setStatsEnabled = (enabled: boolean): void => {
    if (this.statsEnabled === enabled) return;
    this.statsEnabled = enabled;
    this.pending.statsEnabled = enabled;
    if (enabled) this.schedule(0);
  };

  readonly setEmotes = (names: string[]): void => {
    if (names.length === this.emoteNames.length && names.every((name, i) => name === this.emoteNames[i])) return;
    this.emoteNames = names;
    this.pending.emotes = names;
    if (this.statsEnabled) this.schedule(LiveBatchDebounceMs);
  };

  readonly setQuery = (next: SearchQuery): void => {
    const textChanged = next.text !== this.query.text;
    const userChanged = next.username !== this.query.username;
    const rangeChanged = next.from !== this.query.from || next.to !== this.query.to;
    const sortChanged = next.newestFirst !== this.query.newestFirst;
    const filtersChanged = textChanged || userChanged || rangeChanged;

    if (filtersChanged || sortChanged) {
      this.pending.window = this.windowCache.resetVisibleStart();
    }

    this.failed = false;
    this.query = next;
    this.pending.query = next;

    const cleared = (textChanged && !next.text) || (userChanged && !next.username);
    this.schedule(!filtersChanged || rangeChanged || cleared ? 0 : QueryDebounceMs);
  };

  readonly setWindow = (start: number, count: number): void => {
    const { immediate, refill } = this.windowCache.updateVisible(
      { start, count },
      this.snapshot.results,
      this.getMessage,
    );
    if (immediate) this.publish({ results: immediate });
    if (refill) {
      this.pending.window = refill;
      this.schedule(0);
    }
  };

  readonly export = (): void => {
    this.pending.export = true;
    this.schedule(0);
  };

  readonly cancelVod = (): void => {
    this.vodLoader.cancel();
  };

  readonly loadVod = (channelId: number, source: ReplaySource, from: number, to: number): Promise<void> => {
    if (!this.active) return Promise.resolve();
    const beginning = source.startedAt + (source.offsetSeconds + from) * 1_000;
    const ending = source.startedAt + (source.offsetSeconds + to) * 1_000;
    const key = `${channelId}:${beginning}:${ending}`;

    if (this.vodSpan?.key !== key) this.resetForVod({ key, from: beginning, to: ending });
    return this.vodLoader.load(channelId, source, from, to);
  };

  private publish(patch: Partial<SearchSessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private clearTimer(): void {
    if (!this.flushTimer) return;
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
  }

  private hasPending(): boolean {
    const p = this.pending;
    return (
      p.documents.size > 0 ||
      p.emotes !== null ||
      p.window !== null ||
      p.query !== null ||
      p.statsEnabled !== null ||
      p.export
    );
  }

  private schedule(delay = LiveBatchDebounceMs): void {
    if (!this.active && !this.pending.export) return;
    if (delay === 0) this.clearTimer();
    if (!this.failed && !this.flushTimer && !this.worker.inFlight) {
      this.flushTimer = setTimeout(() => this.flush(), delay);
    }
  }

  private flush(): void {
    this.flushTimer = null;
    if ((!this.active && !this.pending.export) || this.worker.inFlight) return;

    const request = this.consumePendingRequest();
    if (!this.worker.send(request)) return;
    if (request.documents?.length) this.windowCache.storeBuffer(null);
  }

  private consumePendingRequest(): SearchSyncRequest {
    const seeding = !this.worker.alive;
    const request: SearchSyncRequest = { type: 'sync' };

    const docsSource = seeding ? this.corpus : this.pending.documents;
    if (docsSource.size > 0) {
      const documents: SearchDocument[] = [];
      for (const { message, time } of docsSource.values()) {
        documents.push({ id: message.id, content: message.content, username: message.sender.username, time });
      }
      request.documents = documents;
    }

    if (seeding) {
      if (this.emoteNames.length > 0) request.emotes = this.emoteNames;
      request.statsEnabled = this.statsEnabled;
      request.window = this.pending.window ?? { start: 0, count: DefaultBufferCount };
      request.query = this.query;
    } else {
      if (this.pending.emotes !== null) request.emotes = this.pending.emotes;
      if (this.pending.statsEnabled !== null) request.statsEnabled = this.pending.statsEnabled;
      if (this.pending.window !== null) request.window = this.pending.window;
      if (this.pending.query !== null) request.query = this.pending.query;
    }

    if (this.pending.export) request.export = true;
    this.pending = createPendingSync();
    return request;
  }

  private handleWorkerResult(payload: SearchResults): void {
    const { exportIds, ...results } = payload;
    this.windowCache.storeBuffer(this.pending.query ? null : results);

    if (exportIds) {
      const records: ChatMessage[] = [];
      for (const id of exportIds) {
        const stored = this.corpus.get(id);
        if (stored) records.push(stored.message);
      }
      downloadMessagesAsJson(records);
    }

    if (!this.active) {
      if (this.pending.export) this.schedule(0);
      return;
    }

    const done = !this.vodFetching && !this.hasPending();
    const projected = this.windowCache.project(results, this.snapshot.results, this.getMessage);
    this.publish({ results: projected, ...(done ? { loading: false } : {}) });

    if (this.hasPending()) {
      const immediate = this.pending.window !== null || this.pending.statsEnabled !== null || this.pending.export;
      this.schedule(immediate ? 0 : this.pending.query ? QueryDebounceMs : LiveBatchDebounceMs);
    }
  }

  private handleWorkerError(): void {
    this.failed = true;
    this.pending.query = this.query;
    this.pending.export = false;
    this.publish({ results: { ...this.snapshot.results, error: 'Search took too long. Try a shorter phrase.' } });
  }

  private handleVodProgress(progress: Partial<SearchSessionSnapshot>): void {
    this.vodFetching = progress.loading ?? this.vodFetching;
    const indexing = !progress.error && !this.failed && (this.pending.documents.size > 0 || this.worker.inFlight);
    this.publish({ ...progress, loading: this.vodFetching || indexing });
    if (!this.vodFetching && (this.pending.documents.size > 0 || !this.worker.alive)) this.schedule(0);
  }

  private resetForVod(span: { key: string; from: number; to: number }): void {
    this.vodLoader.reset();
    this.clearTimer();
    this.worker.terminate();
    this.vodSpan = span;
    this.corpus.clear();
    this.pending = createPendingSync();
    this.windowCache.clear();
    this.failed = false;
    this.publish({ results: EmptySearchResults, range: null, progress: 0, error: null, limitReached: false });
  }

  private ingest(incoming: ChatMessage[]): void {
    let added = false;
    for (const message of incoming) {
      const existing = this.corpus.get(message.id);
      if (existing?.message === message) continue;

      const time = Date.parse(message.createdAt);
      if (this.vodSpan && !(time >= this.vodSpan.from && time <= this.vodSpan.to)) continue;
      if (!existing && this.corpus.size >= MessageLimit) {
        if (!this.snapshot.limitReached) this.publish({ limitReached: true });
        continue;
      }

      const entry: StoredMessage = { message, time };
      this.corpus.set(message.id, entry);
      if (this.worker.alive) this.pending.documents.set(message.id, entry);
      added = true;
    }

    if (added && this.active) this.schedule(LiveBatchDebounceMs);
  }
}

export function createChatSearchSession(): ChatSearchSession {
  return new ChatSearchSession();
}

import type {
  SearchDocument,
  SearchQuery,
  SearchResults,
  SearchSyncRequest,
} from '~/modules/chat/chat-search/core/searchTypes';

/** Self-contained factory so the exact index runs inside a Blob Web Worker without page dependencies. */
export function createChatSearchIndex() {
  type IndexedDoc = SearchDocument & {
    lower: string;
    userKey: string;
    words: string[];
    nativeEmotes: string[];
  };

  type CachedStats = Pick<SearchResults, 'users' | 'emotes' | 'emoteTokens'>;

  const ZeroWidthPattern = /[\u200B\u2060\uFEFF]/g;
  const EmotePattern = /\[emote:(?:[^:\]]+:([^\]]+)|[^\]]+)\]/g;
  const WhitespacePattern = /\s+/;
  const TopLimit = 20;
  const ContextRadius = 3;

  const normalizeUser = (value: string): string => {
    const trimmed = value.trim();
    return (trimmed.startsWith('@') ? trimmed.slice(1) : trimmed).toLowerCase();
  };

  const compareDocs = (a: IndexedDoc, b: IndexedDoc): number =>
    a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const lowerBound = (list: IndexedDoc[], before: (doc: IndexedDoc) => boolean): number => {
    let low = 0;
    let high = list.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (before(list[mid])) low = mid + 1;
      else high = mid;
    }
    return low;
  };

  const mergeSorted = (existing: IndexedDoc[], additions: IndexedDoc[], replaced: Set<string> | null): IndexedDoc[] => {
    const hasReplaced = replaced !== null && replaced.size > 0;
    if (!hasReplaced && (!existing.length || !additions.length || compareDocs(existing.at(-1)!, additions[0]) < 0)) {
      for (const doc of additions) existing.push(doc);
      return existing;
    }

    const merged: IndexedDoc[] = [];
    let left = 0;
    let right = 0;
    while (left < existing.length || right < additions.length) {
      if (hasReplaced && left < existing.length && replaced.has(existing[left].id)) {
        left += 1;
        continue;
      }
      if (right < additions.length && (left >= existing.length || compareDocs(additions[right], existing[left]) < 0)) {
        merged.push(additions[right++]);
      } else {
        merged.push(existing[left++]);
      }
    }
    return merged;
  };

  const adjustCount = (map: Map<string, number>, key: string, delta: number): void => {
    const next = (map.get(key) ?? 0) + delta;
    if (next > 0) map.set(key, next);
    else map.delete(key);
  };

  const selectTop = (map: Map<string, number>, limit = TopLimit): [string, number][] => {
    const top: [string, number][] = [];
    for (const [key, count] of map) {
      if (count <= 0) continue;
      if (top.length === limit) {
        const last = top[limit - 1];
        if (count < last[1] || (count === last[1] && key >= last[0])) continue;
      }

      let slot = top.length < limit ? top.length : limit - 1;
      while (slot > 0) {
        const previous = top[slot - 1];
        if (count < previous[1] || (count === previous[1] && key >= previous[0])) break;
        slot -= 1;
      }

      if (top.length < limit) top.push([key, count]);
      for (let i = top.length - 1; i > slot; i -= 1) top[i] = top[i - 1];
      top[slot] = [key, count];
    }
    return top;
  };

  class ChatSearchIndex {
    private readonly docs = new Map<string, IndexedDoc>();
    private readonly byUser = new Map<string, IndexedDoc[]>();
    private readonly userCounts = new Map<string, number>();
    private readonly wordCounts = new Map<string, number>();
    private readonly nativeEmoteCounts = new Map<string, number>();
    private readonly nativeEmoteTokens = new Map<string, string>();

    private ordered: IndexedDoc[] = [];
    private matches: IndexedDoc[] = [];
    private orderRevision = 0;
    private emoteNames = new Set<string>();
    private query: SearchQuery = {
      text: '',
      username: '',
      newestFirst: false,
      from: 0,
      to: Number.MAX_SAFE_INTEGER,
      contextId: null,
    };
    private needle = '';
    private userFilter = '';
    private windowStart = 0;
    private windowCount = 40;
    private statsEnabled = false;
    private cachedStats: CachedStats | null = null;

    process(request: SearchSyncRequest): SearchResults {
      if (request.documents?.length || request.removedIds?.length)
        this.ingest(request.documents ?? [], request.removedIds);
      if (request.emotes) {
        this.cachedStats = null;
        this.emoteNames = new Set(request.emotes);
      }
      if (request.statsEnabled !== undefined) this.statsEnabled = request.statsEnabled;
      if (request.window) {
        this.windowStart = Math.max(0, request.window.start);
        this.windowCount = Math.max(1, request.window.count);
      }
      if (request.query) this.applyQuery(request.query);

      const visibleStart = Math.min(this.windowStart, Math.max(0, this.matches.length - 1));
      const sliceStart = this.query.newestFirst
        ? Math.max(0, this.matches.length - visibleStart - this.windowCount)
        : visibleStart;
      const sliceEnd = this.query.newestFirst ? this.matches.length - visibleStart : sliceStart + this.windowCount;
      const page = this.matches.slice(sliceStart, sliceEnd);
      if (this.query.newestFirst) page.reverse();

      const stats = this.readStats();
      const response: SearchResults = {
        ids: page.map((doc) => doc.id),
        orderRevision: this.orderRevision,
        contextIds: this.readContextIds(),
        total: this.matches.length,
        indexed: this.docs.size,
        uniqueUsers: this.userCounts.size,
        start: visibleStart,
        users: stats.users,
        emotes: stats.emotes,
        emoteTokens: stats.emoteTokens,
        error: null,
      };
      if (request.export) response.exportIds = this.matches.map((doc) => doc.id);
      return response;
    }

    private parse(source: SearchDocument): IndexedDoc {
      const raw = source.content;
      const cleaned =
        raw.includes('\u200B') || raw.includes('\u2060') || raw.includes('\uFEFF')
          ? raw.replace(ZeroWidthPattern, '')
          : raw;

      const nativeEmotes: string[] = [];
      let text = cleaned;
      let wordSource = cleaned;

      if (cleaned.includes('[emote:')) {
        const textParts: string[] = [];
        const wordParts: string[] = [];
        let cursor = 0;
        EmotePattern.lastIndex = 0;

        for (let match = EmotePattern.exec(cleaned); match; match = EmotePattern.exec(cleaned)) {
          if (match.index > cursor) {
            const chunk = cleaned.slice(cursor, match.index);
            textParts.push(chunk);
            wordParts.push(chunk);
          }
          if (match[1]) {
            nativeEmotes.push(match[1]);
            if (!this.nativeEmoteTokens.has(match[1])) this.nativeEmoteTokens.set(match[1], match[0]);
            textParts.push(match[1]);
          } else {
            textParts.push(match[0]);
          }
          wordParts.push(' ');
          cursor = match.index + match[0].length;
        }

        if (cursor > 0) {
          if (cursor < cleaned.length) {
            const tail = cleaned.slice(cursor);
            textParts.push(tail);
            wordParts.push(tail);
          }
          text = textParts.join('');
          wordSource = wordParts.join('');
        }
      }

      return {
        ...source,
        lower: text.toLowerCase(),
        userKey: normalizeUser(source.username),
        words: wordSource.split(WhitespacePattern).filter(Boolean),
        nativeEmotes,
      };
    }

    private countDoc(doc: IndexedDoc, delta: number): void {
      adjustCount(this.userCounts, doc.username, delta);
      for (const word of doc.words) adjustCount(this.wordCounts, word, delta);
      for (const name of doc.nativeEmotes) adjustCount(this.nativeEmoteCounts, name, delta);
    }

    private matchesQuery(doc: IndexedDoc): boolean {
      if (doc.time < this.query.from || doc.time > this.query.to) return false;
      if (this.userFilter && doc.userKey !== this.userFilter) return false;
      return !this.needle || doc.lower.includes(this.needle);
    }

    private ingest(incoming: SearchDocument[], removedIds: string[] = []): void {
      const batch = new Map<string, IndexedDoc>();
      const replaced = new Set<string>();
      const replacedByUser = new Map<string, Set<string>>();

      const remove = (doc: IndexedDoc): void => {
        replaced.add(doc.id);
        const bucket = replacedByUser.get(doc.userKey) ?? new Set<string>();
        bucket.add(doc.id);
        replacedByUser.set(doc.userKey, bucket);
        this.countDoc(doc, -1);
      };
      for (const id of removedIds) {
        const previous = this.docs.get(id);
        if (!previous) continue;
        remove(previous);
        this.docs.delete(id);
      }

      for (const source of incoming) {
        if (!Number.isFinite(source.time)) continue;
        const previous = this.docs.get(source.id);
        if (
          previous &&
          previous.content === source.content &&
          previous.username === source.username &&
          previous.time === source.time
        )
          continue;

        if (previous) remove(previous);

        const doc = this.parse(source);
        this.docs.set(source.id, doc);
        batch.set(source.id, doc);
        this.countDoc(doc, 1);
      }

      if (!batch.size && !replaced.size) return;
      this.cachedStats = null;

      const additions = [...batch.values()].sort(compareDocs);
      const addedByUser = new Map<string, IndexedDoc[]>();
      const matchedAdditions: IndexedDoc[] = [];

      for (const doc of additions) {
        const bucket = addedByUser.get(doc.userKey);
        if (bucket) bucket.push(doc);
        else addedByUser.set(doc.userKey, [doc]);
        if (this.matchesQuery(doc)) matchedAdditions.push(doc);
      }

      const touchedUsers = new Set([...addedByUser.keys(), ...replacedByUser.keys()]);
      for (const userKey of touchedUsers) {
        const merged = mergeSorted(
          this.byUser.get(userKey) ?? [],
          addedByUser.get(userKey) ?? [],
          replacedByUser.get(userKey) ?? null,
        );
        if (merged.length) this.byUser.set(userKey, merged);
        else this.byUser.delete(userKey);
      }

      const replacedSet = replaced.size ? replaced : null;
      const last = this.matches.at(-1);
      if (replacedSet || (last && matchedAdditions.length && compareDocs(last, matchedAdditions[0]) >= 0)) {
        this.orderRevision += 1;
      }
      this.ordered = mergeSorted(this.ordered, additions, replacedSet);
      this.matches = mergeSorted(this.matches, matchedAdditions, replacedSet);
    }

    private applyQuery(next: SearchQuery): void {
      const prevNeedle = this.needle;
      const prevUser = this.userFilter;
      const prevFrom = this.query.from;
      const prevTo = this.query.to;
      const nextNeedle = next.text.toLowerCase();
      const nextUser = normalizeUser(next.username);

      const filtersChanged =
        prevNeedle !== nextNeedle || prevUser !== nextUser || prevFrom !== next.from || prevTo !== next.to;

      this.query = next;
      this.needle = nextNeedle;
      this.userFilter = nextUser;
      if (!filtersChanged) return;

      this.recomputeMatches(prevNeedle, prevUser, prevFrom, prevTo);
      this.windowStart = 0;
    }

    private recomputeMatches(prevNeedle: string, prevUser: string, prevFrom: number, prevTo: number): void {
      const canNarrow =
        prevNeedle.length > 0 &&
        this.needle.includes(prevNeedle) &&
        this.query.from >= prevFrom &&
        this.query.to <= prevTo &&
        (this.userFilter === prevUser || prevUser === '');

      const bucket = this.userFilter ? (this.byUser.get(this.userFilter) ?? []) : this.ordered;
      const narrowExisting = canNarrow && this.matches.length <= bucket.length;
      const source = narrowExisting ? this.matches : bucket;

      if (!source.length) {
        this.matches = [];
        return;
      }

      const start = this.query.from > 0 ? lowerBound(source, (doc) => doc.time < this.query.from) : 0;
      const end =
        this.query.to < Number.MAX_SAFE_INTEGER
          ? lowerBound(source, (doc) => doc.time <= this.query.to)
          : source.length;
      if (start >= end) {
        this.matches = [];
        return;
      }

      const checkUser = narrowExisting && this.userFilter !== prevUser;
      if (!this.needle && !checkUser) {
        this.matches = source.slice(start, end);
        return;
      }

      const next: IndexedDoc[] = [];
      for (let i = start; i < end; i += 1) {
        const doc = source[i];
        if (checkUser && doc.userKey !== this.userFilter) continue;
        if (!this.needle || doc.lower.includes(this.needle)) next.push(doc);
      }
      this.matches = next;
    }

    private readContextIds(): string[] {
      const target = this.query.contextId ? this.docs.get(this.query.contextId) : null;
      if (!target) return [];
      const pos = lowerBound(this.ordered, (doc) => compareDocs(doc, target) < 0);
      return this.ordered.slice(Math.max(0, pos - ContextRadius), pos + ContextRadius + 1).map((doc) => doc.id);
    }

    private readStats(): CachedStats {
      if (!this.statsEnabled) return { users: [], emotes: [], emoteTokens: {} };
      if (!this.cachedStats) {
        const emoteCounts = new Map(this.nativeEmoteCounts);
        for (const name of this.emoteNames) {
          const uses = this.wordCounts.get(name);
          if (uses) adjustCount(emoteCounts, name, uses);
        }
        const emotes = selectTop(emoteCounts);
        const emoteTokens: Record<string, string> = {};
        for (const [name] of emotes) {
          const token = this.nativeEmoteTokens.get(name);
          if (token) emoteTokens[name] = token;
        }
        this.cachedStats = { users: selectTop(this.userCounts), emotes, emoteTokens };
      }
      return this.cachedStats;
    }
  }

  return new ChatSearchIndex();
}

export function runChatSearchWorker(factory: typeof createChatSearchIndex): void {
  const index = factory();
  self.postMessage('ready');
  self.onmessage = (event: MessageEvent<SearchSyncRequest>): void => {
    self.postMessage(index.process(event.data));
  };
}

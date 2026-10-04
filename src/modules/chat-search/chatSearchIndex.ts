export interface SearchDocument {
  id: string;
  content: string;
  username: string;
  time: number;
}

export interface SearchQuery {
  text: string;
  username: string;
  newestFirst: boolean;
  from: number;
  to: number;
  contextId: string | null;
}

export interface SearchResults {
  ids: string[];
  contextIds: string[];
  total: number;
  indexed: number;
  start: number;
  users: [string, number][];
  emotes: [string, number][];
  error: string | null;
  exportIds?: string[];
}

export type SearchRequest =
  | { type: 'ingest'; documents: SearchDocument[] }
  | { type: 'emotes'; names: string[] }
  | { type: 'query'; query: SearchQuery }
  | { type: 'window'; start: number; count: number }
  | { type: 'results' }
  | { type: 'export' };

export const initialSearchQuery: SearchQuery = {
  text: '',
  username: '',
  newestFirst: false,
  from: 0,
  to: Number.MAX_SAFE_INTEGER,
  contextId: null,
};

/** Self-contained so the same index can run in a worker without page dependencies. */
export function createChatSearchIndex() {
  type IndexedDocument = SearchDocument & { lower: string; words: string[]; nativeEmotes: string[] };
  const documents = new Map<string, IndexedDocument>();
  let ordered: IndexedDocument[] = [];
  let matches: IndexedDocument[] = [];
  const users = new Map<string, number>();
  const words = new Map<string, number>();
  const nativeEmotes = new Map<string, number>();
  let emoteNames = new Set<string>();
  let query: SearchQuery = {
    text: '',
    username: '',
    newestFirst: false,
    from: 0,
    to: Number.MAX_SAFE_INTEGER,
    contextId: null,
  };
  let windowStart = 0;
  let windowCount = 40;
  let statistics: Pick<SearchResults, 'users' | 'emotes'> | null = null;
  const compare = (a: IndexedDocument, b: IndexedDocument): number => a.time - b.time || a.id.localeCompare(b.id);
  const position = (list: IndexedDocument[], document: IndexedDocument): number => {
    let left = 0,
      right = list.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (compare(list[middle], document) < 0) left = middle + 1;
      else right = middle;
    }
    return left;
  };
  const merge = (list: IndexedDocument[], additions: IndexedDocument[], replaced: Set<string>): IndexedDocument[] => {
    if (!replaced.size && (!list.length || !additions.length || compare(list.at(-1)!, additions[0]) < 0)) {
      for (const document of additions) list.push(document);
      return list;
    }
    const merged: IndexedDocument[] = [];
    let existing = 0;
    let added = 0;
    while (existing < list.length || added < additions.length) {
      if (existing < list.length && replaced.has(list[existing].id)) {
        existing += 1;
        continue;
      }
      if (added < additions.length && (existing >= list.length || compare(additions[added], list[existing]) < 0))
        merged.push(additions[added++]);
      else merged.push(list[existing++]);
    }
    return merged;
  };
  const count = (map: Map<string, number>, key: string, change: number): void => {
    const value = (map.get(key) ?? 0) + change;
    if (value) map.set(key, value);
    else map.delete(key);
  };
  const countDocument = (document: IndexedDocument, change: number): void => {
    count(users, document.username, change);
    document.words.forEach((word) => count(words, word, change));
    document.nativeEmotes.forEach((name) => count(nativeEmotes, name, change));
  };
  const accepts = (document: IndexedDocument): boolean => {
    if (document.time < query.from || document.time > query.to) return false;
    if (query.username && document.username.toLowerCase() !== query.username.trim().replace(/^@/, '').toLowerCase())
      return false;
    return document.lower.includes(query.text.toLowerCase());
  };
  const top = (map: Map<string, number>): [string, number][] =>
    [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20);

  return {
    process(request: SearchRequest): SearchResults | null {
      if (request.type === 'ingest') {
        const batch = new Map<string, IndexedDocument>();
        const replaced = new Set<string>();
        for (const source of request.documents) {
          const previous = documents.get(source.id);
          if (
            previous &&
            previous.content === source.content &&
            previous.username === source.username &&
            previous.time === source.time
          )
            continue;
          if (previous) {
            replaced.add(source.id);
            countDocument(previous, -1);
          }
          const names: string[] = [];
          const text = source.content
            .replace(/[\u200B\u2060\uFEFF]/g, '')
            .replace(/\[emote:[^:\]]+:([^\]]+)\]/g, (_, name: string) => {
              names.push(name);
              return name;
            });
          const document = {
            ...source,
            lower: text.toLowerCase(),
            words: source.content
              .replace(/\[emote:[^\]]+\]/g, ' ')
              .replace(/[\u200B\u2060\uFEFF]/g, '')
              .split(/\s+/)
              .filter(Boolean),
            nativeEmotes: names,
          };
          documents.set(source.id, document);
          batch.set(source.id, document);
          countDocument(document, 1);
        }
        if (!batch.size) return null;
        statistics = null;
        const additions = [...batch.values()].sort(compare);
        ordered = merge(ordered, additions, replaced);
        matches = merge(matches, additions.filter(accepts), replaced);
        return null;
      }
      if (request.type === 'emotes') {
        statistics = null;
        emoteNames = new Set(request.names);
        return null;
      }
      if (request.type === 'window') {
        windowStart = Math.max(0, request.start);
        windowCount = Math.max(1, request.count);
        return null;
      }
      if (request.type === 'query') {
        const changed =
          query.text !== request.query.text ||
          query.username !== request.query.username ||
          query.from !== request.query.from ||
          query.to !== request.query.to;
        query = request.query;
        if (changed) {
          matches = ordered.filter(accepts);
          windowStart = 0;
        }
      }
      const visibleStart = Math.min(windowStart, Math.max(0, matches.length - 1));
      const start = query.newestFirst ? Math.max(0, matches.length - visibleStart - windowCount) : visibleStart;
      const end = query.newestFirst ? matches.length - visibleStart : start + windowCount;
      const selected = matches.slice(start, end);
      if (query.newestFirst) selected.reverse();
      const context = query.contextId ? documents.get(query.contextId) : null;
      const contextPosition = context ? position(ordered, context) : -1;
      if (!statistics) {
        const emoteCounts = new Map(nativeEmotes);
        for (const name of emoteNames) {
          const uses = words.get(name);
          if (uses) count(emoteCounts, name, uses);
        }
        statistics = { users: top(users), emotes: top(emoteCounts) };
      }
      return {
        ids: selected.map((document) => document.id),
        contextIds:
          contextPosition < 0
            ? []
            : ordered.slice(Math.max(0, contextPosition - 3), contextPosition + 4).map((document) => document.id),
        total: matches.length,
        indexed: documents.size,
        start: visibleStart,
        ...statistics,
        error: null,
        ...(request.type === 'export' ? { exportIds: matches.map((document) => document.id) } : {}),
      };
    },
  };
}

export function runChatSearchWorker(factory: typeof createChatSearchIndex): void {
  const index = factory();
  self.onmessage = (event: MessageEvent<SearchRequest>): void => {
    const result = index.process(event.data);
    if (result) self.postMessage(result);
  };
}

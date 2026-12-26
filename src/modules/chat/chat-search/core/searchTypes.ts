import type { ChatMessage } from '~/types/chat';

export type SearchTab = 'search' | 'transcript' | 'users' | 'stats';
export type SearchTimeMode = 'vod' | 'local';
export type UserLookupScope = 'channel' | 'global';

export interface SearchDocument {
  id: string;
  content: string;
  username: string;
  time: number;
}

export interface SearchWindow {
  start: number;
  count: number;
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
  orderRevision: number;
  contextIds: string[];
  total: number;
  indexed: number;
  uniqueUsers: number;
  start: number;
  users: [string, number][];
  emotes: [string, number][];
  emoteTokens: Record<string, string>;
  error: string | null;
  exportIds?: string[];
}

export interface SearchSyncRequest {
  type: 'sync';
  documents?: SearchDocument[];
  removedIds?: string[];
  emotes?: string[];
  window?: SearchWindow;
  query?: SearchQuery;
  statsEnabled?: boolean;
  export?: boolean;
}

export interface StoredMessage {
  message: ChatMessage;
  time: number;
}

export interface SearchMessage {
  message: ChatMessage;
  time: string;
  seconds: number | null;
}

export interface VodSearchProgress {
  loading: boolean;
  progress: number;
  error: string | null;
  range: { from: number; to: number } | null;
}

export interface SearchSessionSnapshot extends VodSearchProgress {
  results: SearchResults;
  limitReached: boolean;
}

export const InitialSearchQuery: SearchQuery = {
  text: '',
  username: '',
  newestFirst: false,
  from: 0,
  to: Number.MAX_SAFE_INTEGER,
  contextId: null,
};

export const EmptySearchResults: SearchResults = {
  ids: [],
  orderRevision: 0,
  contextIds: [],
  total: 0,
  indexed: 0,
  uniqueUsers: 0,
  start: 0,
  users: [],
  emotes: [],
  emoteTokens: {},
  error: null,
};

export const InitialSessionSnapshot: SearchSessionSnapshot = {
  results: EmptySearchResults,
  loading: false,
  progress: 0,
  limitReached: false,
  error: null,
  range: null,
};

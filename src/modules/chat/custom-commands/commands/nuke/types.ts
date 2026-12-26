export type NukeAction = 'ban' | 'delete' | 'timeout';

export type NukeProtectRoles = 'mods' | 'vips' | 'subs';

export interface NukeDefaults {
  action: NukeAction;
  timeoutMinutes: number;
  pastSeconds: number;
  futureSeconds: number;
  reason: string;
  protectRoles: NukeProtectRoles;
}

export interface NukeRequest {
  action: NukeAction;
  timeoutMinutes: number;
  pattern: string;
  pastSeconds: number;
  futureSeconds: number;
  reason: string;
  protectRoles: NukeProtectRoles;
}

export interface NukeEnteredTokens {
  pattern: string;
  action: string;
  time: string;
}

export type NukeParsedCommand =
  | { kind: 'run'; request: NukeRequest; entered: NukeEnteredTokens; error: null }
  | { kind: 'stop'; id: number | null; error: null }
  | { kind: 'status'; error: null }
  | { kind: 'undo'; id: number | null; error: null }
  | { kind: 'error'; error: string; entered: NukeEnteredTokens };

export interface NukePreviewCounts {
  userCount: number;
  messageCount: number;
  protectedCount: number;
  sampleUsers: string[];
}

export interface NukePreview extends NukePreviewCounts {
  request: NukeRequest;
  error: string | null;
  getSnapshot: () => NukePreviewCounts;
  subscribe: (listener: () => void) => () => void;
}

export interface NukeWatchSnapshot {
  id: number;
  action: NukeAction;
  timeoutMinutes: number;
  pattern: string;
  startedAt: number;
  watchUntil: number;
  succeeded: number;
  failed: number;
  pending: number;
  rateLimited: boolean;
}

export interface NukeUndoSummary {
  id: number;
  pattern: string;
  action: Exclude<NukeAction, 'delete'>;
  count: number;
  createdAt: number;
}

export interface NukeSnapshot {
  watches: NukeWatchSnapshot[];
  undoStack: NukeUndoSummary[];
  undoing: boolean;
}

export const EmptyNukeSnapshot: NukeSnapshot = {
  watches: [],
  undoStack: [],
  undoing: false,
};

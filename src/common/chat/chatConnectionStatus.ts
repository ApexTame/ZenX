import type { ChatConnectionStatus } from '~/types/chat';

export type ChatStatusKind = 'loading' | 'connecting' | 'reconnecting' | 'offline' | 'error';

interface ChatStatusInput {
  loading: boolean;
  error: string | null;
  online: boolean;
  connection: ChatConnectionStatus;
}

export interface ChatStatusDetails {
  kind: ChatStatusKind;
  label: string;
}

export function getChatStatus({ loading, error, online, connection }: ChatStatusInput): ChatStatusDetails | null {
  if (!online) return { kind: 'offline', label: 'No internet connection' };
  if (error) return { kind: 'error', label: `Chat failed: ${error}` };
  if (loading) return { kind: 'loading', label: 'Loading chat' };
  if (connection === 'connecting') return { kind: 'connecting', label: 'Connecting to chat' };
  if (connection === 'reconnecting') return { kind: 'reconnecting', label: 'Reconnecting to chat' };
  return null;
}

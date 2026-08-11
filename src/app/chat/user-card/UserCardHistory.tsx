import { LoaderCircle } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  formatUserCardDate,
  getPrependScrollTop,
  getUserCardDateKey,
  shouldLoadOlderMessages,
} from '~/common/userCard';
import type { KickChatSender } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';
import type { UserCardMessage } from '~/types/userCard';
import { Badges } from '~/app/chat/badges/Badges';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';

interface UserCardHistoryProps {
  sender: KickChatSender;
  messages: UserCardMessage[];
  emotes: EmoteMap;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

function getModerationLabel(message: UserCardMessage): string | null {
  if (message.moderationState === 'deleted') return '(Deleted)';
  if (message.moderationState === 'banned') return '(Banned)';
  if (message.moderationState === 'timedout') return '(Timed out)';
  return null;
}

interface ScrollSnapshot {
  height: number;
  messageCount: number;
  top: number;
}

interface MessageGroup {
  key: string;
  label: string;
  live: boolean;
  messages: UserCardMessage[];
}

export function UserCardHistory({
  sender,
  messages,
  emotes,
  loading,
  loadingMore,
  hasMore,
  onLoadMore,
}: UserCardHistoryProps): React.JSX.Element {
  const messagesElement = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const loadPending = useRef(false);
  const scrollSnapshot = useRef<ScrollSnapshot | null>(null);
  const groups = useMemo(() => {
    const grouped: MessageGroup[] = [];
    messages.forEach((message) => {
      const key = message.session ? 'live' : getUserCardDateKey(message.createdAt);
      const previous = grouped.at(-1);
      if (previous?.key === key) {
        previous.messages.push(message);
        return;
      }
      grouped.push({
        key,
        label: message.session ? 'Live' : formatUserCardDate(key),
        live: message.session === true,
        messages: [message],
      });
    });
    return grouped;
  }, [messages]);

  useLayoutEffect(() => {
    const element = messagesElement.current;
    if (!element || loading) return;

    if (!initialized.current && messages.length > 0) {
      element.scrollTop = element.scrollHeight;
      initialized.current = true;
      return;
    }

    const snapshot = scrollSnapshot.current;
    if (!snapshot || snapshot.messageCount === messages.length) return;
    element.scrollTop = getPrependScrollTop(snapshot.top, snapshot.height, element.scrollHeight);
    scrollSnapshot.current = null;
    loadPending.current = false;
  }, [loading, messages.length]);

  useEffect(() => {
    if (loadingMore) return;
    loadPending.current = false;
    scrollSnapshot.current = null;
  }, [loadingMore]);

  const loadOlderMessages = (element: HTMLDivElement): void => {
    if (loadPending.current || !shouldLoadOlderMessages(element.scrollTop, hasMore, loadingMore)) return;
    loadPending.current = true;
    scrollSnapshot.current = {
      height: element.scrollHeight,
      messageCount: messages.length,
      top: element.scrollTop,
    };
    onLoadMore();
  };

  return (
    <div className="zenx-user-card-history">
      <div
        ref={messagesElement}
        className="zenx-user-card-messages"
        onScroll={(event) => loadOlderMessages(event.currentTarget)}
      >
        {loading && !messages.length && <span className="zenx-user-card-empty">Loading message history…</span>}
        {!loading && !messages.length && <span className="zenx-user-card-empty">No messages found.</span>}
        {groups.map((group) => (
          <div key={group.key} className="zenx-user-card-message-group">
            <div className={group.live ? 'zenx-user-card-date-boundary live' : 'zenx-user-card-date-boundary'}>
              <span>{group.label}</span>
            </div>
            {group.messages.map((message) => {
              const moderationLabel = getModerationLabel(message);
              const className = message.moderationState
                ? `zenx-user-card-message deleted ${message.moderationState}`
                : 'zenx-user-card-message';
              return (
                <div key={message.id} className={className}>
                  <time className="zenx-user-card-message-time">{formatTime(message.createdAt)}</time>
                  <span className="zenx-user-card-message-line">
                    <span className="zenx-chat-user">
                      <Badges sender={sender} includeSprites={false} />
                      <span className="zenx-chat-user-username" style={{ color: sender.identity.color || '#ffffff' }}>
                        {sender.username}
                      </span>
                    </span>
                    <span className="zenx-user-card-message-separator">: </span>
                    <span className="zenx-user-card-message-body">
                      <MessageTokens content={message.content} emotes={emotes} />
                    </span>
                    {moderationLabel && <span className="zenx-chat-message-moderated"> {moderationLabel}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {loadingMore && (
        <span className="zenx-user-card-history-loader" aria-label="Loading older messages">
          <LoaderCircle />
        </span>
      )}
    </div>
  );
}

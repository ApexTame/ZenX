import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  formatUserCardDate,
  getAnchoredScrollTop,
  getUserCardDateKey,
  shouldPrefetchOlderMessages,
} from '~/common/chat/userCardModel';
import { useChatContext } from '~/app/chat/ChatContext';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { useUserCardHistory } from '~/composables/useUserCardHistory';

import type { UserCardMessage } from '~/types/user';
import { Badges } from '~/app/chat/badges/Badges';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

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
  anchor: HTMLElement;
  offset: number;
  top: number;
}

interface MessageGroup {
  key: string;
  label: string;
  live: boolean;
  messages: UserCardMessage[];
}

function captureScrollSnapshot(element: HTMLDivElement): ScrollSnapshot | null {
  const containerTop = element.getBoundingClientRect().top;
  const anchor =
    Array.from(element.querySelectorAll<HTMLElement>('.zenx-user-card-message')).find(
      (message) => message.getBoundingClientRect().bottom > containerTop,
    ) ?? null;
  if (!anchor) return null;

  return {
    anchor,
    offset: anchor.getBoundingClientRect().top - containerTop,
    top: element.scrollTop,
  };
}

export function UserCardHistory(): React.JSX.Element {
  const { request, channelId, canViewHistory } = useUserCardContext();
  const { timeline, settings } = useChatContext();
  const sender = request.sender;
  const emotes = settings.emotes;
  const {
    messages,
    loading,
    loadingMore,
    historyVersion,
    hasMore,
    loadMore: onLoadMore,
  } = useUserCardHistory(sender.id, channelId, canViewHistory, timeline);
  const usernameStyle = useSevenTvUsernameStyle(sender);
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
  }, [loading, messages.length]);

  useLayoutEffect(() => {
    const element = messagesElement.current;
    const snapshot = scrollSnapshot.current;
    if (!element || !snapshot || historyVersion === 0) return;

    if (!snapshot.anchor.isConnected) {
      scrollSnapshot.current = null;
      loadPending.current = false;
      return;
    }

    const nextOffset = snapshot.anchor.getBoundingClientRect().top - element.getBoundingClientRect().top;
    element.scrollTop = getAnchoredScrollTop(snapshot.top, snapshot.offset, nextOffset);
    scrollSnapshot.current = null;
    loadPending.current = false;
  }, [historyVersion]);

  useEffect(() => {
    if (loadingMore) return;
    loadPending.current = false;
    scrollSnapshot.current = null;
  }, [loadingMore]);

  const loadOlderMessages = (element: HTMLDivElement): void => {
    if (loadPending.current) {
      scrollSnapshot.current = captureScrollSnapshot(element) ?? scrollSnapshot.current;
      return;
    }
    if (!shouldPrefetchOlderMessages(element.scrollTop, element.clientHeight, hasMore, loadingMore)) return;
    const snapshot = captureScrollSnapshot(element);
    if (!snapshot) return;

    loadPending.current = true;
    scrollSnapshot.current = snapshot;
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
                      <Badges sender={sender} />
                      <span className="zenx-chat-user-username" style={usernameStyle}>
                        {sender.username}
                      </span>
                    </span>
                    <span className="zenx-user-card-message-separator">: </span>
                    <span className="zenx-user-card-message-body">
                      <MessageTokens interactiveMentions content={message.content} emotes={emotes} />
                    </span>
                    {moderationLabel && (
                      <span className={`zenx-user-card-message-moderated ${message.moderationState}`}>
                        {' '}
                        {moderationLabel}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {loadingMore && (
        <span className="zenx-user-card-history-loader" aria-label="Loading older messages">
          <LoadingIcon />
        </span>
      )}
    </div>
  );
}

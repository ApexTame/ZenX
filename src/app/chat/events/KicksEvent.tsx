import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import KicksIcon from '~/assets/Icons/Kick/KicksIcon';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { ChatMessage } from '~/app/chat/Chat/ChatMessage';
import { useChatContext } from '~/app/chat/ChatContext';
import { useChatSender } from '~/composables/chat/useChatSender';
import { useChatFeature } from '~/composables/useChatFeature';
import { useBlockedContent } from '~/modules/chat/blocked-content/useBlockedContent';
import type { ChatMessage as ChatMessageValue } from '~/types/chat';
import type { ChatEvent } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';
import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  getKicksDisplay,
  KicksLargeGiftsSettingId,
  KicksSmallGiftsSettingId,
} from '~/modules/chat/kicks-appearance/kicksAppearance';

interface KicksEventProps {
  event: Extract<ChatEvent, { kind: 'kicks' }>;
  emotes: EmoteMap;
}

interface GiftTheme {
  accent: string;
}

interface GiftStyle extends React.CSSProperties {
  '--zenx-kicks-accent': string;
  '--zenx-kicks-username': string;
}

const giftThemes = [
  { amount: 10_000, accent: '#fcb645' },
  { amount: 5_000, accent: '#18fbb0' },
  { amount: 2_000, accent: '#fd72b8' },
  { amount: 1_000, accent: '#18e9fb' },
  { amount: 500, accent: '#45adfc' },
];

function toGiftSlug(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/&/gu, 'and')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
}

function getGiftImageUrl(event: Extract<ChatEvent, { kind: 'kicks' }>): string {
  const slug = toGiftSlug(event.giftId);
  const imageSlug = slug === 'boooom' ? 'boom' : slug;
  return imageSlug ? `https://files.kick.com/kicks/gifts/${imageSlug}.webp` : '';
}

function getGiftTheme(event: Extract<ChatEvent, { kind: 'kicks' }>): GiftTheme {
  return giftThemes.find((theme) => event.amount >= theme.amount) ?? { accent: '#53fc18' };
}

function InlineKicksEvent({
  event,
  children,
}: {
  event: KicksEventProps['event'];
  children: ReactNode;
}): React.JSX.Element | null {
  const { moderation, settings } = useChatContext();
  const sender = useChatSender(event.username, event.sender);
  const viewerModerationEvents = useChatFeature('moderationEvents');
  const clipPreviews = useChatFeature('clipPreviews');
  const isBlocked = useBlockedContent(settings.emotes);
  const message = useMemo<ChatMessageValue>(
    () => ({
      id: event.messageId ?? event.id,
      content: `sent ${event.amount.toLocaleString('en-US')} KICKs${event.message ? ` — ${event.message}` : ''}`,
      createdAt: event.createdAt,
      sender: {
        id: sender?.id ?? 0,
        username: sender?.username ?? event.username,
        slug: sender?.slug ?? event.username.toLocaleLowerCase(),
        identity: {
          ...sender?.identity,
          color: event.usernameColor || sender?.identity.color || '#ffffff',
          badges: sender?.identity.badges ?? [],
        },
      },
      reply: null,
      moderationState: event.moderationState,
      moderationActive: event.moderationActive,
    }),
    [event, sender],
  );
  if (isBlocked(message)) return null;

  return (
    <ChatMessage
      message={message}
      messageId={event.messageId ?? null}
      showModerationState={moderation.access.canModerate || viewerModerationEvents}
    >
      {children}
      {event.message && (
        <>
          {' — '}
          <MessageTokens
            interactiveMentions
            content={event.message}
            emotes={settings.emotes}
            showClipPreviews={clipPreviews}
          />
        </>
      )}
    </ChatMessage>
  );
}

export function KicksEvent({ event, emotes }: KicksEventProps): React.JSX.Element | null {
  const [showArtwork, setShowArtwork] = useState(true);
  const display = getKicksDisplay(
    useModuleSetting(event.amount < 500 ? KicksSmallGiftsSettingId : KicksLargeGiftsSettingId),
  );
  if (display === 'hidden') return null;

  const imageUrl = getGiftImageUrl(event);
  const theme = getGiftTheme(event);
  const style: GiftStyle = {
    '--zenx-kicks-accent': theme.accent,
    '--zenx-kicks-username': event.usernameColor || '#ffffff',
  };

  if (display === 'inline') {
    return (
      <div className="zenx-kicks-inline" style={style}>
        <InlineKicksEvent event={event}>
          <span>sent</span>{' '}
          <span className="kicks-inline-gift" title={event.giftName}>
            {imageUrl && showArtwork ? (
              <img src={imageUrl} alt={event.giftName} loading="lazy" onError={() => setShowArtwork(false)} />
            ) : (
              <KicksIcon width={18} height={18} />
            )}
            <span>{event.amount.toLocaleString('en-US')} KICKs</span>
          </span>
        </InlineKicksEvent>
      </div>
    );
  }

  return (
    <div className="zenx-kicks-container" style={style}>
      {imageUrl && showArtwork && (
        <div className="kicks-art">
          <img src={imageUrl} alt={`${event.giftName} gift`} loading="lazy" onError={() => setShowArtwork(false)} />
        </div>
      )}
      <div className="kicks-part">
        <div className="kicks-message-text">
          <div className="kicks-message kicks-message-title">
            <span className="kicks-username">{event.username}</span>
            <span>sent</span>
            <span className="kicks-gift">{event.giftName}</span>
          </div>
          {event.message && (
            <div className="kicks-message kicks-message-body">
              <MessageTokens content={event.message} emotes={emotes} />
            </div>
          )}
          <div className="kicks-amount">
            <span className="kicks-message-icon">
              <KicksIcon width={18} height={18} />
            </span>
            <span className="bold">{event.amount.toLocaleString('en-US')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

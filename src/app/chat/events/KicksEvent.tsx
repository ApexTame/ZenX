import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import KicksIcon from '~/assets/Icons/Kick/KicksIcon';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { ChatMessage, ModerationLabel } from '~/app/chat/Chat/ChatMessage';
import { getKicksMessage, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { formatLocaleNumber } from '~/common/locale';
import { useChatSender } from '~/composables/chat/useChatSender';
import type { ChatEvent } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';

interface KicksEventProps {
  event: Extract<ChatEvent, { kind: 'kicks' }>;
  emotes: EmoteMap;
  showModerationState: boolean;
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
  emotes,
  showModerationState,
  children,
}: KicksEventProps & { children: ReactNode }): React.JSX.Element {
  const sender = useChatSender(event.username, event.sender);
  const message = useMemo(() => getKicksMessage(event, sender), [event, sender]);

  return (
    <ChatMessage message={message} messageId={event.messageId ?? null} showModerationState={showModerationState}>
      {children}
      {event.message && (
        <>
          {' — '}
          <MessageTokens interactiveMentions showUrlPreviews content={event.message} emotes={emotes} />
        </>
      )}
    </ChatMessage>
  );
}

export function KicksEvent({ event, emotes, showModerationState }: KicksEventProps): React.JSX.Element {
  const [showArtwork, setShowArtwork] = useState(true);
  const kicks = useOptionalChatDisplay()?.kicks;
  const display = event.amount < 500 ? kicks?.smallGifts : kicks?.largeGifts;

  const imageUrl = getGiftImageUrl(event);
  const theme = getGiftTheme(event);
  const style: GiftStyle = {
    '--zenx-kicks-accent': theme.accent,
    '--zenx-kicks-username': event.usernameColor || '#ffffff',
  };

  if (display === 'inline') {
    return (
      <div className="zenx-event-kicks-inline" style={style}>
        <InlineKicksEvent event={event} emotes={emotes} showModerationState={showModerationState}>
          <span>sent</span>{' '}
          <span className="kicks-inline-gift" title={event.giftName}>
            {imageUrl && showArtwork ? (
              <img src={imageUrl} alt={event.giftName} loading="lazy" onError={() => setShowArtwork(false)} />
            ) : (
              <KicksIcon width={18} height={18} />
            )}
            <span>{formatLocaleNumber(event.amount)} KICKs</span>
          </span>
        </InlineKicksEvent>
      </div>
    );
  }

  const moderationState = showModerationState ? event.moderationState : undefined;
  const note = event.message && <MessageTokens content={event.message} emotes={emotes} />;
  return (
    <div className="zenx-event-kicks" style={style}>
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
          {note && (
            <div
              className="kicks-message kicks-message-body zenx-user-message"
              data-deleted={moderationState ? '' : undefined}
              data-moderation={moderationState}
            >
              {moderationState ? <del>{note}</del> : note}
              {moderationState && <ModerationLabel state={moderationState} />}
            </div>
          )}
          <div className="kicks-amount">
            <span className="kicks-message-icon">
              <KicksIcon width={18} height={18} />
            </span>
            <span className="bold">{formatLocaleNumber(event.amount)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

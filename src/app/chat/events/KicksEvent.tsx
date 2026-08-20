import { useState } from 'react';
import KicksIcon from '~/assets/Icons/Kick/KicksIcon';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import type { ChatEvent } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';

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
  return slug ? `https://files.kick.com/kicks/gifts/${slug}.webp` : '';
}

function getGiftTheme(event: Extract<ChatEvent, { kind: 'kicks' }>): GiftTheme {
  return giftThemes.find((theme) => event.amount >= theme.amount) ?? { accent: '#53fc18' };
}

export function KicksEvent({ event, emotes }: KicksEventProps): React.JSX.Element {
  const [showArtwork, setShowArtwork] = useState(true);
  const imageUrl = getGiftImageUrl(event);
  const theme = getGiftTheme(event);
  const style: GiftStyle = {
    '--zenx-kicks-accent': theme.accent,
    '--zenx-kicks-username': event.usernameColor,
  };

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

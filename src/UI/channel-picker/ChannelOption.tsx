import { useEffect, useRef, useState } from 'react';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';

const compactCount = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const fullCount = new Intl.NumberFormat();

interface ChannelOptionProps {
  channel: KickChannelSuggestion;
  count: number | null | undefined;
  id: string;
  active: boolean;
  scrollOnActive: boolean;
  onSelect: () => void;
  onHighlight: () => void;
}

export function ChannelOption({
  channel,
  count,
  id,
  active,
  scrollOnActive,
  onSelect,
  onHighlight,
}: ChannelOptionProps): React.JSX.Element {
  const optionRef = useRef<HTMLDivElement>(null);
  const [failedAvatar, setFailedAvatar] = useState('');

  useEffect(() => {
    if (active && scrollOnActive) optionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [active, scrollOnActive]);

  const showImage = Boolean(channel.avatarUrl) && failedAvatar !== channel.avatarUrl;
  const liveTitle = typeof count === 'number' ? `${fullCount.format(count)} viewers` : 'Live now';

  return (
    <div
      ref={optionRef}
      role="option"
      id={id}
      aria-selected={active}
      aria-label={`${channel.username}, ${channel.isLive ? liveTitle : 'Offline'}`}
      className="zenx-channel-option"
      data-active={active || undefined}
      onPointerEnter={onHighlight}
      onPointerDown={(event) => event.preventDefault()}
      onClick={onSelect}
    >
      <span className="zenx-channel-avatar" data-live={channel.isLive || undefined}>
        {showImage ? (
          <img
            src={channel.avatarUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailedAvatar(channel.avatarUrl)}
          />
        ) : (
          channel.username.slice(0, 1).toUpperCase()
        )}
      </span>
      <span className="zenx-channel-identity">
        <span className="zenx-channel-name">{channel.username}</span>
        {channel.username.toLowerCase() !== channel.slug ? (
          <span className="zenx-channel-slug">@{channel.slug}</span>
        ) : null}
      </span>
      <span
        className="zenx-channel-status"
        data-live={channel.isLive || undefined}
        title={channel.isLive ? liveTitle : undefined}
      >
        {channel.isLive ? (
          <>
            <span className="zenx-channel-dot" aria-hidden="true" />
            <span>{typeof count === 'number' ? compactCount.format(count) : 'Live'}</span>
          </>
        ) : (
          'Offline'
        )}
      </span>
    </div>
  );
}

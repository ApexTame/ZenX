import type { RefObject } from 'react';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';
import { ChannelOption } from '~/UI/channel-picker/ChannelOption';
import type { MenuGeometry } from '~/UI/channel-picker/useChannelPicker';

interface ChannelMenuProps {
  menuRef: RefObject<HTMLDivElement | null>;
  listId: string;
  geometry: MenuGeometry;
  suggestions: readonly KickChannelSuggestion[];
  counts: ReadonlyMap<string, number | null>;
  status: 'idle' | 'loading' | 'ready' | 'error';
  updating: boolean;
  activeIndex: number;
  keyboardNav: boolean;
  manualEntryHint?: string;
  onSelect: (channel: KickChannelSuggestion) => void;
  onHighlight: (index: number) => void;
}

export function ChannelMenu({
  menuRef,
  listId,
  geometry,
  suggestions,
  counts,
  status,
  updating,
  activeIndex,
  keyboardNav,
  manualEntryHint,
  onSelect,
  onHighlight,
}: ChannelMenuProps): React.JSX.Element {
  return (
    <div
      ref={menuRef}
      className="zenx-channel-menu"
      data-zenx-settings-popover=""
      data-placement={geometry.placement}
      data-loading={updating || undefined}
      style={{
        top: geometry.top,
        bottom: geometry.bottom,
        left: geometry.left,
        width: geometry.width,
        maxHeight: geometry.maxHeight,
      }}
    >
      <div role="listbox" aria-label="Kick channels" id={listId} aria-busy={updating}>
        {suggestions.length ? (
          suggestions.map((channel, index) => (
            <ChannelOption
              key={channel.slug}
              channel={channel}
              count={counts.get(channel.slug)}
              id={`${listId}-${index}`}
              active={index === activeIndex}
              scrollOnActive={keyboardNav}
              onSelect={() => onSelect(channel)}
              onHighlight={() => onHighlight(index)}
            />
          ))
        ) : updating ? (
          <div className="zenx-channel-skeletons" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <div key={index} className="zenx-channel-skeleton">
                <span className="zenx-channel-skeleton-avatar" />
                <span className="zenx-channel-skeleton-line" />
                <span className="zenx-channel-skeleton-pill" />
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {!suggestions.length && !updating ? (
        <div className="zenx-channel-empty" role="status">
          <span className="zenx-channel-empty-title">
            {status === 'error' ? 'Couldn’t search Kick channels.' : 'No matching channels.'}
          </span>
          {manualEntryHint ? <span className="zenx-channel-empty-hint">{manualEntryHint}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

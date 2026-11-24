import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';
import { useChannelPickerSuggestions } from '~/UI/useChannelPickerSuggestions';
import '~/assets/Scss/ui/channel-picker.scss';

const compactCount = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const fullCount = new Intl.NumberFormat();

interface ChannelPickerProps {
  id?: string;
  label: string;
  placeholder: string;
  value: string;
  query: string;
  excluded: readonly string[];
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  describedBy?: string;
  manualEntryHint?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onSelect: (channel: KickChannelSuggestion) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  children?: ReactNode;
}

interface ChannelSuggestionProps {
  channel: KickChannelSuggestion;
  count: number | null | undefined;
  id: string;
  active: boolean;
  onSelect: () => void;
  onActivate: () => void;
}

function ChannelSuggestion({
  channel,
  count,
  id,
  active,
  onSelect,
  onActivate,
}: ChannelSuggestionProps): React.JSX.Element {
  const option = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active) option.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const status = channel.isLive ? (typeof count === 'number' ? compactCount.format(count) : '–') : 'Offline';
  const statusLabel = typeof count === 'number' ? `${fullCount.format(count)} viewers` : 'Viewer count unavailable';

  return (
    <div
      ref={option}
      role="option"
      id={id}
      aria-selected={active}
      aria-label={`${channel.username}, ${channel.isLive ? statusLabel : 'Offline'}`}
      className="zenx-channel-suggestion"
      onPointerMove={onActivate}
      onPointerDown={(event) => event.preventDefault()}
      onClick={onSelect}
    >
      {channel.avatarUrl ? (
        <img src={channel.avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <span className="zenx-channel-avatar">{channel.username.slice(0, 1).toUpperCase()}</span>
      )}
      <span className="zenx-channel-identity">
        <span>{channel.username}</span>
        <span>{channel.slug}</span>
      </span>
      <span className="zenx-channel-status" data-live={channel.isLive} title={channel.isLive ? statusLabel : undefined}>
        {status}
      </span>
    </div>
  );
}

export function ChannelPicker({
  id,
  label,
  placeholder,
  value,
  query,
  excluded,
  disabled = false,
  readOnly = false,
  invalid,
  describedBy,
  manualEntryHint,
  inputRef,
  onChange,
  onSelect,
  onKeyDown,
  children,
}: ChannelPickerProps): React.JSX.Element {
  const ownInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownInput;
  const picker = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const expanded = open && Boolean(query) && !disabled && !readOnly;
  const { suggestions, status, counts } = useChannelPickerSuggestions(query, expanded, excluded);
  const activeIndex = Math.min(active, suggestions.length - 1);
  const activeChannel = suggestions[activeIndex];
  const loading = status === 'loading';
  const searchMessage = status === 'error' ? 'Channel search failed.' : 'No matching channels.';
  const calculatePosition = useCallback(
    (trigger: HTMLDivElement) => {
      const rect = trigger.getBoundingClientRect();
      const desiredHeight = Math.min(300, Math.max(1, suggestions.length) * 48 + 8);
      const below = window.innerHeight - rect.bottom - 8;
      const above = rect.top - 8;
      const placement = below < desiredHeight + 6 && above > below ? 'top' : 'bottom';
      const maxHeight = Math.max(48, Math.min(desiredHeight, (placement === 'top' ? above : below) - 6));
      return {
        top: placement === 'top' ? rect.top - maxHeight - 6 : rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
        width: rect.width,
        maxHeight,
      };
    },
    [suggestions.length],
  );
  const position = usePopoverPosition(expanded, picker, calculatePosition);
  usePopoverDismiss({ open: expanded, trigger: picker, content: menu, onDismiss: () => setOpen(false) });

  const select = (channel: KickChannelSuggestion): void => {
    setActive(0);
    setOpen(false);
    onSelect(channel);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || disabled || readOnly) return;
    const { key } = event;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (suggestions.length) {
        const step = key === 'ArrowDown' ? 1 : -1;
        setActive((current) => (current + step + suggestions.length) % suggestions.length);
      }
    } else if (key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (key === 'Enter' && expanded && activeChannel) {
      event.preventDefault();
      select(activeChannel);
    } else {
      onKeyDown?.(event);
    }
  };

  return (
    <div
      ref={picker}
      className="zenx-channel-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="zenx-channel-input" onClick={() => input.current?.focus()}>
        {children}
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          readOnly={readOnly}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setActive(0);
            setOpen(true);
            onChange(event.currentTarget.value);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      {expanded &&
        position &&
        createPortal(
          <div ref={menu} className="zenx-channel-dropdown" data-zenx-settings-popover="" style={position}>
            <div role="listbox" aria-label="Kick channels" id={listId} aria-busy={loading}>
              {suggestions.map((channel, index) => (
                <ChannelSuggestion
                  key={channel.slug}
                  channel={channel}
                  count={counts.get(channel.slug)?.value}
                  id={`${listId}-${index}`}
                  active={index === activeIndex}
                  onSelect={() => select(channel)}
                  onActivate={() => setActive(index)}
                />
              ))}
            </div>
            {!suggestions.length && (
              <span className="zenx-channel-search-status" role="status">
                {loading ? 'Searching channels…' : searchMessage}
                {!loading && manualEntryHint && ` ${manualEntryHint}`}
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

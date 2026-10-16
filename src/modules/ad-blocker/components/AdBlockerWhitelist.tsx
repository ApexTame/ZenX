import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useAdBlockerWhitelist } from '~/modules/ad-blocker/useAdBlockerWhitelist';
import type { SuggestedChannel } from '~/modules/ad-blocker/useAdBlockerWhitelist';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import '~/assets/Scss/modules/ad-blocker-stats.scss';

function AllowedChannel({
  name,
  disabled,
  onRemove,
}: {
  name: string;
  disabled: boolean;
  onRemove: () => void;
}): React.JSX.Element {
  return (
    <span className="zenx-ad-channel-chip">
      <span>{name}</span>
      <button type="button" aria-label={`Remove ${name} from allowed channels`} disabled={disabled} onClick={onRemove}>
        <CloseIcon aria-hidden="true" />
      </button>
    </span>
  );
}

function ChannelSuggestion({
  channel,
  id,
  active,
  onSelect,
  onActivate,
}: {
  channel: SuggestedChannel;
  id: string;
  active: boolean;
  onSelect: () => void;
  onActivate: () => void;
}): React.JSX.Element {
  const optionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active) optionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <div
      ref={optionRef}
      role="option"
      id={id}
      aria-selected={active}
      className="zenx-ad-channel-suggestion"
      onPointerMove={onActivate}
      onPointerDown={(event) => event.preventDefault()}
      onClick={onSelect}
    >
      {channel.avatarUrl ? (
        <img src={channel.avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <span className="zenx-ad-channel-avatar">{channel.username.slice(0, 1).toUpperCase()}</span>
      )}
      <span className="zenx-ad-channel-identity">
        <span>{channel.username}</span>
        <span>{channel.slug}</span>
      </span>
      <span className="zenx-ad-channel-live" data-live={channel.isLive}>
        {channel.isLive ? 'Live' : 'Offline'}
      </span>
    </div>
  );
}

export function AdBlockerWhitelist(props: ModuleTextInputProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const whitelist = useAdBlockerWhitelist(inputRef, props, pickerRef, menuRef);
  return (
    <div className="zenx-ad-whitelist">
      <div
        ref={pickerRef}
        className="zenx-ad-channel-picker"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) whitelist.setOpen(false);
        }}
      >
        <div className="zenx-ad-channel-input" onClick={() => inputRef.current?.focus()}>
          {whitelist.channels.map((channel) => (
            <AllowedChannel
              key={channel}
              name={whitelist.names[channel] ?? channel}
              disabled={whitelist.saving || props.disabled}
              onRemove={() => {
                void whitelist.remove(channel);
              }}
            />
          ))}
          <input
            ref={inputRef}
            role="combobox"
            aria-label={props.label}
            aria-autocomplete="list"
            aria-expanded={whitelist.expanded}
            aria-controls={whitelist.expanded ? whitelist.listId : undefined}
            aria-activedescendant={
              whitelist.expanded && whitelist.activeIndex >= 0
                ? `${whitelist.listId}-${whitelist.activeIndex}`
                : undefined
            }
            aria-invalid={Boolean(whitelist.error)}
            aria-describedby={whitelist.error ? whitelist.statusId : undefined}
            placeholder="Whitelist Channels"
            value={whitelist.draft}
            readOnly={whitelist.saving}
            disabled={props.disabled}
            autoComplete="off"
            spellCheck={false}
            onFocus={() => whitelist.setOpen(true)}
            onChange={(event) => whitelist.changeDraft(event.currentTarget.value)}
            onKeyDown={whitelist.onKeyDown}
          />
        </div>
        {whitelist.expanded && whitelist.position
          ? createPortal(
              <div ref={menuRef} className="zenx-settings-popover zenx-ad-channel-dropdown" style={whitelist.position}>
                <div role="listbox" aria-label="Kick channels" id={whitelist.listId} aria-busy={whitelist.loading}>
                  {whitelist.suggestions.map((channel, index) => (
                    <ChannelSuggestion
                      key={channel.slug}
                      channel={channel}
                      id={`${whitelist.listId}-${index}`}
                      active={index === whitelist.activeIndex}
                      onSelect={() => whitelist.select(channel)}
                      onActivate={() => whitelist.setActive(index)}
                    />
                  ))}
                </div>
                {!whitelist.suggestions.length ? (
                  <span className="zenx-ad-channel-search-status" role="status">
                    {whitelist.status}
                  </span>
                ) : null}
              </div>,
              document.body,
            )
          : null}
      </div>
      {whitelist.error ? (
        <span id={whitelist.statusId} className="zenx-ad-whitelist-error" role="alert">
          {whitelist.error}
        </span>
      ) : null}
    </div>
  );
}

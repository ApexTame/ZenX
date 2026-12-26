import { useRef } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import { ChannelPicker } from '~/UI/channel-picker/ChannelPicker';
import { useAdBlockerWhitelist } from '../hooks/useAdBlockerWhitelist';
import '~/assets/Scss/modules/ad-blocker-stats.scss';

function AllowedChannelChip({
  name,
  disabled,
  onRemove,
}: {
  name: string;
  disabled: boolean;
  onRemove: () => void;
}): React.JSX.Element {
  return (
    <span className="zenx-ad-stats-chip">
      <span>{name}</span>
      <button type="button" aria-label={`Remove ${name} from allowed channels`} disabled={disabled} onClick={onRemove}>
        <CloseIcon aria-hidden="true" />
      </button>
    </span>
  );
}

export function AdBlockerWhitelist(props: ModuleTextInputProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const whitelist = useAdBlockerWhitelist(inputRef, props);

  return (
    <div className="zenx-ad-stats-whitelist">
      <ChannelPicker
        label={props.label}
        placeholder="Whitelist Channels"
        inputRef={inputRef}
        value={whitelist.draft}
        query={whitelist.query}
        excluded={whitelist.channels}
        disabled={props.disabled}
        readOnly={whitelist.saving}
        invalid={Boolean(whitelist.error)}
        describedBy={whitelist.error ? whitelist.statusId : undefined}
        manualEntryHint="Press Enter to add a channel name."
        onChange={whitelist.changeDraft}
        onSelect={whitelist.select}
        onKeyDown={whitelist.onKeyDown}
      >
        {whitelist.channels.map((channel) => (
          <AllowedChannelChip
            key={channel}
            name={Object.hasOwn(whitelist.displayNames, channel) ? whitelist.displayNames[channel] : channel}
            disabled={whitelist.saving || props.disabled}
            onRemove={() => whitelist.remove(channel)}
          />
        ))}
      </ChannelPicker>
      {whitelist.error ? (
        <span id={whitelist.statusId} className="zenx-ad-stats-error" role="alert">
          {whitelist.error}
        </span>
      ) : null}
    </div>
  );
}

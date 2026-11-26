import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';
import { ChannelMenu } from '~/UI/channel-picker/ChannelMenu';
import { useChannelPicker } from '~/UI/channel-picker/useChannelPicker';
import '~/assets/Scss/ui/channel-picker.scss';

export interface ChannelPickerProps {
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
  const {
    input,
    pickerRef,
    menuRef,
    listId,
    editable,
    expanded,
    suggestions,
    status,
    updating,
    counts,
    activeIndex,
    keyboardNav,
    geometry,
    openMenu,
    selectChannel,
    highlightIndex,
    handleInputChange,
    clearInput,
    handleBlur,
    handleKeyDown,
  } = useChannelPicker({ query, excluded, disabled, readOnly, inputRef, onChange, onSelect, onKeyDown });

  return (
    <div ref={pickerRef} className="zenx-channel-picker" onBlur={(event) => handleBlur(event.relatedTarget)}>
      <div
        className="zenx-channel-input"
        data-open={expanded || undefined}
        data-invalid={invalid || undefined}
        data-disabled={disabled || undefined}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('button')) return;
          input.current?.focus();
        }}
      >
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
          onFocus={openMenu}
          onChange={(event) => handleInputChange(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
        />
        {editable && value ? (
          <button
            type="button"
            className="zenx-channel-clear"
            aria-label="Clear channel search"
            onPointerDown={(event) => event.preventDefault()}
            onClick={clearInput}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        ) : (
          <span className="zenx-channel-search-icon" aria-hidden="true">
            <SearchIcon />
          </span>
        )}
      </div>

      {expanded &&
        geometry &&
        createPortal(
          <ChannelMenu
            menuRef={menuRef}
            listId={listId}
            geometry={geometry}
            suggestions={suggestions}
            counts={counts}
            status={status}
            updating={updating}
            activeIndex={activeIndex}
            keyboardNav={keyboardNav}
            manualEntryHint={manualEntryHint}
            onSelect={selectChannel}
            onHighlight={highlightIndex}
          />,
          document.body,
        )}
    </div>
  );
}

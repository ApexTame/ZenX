import type { FocusEvent, KeyboardEvent } from 'react';
import {
  MaxFutureSeconds,
  MaxPastSeconds,
  MaxTimeoutMinutes,
  NUKE_FUTURE,
  NUKE_LOOKBACK,
  NUKE_TIMEOUT,
  parseDurationSeconds,
} from '~/modules/chat/custom-commands/commands/nuke/settings';

interface TextInputProps {
  settingId: string;
  value: string;
  label: string;
  placeholder?: string;
  unit?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

function validDuration(id: string, draft: string): boolean {
  const number = /^\d+$/u.test(draft) ? Number(draft) : null;
  if (id === 'default-timeout') return number !== null && Number.isSafeInteger(number) && number > 0;

  const duration = parseDurationSeconds(draft);
  if (id === NUKE_TIMEOUT) {
    const minutes = duration === null ? number : duration / 60;
    return minutes !== null && Number.isInteger(minutes) && minutes >= 1 && minutes <= MaxTimeoutMinutes;
  }
  const seconds = duration ?? number;
  const max = id === NUKE_LOOKBACK ? MaxPastSeconds : MaxFutureSeconds;
  return seconds !== null && seconds >= 0 && seconds <= max;
}

export default function TextInput({
  settingId,
  value,
  label,
  placeholder,
  unit,
  disabled,
  onChange,
}: TextInputProps): React.JSX.Element {
  const nukeDuration = settingId === NUKE_TIMEOUT || settingId === NUKE_LOOKBACK || settingId === NUKE_FUTURE;
  const duration = nukeDuration || settingId === 'default-timeout';
  const displayUnit = nukeDuration && /[smhd]$/iu.test(value.trim()) ? undefined : unit;
  const persistDraft = (event: FocusEvent<HTMLInputElement>): void => {
    const draft = event.currentTarget.value;
    if (draft === value) return;
    const nextValue = duration ? draft.trim() : unit ? draft.replace(/[^\d.]/gu, '') : draft;
    if (duration && !validDuration(settingId, nextValue)) {
      event.currentTarget.value = value;
      return;
    }
    event.currentTarget.value = nextValue;
    if (nextValue !== value) onChange(nextValue);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.value = value;
      event.currentTarget.blur();
    }
  };

  return (
    <span className="zenx-input-box" data-unit={displayUnit ? '' : undefined}>
      <input
        key={value}
        className="zenx-input"
        defaultValue={value}
        aria-label={label}
        inputMode={nukeDuration || !unit ? 'text' : duration ? 'numeric' : 'decimal'}
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        onBlur={persistDraft}
        onKeyDown={handleKeyDown}
      />
      {displayUnit && <span>{displayUnit}</span>}
    </span>
  );
}

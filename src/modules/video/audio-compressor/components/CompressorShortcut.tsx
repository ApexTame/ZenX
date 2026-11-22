import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import { getCompressorShortcut } from '~/modules/video/audio-compressor/audioCompressor';

export default function CompressorShortcut({
  value,
  label,
  disabled,
  onChange,
}: ModuleTextInputProps): React.JSX.Element {
  const [recording, setRecording] = useState(false);

  const recordShortcut = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Tab') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
    if (event.key === 'Escape') {
      event.currentTarget.blur();
      return;
    }
    const shortcut = ['Backspace', 'Delete'].includes(event.key) ? '' : getCompressorShortcut(event);
    void onChange(shortcut);
    event.currentTarget.blur();
  };

  return (
    <input
      className="zenx-text-input zenx-compressor-shortcut"
      aria-label={label}
      value={recording ? '' : value}
      placeholder={recording ? 'Press a shortcut' : 'Not set'}
      disabled={disabled}
      readOnly
      onFocus={() => setRecording(true)}
      onBlur={() => setRecording(false)}
      onKeyDown={recordShortcut}
    />
  );
}

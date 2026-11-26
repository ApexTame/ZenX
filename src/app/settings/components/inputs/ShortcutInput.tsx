import { useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { formatKeyboardShortcut, formatMouseShortcut, formatShortcutDisplay } from '~/common/shortcut';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';

interface ShortcutRecorderProps extends ModuleTextInputProps {
  allowMouse?: boolean;
}

function ShortcutRecorder({
  value,
  label,
  placeholder,
  disabled,
  allowMouse = false,
  onChange,
}: ShortcutRecorderProps): React.JSX.Element {
  const [recording, setRecording] = useState(false);
  const armedRef = useRef(false);
  const suppressContextMenuRef = useRef(false);

  const finishRecording = (input: HTMLInputElement, nextValue: string): void => {
    armedRef.current = false;
    onChange(nextValue);
    input.blur();
  };

  const recordShortcut = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Tab') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
    if (event.key === 'Escape') {
      armedRef.current = false;
      event.currentTarget.blur();
      return;
    }
    const shortcut = ['Backspace', 'Delete'].includes(event.key) ? '' : formatKeyboardShortcut(event);
    finishRecording(event.currentTarget, shortcut);
  };

  const recordMouseShortcut = (event: MouseEvent<HTMLInputElement>): void => {
    if (!allowMouse || !armedRef.current) return;
    const shortcut = formatMouseShortcut(event);
    if (!shortcut) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.button === 2) suppressContextMenuRef.current = true;
    finishRecording(event.currentTarget, shortcut === 'click' ? '' : shortcut);
  };

  const handleContextMenu = (event: MouseEvent<HTMLInputElement>): void => {
    if (!allowMouse) return;
    if (!armedRef.current && !suppressContextMenuRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressContextMenuRef.current = false;
  };

  return (
    <input
      className="zenx-shortcut-input"
      aria-label={label}
      value={recording ? '' : formatShortcutDisplay(value)}
      placeholder={recording ? (allowMouse ? 'Press key or click' : 'Press a keybind') : (placeholder ?? 'Not set')}
      disabled={disabled}
      readOnly
      onFocus={() => {
        armedRef.current = true;
        suppressContextMenuRef.current = false;
        setRecording(true);
      }}
      onBlur={() => {
        armedRef.current = false;
        setRecording(false);
      }}
      onKeyDown={recordShortcut}
      onMouseDown={recordMouseShortcut}
      onContextMenu={handleContextMenu}
    />
  );
}

export default function ShortcutInput(props: ModuleTextInputProps): React.JSX.Element {
  return <ShortcutRecorder {...props} />;
}

export function ClickShortcutInput(props: ModuleTextInputProps): React.JSX.Element {
  return <ShortcutRecorder {...props} allowMouse />;
}

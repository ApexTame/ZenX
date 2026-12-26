import { ColorPopover } from '~/app/settings/components/inputs/color-picker/ColorPopover';
import { useColorPicker } from '~/app/settings/components/inputs/color-picker/useColorPicker';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import { hsvToHex } from '~/common/color';
import { createPortal } from 'react-dom';

interface ColorPickerProps {
  value: string;
  onChange: (value: string) => void;
  onPreview?: (value: string) => void;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
}

export default function ColorPicker({
  value,
  onChange,
  onPreview,
  label = 'Choose color',
  disabled = false,
  compact = false,
}: ColorPickerProps): React.JSX.Element {
  const {
    pickerId,
    triggerRef,
    popoverRef,
    normalizedValue,
    isOpen,
    position,
    color,
    alpha,
    hexDraft,
    queueColor,
    updateHex,
    commitColor,
    resetColor,
    close,
    openPicker,
  } = useColorPicker({ value, onChange, onPreview, disabled });

  return (
    <div className="zenx-color-picker" data-compact={compact || undefined} data-disabled={disabled || undefined}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen && position ? pickerId : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? close() : openPicker())}
      >
        <span style={{ backgroundColor: normalizedValue }} />
        {compact ? (
          <span>{normalizedValue}</span>
        ) : (
          <>
            <span>
              <span>{normalizedValue}</span>
              <span>Hex color</span>
            </span>
            <ChevronDownIcon aria-hidden="true" />
          </>
        )}
      </button>

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            id={pickerId}
            role="dialog"
            className="zenx-color-popover"
            data-zenx-settings-popover=""
            data-top={position.placement === 'top' || undefined}
            aria-label={label}
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const first = event.currentTarget.querySelector('input');
              const last = event.currentTarget.querySelector('button');
              if (event.target !== (event.shiftKey ? first : last)) return;
              event.preventDefault();
              (event.shiftKey ? last : first)?.focus();
            }}
            style={{ top: position.top, left: position.left }}
          >
            <ColorPopover
              pickerId={pickerId}
              label={label}
              color={color}
              currentHex={hsvToHex(color) + alpha}
              hexDraft={hexDraft}
              onColorChange={queueColor}
              onHexChange={updateHex}
              onCommit={commitColor}
              onCancel={resetColor}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}

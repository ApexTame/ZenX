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
    close,
    openPicker,
  } = useColorPicker({ value, onChange, onPreview, disabled });

  return (
    <div
      className={`zenx-color-picker${compact ? ' compact' : ''}${disabled ? ' disabled' : ''}${isOpen ? ' open' : ''}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className="zenx-color-picker-trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? pickerId : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? close() : openPicker())}
      >
        <span className="zenx-color-picker-preview" style={{ backgroundColor: normalizedValue }} />
        {compact ? (
          <span className="zenx-color-picker-hex">{normalizedValue}</span>
        ) : (
          <>
            <span className="zenx-color-picker-summary">
              <span>{normalizedValue}</span>
              <span>Hex color</span>
            </span>
            <ChevronDownIcon className="zenx-color-picker-indicator" aria-hidden="true" />
          </>
        )}
      </button>

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            id={pickerId}
            className={`zenx-settings-popover zenx-color-picker-popover${position.placement === 'top' ? ' top' : ''}`}
            aria-label={label}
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
            />
          </div>,
          document.body,
        )}
    </div>
  );
}

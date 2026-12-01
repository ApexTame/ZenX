import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import { Tooltip } from '~/UI/Tooltip';
import { createPortal } from 'react-dom';
import { useSelectBox } from '~/app/settings/components/inputs/useSelectBox';
import type { SelectBoxProps } from '~/app/settings/components/inputs/useSelectBox';

export type { SelectOption } from '~/app/settings/components/inputs/useSelectBox';

// A customizable select box component for use in the settings UI.
export default function SelectBox<T extends string>({
  value,
  options,
  onChange,
  ariaLabel = 'Select an option',
  disabled = false,
}: SelectBoxProps<T>): React.JSX.Element {
  const {
    baseId,
    triggerRef,
    menuRef,
    isOpen,
    selectedOption,
    highlightedIndex,
    position,
    menuId,
    closeMenu,
    openMenu,
    selectOption,
    setHighlightedIndex,
    handleKeyDown,
  } = useSelectBox({ value, options, onChange, disabled });

  return (
    <div className="zenx-select" data-disabled={disabled || undefined} data-open={isOpen || undefined}>
      <button
        ref={triggerRef}
        type="button"
        className="zenx-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-activedescendant={isOpen ? `${baseId}-option-${highlightedIndex}` : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? closeMenu() : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <span>{selectedOption?.label ?? value}</span>
        <ChevronDownIcon aria-hidden="true" />
      </button>

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            className="zenx-select-menu"
            data-zenx-settings-popover=""
            data-top={position.placement === 'top' || undefined}
            aria-label={ariaLabel}
            style={{
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              minWidth: position.width,
              maxWidth: position.maxWidth,
              maxHeight: position.maxHeight,
            }}
          >
            {options.map((option, index) => {
              const selected = option.value === value;
              const optionButton = (
                <button
                  key={option.value}
                  type="button"
                  id={`${baseId}-option-${index}`}
                  className="zenx-select-option"
                  data-highlighted={index === highlightedIndex || undefined}
                  data-selected={selected || undefined}
                  aria-selected={selected}
                  onPointerMove={() => setHighlightedIndex(index)}
                  onClick={() => selectOption(index)}
                >
                  <span>{option.label}</span>
                  {selected && <CheckIcon aria-hidden="true" />}
                </button>
              );

              if (!option.description) return optionButton;
              return (
                <Tooltip
                  key={option.value}
                  content={option.description}
                  variant="settings"
                  placement="right"
                  alignment="start"
                >
                  {optionButton}
                </Tooltip>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}

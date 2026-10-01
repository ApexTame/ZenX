import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import type { KeyboardEvent, RefObject } from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SelectOption<T extends string> {
  label: string;
  value: T;
  description?: string;
}

interface SelectBoxProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

const VIEWPORT_GAP = 8;
const MENU_GAP = 4;
const OPTION_HEIGHT = 38;
const MENU_PADDING = 8;

function calculateMenuPosition(trigger: HTMLButtonElement, optionCount: number): MenuPosition {
  const rect = trigger.getBoundingClientRect();
  const desiredHeight = optionCount * OPTION_HEIGHT + MENU_PADDING;
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP;
  const spaceAbove = rect.top - VIEWPORT_GAP;
  const placement = spaceBelow < Math.min(desiredHeight, 220) && spaceAbove > spaceBelow ? 'top' : 'bottom';
  const availableHeight = placement === 'top' ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(OPTION_HEIGHT + MENU_PADDING, Math.min(desiredHeight, availableHeight - MENU_GAP));
  const top = placement === 'top' ? rect.top - Math.min(desiredHeight, maxHeight) - MENU_GAP : rect.bottom + MENU_GAP;
  const left = Math.min(rect.left, window.innerWidth - rect.width - VIEWPORT_GAP);

  return { top, left: Math.max(VIEWPORT_GAP, left), width: rect.width, maxHeight, placement };
}

function useMenuPosition(
  open: boolean,
  optionCount: number,
  triggerRef: RefObject<HTMLButtonElement | null>,
): MenuPosition | null {
  const [position, setPosition] = useState<MenuPosition | null>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setPosition(null);
      return;
    }

    const updatePosition = (): void => {
      if (triggerRef.current) setPosition(calculateMenuPosition(triggerRef.current, optionCount));
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, optionCount, triggerRef]);

  return position;
}

export default function SelectBox<T extends string>({
  value,
  options,
  onChange,
  ariaLabel = 'Select an option',
  disabled = false,
}: SelectBoxProps<T>): React.JSX.Element {
  const baseId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const isOpen = open && !disabled;
  const selectedIndex = useMemo(
    () =>
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    [options, value],
  );
  const [highlightedIndex, setHighlightedIndex] = useState(selectedIndex);
  const position = useMenuPosition(isOpen, options.length, triggerRef);
  const selectedOption = options[selectedIndex];
  const menuId = `${baseId}-menu`;

  const closeMenu = useCallback((): void => {
    setOpen(false);
  }, []);

  const openMenu = useCallback((): void => {
    if (disabled || options.length === 0) return;
    setHighlightedIndex(selectedIndex);
    setOpen(true);
  }, [disabled, options.length, selectedIndex]);

  const selectOption = useCallback(
    (index: number): void => {
      const option = options[index];
      if (!option) return;
      onChange(option.value);
      closeMenu();
      triggerRef.current?.focus();
    },
    [closeMenu, onChange, options],
  );

  const moveHighlight = useCallback(
    (direction: 1 | -1): void => {
      if (options.length === 0) return;
      setHighlightedIndex((current) => (current + direction + options.length) % options.length);
    },
    [options.length],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (disabled) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) openMenu();
      else moveHighlight(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      if (!open || options.length === 0) return;
      event.preventDefault();
      setHighlightedIndex(event.key === 'Home' ? 0 : options.length - 1);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) selectOption(highlightedIndex);
      else openMenu();
      return;
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Node)) return;
      if (triggerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      closeMenu();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [closeMenu, isOpen]);

  return (
    <div className={`zenx-select-box${disabled ? ' disabled' : ''}${isOpen ? ' open' : ''}`}>
      <button
        ref={triggerRef}
        className="zenx-select-box-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-activedescendant={isOpen ? `${baseId}-option-${highlightedIndex}` : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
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
            className={`zenx-settings-popover zenx-select-box-menu${position.placement === 'top' ? ' top' : ''}`}
            aria-label={ariaLabel}
            style={{
              top: position.top,
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
            }}
          >
            {options.map((option, index) => {
              const selected = option.value === value;
              const optionButton = (
                <button
                  key={option.value}
                  id={`${baseId}-option-${index}`}
                  className={`zenx-select-box-option${index === highlightedIndex ? ' highlighted' : ''}${selected ? ' selected' : ''}`}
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

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';

export interface SelectOption<T extends string> {
  label: string;
  value: T;
  description?: string;
}

export interface SelectBoxProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

interface MenuPosition {
  top: number | undefined;
  bottom: number | undefined;
  left: number;
  width: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

const VIEWPORT_GAP = 8;
const MENU_GAP = 4;
const OPTION_HEIGHT = 38;
const MENU_PADDING = 8;
const MAX_MENU_WIDTH = 320;

function calculateMenuPosition(trigger: HTMLButtonElement, optionCount: number): MenuPosition {
  const rect = trigger.getBoundingClientRect();
  const desiredHeight = optionCount * OPTION_HEIGHT + MENU_PADDING;
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP;
  const spaceAbove = rect.top - VIEWPORT_GAP;
  const placement = spaceBelow < Math.min(desiredHeight, 220) && spaceAbove > spaceBelow ? 'top' : 'bottom';
  const availableHeight = placement === 'top' ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(OPTION_HEIGHT + MENU_PADDING, availableHeight - MENU_GAP);
  const top = placement === 'bottom' ? rect.bottom + MENU_GAP : undefined;
  const bottom = placement === 'top' ? window.innerHeight - rect.top + MENU_GAP : undefined;
  const left = Math.max(VIEWPORT_GAP, Math.min(rect.left, window.innerWidth - rect.width - VIEWPORT_GAP));
  const maxWidth = Math.max(rect.width, Math.min(MAX_MENU_WIDTH, window.innerWidth - left - VIEWPORT_GAP));

  return { top, bottom, left, width: rect.width, maxWidth, maxHeight, placement };
}

export function useSelectBox<T extends string>({ value, options, onChange, disabled = false }: SelectBoxProps<T>) {
  const baseId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const scrollOnHighlight = useRef(true);
  const [open, setOpen] = useState(false);
  if (disabled && open) setOpen(false);
  const isOpen = open && !disabled;
  const selectedIndex = useMemo(() => options.findIndex((option) => option.value === value), [options, value]);
  const [highlightedIndex, setHighlightedIndex] = useState(Math.max(0, selectedIndex));
  const calculatePosition = useCallback(
    (trigger: HTMLButtonElement) => calculateMenuPosition(trigger, options.length),
    [options.length],
  );
  const position = usePopoverPosition(isOpen, triggerRef, calculatePosition);
  const selectedOption = options[selectedIndex];
  const menuId = `${baseId}-menu`;

  useLayoutEffect(() => {
    if (position && scrollOnHighlight.current) {
      menuRef.current?.children[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [position, highlightedIndex]);

  const closeMenu = useCallback((): void => {
    setOpen(false);
  }, []);

  const openMenu = useCallback((): void => {
    if (disabled || options.length === 0) return;
    scrollOnHighlight.current = true;
    setHighlightedIndex(Math.max(0, selectedIndex));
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
      scrollOnHighlight.current = true;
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
      scrollOnHighlight.current = true;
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

  usePopoverDismiss({ open: isOpen, trigger: triggerRef, content: menuRef, onDismiss: closeMenu });

  return {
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
    highlightPointerOption: (index: number) => {
      scrollOnHighlight.current = false;
      setHighlightedIndex(index);
    },
    handleKeyDown,
  };
}

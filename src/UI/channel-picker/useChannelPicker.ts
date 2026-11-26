import { useCallback, useId, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';
import { useChannelSuggestions } from '~/UI/channel-picker/useChannelSuggestions';

export interface MenuGeometry {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

interface UseChannelPickerOptions {
  query: string;
  excluded: readonly string[];
  disabled: boolean;
  readOnly: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onSelect: (channel: KickChannelSuggestion) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

export function useChannelPicker({
  query,
  excluded,
  disabled,
  readOnly,
  inputRef,
  onChange,
  onSelect,
  onKeyDown,
}: UseChannelPickerOptions) {
  const internalInputRef = useRef<HTMLInputElement>(null);
  const input = inputRef ?? internalInputRef;
  const pickerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [keyboardNav, setKeyboardNav] = useState(false);

  const editable = !disabled && !readOnly;
  const expanded = open && Boolean(query.trim()) && editable;
  const { suggestions, status, updating, counts } = useChannelSuggestions(query, expanded, excluded);
  const safeActiveIndex = suggestions.length ? Math.min(activeIndex, suggestions.length - 1) : -1;

  const calculatePosition = useCallback((trigger: HTMLDivElement): MenuGeometry => {
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 268), window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom - 14;
    const spaceAbove = rect.top - 14;
    const placement = spaceBelow < 180 && spaceAbove > spaceBelow ? 'top' : 'bottom';
    const maxHeight = Math.max(88, Math.min(296, placement === 'top' ? spaceAbove : spaceBelow));
    const preferredLeft = rect.left + width <= window.innerWidth - 8 ? rect.left : rect.right - width;
    const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - width - 8));

    return placement === 'top'
      ? { bottom: window.innerHeight - rect.top + 6, left, width, maxHeight, placement }
      : { top: rect.bottom + 6, left, width, maxHeight, placement };
  }, []);

  const geometry = usePopoverPosition(expanded, pickerRef, calculatePosition);
  usePopoverDismiss({ open: expanded, trigger: pickerRef, content: menuRef, onDismiss: () => setOpen(false) });

  const selectChannel = (channel: KickChannelSuggestion): void => {
    setActiveIndex(0);
    setKeyboardNav(false);
    setOpen(false);
    onSelect(channel);
  };

  const highlightIndex = (index: number): void => {
    if (index === safeActiveIndex && !keyboardNav) return;
    setKeyboardNav(false);
    setActiveIndex(index);
  };

  const handleInputChange = (nextValue: string): void => {
    setActiveIndex(0);
    setKeyboardNav(false);
    setOpen(true);
    onChange(nextValue);
  };

  const clearInput = (): void => {
    setActiveIndex(0);
    setOpen(false);
    onChange('');
    input.current?.focus();
  };

  const handleBlur = (relatedTarget: EventTarget | null): void => {
    if (
      relatedTarget instanceof Node &&
      (pickerRef.current?.contains(relatedTarget) || menuRef.current?.contains(relatedTarget))
    ) {
      return;
    }
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || !editable) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (suggestions.length) {
        setKeyboardNav(true);
        setActiveIndex(
          (current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length,
        );
      }
      return;
    }

    if (expanded && suggestions.length && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      setKeyboardNav(true);
      setActiveIndex(event.key === 'Home' ? 0 : suggestions.length - 1);
      return;
    }

    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }

    if (event.key === 'Enter' && expanded && safeActiveIndex >= 0) {
      const selected = suggestions[safeActiveIndex];
      if (selected) {
        event.preventDefault();
        selectChannel(selected);
        return;
      }
    }

    onKeyDown?.(event);
  };

  return {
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
    activeIndex: safeActiveIndex,
    keyboardNav,
    geometry,
    openMenu: () => setOpen(true),
    selectChannel,
    highlightIndex,
    handleInputChange,
    clearInput,
    handleBlur,
    handleKeyDown,
  };
}

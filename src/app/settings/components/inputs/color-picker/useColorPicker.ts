import { useCallback, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { hexToHsv, hsvToHex, normalizeHexColor, normalizeHsvColor } from '~/common/color';
import type { HsvColor } from '~/common/color';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';

interface ColorPickerOptions {
  value: string;
  onChange: (value: string) => void;
  onPreview?: (value: string) => void;
  disabled?: boolean;
}

interface PickerPosition {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
}

const POPOVER_WIDTH = 288;
const POPOVER_HEIGHT = 236;
const VIEWPORT_GAP = 8;
const POPOVER_GAP = 5;
const FALLBACK_COLOR = '#7F7F7F';

function calculatePosition(trigger: HTMLButtonElement): PickerPosition {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * VIEWPORT_GAP);
  const height = Math.min(POPOVER_HEIGHT, window.innerHeight - 2 * VIEWPORT_GAP);
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP;
  const placement = spaceBelow < height && rect.top > spaceBelow ? 'top' : 'bottom';
  const preferredTop = placement === 'top' ? rect.top - height - POPOVER_GAP : rect.bottom + POPOVER_GAP;
  const left = Math.max(VIEWPORT_GAP, Math.min(rect.right - width, window.innerWidth - width - VIEWPORT_GAP));
  const top = Math.max(VIEWPORT_GAP, Math.min(preferredTop, window.innerHeight - height - VIEWPORT_GAP));
  return { top, left, placement };
}

export function useColorPicker({ value, onChange, onPreview, disabled = false }: ColorPickerOptions) {
  const pickerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const previewTimeoutRef = useRef(0);
  const normalizedValue = normalizeHexColor(value) ?? FALLBACK_COLOR;
  const [color, setColor] = useState<HsvColor>(() => hexToHsv(normalizedValue));
  const [alpha, setAlpha] = useState(normalizedValue.slice(7));
  const [hexDraft, setHexDraft] = useState(normalizedValue);
  const [open, setOpen] = useState(false);
  if (disabled && open) setOpen(false);
  const colorRef = useRef(color);
  const alphaRef = useRef(normalizedValue.slice(7));
  const editedHex = useRef<string | null>(null);
  const previewed = useRef(false);
  const pendingColorRef = useRef<HsvColor | null>(null);
  const isOpen = open && !disabled;
  const position = usePopoverPosition(isOpen, triggerRef, calculatePosition);

  const clearPreview = useCallback((): void => {
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    pendingColorRef.current = null;
    window.clearTimeout(previewTimeoutRef.current);
    // Restore the original spelling too, since appearance variables can contain shorthand or lowercase hex.
    if (previewed.current) onPreview?.(value);
    previewed.current = false;
  }, [value, onPreview]);

  const disposePreview = useEffectEvent(clearPreview);
  useLayoutEffect(() => {
    if (isOpen) return () => disposePreview();
  }, [isOpen]);

  const resetColor = useCallback((): void => {
    clearPreview();
    editedHex.current = null;
    colorRef.current = hexToHsv(normalizedValue);
    alphaRef.current = normalizedValue.slice(7);
    setAlpha(alphaRef.current);
    setColor(colorRef.current);
    setHexDraft(normalizedValue);
  }, [clearPreview, normalizedValue]);

  const renderColor = useCallback(
    (nextColor: HsvColor, shouldPreview: boolean, preserveDraft = false): void => {
      const normalized = normalizeHsvColor(nextColor);
      const hex = hsvToHex(normalized) + alphaRef.current;
      colorRef.current = normalized;
      setColor(normalized);
      if (!preserveDraft) {
        editedHex.current = hex;
        setHexDraft(hex);
      }
      if (shouldPreview && onPreview) {
        window.clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = window.setTimeout(() => {
          previewed.current = true;
          onPreview(hex);
        }, 150);
      }
    },
    [onPreview],
  );

  const flushColor = useCallback(
    (shouldPreview: boolean): void => {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
      const nextColor = pendingColorRef.current;
      pendingColorRef.current = null;
      if (nextColor) renderColor(nextColor, shouldPreview);
    },
    [renderColor],
  );

  const queueColor = useCallback(
    (nextColor: HsvColor): void => {
      pendingColorRef.current = normalizeHsvColor(nextColor);
      if (frameRef.current) return;
      frameRef.current = window.requestAnimationFrame(() => flushColor(true));
    },
    [flushColor],
  );

  const commitColor = useCallback((): void => {
    flushColor(false);
    if (editedHex.current === null) return;
    const hex = normalizeHexColor(editedHex.current);
    if (!hex) {
      resetColor();
      return;
    }
    window.clearTimeout(previewTimeoutRef.current);
    editedHex.current = null;
    setHexDraft(hex);
    if (hex !== normalizedValue) onChange(hex);
    else if (previewed.current) onPreview?.(value);
    previewed.current = false;
  }, [flushColor, normalizedValue, onChange, onPreview, resetColor, value]);

  const close = useCallback((): void => {
    commitColor();
    setOpen(false);
  }, [commitColor]);

  const openPicker = (): void => {
    resetColor();
    setOpen(true);
  };

  const updateHex = (nextDraft: string): void => {
    editedHex.current = nextDraft;
    setHexDraft(nextDraft);
    const hex = normalizeHexColor(nextDraft);
    if (!hex) {
      clearPreview();
      return;
    }
    const nextColor = hexToHsv(hex);
    if (nextColor.saturation === 0) nextColor.hue = colorRef.current.hue;
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    pendingColorRef.current = null;
    alphaRef.current = hex.slice(7);
    setAlpha(alphaRef.current);
    renderColor(nextColor, true, true);
  };

  usePopoverDismiss({
    open: isOpen,
    trigger: triggerRef,
    content: popoverRef,
    onDismiss: close,
    onEscape: () => {
      close();
      triggerRef.current?.focus();
    },
  });

  return {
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
  };
}

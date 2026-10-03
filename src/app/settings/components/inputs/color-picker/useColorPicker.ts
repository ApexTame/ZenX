import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP;
  const placement = spaceBelow < POPOVER_HEIGHT && rect.top > spaceBelow ? 'top' : 'bottom';
  const left = Math.min(
    Math.max(VIEWPORT_GAP, rect.right - POPOVER_WIDTH),
    window.innerWidth - POPOVER_WIDTH - VIEWPORT_GAP,
  );
  const top =
    placement === 'top'
      ? Math.max(VIEWPORT_GAP, rect.top - POPOVER_HEIGHT - POPOVER_GAP)
      : Math.min(rect.bottom + POPOVER_GAP, window.innerHeight - POPOVER_HEIGHT - VIEWPORT_GAP);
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
  const colorRef = useRef(color);
  const alphaRef = useRef(normalizedValue.slice(7));
  const pendingColorRef = useRef<HsvColor | null>(null);
  const isOpen = open && !disabled;
  const position = usePopoverPosition(isOpen, triggerRef, calculatePosition);

  const renderColor = useCallback(
    (nextColor: HsvColor, shouldPreview: boolean, preserveDraft = false): void => {
      const normalized = normalizeHsvColor(nextColor);
      const hex = hsvToHex(normalized) + alphaRef.current;
      colorRef.current = normalized;
      setColor(normalized);
      if (!preserveDraft) setHexDraft(hex);
      if (shouldPreview && onPreview) {
        window.clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = window.setTimeout(() => onPreview(hex), 150);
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
    window.clearTimeout(previewTimeoutRef.current);
    const hex = hsvToHex(colorRef.current) + alphaRef.current;
    setHexDraft(hex);
    onPreview?.(hex);
    if (hex !== normalizedValue) onChange(hex);
  }, [flushColor, normalizedValue, onChange, onPreview]);

  const close = useCallback((): void => {
    commitColor();
    setOpen(false);
  }, [commitColor]);

  const openPicker = (): void => {
    const nextColor = hexToHsv(normalizedValue);
    colorRef.current = nextColor;
    alphaRef.current = normalizedValue.slice(7);
    setAlpha(alphaRef.current);
    pendingColorRef.current = null;
    setColor(nextColor);
    setHexDraft(normalizedValue);
    setOpen(true);
  };

  const updateHex = (nextDraft: string): void => {
    setHexDraft(nextDraft);
    const hex = normalizeHexColor(nextDraft);
    if (!hex) return;
    const nextColor = hexToHsv(hex);
    if (nextColor.saturation === 0) nextColor.hue = colorRef.current.hue;
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    pendingColorRef.current = null;
    alphaRef.current = hex.slice(7);
    setAlpha(alphaRef.current);
    renderColor(nextColor, true, true);
  };

  useEffect(
    () => (): void => {
      window.cancelAnimationFrame(frameRef.current);
      window.clearTimeout(previewTimeoutRef.current);
    },
    [],
  );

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
    close,
    openPicker,
  };
}

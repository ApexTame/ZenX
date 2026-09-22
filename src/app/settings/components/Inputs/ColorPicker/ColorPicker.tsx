import { ColorPopover } from '~/app/settings/components/Inputs/ColorPicker/ColorPopover';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import { hexToHsv, hsvToHex, normalizeHexColor, normalizeHsvColor } from '~/common/color';
import type { HsvColor } from '~/common/color';
import type { RefObject } from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ColorPickerProps {
  value: string;
  onChange: (value: string) => void;
  onPreview?: (value: string) => void;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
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

function usePickerPosition(open: boolean, triggerRef: RefObject<HTMLButtonElement | null>): PickerPosition | null {
  const [position, setPosition] = useState<PickerPosition | null>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setPosition(null);
      return;
    }

    let frame = 0;
    const update = (): void => {
      frame = 0;
      if (triggerRef.current) setPosition(calculatePosition(triggerRef.current));
    };
    const scheduleUpdate = (): void => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, { capture: true, passive: true });
    return (): void => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [open, triggerRef]);

  return position;
}

export default function ColorPicker({
  value,
  onChange,
  onPreview,
  label = 'Choose color',
  disabled = false,
  compact = false,
}: ColorPickerProps): React.JSX.Element {
  const pickerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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
  const position = usePickerPosition(isOpen, triggerRef);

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

  useLayoutEffect(() => {
    if (!isOpen || !position) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isOpen, position]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Node)) return;
      if (triggerRef.current?.contains(event.target) || popoverRef.current?.contains(event.target)) return;
      close();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      close();
      triggerRef.current?.focus();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return (): void => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [close, isOpen]);

  return (
    <div
      className={`zenx-color-picker${compact ? ' compact' : ''}${disabled ? ' disabled' : ''}${isOpen ? ' open' : ''}`}
    >
      <button
        ref={triggerRef}
        className="zenx-color-picker-trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? pickerId : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? close() : openPicker())}
      >
        <span className="zenx-color-picker-preview" style={{ backgroundColor: normalizedValue }} />
        {!compact && (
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
              inputRef={inputRef}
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

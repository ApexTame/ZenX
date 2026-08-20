import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { HsvaColor } from '~/common/Colors';
import { colorToHex, formatColor, hsvaToRgba, normalizeHsva, parseColor, rgbaToHsva } from '~/common/Colors';

interface ColorPickerProps {
  value: string;
  onChange: (value: string) => void;
  onPreview?: (value: string) => void;
  label?: string;
  disabled?: boolean;
  alpha?: boolean;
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

interface ColorRailProps {
  label: string;
  value: number;
  className: string;
  children?: ReactNode;
  onChange: (value: number) => void;
  onCommit: () => void;
}

function ColorRail({ label, value, className, children, onChange, onCommit }: ColorRailProps): React.JSX.Element {
  const updateFromPointer = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const nextValue = 1 - (event.clientY - bounds.top) / bounds.height;
    onChange(Math.min(1, Math.max(0, nextValue)));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowLeft'
    ) {
      return;
    }

    event.preventDefault();
    const direction = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1;
    onChange(Math.min(1, Math.max(0, value + direction * 0.01)));
    onCommit();
  };

  return (
    <button
      className={`zenx-color-picker-rail ${className}`}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={onCommit}
      onPointerCancel={onCommit}
      onKeyDown={handleKeyDown}
    >
      {children}
      <span className="zenx-color-picker-rail-thumb" style={{ top: `${(1 - value) * 100}%` }} />
    </button>
  );
}

function calculatePosition(trigger: HTMLButtonElement): PickerPosition {
  const rect = trigger.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP;
  const placement = spaceBelow < POPOVER_HEIGHT && rect.top > spaceBelow ? 'top' : 'bottom';
  const preferredLeft = rect.right - POPOVER_WIDTH;
  const left = Math.min(Math.max(VIEWPORT_GAP, preferredLeft), window.innerWidth - POPOVER_WIDTH - VIEWPORT_GAP);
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
    return () => {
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
  label,
  disabled = false,
  alpha = false,
  compact = false,
}: ColorPickerProps): React.JSX.Element {
  const pickerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const isOpen = open && !disabled;
  const [color, setColor] = useState<HsvaColor>(() => rgbaToHsva(parseColor(value)));
  const colorRef = useRef(color);
  const valueRef = useRef(value);
  const [hexDraft, setHexDraft] = useState(() => colorToHex(parseColor(value)));
  const position = usePickerPosition(isOpen, triggerRef);
  const rgba = hsvaToRgba(color);
  const hex = colorToHex(rgba);
  const hueColor = colorToHex(hsvaToRgba({ hue: color.hue, saturation: 100, value: 100, alpha: 1 }));

  useEffect(() => {
    const next = rgbaToHsva(parseColor(value));
    const normalized = { ...next, hue: next.saturation === 0 ? colorRef.current.hue : next.hue };
    valueRef.current = value;
    colorRef.current = normalized;
    setColor(normalized);
    setHexDraft(colorToHex(parseColor(value)));
  }, [value]);

  const updateColor = useCallback(
    (next: HsvaColor): void => {
      const normalized = normalizeHsva(next);
      colorRef.current = normalized;
      setColor(normalized);
      setHexDraft(colorToHex(hsvaToRgba(normalized)));
      onPreview?.(formatColor(hsvaToRgba(normalized), alpha));
    },
    [alpha, onPreview],
  );

  const persistColor = useCallback((): void => {
    const nextValue = formatColor(hsvaToRgba(colorRef.current), alpha);
    const currentValue = formatColor(parseColor(valueRef.current), alpha);
    if (nextValue === currentValue) return;
    valueRef.current = nextValue;
    onChange(nextValue);
  }, [alpha, onChange]);

  const close = useCallback((): void => {
    persistColor();
    setOpen(false);
  }, [persistColor]);

  const updateSaturation = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const saturation = Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100));
    const brightness = Math.min(100, Math.max(0, (1 - (event.clientY - rect.top) / rect.height) * 100));
    updateColor({ ...colorRef.current, saturation, value: brightness });
  };

  const handleSaturationPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSaturation(event);
  };

  const handleSaturationPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateSaturation(event);
  };

  const handleSaturationKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const next = { ...colorRef.current };
    if (event.key === 'ArrowLeft') next.saturation -= 1;
    else if (event.key === 'ArrowRight') next.saturation += 1;
    else if (event.key === 'ArrowUp') next.value += 1;
    else if (event.key === 'ArrowDown') next.value -= 1;
    else return;
    event.preventDefault();
    updateColor(next);
    persistColor();
  };

  const commitHex = (): void => {
    const normalized = hexDraft.startsWith('#') ? hexDraft : `#${hexDraft}`;
    if (!/^#[\da-f]{6}$/i.test(normalized)) {
      setHexDraft(hex);
      return;
    }
    const next = rgbaToHsva(parseColor(normalized));
    updateColor({ ...next, alpha: colorRef.current.alpha });
    persistColor();
  };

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
    return () => {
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
        aria-label={label ?? 'Choose color'}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? pickerId : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? close() : setOpen(true))}
      >
        <span className="zenx-color-picker-preview zenx-transparency-grid" aria-hidden="true">
          <span style={{ backgroundColor: formatColor(rgba, true) }} />
        </span>
        {!compact && (
          <>
            <span className="zenx-color-picker-summary">
              <span>{hex}</span>
              <span>{alpha ? `${Math.round(color.alpha * 100)}% opacity` : 'Solid color'}</span>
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
            aria-label={label ?? 'Color picker'}
            style={{ top: position.top, left: position.left }}
          >
            <div className="zenx-color-picker-popover-header">
              <span className="zenx-color-picker-current zenx-transparency-grid" aria-hidden="true">
                <span style={{ backgroundColor: formatColor(rgba, true) }} />
              </span>
              <label className="zenx-color-picker-value" htmlFor={`${pickerId}-hex`}>
                <span>Selected color</span>
                <span className="zenx-color-picker-value-input">
                  <span aria-hidden="true">#</span>
                  <input
                    id={`${pickerId}-hex`}
                    value={hexDraft.replace(/^#/, '')}
                    aria-label="Hex color"
                    maxLength={6}
                    spellCheck={false}
                    onChange={(event) => setHexDraft(`#${event.target.value.replace(/[^\da-f]/gi, '')}`)}
                    onBlur={commitHex}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        commitHex();
                        event.currentTarget.select();
                      }
                    }}
                  />
                </span>
              </label>
            </div>

            <div className={`zenx-color-picker-workspace${alpha ? ' alpha' : ''}`}>
              <div
                className="zenx-color-picker-saturation"
                tabIndex={0}
                aria-label="Color saturation and brightness"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(color.value)}
                aria-valuetext={`${Math.round(color.saturation)}% saturation, ${Math.round(color.value)}% brightness`}
                style={{ backgroundColor: hueColor }}
                onPointerDown={handleSaturationPointerDown}
                onPointerMove={handleSaturationPointerMove}
                onPointerUp={persistColor}
                onPointerCancel={persistColor}
                onKeyDown={handleSaturationKeyDown}
              >
                <span
                  className="zenx-color-picker-cursor"
                  style={{ left: `${color.saturation}%`, top: `${100 - color.value}%` }}
                />
              </div>

              <ColorRail
                label="Hue"
                value={color.hue / 359}
                className="zenx-color-picker-hue"
                onChange={(nextValue) => updateColor({ ...colorRef.current, hue: nextValue * 359 })}
                onCommit={persistColor}
              />

              {alpha && (
                <ColorRail
                  label="Opacity"
                  value={color.alpha}
                  className="zenx-color-picker-alpha zenx-transparency-grid"
                  onChange={(nextValue) => updateColor({ ...colorRef.current, alpha: nextValue })}
                  onCommit={persistColor}
                >
                  <span
                    className="zenx-color-picker-alpha-color"
                    style={{ background: `linear-gradient(to top, transparent, ${hex})` }}
                  />
                </ColorRail>
              )}
            </div>

            <div className="zenx-color-picker-metrics">
              <span>
                H <output>{Math.round(color.hue)}°</output>
              </span>
              <span>
                S <output>{Math.round(color.saturation)}%</output>
              </span>
              <span>
                B <output>{Math.round(color.value)}%</output>
              </span>
              {alpha && (
                <span>
                  A <output>{Math.round(color.alpha * 100)}%</output>
                </span>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

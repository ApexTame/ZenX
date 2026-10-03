import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { formatMediaDownloadTime } from '~/lib/mediaDownload';

interface VodDurationSliderProps {
  duration: number;
  start: number;
  end: number;
  disabled: boolean;
  onChange: (start: number, end: number) => void;
}

type SliderHandle = 'start' | 'end';

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function getPointerTime(clientX: number, track: HTMLDivElement, duration: number): number {
  const bounds = track.getBoundingClientRect();
  if (!bounds.width) return 0;
  return Math.round(clamp((clientX - bounds.left) / bounds.width, 0, 1) * duration);
}

export default function VodDurationSlider({
  duration,
  start,
  end,
  disabled,
  onChange,
}: VodDurationSliderProps): React.JSX.Element {
  const track = useRef<HTMLDivElement>(null);
  const maximum = Math.max(1, duration);
  const startPercent = (start / maximum) * 100;
  const endPercent = (end / maximum) * 100;

  const updateHandle = (handle: SliderHandle, value: number): void => {
    if (handle === 'start') {
      onChange(clamp(value, 0, Math.max(0, end - 1)), end);
      return;
    }
    onChange(start, clamp(value, Math.min(maximum, start + 1), maximum));
  };

  const updateFromPointer = (handle: SliderHandle, clientX: number): void => {
    if (!track.current) return;
    updateHandle(handle, getPointerTime(clientX, track.current, maximum));
  };

  const handlePointerDown = (handle: SliderHandle, event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(handle, event.clientX);
  };

  const handlePointerMove = (handle: SliderHandle, event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    updateFromPointer(handle, event.clientX);
  };

  const handleKeyDown = (handle: SliderHandle, event: KeyboardEvent<HTMLButtonElement>): void => {
    const value = handle === 'start' ? start : end;
    const step = event.shiftKey ? 60 : 5;
    let nextValue = value;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') nextValue -= step;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') nextValue += step;
    else if (event.key === 'Home') nextValue = handle === 'start' ? 0 : start + 1;
    else if (event.key === 'End') nextValue = handle === 'start' ? end - 1 : maximum;
    else return;

    event.preventDefault();
    updateHandle(handle, nextValue);
  };

  const jumpToPointer = (event: PointerEvent<HTMLDivElement>): void => {
    if (disabled || !track.current || event.target !== event.currentTarget) return;
    const value = getPointerTime(event.clientX, track.current, maximum);
    updateHandle(Math.abs(value - start) <= Math.abs(value - end) ? 'start' : 'end', value);
  };

  return (
    <div className="zenx-vod-duration">
      <div className="zenx-vod-duration-track" ref={track} onPointerDown={jumpToPointer}>
        <span
          className="zenx-vod-duration-selection"
          style={{ left: `${startPercent}%`, width: `${endPercent - startPercent}%` }}
        />
        <button
          className="start"
          aria-label={`Download starts at ${formatMediaDownloadTime(start)}`}
          title={formatMediaDownloadTime(start)}
          disabled={disabled}
          style={{ left: `${startPercent}%` }}
          onKeyDown={(event) => handleKeyDown('start', event)}
          onPointerDown={(event) => handlePointerDown('start', event)}
          onPointerMove={(event) => handlePointerMove('start', event)}
        />
        <button
          className="end"
          aria-label={`Download ends at ${formatMediaDownloadTime(end)}`}
          title={formatMediaDownloadTime(end)}
          disabled={disabled}
          style={{ left: `${endPercent}%` }}
          onKeyDown={(event) => handleKeyDown('end', event)}
          onPointerDown={(event) => handlePointerDown('end', event)}
          onPointerMove={(event) => handlePointerMove('end', event)}
        />
      </div>
      <div className="zenx-vod-duration-times">
        <span>{formatMediaDownloadTime(start)}</span>
        <span>{formatMediaDownloadTime(end - start)} selected</span>
        <span>{formatMediaDownloadTime(end)}</span>
      </div>
    </div>
  );
}

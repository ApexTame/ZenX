import { memo, useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

interface ChatScrollbarProps {
  containerRef: RefObject<HTMLDivElement | null>;
  scrollerRef: RefObject<HTMLDivElement | null>;
  onDragChange: (dragging: boolean) => void;
}

interface DragSession {
  pointerId: number;
  startY: number;
  startScrollTop: number;
  maxScroll: number;
  maxThumbTop: number;
}

const MinThumbHeightPx = 28;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const ChatScrollbar = memo(function ChatScrollbar({
  containerRef,
  scrollerRef,
  onDragChange,
}: ChatScrollbarProps): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const hoveredRef = useRef(false);
  const onDragChangeRef = useRef(onDragChange);
  const lastHeightRef = useRef(-1);
  const lastTopRef = useRef(-1);

  useEffect(() => {
    onDragChangeRef.current = onDragChange;
  }, [onDragChange]);

  const syncThumb = useCallback((): void => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;

    const clientHeight = scroller.clientHeight;
    const scrollHeight = scroller.scrollHeight;
    const trackHeight = track.clientHeight;
    const maxScroll = scrollHeight - clientHeight;
    if (maxScroll <= 1 || trackHeight <= 0) {
      delete track.dataset.overflow;
      return;
    }

    track.dataset.overflow = '';
    const ratioHeight = Math.round((clientHeight / scrollHeight) * trackHeight);
    const thumbHeight = Math.min(trackHeight, Math.max(MinThumbHeightPx, ratioHeight));
    const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
    const thumbTop = maxThumbTop > 0 ? clamp(scroller.scrollTop / maxScroll, 0, 1) * maxThumbTop : 0;

    if (thumbHeight !== lastHeightRef.current) {
      lastHeightRef.current = thumbHeight;
      thumb.style.height = `${thumbHeight}px`;
    }
    if (Math.abs(thumbTop - lastTopRef.current) >= 0.5) {
      lastTopRef.current = thumbTop;
      thumb.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
    }
  }, [scrollerRef]);

  useEffect(() => {
    const container = containerRef.current;
    const scroller = scrollerRef.current;
    if (!container || !scroller) return;

    let frame = 0;
    const scheduleSync = (): void => {
      if (frame || (!hoveredRef.current && !dragRef.current)) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!hoveredRef.current && !dragRef.current) return;
        syncThumb();
      });
    };

    const onPointerEnter = (): void => {
      hoveredRef.current = true;
      syncThumb();
    };

    const onPointerLeave = (): void => {
      hoveredRef.current = false;
    };

    hoveredRef.current = container.matches(':hover');
    syncThumb();

    const resizeObserver = new ResizeObserver(scheduleSync);
    resizeObserver.observe(scroller);
    if (scroller.firstElementChild) resizeObserver.observe(scroller.firstElementChild);

    scroller.addEventListener('scroll', scheduleSync, { passive: true });
    container.addEventListener('pointerenter', onPointerEnter);
    container.addEventListener('pointerleave', onPointerLeave);

    return (): void => {
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      scroller.removeEventListener('scroll', scheduleSync);
      container.removeEventListener('pointerenter', onPointerEnter);
      container.removeEventListener('pointerleave', onPointerLeave);
      if (dragRef.current) {
        dragRef.current = null;
        onDragChangeRef.current(false);
      }
    };
  }, [containerRef, scrollerRef, syncThumb]);

  const stopDragging = (pointerId?: number): void => {
    const active = dragRef.current;
    if (!active || (pointerId !== undefined && active.pointerId !== pointerId)) return;
    dragRef.current = null;
    const track = trackRef.current;
    if (track) {
      delete track.dataset.dragging;
      if (track.hasPointerCapture(active.pointerId)) track.releasePointerCapture(active.pointerId);
    }
    onDragChangeRef.current(false);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !track || !thumb) return;

    const clientHeight = scroller.clientHeight;
    const scrollHeight = scroller.scrollHeight;
    const maxScroll = scrollHeight - clientHeight;
    const trackRect = track.getBoundingClientRect();
    if (maxScroll <= 1 || trackRect.height <= 0) return;

    event.preventDefault();
    event.stopPropagation();

    const thumbHeight = Math.min(
      trackRect.height,
      Math.max(MinThumbHeightPx, Math.round((clientHeight / scrollHeight) * trackRect.height)),
    );
    const maxThumbTop = Math.max(0, trackRect.height - thumbHeight);

    onDragChangeRef.current(true);

    if (event.target !== thumb && maxThumbTop > 0) {
      const targetThumbTop = clamp(event.clientY - trackRect.top - thumbHeight / 2, 0, maxThumbTop);
      scroller.scrollTop = (targetThumbTop / maxThumbTop) * maxScroll;
      syncThumb();
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: scroller.scrollTop,
      maxScroll,
      maxThumbTop,
    };
    track.dataset.dragging = '';
    track.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const active = dragRef.current;
    const scroller = scrollerRef.current;
    const thumb = thumbRef.current;
    if (!active || !scroller || active.pointerId !== event.pointerId || active.maxThumbTop <= 0) return;
    const deltaY = event.clientY - active.startY;
    const nextScrollTop = clamp(
      active.startScrollTop + (deltaY / active.maxThumbTop) * active.maxScroll,
      0,
      active.maxScroll,
    );
    scroller.scrollTop = nextScrollTop;
    if (thumb) {
      const thumbTop = clamp(nextScrollTop / active.maxScroll, 0, 1) * active.maxThumbTop;
      if (Math.abs(thumbTop - lastTopRef.current) >= 0.5) {
        lastTopRef.current = thumbTop;
        thumb.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
      }
    }
  };

  return (
    <div
      ref={trackRef}
      className="zenx-chat-scrollbar"
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => stopDragging(event.pointerId)}
      onPointerCancel={(event) => stopDragging(event.pointerId)}
      onLostPointerCapture={(event) => stopDragging(event.pointerId)}
    >
      <div ref={thumbRef} className="zenx-chat-scrollbar-thumb" />
    </div>
  );
});

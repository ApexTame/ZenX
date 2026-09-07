import { useEffect } from 'react';
import type { RefObject } from 'react';

interface ScrollbarThumb {
  height: number;
  top: number;
}

interface CustomScrollbar {
  update: () => void;
  destroy: () => void;
}

const minimumThumbHeight = 8;

const trackScrollDistance = 200;

export function getScrollbarThumb(scrollHeight: number, clientHeight: number, scrollTop: number): ScrollbarThumb {
  if (scrollHeight <= clientHeight) return { height: 0, top: 0 };

  const height = Math.max(minimumThumbHeight, (clientHeight / scrollHeight) * clientHeight);
  const availableTrack = Math.max(0, clientHeight - height);
  const availableScroll = scrollHeight - clientHeight;
  return { height, top: (scrollTop / availableScroll) * availableTrack };
}

export function attachCustomScrollbar(
  scroller: HTMLElement,
  scrollbar: HTMLElement,
  thumb: HTMLElement,
): CustomScrollbar {
  let animationFrame = 0;
  let dragOffset = 0;
  let dragging = false;
  let trackScrollTimer = 0;

  const setVisible = (visible: boolean): void => {
    scrollbar.classList.toggle('visible', visible);
  };

  const update = (): void => {
    const position = getScrollbarThumb(scroller.scrollHeight, scroller.clientHeight, scroller.scrollTop);
    thumb.style.height = `${position.height}px`;
    thumb.style.transform = `translateY(${position.top}px)`;
    scrollbar.classList.toggle('disabled', position.height === 0);
  };

  const scheduleUpdate = (): void => {
    if (animationFrame) return;
    animationFrame = window.requestAnimationFrame(() => {
      animationFrame = 0;
      update();
    });
  };

  const stopTrackScroll = (): void => {
    if (trackScrollTimer) window.clearInterval(trackScrollTimer);
    trackScrollTimer = 0;
    scrollbar.classList.remove('active');
    window.removeEventListener('mouseup', stopTrackScroll);
  };

  const handleTrackDown = (event: MouseEvent): void => {
    if (event.target !== scrollbar) return;
    const scrollUp = event.clientY < thumb.getBoundingClientRect().top;
    const scroll = (): void => scroller.scrollBy({ top: scrollUp ? -trackScrollDistance : trackScrollDistance });

    scroll();
    trackScrollTimer = window.setInterval(scroll, 150);
    scrollbar.classList.add('active');
    window.addEventListener('mouseup', stopTrackScroll);
    event.preventDefault();
  };

  const stopDragging = (): void => {
    dragging = false;
    scrollbar.classList.remove('active');
    window.removeEventListener('mousemove', handleThumbMove);
    window.removeEventListener('mouseup', stopDragging);
  };

  const handleThumbMove = (event: MouseEvent): void => {
    if (!dragging) return;
    const track = scrollbar.getBoundingClientRect();
    const thumbHeight = thumb.getBoundingClientRect().height;
    const availableTrack = Math.max(1, track.height - thumbHeight);
    const top = Math.min(availableTrack, Math.max(0, event.clientY - track.top - dragOffset));
    const availableScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = (top / availableTrack) * availableScroll;
  };

  const handleThumbDown = (event: MouseEvent): void => {
    dragging = true;
    dragOffset = event.clientY - thumb.getBoundingClientRect().top;
    scrollbar.classList.add('active');
    window.addEventListener('mousemove', handleThumbMove);
    window.addEventListener('mouseup', stopDragging);
    event.preventDefault();
    event.stopPropagation();
  };

  const show = (): void => setVisible(true);
  const hide = (): void => {
    if (!dragging && !trackScrollTimer) setVisible(false);
  };
  const hoverTarget = scroller.parentElement ?? scroller;

  scroller.addEventListener('scroll', scheduleUpdate, { passive: true });
  scrollbar.addEventListener('mousedown', handleTrackDown);
  thumb.addEventListener('mousedown', handleThumbDown);
  hoverTarget.addEventListener('mouseenter', show);
  hoverTarget.addEventListener('mouseleave', hide);

  const resizeObserver = new ResizeObserver(scheduleUpdate);
  resizeObserver.observe(scroller);
  const contentObserver = new MutationObserver(scheduleUpdate);
  contentObserver.observe(scroller, { childList: true, subtree: true });
  update();

  return {
    update,
    destroy: (): void => {
      scroller.removeEventListener('scroll', scheduleUpdate);
      scrollbar.removeEventListener('mousedown', handleTrackDown);
      thumb.removeEventListener('mousedown', handleThumbDown);
      hoverTarget.removeEventListener('mouseenter', show);
      hoverTarget.removeEventListener('mouseleave', hide);
      resizeObserver.disconnect();
      contentObserver.disconnect();
      stopTrackScroll();
      stopDragging();
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
    },
  };
}

export function useCustomScrollbar(
  scroller: RefObject<HTMLElement | null>,
  scrollbar: RefObject<HTMLElement | null>,
  thumb: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!scroller.current || !scrollbar.current || !thumb.current) return;
    return attachCustomScrollbar(scroller.current, scrollbar.current, thumb.current).destroy;
  }, [scroller, scrollbar, thumb]);
}

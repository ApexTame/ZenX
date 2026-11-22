import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createSearchRowHeights } from '~/modules/chat/chat-search/searchRowHeights';
import type { SearchMessage } from '~/modules/chat/chat-search/useChatSearchPanel';

export function useSearchScroll(
  total: number,
  start: number,
  messages: SearchMessage[],
  onWindow: (start: number, count: number) => void,
) {
  const scroller = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const correction = useRef(0);
  const [heights] = useState(createSearchRowHeights);
  const [viewport, setViewport] = useState({ start: 0, end: 0, top: 0, bottom: 0, version: 0 });
  const top = heights.offset(start);
  const bottom = Math.max(0, heights.offset(total) - heights.offset(start + messages.length));

  const update = useCallback((): void => {
    const element = scroller.current;
    if (!element) return;
    const first = Math.max(0, Math.floor((heights.find(element.scrollTop) - 8) / 16) * 16);
    const end = Math.min(total, Math.ceil((heights.find(element.scrollTop + element.clientHeight) + 9) / 16) * 16);
    const top = heights.offset(start);
    const bottom = Math.max(0, heights.offset(total) - heights.offset(start + messages.length));
    const version = heights.version;
    setViewport((previous) =>
      previous.start === first &&
      previous.end === end &&
      previous.top === top &&
      previous.bottom === bottom &&
      previous.version === version
        ? previous
        : { start: first, end, top, bottom, version },
    );
  }, [heights, total, start, messages.length]);
  const schedule = useCallback((): void => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      update();
    });
  }, [update]);

  useLayoutEffect(() => {
    heights.resize(total);
    update();
  }, [heights, total, update]);
  useEffect(() => {
    if (viewport.end > viewport.start) onWindow(viewport.start, viewport.end - viewport.start);
  }, [onWindow, viewport.start, viewport.end]);
  useLayoutEffect(() => {
    if (!scroller.current || !correction.current) return;
    scroller.current.scrollTop += correction.current;
    correction.current = 0;
    update();
  }, [top, bottom, viewport.version, update]);
  useLayoutEffect(() => {
    const element = scroller.current;
    const content = rows.current;
    if (!element || !content) return;
    const indices = new WeakMap<Element, number>();
    const observer = new ResizeObserver((entries) => {
      const anchor = heights.find(element.scrollTop);
      for (const entry of entries) {
        if (entry.target === element) continue;
        const index = indices.get(entry.target);
        if (index === undefined) continue;
        const height = entry.borderBoxSize[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
        const difference = heights.measure(index, height);
        if (index < anchor) correction.current += difference;
      }
      schedule();
    });
    observer.observe(element);
    [...content.children].forEach((row, index) => {
      indices.set(row, start + index);
      observer.observe(row);
    });
    return (): void => observer.disconnect();
  }, [heights, messages, start, schedule]);
  useEffect(() => (): void => cancelAnimationFrame(frame.current), []);

  // Rows and their spacing change together; measured height corrections apply before paint.
  return { scroller, rows, onScroll: schedule, top, bottom };
}

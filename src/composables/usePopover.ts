import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

export function usePopoverPosition<Position extends object, Trigger extends HTMLElement = HTMLButtonElement>(
  open: boolean,
  trigger: RefObject<Trigger | null>,
  calculate: (trigger: Trigger) => Position,
): Position | null {
  const [position, setPosition] = useState<Position | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const pageWindow = trigger.current?.ownerDocument.defaultView;
    if (!pageWindow) return;
    let frame = 0;

    const update = (): void => {
      frame = 0;
      if (!trigger.current) return;
      const next = calculate(trigger.current);
      setPosition((current) =>
        current &&
        Object.keys(next).every((key) => Object.is(current[key as keyof Position], next[key as keyof Position]))
          ? current
          : next,
      );
    };
    const schedule = (): void => {
      if (!frame) frame = pageWindow.requestAnimationFrame(update);
    };
    const handleScroll = (event: Event): void => {
      const target = event.target;
      if (
        target instanceof Node &&
        target !== pageWindow.document &&
        trigger.current &&
        !target.contains(trigger.current)
      )
        return;
      schedule();
    };

    update();
    pageWindow.addEventListener('resize', schedule);
    pageWindow.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return (): void => {
      pageWindow.cancelAnimationFrame(frame);
      pageWindow.removeEventListener('resize', schedule);
      pageWindow.removeEventListener('scroll', handleScroll, true);
    };
  }, [calculate, open, trigger]);

  return open ? position : null;
}

interface PopoverDismissOptions {
  open: boolean;
  trigger: RefObject<HTMLElement | null>;
  content: RefObject<HTMLElement | null>;
  onDismiss: () => void;
  onEscape?: () => void;
}

export function usePopoverDismiss({ open, trigger, content, onDismiss, onEscape }: PopoverDismissOptions): void {
  const dismiss = useEffectEvent(onDismiss);
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (!onEscape || event.defaultPrevented) return;
    event.preventDefault();
    onEscape();
  });

  useEffect(() => {
    if (!open) return;
    const pageDocument = trigger.current?.ownerDocument;
    if (!pageDocument) return;
    const outside = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Node && !trigger.current?.contains(target) && !content.current?.contains(target)) dismiss();
    };
    const keyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') escape(event);
    };
    pageDocument.addEventListener('pointerdown', outside, true);
    pageDocument.addEventListener('keydown', keyDown);
    return (): void => {
      pageDocument.removeEventListener('pointerdown', outside, true);
      pageDocument.removeEventListener('keydown', keyDown);
    };
  }, [content, open, trigger]);
}

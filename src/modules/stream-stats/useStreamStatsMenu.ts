import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { findReactFiberParent, watchReactHost } from '~/composables/UseReactHook';

interface StatsPlacement {
  video: HTMLVideoElement;
  target: Element;
}

export function useStreamStatsMenu(anchor: HTMLButtonElement) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [player, setPlayer] = useState<StatsPlacement | null>(null);

  useLayoutEffect(() => {
    const pageDocument = anchor.ownerDocument;
    const content = findReactFiberParent<Record<string, unknown>>(
      anchor,
      (fiber) => fiber.type === 'main' || fiber.memoizedProps?.role === 'main',
      80,
    )?.stateNode;
    if (!(content instanceof HTMLElement)) return;
    return watchReactHost(
      (props, fiber) =>
        fiber.type === 'video' &&
        props.id === 'video-player' &&
        fiber.stateNode instanceof HTMLVideoElement &&
        content.contains(fiber.stateNode),
      (host) => {
        if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
        const synchronize = (): void => {
          const fullscreen = pageDocument.fullscreenElement;
          const parent = host.parentElement;
          const target = fullscreen?.contains(host) && !fullscreen.contains(parent) ? fullscreen : parent;
          setPlayer(target ? { video: host, target } : null);
        };
        synchronize();
        pageDocument.addEventListener('fullscreenchange', synchronize);
        return (): void => {
          pageDocument.removeEventListener('fullscreenchange', synchronize);
          setPlayer((current) => (current?.video === host ? null : current));
        };
      },
      pageDocument,
    );
  }, [anchor]);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const pageDocument = anchor.ownerDocument;
    pageDocument.addEventListener('keydown', key, true);
    return (): void => {
      pageDocument.removeEventListener('keydown', key, true);
    };
  }, [anchor, open]);

  return {
    buttonRef,
    open,
    player,
    toggle: (): void => setOpen((current) => !current),
    close: (): void => {
      setOpen(false);
      buttonRef.current?.focus();
    },
  };
}

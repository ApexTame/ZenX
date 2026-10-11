import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { watchReactHost } from '~/composables/UseReactHook';

export function useStreamStatsMenu(anchor: HTMLButtonElement) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [player, setPlayer] = useState<{ video: HTMLVideoElement; target: Element } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const pageDocument = anchor.ownerDocument;
    return watchReactHost(
      (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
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
          setPlayer(null);
        };
      },
      pageDocument,
    );
  }, [anchor, open]);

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
    menuRef,
    open,
    player,
    toggle: (): void => setOpen((current) => !current),
    close: (): void => {
      setOpen(false);
      buttonRef.current?.focus();
    },
  };
}

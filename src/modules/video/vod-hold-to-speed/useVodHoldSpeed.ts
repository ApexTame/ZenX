import { getKickRoute } from '~/common/kickRoute';
import { useEffect, useState } from 'react';
import { watchReactHost } from '~/composables/UseReactHook';
import { getPlayerVideo } from '~/composables/usePlayerHost';

interface Press {
  pointerId: number;
  player: HTMLElement;
  video: HTMLVideoElement;
  timer: number;
  previousRate: number | null;
}

const holdDelay = 500;
let holdRate = 2;

export function setVodHoldSpeed(rate: number): void {
  holdRate = Number.isFinite(rate) ? Math.min(2, Math.max(1.25, rate)) : 2;
}

export function useVodHoldSpeed(player: HTMLElement, video: HTMLVideoElement) {
  const [speed, setSpeed] = useState<number | null>(null);
  useEffect(() => {
    const pageDocument = player.ownerDocument;
    const pageWindow = pageDocument.defaultView;
    if (!pageWindow) return;
    const listeners = new AbortController();
    let press: Press | null = null;
    let suppressedClickPlayer: HTMLElement | null = null;
    let clearClickTimer = 0;
    const timelines = new Set<HTMLElement>();
    const stopTimeline = watchReactHost(
      (props, fiber) =>
        props['aria-label'] === 'Loaded progress' &&
        fiber.stateNode instanceof HTMLElement &&
        getPlayerVideo(fiber.stateNode) === video,
      (progress) => {
        const timeline = progress.parentElement;
        if (!timeline) return (): void => undefined;
        timelines.add(timeline);
        return (): void => {
          timelines.delete(timeline);
        };
      },
      { document: pageDocument, prop: 'aria-label' },
    );

    const release = (suppressClick: boolean): void => {
      const current = press;
      if (!current) return;
      press = null;
      pageWindow.clearTimeout(current.timer);
      setSpeed(null);
      if (current.previousRate === null) return;

      current.video.playbackRate = current.previousRate;
      if (!suppressClick) return;
      suppressedClickPlayer = current.player;
      pageWindow.clearTimeout(clearClickTimer);
      clearClickTimer = pageWindow.setTimeout((): void => {
        suppressedClickPlayer = null;
        clearClickTimer = 0;
      }, 250);
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (press || event.pointerType !== 'mouse' || event.button !== 0) return;
      if (getKickRoute(pageWindow.location.pathname, pageWindow.location.search).kind !== 'vod') return;

      const target = event.target;
      if (!video || !player || !(target instanceof Element) || !player.contains(target)) return;
      if (video.paused || video.ended || video.error) return;

      const bounds = video.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right) return;
      if (event.clientY < bounds.top || event.clientY > bounds.bottom) return;
      const control = target.closest<HTMLElement>(
        'button, a, input, select, textarea, [role="button"], [role="slider"], [role="menu"], [contenteditable]',
      );
      if (control && control !== player) {
        const controlBounds = control.getBoundingClientRect();
        if (controlBounds.width * controlBounds.height < bounds.width * bounds.height * 0.75) return;
      }
      for (const timeline of timelines) if (timeline.contains(target)) return;

      const pending: Press = { pointerId: event.pointerId, player, video, timer: 0, previousRate: null };
      press = pending;
      pending.timer = pageWindow.setTimeout((): void => {
        if (press !== pending || !video.isConnected || video.paused || video.ended) return;
        if (getKickRoute(pageWindow.location.pathname, pageWindow.location.search).kind !== 'vod') return;
        pending.previousRate = video.playbackRate;
        setSpeed(holdRate);
        video.playbackRate = holdRate;
      }, holdDelay);
    };

    const onPointerEnd = (event: PointerEvent): void => {
      if (event.pointerId === press?.pointerId) release(event.type === 'pointerup');
    };
    const onClick = (event: MouseEvent): void => {
      const player = suppressedClickPlayer;
      if (!player) return;
      suppressedClickPlayer = null;
      pageWindow.clearTimeout(clearClickTimer);
      clearClickTimer = 0;
      if (!(event.target instanceof Node) || !player.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    pageDocument.addEventListener('pointerdown', onPointerDown, { capture: true, signal: listeners.signal });
    pageWindow.addEventListener('pointerup', onPointerEnd, { capture: true, signal: listeners.signal });
    pageWindow.addEventListener('pointercancel', onPointerEnd, { capture: true, signal: listeners.signal });
    pageDocument.addEventListener('click', onClick, { capture: true, signal: listeners.signal });
    pageWindow.addEventListener('blur', () => release(false), { signal: listeners.signal });

    return (): void => {
      stopTimeline();
      listeners.abort();
      release(false);
      pageWindow.clearTimeout(clearClickTimer);
    };
  }, [player, video]);
  return speed;
}

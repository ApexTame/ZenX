/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { asRecord } from '~/common/objects';
import { findFiberParent, watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import { getCurrentChannelSlug, normalizeChannelSlug } from '../core/preferences';
import { adBlockerStats } from '../core/statsStore';
import type { AdBlockEvent } from '../core/types';
import '~/assets/Scss/modules/ad-blocker.scss';

interface NoticePlayer {
  video: HTMLVideoElement;
  host: HTMLElement;
  channel: string;
}

interface NoticeDisplay {
  event: AdBlockEvent;
  closing: boolean;
}

const NoticeDurationMs = 5_000;
const ExitAnimationMs = 180;

function resolvePortalTarget({ video, host }: NoticePlayer): Element | null {
  if (!video.isConnected || !host.isConnected) return null;
  const fullscreen = video.ownerDocument.fullscreenElement;
  return fullscreen?.contains(video) && !fullscreen.contains(host) ? fullscreen : host;
}

function formatNoticeLabel(event: AdBlockEvent): string {
  return event.phase === 'preroll' ? 'Blocking pre-roll ads…' : 'Blocking ads…';
}

function formatSkippedSeconds(seconds: number): string | null {
  const whole = Math.round(seconds);
  if (whole < 1) return null;
  const minutes = Math.floor(whole / 60);
  return minutes ? `${minutes}m ${whole % 60}s` : `${whole}s`;
}

function isNoticeEligible(event: AdBlockEvent | null, player: NoticePlayer): event is AdBlockEvent {
  if (!event) return false;
  if (event.kind !== 'live' && event.kind !== 'vod') return false;
  if (Date.now() - event.occurredAt >= NoticeDurationMs) return false;

  const page = player.video.ownerDocument.defaultView;
  if (!page) return false;
  if (event.channel.toLowerCase() !== player.channel) return false;
  if (event.path && event.path !== page.location.pathname) return false;
  return getCurrentChannelSlug(page) === player.channel;
}

function AdBlockerNoticeOverlay({
  player,
  shownEvents,
}: {
  player: NoticePlayer;
  shownEvents: WeakSet<AdBlockEvent>;
}): React.JSX.Element | null {
  const lastEvent = useSyncExternalStore(adBlockerStats.subscribe, () => adBlockerStats.getSnapshot().last);
  const [target, setTarget] = useState<Element | null>(() => resolvePortalTarget(player));
  const [display, setDisplay] = useState<NoticeDisplay | null>(null);
  const timers = useRef<{ hide: number; remove: number }>({ hide: 0, remove: 0 });

  useEffect(() => {
    const pageDocument = player.video.ownerDocument;
    const syncTarget = (): void => setTarget(resolvePortalTarget(player));
    pageDocument.addEventListener('fullscreenchange', syncTarget);
    return (): void => pageDocument.removeEventListener('fullscreenchange', syncTarget);
  }, [player]);

  useEffect(() => {
    const clearTimers = (): void => {
      window.clearTimeout(timers.current.hide);
      window.clearTimeout(timers.current.remove);
      timers.current.hide = 0;
      timers.current.remove = 0;
    };

    if (!lastEvent) {
      clearTimers();
      queueMicrotask(() => setDisplay(null));
      return clearTimers;
    }

    if (!isNoticeEligible(lastEvent, player) || shownEvents.has(lastEvent) || !resolvePortalTarget(player)) {
      return undefined;
    }

    shownEvents.add(lastEvent);
    clearTimers();
    queueMicrotask(() => setDisplay({ event: lastEvent, closing: false }));

    const remainingMs = Math.max(0, NoticeDurationMs - (Date.now() - lastEvent.occurredAt));
    timers.current.hide = window.setTimeout(() => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        setDisplay(null);
        return;
      }
      setDisplay((current) => (current?.event === lastEvent ? { event: lastEvent, closing: true } : current));
      timers.current.remove = window.setTimeout(() => {
        setDisplay((current) => (current?.event === lastEvent ? null : current));
      }, ExitAnimationMs);
    }, remainingMs);

    return clearTimers;
  }, [lastEvent, player, shownEvents]);

  if (!target || !display) return null;

  const skipped = formatSkippedSeconds(display.event.seconds);

  return createPortal(
    <div className="zenx-ad-notice" role="status" inert={display.closing}>
      <span className="zenx-ad-notice-icon" aria-hidden="true">
        <ZenXIcon />
      </span>
      <span className="zenx-ad-notice-text">{formatNoticeLabel(display.event)}</span>
      {skipped ? <span className="zenx-ad-notice-meta">{skipped}</span> : null}
    </div>,
    target,
  );
}

export function mountAdBlockerNotice(): () => void {
  const shownEvents = new WeakSet<AdBlockEvent>();

  return watchReactComponents<Record<string, unknown>, NoticePlayer>({
    filter: 'host',
    hostId: 'video-player',
    identify: (fiber) => {
      if (fiber.type !== 'video' || fiber.memoizedProps?.id !== 'video-player') return null;
      const video = fiber.stateNode;
      if (!(video instanceof HTMLVideoElement)) return null;

      const host = getPlayerHost(video);
      const page = video.ownerDocument.defaultView;
      if (!host || !page) return null;

      const ownerProps = findFiberParent<Record<string, unknown>>(
        fiber,
        (parent) => {
          const props = parent.memoizedProps;
          return typeof props?.slug === 'string' || typeof asRecord(props?.channel)?.slug === 'string';
        },
        80,
      )?.memoizedProps;

      const rawSlug = ownerProps?.slug ?? asRecord(ownerProps?.channel)?.slug;
      const channel = typeof rawSlug === 'string' ? normalizeChannelSlug(rawSlug) : getCurrentChannelSlug(page);
      if (!channel || channel !== getCurrentChannelSlug(page)) return null;

      return {
        key: `${page.location.pathname}:${page.location.search}:${channel}`,
        data: { video, host, channel },
      };
    },
    hook: (_fiber, player) =>
      mountComponent(null, <AdBlockerNoticeOverlay player={player} shownEvents={shownEvents} />).unmount,
  });
}

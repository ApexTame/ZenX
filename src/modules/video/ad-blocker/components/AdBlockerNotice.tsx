/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { asRecord } from '~/common/objects';
import { findFiberParent, watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import type { MountedComponent } from '~/modules/mountComponent';
import {
  adBlockerStats,
  getAdBlockerChannel,
  normalizeAdBlockerChannel,
} from '~/modules/video/ad-blocker/adBlockerState';
import type { AdBlockEvent } from '~/modules/video/ad-blocker/adBlockerState';
import '~/assets/Scss/modules/ad-blocker.scss';

interface NoticePlayer {
  video: HTMLVideoElement;
  host: HTMLElement;
  channel: string;
}

function noticeTarget({ video, host }: NoticePlayer): Element | null {
  if (!video.isConnected || !host.isConnected) return null;
  const fullscreen = video.ownerDocument.fullscreenElement;
  return fullscreen?.contains(video) && !fullscreen.contains(host) ? fullscreen : host;
}

function noticeText(event: AdBlockEvent): string {
  return 'phase' in event && event.phase === 'preroll' ? 'Blocking pre-roll ads…' : 'Blocking ads…';
}

function AdBlockerNotice({
  player,
  event,
  closing = false,
}: {
  player: NoticePlayer;
  event: AdBlockEvent;
  closing?: boolean;
}): React.JSX.Element | null {
  const [target, setTarget] = useState(() => noticeTarget(player));
  useEffect(() => {
    const pageDocument = player.video.ownerDocument;
    const move = (): void => setTarget(noticeTarget(player));
    pageDocument.addEventListener('fullscreenchange', move);
    return (): void => pageDocument.removeEventListener('fullscreenchange', move);
  }, [player]);
  return target
    ? createPortal(
        <div className="zenx-ad-blocker-notice" role="status" inert={closing}>
          {noticeText(event)}
        </div>,
        target,
      )
    : null;
}

export function mountAdBlockerNotice(): () => void {
  const shown = new WeakSet<AdBlockEvent>();
  return watchReactComponents<Record<string, unknown>, NoticePlayer>({
    identify: (fiber) => {
      if (fiber.type !== 'video' || fiber.memoizedProps?.id !== 'video-player') return null;
      const video = fiber.stateNode;
      if (!(video instanceof HTMLVideoElement)) return null;
      const host = getPlayerHost(video);
      const page = video.ownerDocument.defaultView;
      if (!host || !page) return null;
      const owner = findFiberParent<Record<string, unknown>>(
        fiber,
        (parent) => {
          const props = parent.memoizedProps;
          return typeof props?.slug === 'string' || typeof asRecord(props?.channel)?.slug === 'string';
        },
        80,
      )?.memoizedProps;
      const slug = owner?.slug ?? asRecord(owner?.channel)?.slug;
      const channel = typeof slug === 'string' ? normalizeAdBlockerChannel(slug) : getAdBlockerChannel(page);
      if (!channel || channel !== getAdBlockerChannel(page)) return null;
      return { key: `${page.location.pathname}:${page.location.search}:${channel}`, data: { video, host, channel } };
    },
    hook: (_fiber, player) => {
      let previous: AdBlockEvent | null = null;
      let mounted: MountedComponent | null = null;
      let dismissal = 0;
      const unmount = (): void => {
        mounted?.unmount();
        mounted = null;
      };
      const dismiss = (event: AdBlockEvent): void => {
        mounted?.render(<AdBlockerNotice player={player} event={event} closing />);
        const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
        dismissal = window.setTimeout(unmount, delay);
      };
      const show = (): void => {
        const event = adBlockerStats.getSnapshot().last;
        if (event === previous) return;
        previous = event;
        if (!event) {
          window.clearTimeout(dismissal);
          unmount();
          return;
        }
        if ((event.kind !== 'live' && event.kind !== 'vod') || Date.now() - event.occurredAt >= 5_000) return;
        const page = player.video.ownerDocument.defaultView;
        if (
          !page ||
          event.channel.toLowerCase() !== player.channel ||
          (event.path && event.path !== page.location.pathname) ||
          getAdBlockerChannel(page) !== player.channel ||
          shown.has(event) ||
          !noticeTarget(player)
        )
          return;
        shown.add(event);
        if (mounted) mounted.render(<AdBlockerNotice player={player} event={event} />);
        else mounted = mountComponent(null, <AdBlockerNotice player={player} event={event} />);
        window.clearTimeout(dismissal);
        dismissal = window.setTimeout(() => dismiss(event), Math.max(0, 5_000 - (Date.now() - event.occurredAt)));
      };
      const unsubscribe = adBlockerStats.subscribe(show);
      show();
      return (): void => {
        unsubscribe();
        window.clearTimeout(dismissal);
        unmount();
      };
    },
  });
}

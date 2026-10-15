/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import type { AdBlockerController } from '~/modules/ad-blocker/adBlocker';
import '~/assets/Scss/modules/ad-blocker.scss';

interface NoticeProps {
  controller: AdBlockerController;
  video: HTMLVideoElement;
  channel: string;
}

function noticeTarget(video: HTMLVideoElement): Element | null {
  if (!video.isConnected) return null;
  const player = getPlayerHost(video) ?? video.parentElement;
  const fullscreen = video.ownerDocument.fullscreenElement;
  if (fullscreen?.contains(video) && !fullscreen.contains(player)) return fullscreen;
  return player;
}

export function AdBlockerNotice({ controller, video, channel }: NoticeProps): React.JSX.Element | null {
  const [target, setTarget] = useState<Element | null>(null);

  useEffect(() => {
    let dismissal = 0;
    const pageDocument = video.ownerDocument;
    const move = (): void => setTarget((current) => (current ? noticeTarget(video) : null));
    const unsubscribe = controller.subscribeAdBlocks((report) => {
      if (report.adBlock !== 'stitched-segments' || !channel || report.channel.toLowerCase() !== channel.toLowerCase())
        return;
      if (!report.segments.some((segment) => segment.id && Number.isFinite(segment.duration) && segment.duration > 0))
        return;
      setTarget(noticeTarget(video));
      window.clearTimeout(dismissal);
      dismissal = window.setTimeout(() => setTarget(null), 5_000);
    });
    pageDocument.addEventListener('fullscreenchange', move);
    return (): void => {
      unsubscribe();
      pageDocument.removeEventListener('fullscreenchange', move);
      window.clearTimeout(dismissal);
    };
  }, [controller, video, channel]);

  return target
    ? createPortal(
        <div className="zenx-ad-blocker-notice" role="status">
          <span>Blocking ads...</span>
        </div>,
        target,
      )
    : null;
}

export function mountAdBlockerNotice(controller: AdBlockerController): () => void {
  return watchReactComponents<Record<string, unknown>, { video: HTMLVideoElement; channel: string }>({
    identify: (fiber) => {
      if (fiber.type !== 'video' || fiber.memoizedProps?.id !== 'video-player') return null;
      const video = fiber.stateNode;
      if (!(video instanceof HTMLVideoElement)) return null;
      const { pathname, search, hostname } = video.ownerDocument.location;
      const route = getKickRoute(pathname, search, hostname);
      if (!route.channelSlug) return null;
      return { key: getKickRouteKey(route), data: { video, channel: route.channelSlug } };
    },
    hook: (_fiber, props) => mountComponent(null, <AdBlockerNotice controller={controller} {...props} />).unmount,
  });
}

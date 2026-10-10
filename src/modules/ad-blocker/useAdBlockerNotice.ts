import { useEffect, useState } from 'react';
import type { AdBlockerController } from '~/modules/ad-blocker/adBlockerPlayback';

function getNoticeTarget(video: HTMLVideoElement): Element | null {
  const fullscreen = video.ownerDocument.fullscreenElement;
  const parent = video.parentElement;
  return fullscreen?.contains(video) && !fullscreen.contains(parent) ? fullscreen : parent;
}

export function useAdBlockerNotice(controller: AdBlockerController, channel: string, video: HTMLVideoElement) {
  const [visible, setVisible] = useState(false);
  const [target, setTarget] = useState(() => getNoticeTarget(video));

  useEffect(() => {
    const pageDocument = video.ownerDocument;
    const synchronize = (): void => setTarget(getNoticeTarget(video));
    pageDocument.addEventListener('fullscreenchange', synchronize);
    return (): void => pageDocument.removeEventListener('fullscreenchange', synchronize);
  }, [video]);

  useEffect(() => {
    let timer = 0;
    const unsubscribe = controller.subscribeAdBlocks((report) => {
      if (!channel || report.channel.toLowerCase() !== channel.toLowerCase()) return;
      setTarget(getNoticeTarget(video));
      setVisible(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), 5_000);
    });
    return (): void => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [controller, channel, video]);

  return { visible, target };
}

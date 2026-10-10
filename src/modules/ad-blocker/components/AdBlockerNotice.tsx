import { createPortal } from 'react-dom';
import type { AdBlockerController } from '~/modules/ad-blocker/adBlockerPlayback';
import { useAdBlockerNotice } from '~/modules/ad-blocker/useAdBlockerNotice';

interface AdBlockerNoticeProps {
  controller: AdBlockerController;
  channel: string;
  video: HTMLVideoElement;
}

export function AdBlockerNotice({ controller, channel, video }: AdBlockerNoticeProps): React.JSX.Element | null {
  const { visible, target } = useAdBlockerNotice(controller, channel, video);
  if (!visible || !target) return null;

  return createPortal(
    <div className="zenx-ad-blocker-notice" role="status">
      <span>Blocking ads...</span>
    </div>,
    target,
  );
}

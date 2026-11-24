import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import CopyIcon from '~/assets/Icons/ActionIcons/CopyIcon';
import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { getPlayerHost } from '~/composables/usePlayerHost';
import type { StreamStatsState } from '~/modules/video/stream-stats/mountStreamStats';
import { formatStreamStatsText } from '~/modules/video/stream-stats/streamStats';
import { useStreamStats } from '~/modules/video/stream-stats/useStreamStats';

interface StreamStatsOverlayProps {
  video: HTMLVideoElement;
  onClose: () => void;
}

const stopPropagation = (event: SyntheticEvent): void => {
  event.stopPropagation();
};

export function StreamStatsOverlay({ video, onClose }: StreamStatsOverlayProps): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const { tone, groups } = useStreamStats(video);

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!copied) return;
    const pageWindow = video.ownerDocument.defaultView ?? window;
    const timer = pageWindow.setTimeout(() => setCopied(false), 1_500);
    return (): void => pageWindow.clearTimeout(timer);
  }, [copied, video]);

  const copyStats = (): void => {
    const clipboard = video.ownerDocument.defaultView?.navigator.clipboard ?? navigator.clipboard;
    if (!clipboard?.writeText) return;
    void clipboard
      .writeText(formatStreamStatsText(groups))
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  return (
    <div
      ref={panelRef}
      className="zenx-stream-stats-overlay"
      role="dialog"
      aria-label="Stream stats"
      tabIndex={-1}
      onClick={stopPropagation}
      onPointerDown={stopPropagation}
      onDoubleClick={stopPropagation}
    >
      <div className="zenx-stream-stats-heading">
        <span className="zenx-stream-stats-title">
          <span className="zenx-stream-stats-dot" data-tone={tone} aria-hidden="true" />
          Stream stats
        </span>
        <div className="zenx-stream-stats-actions">
          <button
            type="button"
            aria-label={copied ? 'Copied stream stats' : 'Copy stream stats'}
            title={copied ? 'Copied' : 'Copy stats'}
            onClick={copyStats}
          >
            {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          </button>
          <button type="button" aria-label="Close stream stats" title="Close" onClick={onClose}>
            <CloseIcon aria-hidden="true" />
          </button>
        </div>
      </div>
      {groups.map((group) => (
        <div key={group.title} className="zenx-stream-stats-group" role="group" aria-label={group.title}>
          <span className="zenx-stream-stats-group-title">{group.title}</span>
          {group.rows.map((row) => (
            <div key={row.label} className="zenx-stream-stats-row">
              <span>{row.label}</span>
              <span>{row.value}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function resolveOverlayHost(video: HTMLVideoElement): Element | null {
  const pageDocument = video.ownerDocument;
  const fullscreen = pageDocument.fullscreenElement;
  const playerHost = getPlayerHost(video) ?? video.parentElement;
  if (fullscreen?.contains(video)) {
    return playerHost && fullscreen.contains(playerHost) ? playerHost : fullscreen;
  }
  return playerHost;
}

export function StreamStatsOverlayHost({
  video,
  state,
}: {
  video: HTMLVideoElement;
  state: StreamStatsState;
}): React.JSX.Element | null {
  const open = useSyncExternalStore(state.subscribe, state.isOpen, state.isOpen);
  const [overlayHost, setOverlayHost] = useState<Element | null>(() => resolveOverlayHost(video));

  useLayoutEffect(() => {
    const pageDocument = video.ownerDocument;
    const synchronize = (): void => setOverlayHost(resolveOverlayHost(video));
    synchronize();
    pageDocument.addEventListener('fullscreenchange', synchronize);
    return (): void => pageDocument.removeEventListener('fullscreenchange', synchronize);
  }, [video]);

  useEffect(() => {
    if (!open) return;
    const pageDocument = video.ownerDocument;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      state.close();
    };
    pageDocument.addEventListener('keydown', onKeyDown, true);
    return (): void => pageDocument.removeEventListener('keydown', onKeyDown, true);
  }, [open, state, video]);

  if (!open || !overlayHost) return null;
  return createPortal(<StreamStatsOverlay video={video} onClose={state.close} />, overlayHost);
}

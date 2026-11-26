import { useEffect, useRef, useState } from 'react';
import ScreenshotIcon from '~/assets/Icons/ModuleIcons/ScreenshotIcon';
import { formatShortcutDisplay } from '~/common/shortcut';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import { screenshotShortcutSettingId } from '~/modules/video/screenshot-button/screenshotButton';
import { captureScreenshot } from '~/modules/video/screenshot-button/screenshotCapture';
import type { ScreenshotMode } from '~/modules/video/screenshot-button/screenshotCapture';
import { Tooltip } from '~/UI/Tooltip';

type CaptureFeedback = 'done' | 'error';

interface ScreenshotControlProps {
  mode: ScreenshotMode;
  host: HTMLElement;
}

const feedbackDurationMs = 700;

function getScreenshotLabel(mode: ScreenshotMode): string {
  if (mode === 'save') return 'Save screenshot';
  if (mode === 'copy') return 'Copy screenshot';
  return 'Copy and save screenshot';
}

export default function ScreenshotControl({ mode, host }: ScreenshotControlProps): React.JSX.Element {
  const storedShortcut = useModuleSetting(screenshotShortcutSettingId);
  const shortcut = typeof storedShortcut === 'string' ? storedShortcut.trim() : '';
  const [capturing, setCapturing] = useState(false);
  const [feedback, setFeedback] = useState<CaptureFeedback | undefined>(undefined);
  const capturingRef = useRef(false);
  const mountedRef = useRef(true);
  const feedbackTimerRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    const pageWindow = host.ownerDocument.defaultView;
    return (): void => {
      mountedRef.current = false;
      pageWindow?.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = 0;
    };
  }, [host]);

  const showFeedback = (next: CaptureFeedback): void => {
    const pageWindow = host.ownerDocument.defaultView;
    if (!mountedRef.current) return;
    setFeedback(next);
    if (!pageWindow) return;
    pageWindow.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = pageWindow.setTimeout(() => {
      feedbackTimerRef.current = 0;
      if (mountedRef.current) setFeedback(undefined);
    }, feedbackDurationMs);
  };

  const handleScreenshot = async (): Promise<void> => {
    if (capturingRef.current) return;
    const video = getPlayerVideo(host);
    if (!video) return;

    capturingRef.current = true;
    setCapturing(true);
    try {
      await captureScreenshot(mode, video, host.ownerDocument);
      showFeedback('done');
    } catch (error: unknown) {
      log.warn('Screenshot failed', error);
      showFeedback('error');
    } finally {
      capturingRef.current = false;
      if (mountedRef.current) setCapturing(false);
    }
  };

  const label = getScreenshotLabel(mode);
  const tooltip = shortcut ? `${label} (${formatShortcutDisplay(shortcut)})` : label;

  return (
    <Tooltip variant="player" content={tooltip} placement="top">
      <button
        type="button"
        className="zenx-screenshot-button"
        data-feedback={feedback}
        aria-label={label}
        aria-busy={capturing}
        disabled={capturing}
        onClick={() => handleScreenshot()}
      >
        <ScreenshotIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

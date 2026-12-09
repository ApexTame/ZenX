import { matchesKeyboardShortcut } from '~/common/shortcut';
import { watchReactHost } from '~/composables/UseReactHook';
import { getActivePlayerVideo } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { mountControl } from '~/modules/mountComponent';
import ScreenshotControl from '~/modules/video/screenshot-button/components/ScreenshotControl';
import { captureScreenshot } from '~/modules/video/screenshot-button/screenshotCapture';
import type { ScreenshotMode } from '~/modules/video/screenshot-button/screenshotCapture';
import '~/assets/Scss/modules/screenshot-button.scss';

export const screenshotShortcutSettingId = 'screenshot-button-shortcut';

function parseShortcut(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function mountScreenshotButton(mode: ScreenshotMode, pageDocument: Document = document): () => void {
  let shortcut = parseShortcut(readModuleSetting(screenshotShortcutSettingId));
  let capturing = false;

  const updateShortcut = (value: unknown): void => {
    shortcut = parseShortcut(value);
  };
  const stopSetting = subscribeModuleSetting(screenshotShortcutSettingId, updateShortcut);
  const stopPreview = subscribeModuleSettingPreview(screenshotShortcutSettingId, updateShortcut);

  const unmountControl = mountControl(pageDocument, {
    id: 'screenshot',
    target: 'player',
    order: 20,
    content: (host) => <ScreenshotControl mode={mode} host={host} />,
  });

  const videos = new Set<HTMLVideoElement>();
  const stopVideos = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (element) => {
      if (!(element instanceof HTMLVideoElement)) return (): void => undefined;
      videos.add(element);
      return (): void => {
        videos.delete(element);
      };
    },
    { document: pageDocument, id: 'video-player' },
  );

  const triggerShortcutCapture = async (video: HTMLVideoElement): Promise<void> => {
    if (capturing) return;
    capturing = true;
    try {
      await captureScreenshot(mode, video, pageDocument);
    } catch (error: unknown) {
      log.warn('Screenshot failed', error);
    } finally {
      capturing = false;
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!shortcut || !matchesKeyboardShortcut(event, shortcut)) return;
    const video = getActivePlayerVideo(videos, pageDocument);
    if (!video) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    triggerShortcutCapture(video);
  };

  const events = new AbortController();
  pageDocument.addEventListener('keydown', onKeyDown, { signal: events.signal, capture: true });

  return (): void => {
    events.abort();
    stopVideos();
    stopSetting();
    stopPreview();
    videos.clear();
    unmountControl();
  };
}

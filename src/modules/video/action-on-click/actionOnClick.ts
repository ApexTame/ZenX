import { matchesKeyboardShortcut, matchesMouseShortcut, parseMouseShortcut } from '~/common/shortcut';
import type { ParsedMouseShortcut } from '~/common/shortcut';
import { findReactFiberParent, watchReactHost } from '~/composables/UseReactHook';
import { getActivePlayerVideo, getNativePlayer, hasMethods } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';

export type ClickAction = 'pause-play' | 'mute-unmute';

export const actionOnClickShortcutSettingId = 'action-on-click-shortcut';

type ActionTrigger =
  { kind: 'default' } | { kind: 'mouse'; shortcut: ParsedMouseShortcut } | { kind: 'keyboard'; shortcut: string };

interface PlaybackOwnerProps {
  toggleIsPlaying: () => void;
}

interface MutePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
}

const mutePlayerMethods = ['getHTMLVideoElement', 'isMuted', 'setMuted'] as const;

function isMutePlayer(value: unknown): value is MutePlayer {
  return hasMethods<MutePlayer>(value, mutePlayerMethods);
}

function parseTrigger(value: unknown): ActionTrigger {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!normalized) return { kind: 'default' };
  const mouse = parseMouseShortcut(normalized);
  if (mouse) return { kind: 'mouse', shortcut: mouse };
  return { kind: 'keyboard', shortcut: normalized };
}

function togglePlayback(video: HTMLVideoElement): void {
  const owner = findReactFiberParent<PlaybackOwnerProps>(
    video,
    (fiber) => typeof fiber.memoizedProps?.toggleIsPlaying === 'function',
    40,
  );
  if (owner?.memoizedProps?.toggleIsPlaying) {
    owner.memoizedProps.toggleIsPlaying();
    return;
  }

  if (video.paused) video.play().catch(() => undefined);
  else video.pause();
}

function toggleMute(video: HTMLVideoElement): void {
  const player = getNativePlayer(video, isMutePlayer);
  if (player) {
    player.setMuted(!player.isMuted());
    return;
  }

  video.muted = !video.muted;
}

function runAction(action: ClickAction, video: HTMLVideoElement): void {
  if (action === 'pause-play') togglePlayback(video);
  else toggleMute(video);
}

export function startActionOnClick(action: ClickAction, pageDocument: Document = document): () => void {
  let trigger = parseTrigger(readModuleSetting(actionOnClickShortcutSettingId));
  const updateTrigger = (value: unknown): void => {
    trigger = parseTrigger(value);
  };
  const stopSetting = subscribeModuleSetting(actionOnClickShortcutSettingId, updateTrigger);
  const stopPreview = subscribeModuleSettingPreview(actionOnClickShortcutSettingId, updateTrigger);

  const videos = new Set<HTMLVideoElement>();
  const stopHosts = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (element) => {
      if (!(element instanceof HTMLVideoElement)) return (): void => undefined;
      videos.add(element);

      const consumeAndRun = (event: MouseEvent): void => {
        event.preventDefault();
        event.stopImmediatePropagation();
        runAction(action, element);
      };

      const onClick = (event: MouseEvent): void => {
        if (event.defaultPrevented) return;
        if (trigger.kind === 'default') {
          if (event.button === 0) consumeAndRun(event);
          return;
        }
        if (
          trigger.kind === 'mouse' &&
          trigger.shortcut.button === 0 &&
          matchesMouseShortcut(event, trigger.shortcut)
        ) {
          consumeAndRun(event);
        }
      };

      const onMouseDown = (event: MouseEvent): void => {
        if (trigger.kind !== 'mouse' || trigger.shortcut.button !== 1) return;
        if (!matchesMouseShortcut(event, trigger.shortcut)) return;
        // Prevent middle-click autoscroll before auxclick fires on release.
        event.preventDefault();
        event.stopImmediatePropagation();
      };

      const onAuxClick = (event: MouseEvent): void => {
        if (event.defaultPrevented || trigger.kind !== 'mouse' || trigger.shortcut.button !== 1) return;
        if (matchesMouseShortcut(event, trigger.shortcut)) consumeAndRun(event);
      };

      const onContextMenu = (event: MouseEvent): void => {
        if (event.defaultPrevented || trigger.kind !== 'mouse') return;
        // Handle right-click binds, plus macOS Ctrl+Left-Click which dispatches contextmenu instead of click.
        const isContextTrigger =
          trigger.shortcut.button === 2 || (trigger.shortcut.button === 0 && trigger.shortcut.ctrlKey);
        if (isContextTrigger && matchesMouseShortcut(event, trigger.shortcut)) consumeAndRun(event);
      };

      const hostEvents = new AbortController();
      const options = { signal: hostEvents.signal, capture: true };
      element.addEventListener('click', onClick, options);
      element.addEventListener('mousedown', onMouseDown, options);
      element.addEventListener('auxclick', onAuxClick, options);
      element.addEventListener('contextmenu', onContextMenu, options);

      return (): void => {
        videos.delete(element);
        hostEvents.abort();
      };
    },
    { document: pageDocument, id: 'video-player' },
  );

  const onKeyDown = (event: KeyboardEvent): void => {
    if (trigger.kind !== 'keyboard' || !matchesKeyboardShortcut(event, trigger.shortcut)) return;
    const video = getActivePlayerVideo(videos, pageDocument);
    if (!video) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    runAction(action, video);
  };

  const events = new AbortController();
  pageDocument.addEventListener('keydown', onKeyDown, { signal: events.signal, capture: true });

  return (): void => {
    events.abort();
    stopHosts();
    stopSetting();
    stopPreview();
    videos.clear();
  };
}

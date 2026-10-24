import { Categorys } from '~/app/settings/settings';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
import { getNativePlayer } from '~/composables/usePlayerHost';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountControl } from '~/modules/mountComponent';
import { createAdaptiveSpeedController, isAdaptiveSpeedPlayer } from '~/modules/playback-speed/livePlayback';
import type { AdaptiveSpeedPlayer } from '~/modules/playback-speed/livePlayback';
import {
  observePlaybackMode,
  playbackPreferences,
  setCatchUpStrength,
  subscribePlayback,
} from '~/modules/playback-speed/playbackPreferences';
import PlaybackSpeedButton from '~/modules/playback-speed/components/PlaybackSpeedButton';

function connectPlayback(video: HTMLVideoElement): () => void {
  const lifetime = new AbortController();
  const connection = {
    player: null as AdaptiveSpeedPlayer | null,
    controller: null as ReturnType<typeof createAdaptiveSpeedController> | null,
  };
  const configure = (): void =>
    connection.controller?.configure(playbackPreferences.mode, playbackPreferences.strength);
  const connect = (): void => {
    const player = getNativePlayer(video, isAdaptiveSpeedPlayer);
    if (!player || player === connection.player) return;
    connection.controller?.dispose();
    connection.player = player;
    connection.controller = createAdaptiveSpeedController(video, player);
    configure();
  };
  for (const event of ['playing', 'canplay', 'loadedmetadata'])
    video.addEventListener(event, connect, { signal: lifetime.signal });
  const unsubscribe = subscribePlayback(configure);
  connect();
  return (): void => {
    lifetime.abort();
    unsubscribe();
    connection.controller?.dispose();
  };
}

function startPlayback(): () => void {
  const isChannel = (): boolean =>
    getKickRoute(location.pathname, location.search, location.hostname).kind === 'channel';
  const unsubscribe = observePlaybackMode();
  const stopPlayers = watchReactHost(
    (props, fiber) => isChannel() && fiber.type === 'video' && props.id === 'video-player',
    (host) => (host instanceof HTMLVideoElement ? connectPlayback(host) : (): void => undefined),
  );
  const stopButton = mountControl(document, {
    id: 'adaptive-speed',
    target: 'player',
    order: 30,
    visible: isChannel,
    content: (host) => <PlaybackSpeedButton host={host} />,
  });
  return (): void => {
    stopButton();
    stopPlayers();
    unsubscribe();
  };
}

export const Modules = {
  'adaptive-speed': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'Player'],
    label: 'Adaptive Speed',
    description: 'Reduces delay while watching live streams.',
    defaultValue: false,
    effect: (enabled) => (enabled ? startPlayback() : undefined),
  }),
  'adaptive-speed-strength': DefineModule('SLIDER', {
    category: [Categorys.Video, 'Player'],
    label: 'Catch-up Strength',
    description: 'Sets the maximum catch-up speed.',
    defaultValue: 1.25,
    disabledIf: { setting: 'adaptive-speed', equals: false },
    options: { min: 1.25, max: 2, step: 0.25, unit: '×' },
    effect: setCatchUpStrength,
  }),
};

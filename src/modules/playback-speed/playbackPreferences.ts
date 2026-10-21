import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';

export const playbackModes = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'] as const;
export type PlaybackMode = (typeof playbackModes)[number];
export interface PlaybackPreferences {
  mode: PlaybackMode;
  strength: number;
}
export const defaultStrength = 1.25;
export const playbackPreferences: PlaybackPreferences = { mode: 'adaptive', strength: defaultStrength };
const subscribers = new Set<() => void>();

function publish(): void {
  subscribers.forEach((notify) => notify());
}

export function subscribePlayback(notify: () => void): () => void {
  subscribers.add(notify);
  return (): void => {
    subscribers.delete(notify);
  };
}

export const readPlaybackMode = (): PlaybackMode => playbackPreferences.mode;
export const playbackLabel = (mode: PlaybackMode): string =>
  mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;

export function choosePlaybackMode(mode: PlaybackMode): void {
  void setModuleSetting('adaptive-speed-mode', mode);
}

export function setCatchUpStrength(strength: number): void {
  playbackPreferences.strength = Number.isFinite(strength)
    ? Math.min(2, Math.max(defaultStrength, strength))
    : defaultStrength;
  if (strength !== playbackPreferences.strength)
    void setModuleSetting('adaptive-speed-strength', playbackPreferences.strength);
  publish();
}

export function observePlaybackMode(): () => void {
  const receive = (value: unknown): void => {
    playbackPreferences.mode = playbackModes.find((mode) => mode === value) ?? 'adaptive';
    publish();
  };
  receive(readModuleSetting('adaptive-speed-mode'));
  return subscribeModuleSetting('adaptive-speed-mode', receive);
}

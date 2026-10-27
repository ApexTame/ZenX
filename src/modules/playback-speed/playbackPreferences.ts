import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';

export const playbackModes = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'] as const;
export type PlaybackMode = (typeof playbackModes)[number];

export interface PlaybackPreferences {
  mode: PlaybackMode;
  strength: number;
}

export const playbackPreferences: PlaybackPreferences = { mode: 'adaptive', strength: 1.25 };
const listeners = new Set<() => void>();

function updatePlayback(mode: PlaybackMode, strength: number): void {
  if (mode === playbackPreferences.mode && strength === playbackPreferences.strength) return;
  playbackPreferences.mode = mode;
  playbackPreferences.strength = strength;
  listeners.forEach((notify) => notify());
}

export function subscribePlayback(notify: () => void): () => void {
  listeners.add(notify);
  return (): void => {
    listeners.delete(notify);
  };
}

export function readPlaybackMode(): PlaybackMode {
  return playbackPreferences.mode;
}

export function playbackLabel(mode: PlaybackMode): string {
  return mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;
}

export function choosePlaybackMode(mode: PlaybackMode): void {
  void setModuleSetting('adaptive-speed-mode', mode);
}

export function setCatchUpStrength(value: number): void {
  const strength = Number.isFinite(value) ? Math.min(2, Math.max(1.25, value)) : 1.25;
  if (value !== strength) void setModuleSetting('adaptive-speed-strength', strength);
  updatePlayback(playbackPreferences.mode, strength);
}

export function observePlaybackMode(): () => void {
  const refresh = (): void => {
    const stored = readModuleSetting('adaptive-speed-mode');
    const mode = playbackModes.find((candidate) => candidate === stored) ?? 'adaptive';
    updatePlayback(mode, playbackPreferences.strength);
  };
  const unsubscribe = subscribeModuleSetting('adaptive-speed-mode', refresh);
  refresh();
  return unsubscribe;
}

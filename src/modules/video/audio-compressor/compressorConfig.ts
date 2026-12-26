import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';

export const compressorSettingIds = {
  enabledByDefault: 'audio-compressor-default',
  gainEnabled: 'audio-compressor-gain-enabled',
  forceVolume: 'audio-compressor-force-volume',
  gainScroll: 'audio-compressor-gain-scroll',
  gain: 'audio-compressor-gain',
  minGain: 'audio-compressor-gain-min',
  maxGain: 'audio-compressor-gain-max',
  shortcut: 'audio-compressor-shortcut',
  threshold: 'audio-compressor-threshold',
  knee: 'audio-compressor-knee',
  ratio: 'audio-compressor-ratio',
  attack: 'audio-compressor-attack',
  release: 'audio-compressor-release',
  scrollStep: 'volume-on-mouse-wheel-step',
} as const;

export interface GainScrollRule {
  rightMouse: boolean;
  modifier: 'none' | 'alt' | 'shift' | 'ctrl';
}

const gainScrollRules: Record<string, GainScrollRule> = {
  '1': { rightMouse: false, modifier: 'none' },
  '2': { rightMouse: true, modifier: 'none' },
  '3': { rightMouse: false, modifier: 'alt' },
  '4': { rightMouse: true, modifier: 'alt' },
  '5': { rightMouse: false, modifier: 'shift' },
  '6': { rightMouse: true, modifier: 'shift' },
  '7': { rightMouse: false, modifier: 'ctrl' },
  '8': { rightMouse: true, modifier: 'ctrl' },
};

export interface CompressorConfig {
  enabledByDefault: boolean;
  shortcut: string;
  gainEnabled: boolean;
  forceVolume: boolean;
  gain: number;
  minGain: number;
  maxGain: number;
  gainScroll: GainScrollRule | null;
  scrollStep: number;
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

function readBoolean(id: string, fallback: boolean): boolean {
  const value = readModuleSetting(id);
  return typeof value === 'boolean' ? value : fallback;
}

function readString(id: string, fallback: string): string {
  const value = readModuleSetting(id);
  return typeof value === 'string' ? value : fallback;
}

export function readCompressorConfig(previews?: ReadonlyMap<string, number>): CompressorConfig {
  const readNumber = (id: string, fallback: number, min: number, max: number): number => {
    const value = previews?.get(id) ?? readModuleSetting(id);
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, value));
  };
  const minGain = readNumber(compressorSettingIds.minGain, 0, 0, 100) / 100;
  const maxGain = readNumber(compressorSettingIds.maxGain, 200, 100, 1000) / 100;
  const gainScrollKey = readString(compressorSettingIds.gainScroll, '0');

  return {
    enabledByDefault: readBoolean(compressorSettingIds.enabledByDefault, false),
    shortcut: readString(compressorSettingIds.shortcut, '').trim().toLowerCase() || 'a',
    gainEnabled: readBoolean(compressorSettingIds.gainEnabled, false),
    forceVolume: readBoolean(compressorSettingIds.forceVolume, false),
    gain: readNumber(compressorSettingIds.gain, 100, 0, 1000) / 100,
    minGain,
    maxGain,
    gainScroll: Object.hasOwn(gainScrollRules, gainScrollKey) ? gainScrollRules[gainScrollKey]! : null,
    scrollStep: readNumber(compressorSettingIds.scrollStep, 5, 1, 10) / 100,
    threshold: readNumber(compressorSettingIds.threshold, -50, -100, 0),
    knee: readNumber(compressorSettingIds.knee, 40, 0, 40),
    ratio: readNumber(compressorSettingIds.ratio, 12, 1, 20),
    attack: readNumber(compressorSettingIds.attack, 0, 0, 1000) / 1000,
    release: readNumber(compressorSettingIds.release, 250, 0, 1000) / 1000,
  };
}

export function subscribeCompressorConfig(onChange: (config: CompressorConfig) => void): () => void {
  const previews = new Map<string, number>();
  const unsubscribers: (() => void)[] = [];

  for (const id of Object.values(compressorSettingIds)) {
    unsubscribers.push(
      subscribeModuleSetting(id, () => {
        previews.delete(id);
        onChange(readCompressorConfig(previews));
      }),
      subscribeModuleSettingPreview(id, (value) => {
        if (typeof value !== 'number') return;
        if (value === readModuleSetting(id)) previews.delete(id);
        else previews.set(id, value);
        onChange(readCompressorConfig(previews));
      }),
    );
  }

  return (): void => {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
  };
}

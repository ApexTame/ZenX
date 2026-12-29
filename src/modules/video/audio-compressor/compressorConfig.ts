import {
  readModuleSetting,
  readNumberSetting,
  readToggleSetting,
  subscribeModuleSetting,
  subscribeModuleSettingPreview,
} from '~/db/moduleSettings';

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

export const compressorRanges = {
  gain: { defaultValue: 100, min: 0, max: 1000 },
  minGain: { defaultValue: 0, min: 0, max: 100 },
  maxGain: { defaultValue: 200, min: 100, max: 1000 },
  threshold: { defaultValue: -50, min: -100, max: 0 },
  knee: { defaultValue: 40, min: 0, max: 40 },
  ratio: { defaultValue: 12, min: 1, max: 20 },
  attack: { defaultValue: 0, min: 0, max: 1000 },
  release: { defaultValue: 250, min: 0, max: 1000 },
  scrollStep: { defaultValue: 5, min: 1, max: 10 },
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

function readString(id: string, fallback: string): string {
  const value = readModuleSetting(id);
  return typeof value === 'string' ? value : fallback;
}

export function readCompressorConfig(previews?: ReadonlyMap<string, number>): CompressorConfig {
  const readNumber = (key: keyof typeof compressorRanges): number => {
    const id = compressorSettingIds[key];
    const { defaultValue: fallback, min, max } = compressorRanges[key];
    const preview = previews?.get(id);
    if (preview === undefined) return readNumberSetting(id, fallback, min, max);
    return Number.isFinite(preview) ? Math.min(max, Math.max(min, preview)) : fallback;
  };
  const minGain = readNumber('minGain') / 100;
  const maxGain = readNumber('maxGain') / 100;
  const gainScrollKey = readString(compressorSettingIds.gainScroll, '0');

  return {
    enabledByDefault: readToggleSetting(compressorSettingIds.enabledByDefault),
    shortcut: readString(compressorSettingIds.shortcut, '').trim().toLowerCase() || 'a',
    gainEnabled: readToggleSetting(compressorSettingIds.gainEnabled),
    forceVolume: readToggleSetting(compressorSettingIds.forceVolume),
    gain: readNumber('gain') / 100,
    minGain,
    maxGain,
    gainScroll: Object.hasOwn(gainScrollRules, gainScrollKey) ? gainScrollRules[gainScrollKey]! : null,
    scrollStep: readNumber('scrollStep') / 100,
    threshold: readNumber('threshold'),
    knee: readNumber('knee'),
    ratio: readNumber('ratio'),
    attack: readNumber('attack') / 1000,
    release: readNumber('release') / 1000,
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

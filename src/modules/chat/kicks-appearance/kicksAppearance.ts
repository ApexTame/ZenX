import { getModuleSetting, saveModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';

export type KicksDisplay = 'card' | 'inline' | 'hidden';

export interface KicksAppearanceSettings {
  smallGifts: KicksDisplay;
  largeGifts: KicksDisplay;
}

export const KicksSmallGiftsSettingId = 'kicks-small-gifts';
export const KicksLargeGiftsSettingId = 'kicks-large-gifts';

export const DefaultKicksAppearanceSettings: KicksAppearanceSettings = {
  smallGifts: 'card',
  largeGifts: 'card',
};

export const KicksDisplayOptions: SelectOption<KicksDisplay>[] = [
  { label: 'Card', value: 'card', description: 'Use the smaller ZenX gift card with artwork.' },
  { label: 'Inline', value: 'inline', description: 'Show the gift and its message in a compact chat line.' },
  { label: 'Hidden', value: 'hidden', description: 'Do not display these gift messages in chat.' },
];

export function getKicksDisplay(value: unknown): KicksDisplay {
  return value === 'inline' || value === 'hidden' ? value : 'card';
}

export async function getKicksAppearanceSettings(): Promise<KicksAppearanceSettings> {
  const [smallGifts, largeGifts] = await Promise.all([
    getModuleSetting(KicksSmallGiftsSettingId),
    getModuleSetting(KicksLargeGiftsSettingId),
  ]);
  return { smallGifts: getKicksDisplay(smallGifts), largeGifts: getKicksDisplay(largeGifts) };
}

export async function saveKicksAppearanceSettings(settings: KicksAppearanceSettings): Promise<void> {
  await Promise.all([
    saveModuleSetting(KicksSmallGiftsSettingId, settings.smallGifts),
    saveModuleSetting(KicksLargeGiftsSettingId, settings.largeGifts),
  ]);
}

export async function hasKicksAppearanceSettings(): Promise<boolean> {
  const settings = await getKicksAppearanceSettings();
  return settings.smallGifts !== 'card' || settings.largeGifts !== 'card';
}

export function subscribeKicksAppearanceSettings(listener: () => void): () => void {
  const unsubscribeSmall = subscribeModuleSetting(KicksSmallGiftsSettingId, listener);
  const unsubscribeLarge = subscribeModuleSetting(KicksLargeGiftsSettingId, listener);
  return (): void => {
    unsubscribeSmall();
    unsubscribeLarge();
  };
}

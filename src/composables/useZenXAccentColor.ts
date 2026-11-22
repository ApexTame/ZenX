import { useEffect, useState } from 'react';
import { getModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import {
  DefaultZenXAccentColor,
  normalizeZenXAccentColor,
} from '~/modules/appearance/zenx-accent-color/zenxAccentColor';

const ZenXAccentSettingId = 'zenx-accent-color';

export function useZenXAccentColor(): string {
  const [color, setColor] = useState(DefaultZenXAccentColor);

  useEffect(() => {
    let active = true;
    void getModuleSetting(ZenXAccentSettingId).then((value) => {
      if (active) setColor(normalizeZenXAccentColor(value));
    });
    const unsubscribe = subscribeModuleSetting(ZenXAccentSettingId, (value) => {
      setColor(normalizeZenXAccentColor(value));
    });

    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  return color;
}

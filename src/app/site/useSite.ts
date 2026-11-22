import { useEffect, useState } from 'react';
import { mountChat } from '~/app/chat/main';
import { loadModuleSettings, waitForModuleSettingsHydration } from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { chatModules, modules } from '~/modules/moduleRegistry';
import { startModules } from '~/modules/moduleRunner';
import { mountSettingsButton } from '~/modules/settings-button/components/SettingsButton';
import { configureUpdateNotices } from '~/store/updateNotices';

export function useSite(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    configureUpdateNotices(import.meta.env.VITE_ZENX_VERSION, Object.keys(modules));
    const stopSettingsButton = mountSettingsButton();
    const stopChat = mountChat(chatModules);
    let stopModules: (() => void) | undefined;
    let active = true;

    void Promise.all([loadModuleSettings(), waitForModuleSettingsHydration()])
      .then(() => {
        if (!active) return;
        stopModules = startModules(modules);
        setReady(true);
        log.info(`ZenX initialized (${Object.keys(modules).length} modules) (site/kick)`);
      })
      .catch((error: unknown) => log.error('Could not initialize ZenX (site/kick)', error));

    return (): void => {
      active = false;
      stopModules?.();
      stopChat();
      stopSettingsButton();
    };
  }, []);

  return ready;
}

import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import SettingsApp from '~/app/settings/App';
import '~/assets/Scss/settings/settings.scss';
import type { ChatModule, ModuleDefinition, ModuleFile } from '~/modules/moduleDefinition';
import { startModules } from '~/modules/moduleRunner';
import { mountChat } from '~/app/chat/main';
import { mountSettingsButton } from '~/modules/settingsButton/SettingsButton';
import { mountEmoteButton } from '~/modules/emote-button/emoteButton';
import { interceptChatReplies } from '~/common/chat/replySession';
import { waitForModuleSettingsHydration } from '~/db/moduleSettings';
import { configureUpdateNotices } from '~/store/updateNotices';
import { log } from '~/lib/logger';
import { interceptVodPlayback } from '~/store/vodPlayback';

const moduleFiles = import.meta.glob<ModuleFile>('./**/*Module*.{ts,tsx}', { eager: true });
const bootstrapStartedAt = performance.now();

interceptVodPlayback();

const Modules: Record<string, ModuleDefinition> = {};
const chatModules: ChatModule[] = [];

for (const [path, moduleFile] of Object.entries(moduleFiles)) {
  if (moduleFile.Modules) Object.assign(Modules, moduleFile.Modules);

  const parts = path.split('/');
  const moduleKey = parts.at(-2);
  const id = moduleFile.ModuleId ?? moduleKey;

  if (id && moduleFile.Chat) chatModules.push({ id, Component: moduleFile.Chat });

  if (id && moduleFile.Module) {
    Modules[id] = moduleFile.Module;
  }
}

configureUpdateNotices(import.meta.env.VITE_ZENX_VERSION, Object.keys(Modules));
log.info(`Loaded ${Object.keys(Modules).length} modules (site/kick)`);

function mountSettings(): () => void {
  let mountedRoot: ReturnType<typeof createRoot> | null = null;
  let mountedElement: HTMLElement | null = null;

  const mount = (): void => {
    if (!document.body) return;

    const existingRoot = document.getElementById('zenx-settings-root');
    if (existingRoot && document.body.contains(existingRoot)) return;

    mountedRoot?.unmount();
    existingRoot?.remove();
    mountedElement?.remove();

    const settingsRoot = document.createElement('div');
    settingsRoot.id = 'zenx-settings-root';
    document.body.append(settingsRoot);
    mountedElement = settingsRoot;
    mountedRoot = createRoot(settingsRoot);
    mountedRoot.render(createElement(StrictMode, null, createElement(SettingsApp, { modules: Modules })));
  };

  mount();
  const observer = new MutationObserver(mount);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    mountedRoot?.unmount();
    mountedElement?.remove();
  };
}

function waitForDocumentBody(): Promise<void> {
  if (document.body) return Promise.resolve();
  return new Promise((resolve): void => {
    document.addEventListener('DOMContentLoaded', (): void => resolve(), { once: true });
  });
}

mountSettings();

void Promise.all([waitForModuleSettingsHydration(), waitForDocumentBody()]).then((): void => {
  startModules(Modules);
  log.info(`ZenX initialized in ${Math.round(performance.now() - bootstrapStartedAt)}ms (site/kick)`);
});

interceptChatReplies();
mountSettingsButton();
mountChat(chatModules);
mountEmoteButton();

import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import SettingsApp from '~/app/settings/App';
import '~/assets/Scss/settings/settings.scss';
import type { ModuleDefinition, ModuleFile } from '~/common/DefineModule';
import { startModules } from '~/common/ModuleRunner';
import { mountChat } from '~/app/chat/main';
import { mountSettingsButton } from '~/modules/settingsButton/SettingsButton';
import { mountEmoteButton } from '~/modules/emote-button/emoteButton';
import { interceptChatReplies } from '~/lib/replies';
import { interceptNativePusherEvents } from '~/lib/pusher';
import { loadModuleSettings } from '~/db/database';

const moduleFiles = import.meta.glob<ModuleFile>('./**/*Module*.{ts,tsx}', { eager: true });

interceptNativePusherEvents();

export const Modules: Record<string, ModuleDefinition> = {};

for (const [path, moduleFile] of Object.entries(moduleFiles)) {
  if (moduleFile.Modules) Object.assign(Modules, moduleFile.Modules);

  const parts = path.split('/');
  const moduleKey = parts.at(-2);
  const id = moduleFile.ModuleId ?? moduleKey;

  if (id && moduleFile.Module) {
    Modules[id] = moduleFile.Module;
  }
}

function mountSettings(): void {
  if (document.getElementById('zenx-settings-root')) return;

  if (!document.body) {
    document.addEventListener('DOMContentLoaded', mountSettings, { once: true });
    return;
  }

  const settingsRoot = document.createElement('div');
  settingsRoot.id = 'zenx-settings-root';
  document.body.append(settingsRoot);

  createRoot(settingsRoot).render(createElement(StrictMode, null, createElement(SettingsApp, { modules: Modules })));
}

function waitForDocumentBody(): Promise<void> {
  if (document.body) return Promise.resolve();
  return new Promise((resolve): void => {
    document.addEventListener('DOMContentLoaded', (): void => resolve(), { once: true });
  });
}

mountSettings();

void Promise.all([loadModuleSettings(), waitForDocumentBody()]).then((): void => {
  startModules(Modules);
});

interceptChatReplies();
mountSettingsButton();
mountChat();
mountEmoteButton();

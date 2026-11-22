import type { ChatModule, ModuleDefinition, ModuleFile } from '~/modules/moduleDefinition';

const files = import.meta.glob<ModuleFile>('./**/*Module*.{ts,tsx}', { eager: true });

export const modules: Record<string, ModuleDefinition> = {};
export const chatModules: ChatModule[] = [];

for (const file of Object.values(files)) {
  const bundle = file.default;
  Object.assign(modules, bundle.modules);
  if (bundle.chat) chatModules.push(...bundle.chat);
}

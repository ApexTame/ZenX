import type { ChatModule, ModuleBundle, ModuleDefinition } from '~/modules/moduleDefinition';

const files = import.meta.glob<ModuleBundle>('./**/*Module*.{ts,tsx}', { eager: true, import: 'default' });

export const modules: Record<string, ModuleDefinition> = {};
export const chatModules: ChatModule[] = [];

for (const bundle of Object.values(files)) {
  Object.assign(modules, bundle.modules);
  if (bundle.chat) chatModules.push(...bundle.chat);
}

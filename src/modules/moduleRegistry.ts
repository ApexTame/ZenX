import type { ChatModule, ModuleDefinition, ModuleFile } from '~/modules/moduleDefinition';

const files = import.meta.glob<ModuleFile>('./**/*Module*.{ts,tsx}', { eager: true });

export const modules: Record<string, ModuleDefinition> = {};
export const chatModules: ChatModule[] = [];

for (const [path, file] of Object.entries(files)) {
  Object.assign(modules, file.Modules);
  const id = file.ModuleId ?? path.split('/').at(-2);
  if (!id) continue;
  if (file.Module) modules[id] = file.Module;
  if (file.Chat) chatModules.push({ id, Component: file.Chat });
}

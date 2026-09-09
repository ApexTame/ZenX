import { Categorys } from '~/app/settings/settings';
import { readModuleSetting } from '~/db/moduleSettings';
import { DefineModule } from '~/modules/moduleDefinition';

export const ModuleId = 'default-timeout';

export const Module = DefineModule('TEXT', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Default Timeout Duration',
  description: 'How long until timeout. Default 10 minutes.',
  defaultValue: '10',
  placeholder: '10',
  unit: 'min',
});

export function getDefaultTimeoutMinutes(): number {
  const value = readModuleSetting(ModuleId);
  const minutes = typeof value === 'string' ? Number(value.trim()) : Number.NaN;
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : 10;
}

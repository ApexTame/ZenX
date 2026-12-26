import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import type { ProtectedRoleLevel } from '~/common/chat/protectedRoles';

export const ProtectedRoleOptions = [
  { label: 'None', value: 'mods', description: 'Only skip mods and staff.' },
  { label: 'VIPs, OGs & Founders', value: 'vips', description: 'Skip VIPs, OGs, and Founders.' },
  { label: 'VIPs, OGs, Founders & Subs', value: 'subs', description: 'Skip VIPs, OGs, Founders, and Subs.' },
] satisfies SelectOption<ProtectedRoleLevel>[];

import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebarStreamPreview } from '~/modules/sidebars/sidebar-stream-preview/mountSidebarStreamPreview';
import {
  DefaultSidebarPreviewDelay,
  SidebarPreviewAudioSettingId,
  SidebarPreviewDelaySettingId,
} from '~/modules/sidebars/sidebar-stream-preview/sidebarStreamPreview';

export const ModuleId = 'sidebar-stream-preview';

const category: [number, string] = [Categorys.Layout, 'Sidebar'];

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category,
    label: 'Sidebar Stream Previews',
    description: 'Preview live channels by hovering over the sidebar.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountSidebarStreamPreview() : undefined),
  }),
  [SidebarPreviewAudioSettingId]: DefineModule('TOGGLE', {
    category,
    label: 'Sidebar Stream Preview Audio',
    description: 'Plays audio in sidebar stream previews.',
    defaultValue: false,
    disabledIf: { setting: ModuleId, equals: false },
  }),
  [SidebarPreviewDelaySettingId]: DefineModule('SLIDER', {
    category,
    label: 'Sidebar Stream Preview Delay',
    description: 'Sets the hover delay before showing a preview.',
    defaultValue: DefaultSidebarPreviewDelay,
    disabledIf: { setting: ModuleId, equals: false },
    options: { min: 0, max: 5, step: 0.25, unit: 's' },
  }),
};

import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebarStreamPreview } from '~/modules/sidebar-stream-preview/mountSidebarStreamPreview';
import { SidebarPreviewAudioSettingId } from '~/modules/sidebar-stream-preview/sidebarStreamPreview';

export const ModuleId = 'sidebar-stream-preview';

const category: [number, string] = [Categorys.Layout, 'Sidebar'];

export const Modules = {
  [ModuleId]: DefineModule('TOGGLE', {
    category,
    label: 'Sidebar Stream Previews',
    description: 'Shows a live stream preview when hovering over sidebar channels.',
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
};

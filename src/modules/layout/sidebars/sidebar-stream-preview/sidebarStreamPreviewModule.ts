import { defineModules, slider, toggle } from '~/modules/moduleDefinition';
import { disableNativeSidebarPreviews } from '~/modules/layout/sidebars/sidebar-stream-preview/disableNativeSidebarPreviews';
import { mountSidebarStreamPreview } from '~/modules/layout/sidebars/sidebar-stream-preview/mountSidebarStreamPreview';
import {
  DefaultSidebarPreviewDelay,
  DisableNativeSidebarPreviewsSettingId,
  SidebarPreviewAudioSettingId,
  SidebarPreviewDelaySettingId,
} from '~/modules/layout/sidebars/sidebar-stream-preview/sidebarStreamPreview';

export default defineModules(['Layout', 'Sidebar'], {
  'sidebar-stream-preview': toggle({
    label: 'Sidebar Stream Previews',
    description: 'Preview live channels by hovering over the sidebar.',
    start: mountSidebarStreamPreview,
    children: {
      [SidebarPreviewAudioSettingId]: toggle({
        label: 'Sidebar Stream Preview Audio',
        description: 'Plays audio in sidebar stream previews.',
      }),
      [SidebarPreviewDelaySettingId]: slider({
        label: 'Sidebar Stream Preview Delay',
        description: 'Sets the hover delay before showing a preview.',
        defaultValue: DefaultSidebarPreviewDelay,
        min: 0,
        max: 5,
        step: 0.25,
        unit: 's',
      }),
    },
  }),
  [DisableNativeSidebarPreviewsSettingId]: toggle({
    label: 'Disable Native Sidebar Previews',
    description: "Disable native Kick's Sidebar Stream Previews.",
    defaultValue: true,
    start: disableNativeSidebarPreviews,
  }),
});

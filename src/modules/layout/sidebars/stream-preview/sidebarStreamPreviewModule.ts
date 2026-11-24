import { defineModules, slider, text, toggle } from '~/modules/moduleDefinition';
import { PreviewSizeInput } from '~/modules/layout/sidebars/stream-preview/components/PreviewSizeInput';
import { disableNativeSidebarPreviews } from '~/modules/layout/sidebars/stream-preview/disableNativePreviews';
import {
  DefaultPreviewSize,
  formatSidebarPreviewSize,
  updateSidebarPreviewConfig,
} from '~/modules/layout/sidebars/stream-preview/previewConfig';
import { startSidebarStreamPreview } from '~/modules/layout/sidebars/stream-preview/previewController';

export default defineModules(['Layout', 'Sidebar'], {
  'sidebar-stream-preview': toggle({
    label: 'Sidebar Stream Previews',
    description: 'Preview live channels by hovering over the sidebar.',
    start: startSidebarStreamPreview,
    children: {
      'sidebar-stream-preview-audio': toggle({
        label: 'Sidebar Stream Preview Audio',
        description: 'Plays audio in sidebar stream previews.',
        effect: (audioEnabled) => updateSidebarPreviewConfig({ audioEnabled }),
      }),
      'sidebar-stream-preview-delay': slider({
        label: 'Sidebar Stream Preview Delay',
        description: 'Sets the hover delay before showing a preview.',
        defaultValue: 0.25,
        min: 0,
        max: 5,
        step: 0.25,
        unit: 's',
        effect: (delay) => updateSidebarPreviewConfig({ delay }),
      }),
      'sidebar-stream-preview-size': text({
        label: 'Sidebar Stream Preview Size',
        description: 'Sets the preview card width and height in pixels.',
        defaultValue: formatSidebarPreviewSize(DefaultPreviewSize),
        input: PreviewSizeInput,
        effect: (size) => updateSidebarPreviewConfig({ size }),
      }),
    },
  }),
  'disable-native-sidebar-previews': toggle({
    label: 'Disable Native Sidebar Previews',
    description: "Disable native Kick's Sidebar Stream Previews.",
    defaultValue: true,
    start: disableNativeSidebarPreviews,
  }),
});

import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  formatLastLive,
  SidebarLastLiveFormatSettingId,
  SidebarLastLiveSettingId,
} from '~/modules/sidebars/sidebar-last-live/lastLiveTime';
import { useLastLiveClock, useLastLiveTime } from '~/modules/sidebars/sidebar-last-live/useLastLiveTime';

function LastLiveLabel({ channelSlug }: { channelSlug: string }): React.JSX.Element | null {
  const timestamp = useLastLiveTime(channelSlug);
  const format = useModuleSetting(SidebarLastLiveFormatSettingId) === 'date' ? 'date' : 'relative';
  const now = useLastLiveClock(timestamp !== null && format === 'relative');
  if (timestamp === null) return null;

  return (
    <span
      className="zenx-sidebar-last-live"
      title={`Latest available stream ended ${new Date(timestamp).toLocaleString()}`}
    >
      Last live {formatLastLive(timestamp, format, now)}
    </span>
  );
}

export function SidebarLastLive({ channelSlug }: { channelSlug: string }): React.JSX.Element | null {
  const enabled = useModuleSetting(SidebarLastLiveSettingId) === true;
  return enabled ? <LastLiveLabel channelSlug={channelSlug} /> : null;
}

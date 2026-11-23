import { createPortal } from 'react-dom';
import { useModuleSetting, useToggleSetting } from '~/composables/useModuleSetting';
import {
  formatLastLive,
  SidebarLastLiveFormatSettingId,
  SidebarLastLiveSettingId,
} from '~/modules/layout/sidebars/sidebar-last-live/lastLiveTime';
import {
  useLastLiveClock,
  useLastLiveTime,
  useSidebarLastLive,
} from '~/modules/layout/sidebars/sidebar-last-live/useLastLiveTime';

export function LastLiveLabel({
  timestamp,
  className,
}: {
  timestamp: number | null;
  className?: string;
}): React.JSX.Element | null {
  const format = useModuleSetting(SidebarLastLiveFormatSettingId) === 'date' ? 'date' : 'relative';
  const now = useLastLiveClock(timestamp !== null && format === 'relative');
  if (timestamp === null) return null;

  return (
    <span className={className} title={`Latest available stream ended ${new Date(timestamp).toLocaleString()}`}>
      Last live {formatLastLive(timestamp, format, now)}
    </span>
  );
}

export function SidebarLastLive({ channelSlug }: { channelSlug: string }): React.JSX.Element | null {
  const enabled = useToggleSetting(SidebarLastLiveSettingId);
  const timestamp = useLastLiveTime(enabled ? channelSlug : undefined);
  return <LastLiveLabel timestamp={timestamp} className="zenx-sidebar-last-live" />;
}

export function SidebarLastLiveChannels(): React.JSX.Element {
  const { rows, times } = useSidebarLastLive();

  return (
    <>
      {rows.map(({ id, channel, name }) =>
        !channel.isLive && name?.parentElement
          ? createPortal(
              <LastLiveLabel timestamp={times.get(channel.channelSlug) ?? null} className="zenx-sidebar-last-live" />,
              name.parentElement,
              String(id),
            )
          : null,
      )}
    </>
  );
}

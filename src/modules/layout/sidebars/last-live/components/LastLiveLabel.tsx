import { createPortal } from 'react-dom';
import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  formatLastLive,
  SidebarLastLiveFormatSettingId,
  useLastLiveClock,
  useSidebarLastLive,
} from '~/modules/layout/sidebars/last-live/lastLiveStore';

interface LastLiveLabelProps {
  timestamp: number | null;
  className?: string;
}

export function LastLiveLabel({ timestamp, className }: LastLiveLabelProps): React.JSX.Element | null {
  const format = useModuleSetting(SidebarLastLiveFormatSettingId) === 'date' ? 'date' : 'relative';
  const now = useLastLiveClock(timestamp !== null && format === 'relative');
  if (timestamp === null) return null;

  return (
    <span className={className} title={`Latest available stream ended ${new Date(timestamp).toLocaleString()}`}>
      Last live {formatLastLive(timestamp, format, now)}
    </span>
  );
}

export function SidebarLastLivePortals(): React.JSX.Element {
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

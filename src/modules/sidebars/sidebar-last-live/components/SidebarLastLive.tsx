import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { useSidebarRows } from '~/modules/sidebars/sidebarHosts';
import { invalidateLastLiveTime } from '~/modules/sidebars/sidebar-last-live/lastLiveCache';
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

export function SidebarLastLiveChannels(): React.JSX.Element {
  const rows = useSidebarRows();
  useEffect(() => {
    const live = new Set(
      rows
        .filter(({ channel, section }) => channel.isLive && (section === 'following' || section === 'zenx-favorites'))
        .map(({ channel }) => channel.channelSlug),
    );
    live.forEach(invalidateLastLiveTime);
  }, [rows]);

  return (
    <>
      {rows.map(({ id, channel, name }) =>
        !channel.isLive && name?.parentElement
          ? createPortal(<LastLiveLabel channelSlug={channel.channelSlug} />, name.parentElement, String(id))
          : null,
      )}
    </>
  );
}

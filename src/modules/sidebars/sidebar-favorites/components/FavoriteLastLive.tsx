import { useCallback, useState } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { formatLastLive, SidebarLastLiveFormatSettingId } from '~/modules/sidebars/sidebar-last-live/lastLiveTime';
import { useLastLiveClock, useLastLiveTime } from '~/modules/sidebars/sidebar-last-live/useLastLiveTime';

function LastLiveDetail({ channelSlug }: { channelSlug: string }): React.JSX.Element | null {
  const timestamp = useLastLiveTime(channelSlug);
  const format = useModuleSetting(SidebarLastLiveFormatSettingId) === 'date' ? 'date' : 'relative';
  const now = useLastLiveClock(timestamp !== null && format === 'relative');
  if (timestamp === null) return null;

  return (
    <span title={`Latest available stream ended ${new Date(timestamp).toLocaleString()}`}>
      Last live {formatLastLive(timestamp, format, now)}
    </span>
  );
}

export function FavoriteLastLive({ channelSlug }: { channelSlug: string }): React.JSX.Element {
  const [visible, setVisible] = useState(false);
  const ref = useCallback((element: HTMLSpanElement | null) => {
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(element);
    return (): void => observer.disconnect();
  }, []);

  return (
    <span className="zenx-favorite-channel-description" ref={ref}>
      {visible ? <LastLiveDetail channelSlug={channelSlug} /> : null}
    </span>
  );
}

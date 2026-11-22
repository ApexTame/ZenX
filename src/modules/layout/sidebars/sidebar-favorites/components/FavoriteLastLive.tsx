import { useCallback, useState } from 'react';
import { LastLiveLabel } from '~/modules/layout/sidebars/sidebar-last-live/components/SidebarLastLive';
import { useLastLiveTime } from '~/modules/layout/sidebars/sidebar-last-live/useLastLiveTime';

export function FavoriteLastLive({ channelSlug }: { channelSlug: string }): React.JSX.Element {
  const [visible, setVisible] = useState(false);
  const timestamp = useLastLiveTime(visible ? channelSlug : undefined);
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
      <LastLiveLabel timestamp={timestamp} />
    </span>
  );
}

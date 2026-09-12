import { useEffect, useRef, useState } from 'react';
import BookmarkIcon from '~/assets/Icons/ModuleIcons/BookmarkIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface VodBookmarkControlProps {
  onBookmark: () => void;
}

export default function VodBookmarkControl({ onBookmark }: VodBookmarkControlProps): React.JSX.Element {
  const [saved, setSaved] = useState(false);
  const resetTimer = useRef<number | null>(null);
  const label = saved ? 'Moment bookmarked' : 'Bookmark this moment';

  useEffect(
    () => (): void => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  const bookmark = (): void => {
    onBookmark();
    setSaved(true);
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout((): void => setSaved(false), 1_500);
  };

  return (
    <Tooltip content={label} placement="top">
      <button
        className={`zenx-vod-bookmark-button${saved ? ' zenx-vod-bookmark-saved' : ''}`}
        aria-label={label}
        onClick={bookmark}
      >
        <BookmarkIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

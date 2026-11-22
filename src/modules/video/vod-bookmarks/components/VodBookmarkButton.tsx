import { useEffect, useRef, useState } from 'react';
import BookmarkIcon from '~/assets/Icons/ModuleIcons/BookmarkIcon';
import { Tooltip } from '~/UI/Tooltip';

interface VodBookmarkButtonProps {
  onBookmark: () => void;
}

export function VodBookmarkButton({ onBookmark }: VodBookmarkButtonProps): React.JSX.Element {
  const [saved, setSaved] = useState(false);
  const timerRef = useRef<number | null>(null);
  const label = saved ? 'Moment bookmarked' : 'Bookmark this moment';

  useEffect(
    () => (): void => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const handleClick = (): void => {
    onBookmark();
    setSaved(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setSaved(false), 1_500);
  };

  return (
    <Tooltip variant="player" content={label} placement="top">
      <button
        type="button"
        className="zenx-vod-bookmark-button"
        data-saved={saved || undefined}
        aria-label={label}
        onClick={handleClick}
      >
        <BookmarkIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

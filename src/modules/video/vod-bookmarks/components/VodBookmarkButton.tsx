import { useEffect, useState } from 'react';
import BookmarkIcon from '~/assets/Icons/ModuleIcons/BookmarkIcon';
import { Tooltip } from '~/UI/Tooltip';

interface VodBookmarkButtonProps {
  onBookmark: () => Promise<boolean>;
}

const labels = {
  idle: 'Bookmark this moment',
  saving: 'Saving bookmark…',
  saved: 'Moment bookmarked',
  failed: 'Could not save bookmark',
};

export function VodBookmarkButton({ onBookmark }: VodBookmarkButtonProps): React.JSX.Element {
  const [status, setStatus] = useState<keyof typeof labels>('idle');
  const label = labels[status];

  useEffect(() => {
    if (status !== 'saved' && status !== 'failed') return;
    const timer = window.setTimeout(() => setStatus('idle'), 1_500);
    return (): void => window.clearTimeout(timer);
  }, [status]);

  const handleClick = async (): Promise<void> => {
    if (status === 'saving') return;
    setStatus('saving');
    const saved = await onBookmark();
    setStatus(saved ? 'saved' : 'failed');
  };

  return (
    <Tooltip variant="player" content={label} placement="top">
      <button
        type="button"
        className="zenx-bookmarks-button"
        data-saved={status === 'saved' || undefined}
        aria-disabled={status === 'saving'}
        aria-label={label}
        onClick={handleClick}
      >
        <BookmarkIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

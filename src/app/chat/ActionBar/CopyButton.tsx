import { useEffect, useRef, useState } from 'react';
import CopyIcon from '~/assets/Icons/ActionIcons/CopyIcon';
import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import { Tooltip } from '~/UI/Tooltip';

interface CopyButtonProps {
  content: string;
}

export function CopyButton({ content }: CopyButtonProps): React.JSX.Element {
  const [feedback, setFeedback] = useState<'Copied' | 'Copy failed' | null>(null);
  const attempt = useRef(0);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 2000);
    return (): void => clearTimeout(timer);
  }, [feedback]);

  const copyMessage = async (): Promise<void> => {
    const current = ++attempt.current;
    setFeedback(null);
    try {
      await navigator.clipboard.writeText(content);
      if (attempt.current === current) setFeedback('Copied');
    } catch {
      if (attempt.current === current) setFeedback('Copy failed');
    }
  };

  return (
    <Tooltip content={feedback ?? 'Copy'} variant="chat">
      <button type="button" className="zenx-button" aria-label={feedback ?? 'Copy message'} onClick={copyMessage}>
        {feedback === 'Copied' ? <CheckIcon /> : <CopyIcon />}
      </button>
    </Tooltip>
  );
}

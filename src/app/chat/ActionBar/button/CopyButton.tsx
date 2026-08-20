import { useEffect, useRef, useState } from 'react';
import CopyIcon from '~/assets/Icons/ActionIcons/CopyIcon';
import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface CopyButtonProps {
  content: string;
}

export function CopyButton({ content }: CopyButtonProps): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => (): void => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  const copyMessage = (): void => {
    void navigator.clipboard
      .writeText(content)
      .then(() => {
        setCopied(true);
        if (resetTimer.current) clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => undefined);
  };

  return (
    <Tooltip content={copied ? 'Copied' : 'Copy'} variant="chat">
      <button className="zenx-button zenx-button-copy" aria-label="Copy message" onClick={copyMessage}>
        {copied ? <CheckIcon /> : <CopyIcon />}
      </button>
    </Tooltip>
  );
}

import { Copy } from 'lucide-react';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface CopyButtonProps {
  content: string;
}

export function CopyButton({ content }: CopyButtonProps): React.JSX.Element {
  const copyMessage = (): void => {
    void navigator.clipboard.writeText(content).catch(() => undefined);
  };

  return (
    <Tooltip content="Copy message" variant="chat">
      <button className="zenx-button zenx-button-copy" aria-label="Copy message" onClick={copyMessage}>
        <Copy />
      </button>
    </Tooltip>
  );
}

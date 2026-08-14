import { CircleAlert, LoaderCircle, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { getChatStatus } from '~/common/chatStatus';
import type { ChatConnectionStatus } from '~/types/chat';

interface ChatStatusProps {
  loading: boolean;
  error: string | null;
  connection: ChatConnectionStatus;
}

export function ChatStatus({ loading, error, connection }: ChatStatusProps): React.JSX.Element | null {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = (): void => setOnline(true);
    const handleOffline = (): void => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return (): void => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const status = getChatStatus({ loading, error, online, connection });
  if (!status) return null;

  const pending = status.kind === 'loading' || status.kind === 'connecting' || status.kind === 'reconnecting';
  const icon = pending ? <LoaderCircle /> : status.kind === 'offline' ? <WifiOff /> : <CircleAlert />;

  return (
    <Tooltip content={status.label} variant="chat" placement="left">
      <span className={`zenx-chat-status ${status.kind}`} tabIndex={0} aria-label={status.label}>
        {icon}
      </span>
    </Tooltip>
  );
}

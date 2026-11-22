import { useSyncExternalStore } from 'react';
import { readAutoMessagesStatus, subscribeAutoMessagesStatus } from '~/modules/chat/auto-messages/autoMessagesRuntime';

export function AutoMessagesStatus(): React.JSX.Element | null {
  const status = useSyncExternalStore(subscribeAutoMessagesStatus, readAutoMessagesStatus, readAutoMessagesStatus);
  if (!status.message) return null;
  return (
    <span className={status.error ? 'zenx-auto-message-error' : 'zenx-auto-message-hint'} role="status">
      {status.channel ? `${status.channel}: ` : ''}
      {status.message}
    </span>
  );
}

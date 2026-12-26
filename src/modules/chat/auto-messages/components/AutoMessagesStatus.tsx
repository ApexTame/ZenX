import { useSyncExternalStore } from 'react';
import { readAutoMessagesStatus, subscribeAutoMessagesStatus } from '~/modules/chat/auto-messages/autoMessagesRuntime';

export function AutoMessagesStatus(): React.JSX.Element {
  const status = useSyncExternalStore(subscribeAutoMessagesStatus, readAutoMessagesStatus, readAutoMessagesStatus);
  return (
    <span className={status.error ? 'zenx-automessage-error' : 'zenx-automessage-hint'} role="status">
      {status.channel ? `${status.channel}: ` : ''}
      {status.message}
    </span>
  );
}

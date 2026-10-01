import { createPortal } from 'react-dom';
import ModerationLogsIcon from '~/assets/Icons/ChatIcons/ModerationLogsIcon';
import { useChatFeature } from '~/composables/useChatFeature';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { ModLogPanel } from '~/modules/mod-logger/ModLogPanel';
import { ComponentPortal } from '~/modules/mountComponent';
import { useModLogger } from '~/modules/mod-logger/useModLogger';

function ActiveModLogger(): React.JSX.Element {
  const { emotes, buttonMount, open, activeTab, position, logs, close, toggle, setActiveTab } = useModLogger();
  return (
    <>
      {buttonMount?.parentElement && (
        <ComponentPortal target={buttonMount.parentElement} before={buttonMount}>
          <Tooltip content="Moderation logger">
            <button
              className={`zenx-mod-logs-button${open ? ' active' : ''}`}
              aria-label={open ? 'Close moderation logger' : 'Open moderation logger'}
              aria-expanded={open}
              onClick={toggle}
            >
              <ModerationLogsIcon />
            </button>
          </Tooltip>
        </ComponentPortal>
      )}
      {position &&
        createPortal(
          <ModLogPanel
            activeTab={activeTab}
            emotes={emotes}
            logs={logs}
            open={open}
            position={position}
            onClose={close}
            onTabChange={setActiveTab}
          />,
          document.body,
        )}
    </>
  );
}

export function ModLogger(): React.JSX.Element | null {
  const enabled = useChatFeature('moderationLogs');
  return enabled ? <ActiveModLogger /> : null;
}

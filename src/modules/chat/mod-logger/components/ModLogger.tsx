import { useId } from 'react';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { ComponentPortal } from '~/modules/mountComponent';
import { useModLogger } from '~/modules/chat/mod-logger/useModLogger';
import { ModLogToolbar } from '~/modules/chat/mod-logger/components/ModLogToolbar';
import { ModLogPanel } from '~/modules/chat/mod-logger/components/ModLogPanel';

function ActiveModLogger(): React.JSX.Element | null {
  const log = useModLogger();
  const panelId = useId();
  if (!log.mount) return null;

  return (
    <ComponentPortal target={log.mount.target} before={log.mount.before}>
      <div
        className="zenx-mod-logger"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !log.open) return;
          event.preventDefault();
          event.stopPropagation();
          log.close();
        }}
      >
        <ModLogToolbar tab={log.open ? log.tab : null} counts={log.counts} panelId={panelId} onSelect={log.selectTab} />
        <ModLogPanel
          id={panelId}
          tab={log.tab}
          open={log.open}
          entries={log.results}
          total={log.counts.all}
          emotes={log.emotes}
          query={log.query}
          onQueryChange={log.setQuery}
          onClear={log.clear}
          onClose={log.close}
        />
      </div>
    </ComponentPortal>
  );
}

export function ModLogger(): React.JSX.Element | null {
  const enabled = useToggleSetting('mod-logger');
  return enabled ? <ActiveModLogger /> : null;
}

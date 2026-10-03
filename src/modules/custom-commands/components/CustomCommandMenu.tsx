import { ComponentPortal } from '~/modules/mountComponent';
import { getCustomCommandUsageParts } from '~/modules/custom-commands/commandRegistry';
import { useChatFeature } from '~/composables/useChatFeature';
import { useCustomCommandMenu } from '~/modules/custom-commands/useCustomCommandMenu';
import { CommandHelp } from '~/modules/custom-commands/components/CommandHelp';
function renderCommandUsage(usage: string, value: string): React.JSX.Element {
  return (
    <>
      {getCustomCommandUsageParts(usage, value).map((part, index) => (
        <span key={`${index}-${part.text}`}>
          {part.highlightLength > 0 && (
            <span className="zenx-command-match">{part.text.slice(0, part.highlightLength)}</span>
          )}
          {part.text.slice(part.highlightLength)}
        </span>
      ))}
    </>
  );
}

function ActiveCustomCommandMenu(): React.JSX.Element | null {
  const {
    commandMenuOpen,
    mountPoint,
    nativeAnchor,
    mountPointRef,
    commands,
    customCommandIndex,
    value,
    commandError,
    commandHelp,
    completeCommand,
  } = useCustomCommandMenu();
  if (!commandMenuOpen || !mountPoint?.isConnected || !commands.length) return null;
  return (
    <ComponentPortal target={mountPoint} before={nativeAnchor}>
      <li className="zenx-command-group" ref={mountPointRef}>
        <div className="zenx-command-heading">ZenX Commands</div>
        <div className="zenx-command-list">
          {commands.map((command, index) => (
            <button
              key={command.name}
              className={`zenx-command${customCommandIndex === index ? ' selected' : ''}`}
              tabIndex={-1}
              onPointerDownCapture={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onClickCapture={(event) => {
                event.preventDefault();
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                completeCommand(command.name);
              }}
            >
              <span className="zenx-command-label">{renderCommandUsage(command.usage, value)}</span>
              <span className="zenx-command-description">{commandError ?? command.description}</span>
            </button>
          ))}
        </div>
        {commandHelp && <CommandHelp command={commandHelp} />}
      </li>
    </ComponentPortal>
  );
}

export function CustomCommandMenu(): React.JSX.Element | null {
  const enabled = useChatFeature('actionCommand');
  return enabled ? <ActiveCustomCommandMenu /> : null;
}

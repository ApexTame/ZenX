import { ComponentPortal } from '~/modules/mountComponent';
import { getCustomCommandUsageParts } from '~/modules/custom-commands/commandRegistry';
import { useCustomCommandMenu } from '~/modules/custom-commands/useCustomCommandMenu';
import { CommandHelp } from '~/modules/custom-commands/components/CommandHelp';
import { NukePanel } from '~/modules/custom-commands/commands/nuke/components/NukePanel';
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

export function CustomCommandMenu(): React.JSX.Element | null {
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
    nuke,
    nukeEnabled,
  } = useCustomCommandMenu();
  const showMenu = commandMenuOpen && mountPoint?.isConnected && commands.length > 0;
  return (
    <>
      {nukeEnabled && (
        <NukePanel
          controls={nuke}
          onUsePattern={(pattern) => {
            nuke.close();
            completeCommand(`nuke ${pattern}`);
          }}
        />
      )}
      {showMenu && (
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
      )}
    </>
  );
}

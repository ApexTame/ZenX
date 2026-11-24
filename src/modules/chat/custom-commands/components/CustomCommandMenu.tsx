import { ComponentPortal } from '~/modules/mountComponent';
import { commandParts } from '../commandRegistry';
import { nativeCommandMenu } from '../nativeCommandMenu';
import { useCustomCommands } from '../useCustomCommands';

export function CustomCommandMenu(): React.JSX.Element | null {
  const menu = useCustomCommands();
  if (!menu.open || !menu.list?.isConnected) return null;
  const anchor = nativeCommandMenu(menu.list).rows()[0] ?? null;
  return (
    <ComponentPortal target={menu.list} before={anchor}>
      <li className="zenx-command-group">
        <div className="zenx-command-heading">ZenX Commands</div>
        {menu.choices.map((command, index) => (
          <button
            key={command.name}
            className="zenx-command"
            data-selected={menu.selected === index || undefined}
            tabIndex={-1}
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              menu.complete(command.name);
            }}
          >
            <span className="zenx-command-label">
              {commandParts(command, menu.value).map((part, partIndex) => (
                <span key={partIndex}>
                  {part.filled > 0 && <span className="zenx-command-match">{part.text.slice(0, part.filled)}</span>}
                  {part.text.slice(part.filled)}
                </span>
              ))}
            </span>
            <span className="zenx-command-description">{menu.error ?? command.description}</span>
          </button>
        ))}
        {menu.help && (
          <div className="zenx-command-help">
            <span className="zenx-command-help-title">/{menu.help.name}</span>
            {menu.help.help.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
      </li>
    </ComponentPortal>
  );
}

import { ComponentPortal } from '~/modules/mountComponent';
import { NukeLivePreview } from '../commands/nuke/components/NukeLivePreview';
import { NukeStatusBar } from '../commands/nuke/components/NukeStatusBar';
import { nativeCommandMenu } from '../nativeCommandMenu';
import { useCustomCommands } from '../useCustomCommands';
import { CommandHelpCard } from './CommandHelpCard';
import { CommandOption } from './CommandOption';

export function CustomCommandMenu(): React.JSX.Element {
  const menu = useCustomCommands();
  const anchor = menu.open && menu.list?.isConnected ? (nativeCommandMenu(menu.list).rows()[0] ?? null) : null;

  return (
    <>
      <NukeStatusBar
        snapshot={menu.nukeSnapshot}
        onStop={menu.stopNuke}
        onUndo={menu.undoNuke}
        onCancelUndo={menu.cancelUndo}
      />
      {menu.open && menu.list?.isConnected && (
        <ComponentPortal target={menu.list} before={anchor}>
          <li className="zenx-command-group">
            <div className="zenx-command-heading">ZenX Commands</div>
            {menu.choices.map((command, index) => (
              <CommandOption
                key={command.name}
                command={command}
                value={menu.value}
                selected={menu.selected === index}
                description={menu.error ?? command.description}
                onSelect={menu.complete}
              />
            ))}
            {menu.nukePreview && !menu.error && <NukeLivePreview preview={menu.nukePreview} />}
            {menu.help && <CommandHelpCard command={menu.help} />}
          </li>
        </ComponentPortal>
      )}
    </>
  );
}

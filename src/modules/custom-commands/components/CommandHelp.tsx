import type { CustomCommand } from '~/modules/custom-commands/types';

export function CommandHelp({ command }: { command: CustomCommand }): React.JSX.Element {
  return (
    <div className="zenx-command-help">
      <span className="zenx-command-help-title">/{command.name}</span>
      {command.helpText.split('\n').map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}

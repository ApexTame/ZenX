import type { CustomCommand } from '~/modules/custom-commands/types';
import { ActionPatternGenerator } from '~/modules/custom-commands/commands/action/components/ActionPatternGenerator';

export function CommandHelp({ command }: { command: CustomCommand }): React.JSX.Element {
  return (
    <div className="zenx-command-help">
      <span className="zenx-command-help-title">/{command.name}</span>
      {command.name === 'action' && <ActionPatternGenerator />}
      {command.helpText.split('\n').map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}

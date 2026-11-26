import type { ChatCommand } from '../types';

interface CommandHelpCardProps {
  command: ChatCommand;
}

export function CommandHelpCard({ command }: CommandHelpCardProps): React.JSX.Element {
  return (
    <div className="zenx-command-menu">
      <span className="zenx-command-menu-title">/{command.name}</span>
      {command.help.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}

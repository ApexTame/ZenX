import { commandParts } from '../commandRegistry';
import type { ChatCommand } from '../types';

interface CommandOptionProps {
  command: ChatCommand;
  value: string;
  selected: boolean;
  description: string;
  onSelect: (name: string) => void;
}

export function CommandOption({
  command,
  value,
  selected,
  description,
  onSelect,
}: CommandOptionProps): React.JSX.Element {
  return (
    <button
      className="zenx-command-item"
      data-selected={selected || undefined}
      tabIndex={-1}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onSelect(command.name);
      }}
    >
      <span className="zenx-command-name">
        {commandParts(command, value).map((part, index) => (
          <span key={index}>
            {part.filled > 0 && <span className="zenx-command-match">{part.text.slice(0, part.filled)}</span>}
            {part.text.slice(part.filled)}
          </span>
        ))}
      </span>
      <span className="zenx-command-desc">{description}</span>
    </button>
  );
}

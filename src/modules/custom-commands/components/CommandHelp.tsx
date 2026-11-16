import type { CustomCommand } from '~/modules/custom-commands/types';
import { NukePatternGenerator } from '~/modules/custom-commands/commands/nuke/components/NukePatternGenerator';
import type { NukePatternSuggestion } from '~/modules/custom-commands/commands/nuke/nukePatterns';
import { getNukeSuggestionsEnabled } from '~/modules/custom-commands/commands/nuke/nukeSettings';

export function CommandHelp({
  command,
  findPatterns,
}: {
  command: CustomCommand;
  findPatterns: () => NukePatternSuggestion[];
}): React.JSX.Element {
  return (
    <div className="zenx-command-help">
      <span className="zenx-command-help-title">/{command.name}</span>
      {command.name === 'nuke' && getNukeSuggestionsEnabled() && <NukePatternGenerator findPatterns={findPatterns} />}
      {command.helpText.split('\n').map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}

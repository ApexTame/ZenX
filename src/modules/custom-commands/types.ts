import type { ModerationController } from '~/composables/useModeration';
import type { ChatFeedItem } from '~/types/events';
import type { NukeArguments } from '~/modules/custom-commands/commands/nuke/nukeMatching';

export interface CustomCommandContext {
  items: ChatFeedItem[];
  moderation: ModerationController;
}

export interface CustomCommand {
  name: string;
  aliases?: string[];
  usage: string;
  description: string;
  helpText: string;
  moderatorOnly: boolean;
  execute: (
    argumentsText: string,
    context: CustomCommandContext,
  ) =>
    | string
    | { help: CustomCommand }
    | { nuke: NukeArguments }
    | { cancelNuke: true }
    | { undoNuke: true }
    | { copyRegex: string }
    | void;
}

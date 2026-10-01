import type { ModerationController } from '~/composables/useModeration';
import type { ChatFeedItem } from '~/types/events';

export interface CustomCommandContext {
  items: ChatFeedItem[];
  moderation: ModerationController;
}

export interface CustomCommand {
  name: string;
  usage: string;
  description: string;
  helpText: string;
  moderatorOnly: boolean;
  execute: (argumentsText: string, context: CustomCommandContext) => string | { help: CustomCommand } | void;
}

export interface ChatCommand {
  name: 'nuke' | 'regex' | 'undo' | 'help';
  description: string;
  usage: string;
  help: string[];
  moderatorOnly: boolean;
}

export interface CommandPart {
  text: string;
  filled: number;
}

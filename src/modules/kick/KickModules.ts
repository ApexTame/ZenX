import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import { mountTypedEmotes } from '~/modules/emote-button/typedEmotes';
import { setChatFeature } from '~/store/chatFeatures';
import { removeRootAppearanceVariable, setRootAppearanceVariable, toggleRootAppearance } from '~/store/rootAppearance';
import {
  getChatPerformanceSettings,
  setChatCatchUpDuration,
  setChatHistoryLimit,
  setChatMessageDelay,
} from '~/store/chatPerformance';

const FontSizePattern = /^(?:\d+(?:\.\d+)?|\.\d+)$/u;

export function normalizeChatFontSize(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized || !FontSizePattern.test(normalized)) return null;
  return `${normalized}px`;
}

export const Modules: Record<string, ModuleDefinition> = {
  'message-style': DefineModule('SELECT', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Message Style',
    description: 'Choose how chat message spacing and backgrounds look.',
    defaultValue: 'zenx',
    options: [
      { label: 'ZenX', value: 'zenx', description: 'Use ZenX chat spacing and backgrounds.' },
      { label: 'Kick Native', value: 'kick-native', description: "Use Kick's original chat message style." },
    ],
    effect: (style): (() => void) => {
      toggleRootAppearance('zenx-native-messages', style === 'kick-native');
      return (): void => toggleRootAppearance('zenx-native-messages', false);
    },
  }),
  'alternate-backgrounds': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Alternate Backgrounds',
    description: 'Adds alternating backgrounds to chat messages.',
    defaultValue: false,
    effect: (enabled): void => toggleRootAppearance('zenx-alternate-backgrounds', enabled),
  }),
  'alternate-background-color': DefineModule('COLOR', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Alternate Background Color',
    description: 'Sets the alternating chat background color.',
    disabledIf: { setting: 'alternate-backgrounds', equals: false },
    defaultValue: '#0d0f14',
    effect: (color): void => setRootAppearanceVariable('--ZenX-chat-alternate-background-color', color),
  }),
  'custom-chat-font-size': DefineModule('TEXT', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Custom Chat Font Size',
    description: "Overrides Kick's chat font size. Leave blank to use Kick's font-size slider.",
    defaultValue: '',
    placeholder: '16',
    unit: 'px',
    effect: (value): void => {
      const fontSize = normalizeChatFontSize(value);
      if (fontSize) setRootAppearanceVariable('--ZenX-chat-font-size', fontSize);
      else removeRootAppearanceVariable('--ZenX-chat-font-size');
    },
  }),
  'emote-size': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Emotes'],
    label: 'Emote Size',
    description: 'Changes the size of emotes in chat.',
    defaultValue: 1,
    options: { min: 0.5, max: 2.5, step: 0.1, unit: '×' },
    effect: (scale): void => setRootAppearanceVariable('--ZenX-chat-emote-height', `${20 * scale}px`),
  }),
  'emote-spacing': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Emotes'],
    label: 'Emote Spacing',
    description: 'Changes the space between chat emotes.',
    defaultValue: 2,
    options: { min: 0, max: 8, step: 1, unit: 'px' },
    effect: (spacing): void => setRootAppearanceVariable('--ZenX-chat-emote-spacing', `${spacing}px`),
  }),
  'timestamp-format': DefineModule('SELECT', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Timestamp Format',
    description: 'Changes the chat timestamp format.',
    options: [
      { label: 'System', value: 'system', description: "Follow your device's time format." },
      { label: '12-hour', value: '12-hour', description: 'Show timestamps with AM and PM.' },
      { label: '24-hour', value: '24-hour', description: 'Show timestamps from 00:00 to 23:59.' },
    ],
    defaultValue: 'system',
  }),
  'emote-suggestions': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Emotes'],
    label: 'Emote Suggestions',
    description: 'Shows emote suggestions while typing.',
    defaultValue: true,
    effect: (enabled): void => setChatFeature('emoteSuggestions', enabled),
  }),
  'typed-emote-images': DefineModule('SELECT', {
    category: [Categorys.Chat, 'Emotes'],
    label: 'Show Emote Images',
    description: 'Turns a completed emote name into its image in the input after pressing Space.',
    options: [
      { label: 'Disabled', value: 'disabled', description: 'Disable emote images.' },
      {
        label: 'Auto Capitalize',
        value: 'auto-capitalize',
        description: 'Match typed emote names regardless of capitalization and show their images.',
      },
      {
        label: 'Only Caps',
        value: 'only-caps',
        description: 'Show an emote image only when its name is typed in all caps, even if the emote uses mixed case.',
      },
    ],
    defaultValue: 'only-caps',
    effect: (mode): (() => void) | undefined =>
      mode === 'auto-capitalize' || mode === 'only-caps' ? mountTypedEmotes(mode) : undefined,
  }),
  'badge-display': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Appearance'],
    label: 'Badge Display',
    description: 'Shows all chat badges instead of selected badges.',
    defaultValue: false,
    effect: (enabled): void => setChatFeature('allBadges', enabled),
  }),
  'emote-tooltips': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Emotes'],
    label: 'Emote Tooltip Images',
    description: 'Shows emote images and details in tooltips.',
    defaultValue: true,
    effect: (enabled): void => setChatFeature('emoteTooltipImages', enabled),
  }),
  'clip-previews': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Experience'],
    label: 'Clip Previews',
    description: 'Shows a thumbnail and details under Kick clip links.',
    defaultValue: false,
    effect: (enabled): void => setChatFeature('clipPreviews', enabled),
  }),
  'chat-catch-up': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Performance'],
    label: 'Smooth Chat Catch-up',
    description: 'Controls how smoothly chat scrolls to new messages.',
    defaultValue: 0,
    options: { min: 0, max: 1_000, step: 50, unit: ' ms' },
    effect: (duration): (() => void) => {
      const previousDuration = getChatPerformanceSettings().catchUpDuration;
      setChatCatchUpDuration(duration);
      return (): void => setChatCatchUpDuration(previousDuration);
    },
  }),
  'new-message-delay': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Performance'],
    label: 'New Message Delay',
    description: 'Controls how long chat waits before showing new messages.',
    defaultValue: 0,
    options: { min: 0, max: 1_000, step: 25, unit: ' ms' },
    effect: (delay): (() => void) => {
      const previousDelay = getChatPerformanceSettings().messageDelay;
      setChatMessageDelay(delay);
      return (): void => setChatMessageDelay(previousDelay);
    },
  }),
  'chat-history-size': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Performance'],
    label: 'Chat History Size',
    description: 'Sets how many recent chat messages are kept.',
    defaultValue: 250,
    options: { min: 50, max: 1_000, step: 25 },
    effect: (limit): (() => void) => {
      const previousLimit = getChatPerformanceSettings().historyLimit;
      setChatHistoryLimit(limit);
      return (): void => setChatHistoryLimit(previousLimit);
    },
  }),
  'moderation-events': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Moderation'],
    label: 'Moderation Events',
    description: 'Shows moderation events to non-moderators.',
    defaultValue: false,
    effect: (enabled): void => setChatFeature('moderationEvents', enabled),
  }),
  'ignore-clear-chat': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Moderation'],
    label: 'Ignore Clear Chat',
    description: 'Keeps chat messages when a moderator or broadcaster clears chat.',
    defaultValue: false,
    effect: (enabled): void => setChatFeature('ignoreClearChat', enabled),
  }),
};

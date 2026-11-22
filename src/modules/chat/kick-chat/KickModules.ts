import { mountTypedEmotes } from '~/modules/chat/emote-button/typedEmotes';
import { color, defineModules, select, slider, text, toggle } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';
import {
  getChatPerformanceSettings,
  setChatCatchUpDuration,
  setChatHistoryLimit,
  setChatMessageDelay,
} from '~/store/chatPerformance';
import { removeRootAppearanceVariable, setRootAppearanceVariable, toggleRootAppearance } from '~/store/rootAppearance';

const FontSizePattern = /^(?:\d+(?:\.\d+)?|\.\d+)$/u;

export function normalizeChatFontSize(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized || !FontSizePattern.test(normalized)) return null;
  return `${normalized}px`;
}

export default defineModules({
  'message-style': select({
    category: ['Appearance', 'Chat Style'],
    label: 'Message Style',
    description: 'Choose how chat message spacing and backgrounds look.',
    defaultValue: 'zenx',
    options: [
      { label: 'ZenX', value: 'zenx', description: 'Use ZenX chat spacing and backgrounds.' },
      { label: 'Kick Native', value: 'kick-native', description: "Use Kick's original chat message style." },
    ],
    effect: (style) => {
      toggleRootAppearance('zenx-native-messages', style === 'kick-native');
      return (): void => toggleRootAppearance('zenx-native-messages', false);
    },
  }),
  'alternate-backgrounds': toggle({
    category: ['Appearance', 'Chat Style'],
    label: 'Alternate Backgrounds',
    description: 'Adds alternating backgrounds to chat messages.',
    effect: (enabled) => toggleRootAppearance('zenx-alternate-backgrounds', enabled),
    children: {
      'alternate-background-color': color({
        label: 'Alternate Background Color',
        description: 'Sets the alternating chat background color.',
        defaultValue: '#0d0f14',
        effect: (value) => setRootAppearanceVariable('--zenx-chat-alternate-background-color', value),
      }),
    },
  }),
  'custom-chat-font-size': text({
    category: ['Appearance', 'Chat Style'],
    label: 'Custom Chat Font Size',
    description: "Sets chat font size. Leave blank to use Kick's.",
    defaultValue: '',
    placeholder: '16',
    unit: 'px',
    effect: (value) => {
      const fontSize = normalizeChatFontSize(value);
      if (fontSize) setRootAppearanceVariable('--zenx-chat-font-size', fontSize);
      else removeRootAppearanceVariable('--zenx-chat-font-size');
    },
  }),
  'emote-size': slider({
    category: ['Chat', 'Emotes'],
    label: 'Emote Size',
    description: 'Changes the size of emotes in chat.',
    defaultValue: 1,
    min: 0.5,
    max: 2.5,
    step: 0.1,
    unit: '×',
    effect: (scale) => setRootAppearanceVariable('--zenx-chat-emote-height', `${20 * scale}px`),
  }),
  'emote-spacing': slider({
    category: ['Chat', 'Emotes'],
    label: 'Emote Spacing',
    description: 'Changes the space between chat emotes.',
    defaultValue: 2,
    min: 0,
    max: 8,
    step: 1,
    unit: 'px',
    effect: (spacing) => setRootAppearanceVariable('--zenx-chat-emote-spacing', `${spacing}px`),
  }),
  'timestamp-format': select({
    category: ['Appearance', 'Chat Style'],
    label: 'Timestamp Format',
    description: 'Changes the chat timestamp format.',
    defaultValue: 'system',
    options: [
      { label: 'System', value: 'system', description: "Follow your device's time format." },
      { label: '12-hour', value: '12-hour', description: 'Show timestamps with AM and PM.' },
      { label: '24-hour', value: '24-hour', description: 'Show timestamps from 00:00 to 23:59.' },
    ],
  }),
  'emote-suggestions': toggle({
    category: ['Chat', 'Emotes'],
    label: 'Emote Suggestions',
    description: 'Shows emote suggestions while typing.',
    defaultValue: true,
    effect: (enabled) => setChatFeature('emoteSuggestions', enabled),
    children: {
      'emote-tab-completion': toggle({
        label: 'Emote Tab Completion',
        description: 'Press Tab after an emote name to open suggestions.',
        defaultValue: true,
        effect: (enabled) => setChatFeature('emoteTabCompletion', enabled),
      }),
    },
  }),
  'typed-emote-images': select({
    category: ['Chat', 'Emotes'],
    label: 'Show Emote Images',
    description: 'Shows emote images after typing a name and Space.',
    defaultValue: 'only-caps',
    options: [
      { label: 'Disabled', value: 'disabled', description: 'Disable emote images.' },
      {
        label: 'Auto Capitalize',
        value: 'auto-capitalize',
        description: 'Matches emote names in any capitalization.',
      },
      {
        label: 'Only Caps',
        value: 'only-caps',
        description: 'Shows images when you type emote names in all caps.',
      },
    ],
    effect: (mode) => (mode === 'auto-capitalize' || mode === 'only-caps' ? mountTypedEmotes(mode) : undefined),
  }),
  'badge-display': toggle({
    category: ['Appearance', 'Chat Style'],
    label: 'Badge Display',
    description: 'Shows all chat badges instead of selected badges.',
    effect: (enabled) => setChatFeature('allBadges', enabled),
  }),
  'emote-tooltips': toggle({
    category: ['Chat', 'Emotes'],
    label: 'Emote Tooltip Images',
    description: 'Shows emote images and details in tooltips.',
    defaultValue: true,
    effect: (enabled) => setChatFeature('emoteTooltipImages', enabled),
  }),
  'clip-previews': toggle({
    category: ['Chat', 'General'],
    label: 'Clip Previews',
    description: 'Shows a thumbnail and details under Kick clip links.',
    effect: (enabled) => setChatFeature('clipPreviews', enabled),
  }),
  'chat-catch-up': slider({
    category: ['Chat', 'Performance'],
    label: 'Smooth Chat Catch-up',
    description: 'Controls how smoothly chat scrolls to new messages.',
    defaultValue: 0,
    min: 0,
    max: 1_000,
    step: 50,
    unit: ' ms',
    effect: (duration) => {
      const previousDuration = getChatPerformanceSettings().catchUpDuration;
      setChatCatchUpDuration(duration);
      return (): void => setChatCatchUpDuration(previousDuration);
    },
  }),
  'new-message-delay': slider({
    category: ['Chat', 'Performance'],
    label: 'New Message Delay',
    description: 'Controls how long chat waits before showing new messages.',
    defaultValue: 0,
    min: 0,
    max: 1_000,
    step: 25,
    unit: ' ms',
    effect: (delay) => {
      const previousDelay = getChatPerformanceSettings().messageDelay;
      setChatMessageDelay(delay);
      return (): void => setChatMessageDelay(previousDelay);
    },
  }),
  'chat-history-size': slider({
    category: ['Chat', 'Performance'],
    label: 'Chat History Size',
    description: 'Sets how many recent chat messages are kept.',
    defaultValue: 250,
    min: 50,
    max: 1_000,
    step: 25,
    effect: (limit) => {
      const previousLimit = getChatPerformanceSettings().historyLimit;
      setChatHistoryLimit(limit);
      return (): void => setChatHistoryLimit(previousLimit);
    },
  }),
  'moderation-events': toggle({
    category: ['Chat', 'Moderation'],
    label: 'Moderation Events',
    description: 'Shows moderation events to non-moderators.',
    effect: (enabled) => setChatFeature('moderationEvents', enabled),
  }),
  'ignore-clear-chat': toggle({
    category: ['Chat', 'Moderation'],
    label: 'Ignore Clear Chat',
    description: 'Keeps messages when the channel clears chat.',
    effect: (enabled) => setChatFeature('ignoreClearChat', enabled),
  }),
});

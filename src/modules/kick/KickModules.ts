import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import type { ModuleDefinition } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';
import {
  getChatPerformanceSettings,
  setChatCatchUpDuration,
  setChatHistoryLimit,
  setChatMessageDelay,
} from '~/store/chatPerformance';

export const Modules: Record<string, ModuleDefinition> = {
  'alternate-backgrounds': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Alternate Backgrounds',
    description: 'Use alternating background colors for chat messages.',
    defaultValue: false,
    effect: (): (() => void) => {
      const styles = document.createElement('style');
      styles.textContent = ':root { --ZenX-chat-alternate-background: var(--ZenX-chat-alternate-background-color); }';
      document.head.append(styles);
      return (): void => {
        styles.remove();
      };
    },
  }),
  'alternate-background-color': DefineModule('COLOR', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Alternate Background Color',
    description: 'Choose the color used behind alternating chat messages.',
    disabledIf: { setting: 'alternate-backgrounds', equals: false },
    defaultValue: '#0F0F0F',
    options: { alpha: true },
    effect: (color): (() => void) => {
      const styles = document.createElement('style');
      styles.textContent = `:root { --ZenX-chat-alternate-background-color: ${color}; }`;
      document.head.append(styles);
      return (): void => {
        styles.remove();
      };
    },
  }),
  'emote-size': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Emote Size',
    description: 'Resize emotes in ZenX chat without changing the surrounding text.',
    defaultValue: 1,
    options: { min: 0.5, max: 2.5, step: 0.1, unit: '×' },
    effect: (scale): (() => void) => {
      // const style = document.body.style;
      // const previousValue = style.getPropertyValue('--ZenX-chat-emote-height');
      // style.setProperty('--ZenX-chat-emote-height', `${20 * scale}px`);

      // return (): void => {
      //   if (previousValue) style.setProperty('--ZenX-chat-emote-height', previousValue);
      //   else style.removeProperty('--ZenX-chat-emote-height');
      // };
      const styles = document.createElement('style');
      styles.textContent = `:root { --ZenX-chat-emote-height: ${20 * scale}px; }`;
      document.head.append(styles);
      return (): void => {
        styles.remove();
      };
    },
  }),
  'emote-spacing': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Emote Spacing',
    description: 'Adjust the horizontal breathing room around chat emotes.',
    defaultValue: 2,
    options: { min: 0, max: 8, step: 1, unit: 'px' },
    effect: (spacing): (() => void) => {
      // const style = document.body.style;
      // const previousValue = style.getPropertyValue('--ZenX-chat-emote-spacing');
      // style.setProperty('--ZenX-chat-emote-spacing', `${spacing}px`);

      // return (): void => {
      //   if (previousValue) style.setProperty('--ZenX-chat-emote-spacing', previousValue);
      //   else style.removeProperty('--ZenX-chat-emote-spacing');
      // };
      const styles = document.createElement('style');
      const previousValue = styles.textContent;
      styles.textContent = `:root { --ZenX-chat-emote-spacing: ${spacing}px; }`;
      document.head.append(styles);
      return (): void => {
        if (previousValue) styles.textContent = previousValue;
        else styles.remove();
      };
    },
  }),
  'timestamp-format': DefineModule('SELECT', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Timestamp Format',
    description: "Choose the clock format used when Kick's native timestamps are enabled.",
    options: [
      { label: 'System', value: 'system' },
      { label: '12-hour', value: '12-hour' },
      { label: '24-hour', value: '24-hour' },
    ],
    defaultValue: 'system',
  }),
  'emote-suggestions': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Emote Suggestions',
    description: 'Show ZenX emote suggestions when typing an emote name after a colon.',
    defaultValue: true,
    effect: (): (() => void) => {
      setChatFeature('emoteSuggestions', true);
      return (): void => setChatFeature('emoteSuggestions', false);
    },
  }),
  'badge-display': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Badge Display',
    description: 'Show all of a chatter’s badges instead of only their selected badges.',
    defaultValue: false,
    effect: (): (() => void) => {
      setChatFeature('allBadges', true);
      return (): void => setChatFeature('allBadges', false);
    },
  }),
  'emote-tooltips': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Emote Tooltip Images',
    description: 'Show an emote preview and details instead of only its name.',
    defaultValue: true,
    effect: (): (() => void) => {
      setChatFeature('emoteTooltipImages', true);
      return (): void => setChatFeature('emoteTooltipImages', false);
    },
  }),
  'chat-catch-up': DefineModule('SLIDER', {
    category: [Categorys.Chat, 'Performance'],
    label: 'Smooth Chat Catch-up',
    description: 'Choose how long chat takes to glide to new messages. Set to 0 to follow instantly.',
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
    description: 'Choose how long chat waits to display new messages together. Lower values show messages sooner.',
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
    description: 'Choose how many recent messages remain available in chat. Higher values use more memory.',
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
    description: 'Show timeouts, bans, untimeouts, and unbans when you are not a moderator.',
    defaultValue: false,
    effect: (): (() => void) => {
      setChatFeature('moderationEvents', true);
      return (): void => setChatFeature('moderationEvents', false);
    },
  }),
};

import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import type { ModuleCleanup } from '~/modules/moduleDefinition';
import { hideElement } from '~/modules/hideElements/HideElement';

function hideWhenEnabled(enabled: boolean, selector: string): ModuleCleanup | undefined {
  return enabled ? hideElement(selector) : undefined;
}

export const Modules = {
  'hide-search-bar': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Nav'],
    label: 'Hide Search Bar',
    description: 'Hides the search bar.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, 'nav form'),
  }),
  'hide-left-sidebar': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Hide Left Sidebar',
    description: 'Hides the followed and recommended channel sidebar.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '#sidebar-wrapper'),
  }),
  'hide-recommended-channels': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Hide Recommended Channels',
    description: 'Hides recommended channels from the sidebar.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, '#sidebar-wrapper section:has([data-testid^="sidebar-recommended-channel"])'),
  }),
  'hide-featured-stream': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Browse'],
    label: 'Hide Featured Stream',
    description: 'Hides the featured stream carousel.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '[data-testid="carousel"]'),
  }),
  'hide-top-categories': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Browse'],
    label: 'Hide Top Categories',
    description: 'Hides the top live categories.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '[data-testid="top-live-categories"]'),
  }),
  'hide-floating-player': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Browse'],
    label: 'Hide Floating Player',
    description: 'Hides the floating player while browsing.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '#injected-embedded-channel-player'),
  }),
  'hide-chat-panel': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Chat Panel',
    description: 'Hides the chat panel beside streams and videos.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, 'aside:has(#chatroom-messages)'),
  }),
  'hide-chat-input': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Chat Input',
    description: 'Hides the chat input.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '#chat-input-wrapper'),
  }),
  'hide-chat-Button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Chat Button',
    description: 'Hides the chat send button.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '#send-message-button'),
  }),
  'hide-channel-points': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Channel Points',
    description: 'Hides the channel points button.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '[data-testid="channel-points-button"]'),
  }),
  'hide-channel-notifications': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Notification Button',
    description: 'Hides the channel notification bell.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(
        enabled,
        'button[aria-label="Turn on notifications"], button[aria-label="Turn off notifications"]',
      ),
  }),
  'hide-follow-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Follow Button',
    description: 'Hides the follow button on channel pages.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '[data-testid="follow-button"]'),
  }),
  'hide-gift-subs-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Gift Subs Button',
    description: 'Hides the gift subscriptions button on channel pages.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, '[data-testid="gift-sub-button"], button[aria-label="Gift Subs"]'),
  }),
  'hide-subscribe-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Subscribe Button',
    description: 'Hides the subscribe button, including when already subscribed.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(
        enabled,
        '[data-testid="sub-button"], button[aria-label="Subscribe"], button[aria-label^="Subscribed until"]',
      ),
  }),
  'hide-kicks-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Nav'],
    label: 'Hide Kicks Button',
    description: 'Hides the KICKs button from the top navigation.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '[data-testid="kicks-top-nav"]'),
  }),
  'hide-gift-shop': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Kicks gift shop',
    description: 'Hides the KICKs gift shop button.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, '[data-testid="gift-shop-button"]'),
  }),
  'hide-pinned-kicks': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Pinned Kicks',
    description: 'Hides pinned KICKs above the chat header.',
    defaultValue: true,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, '.bg-surface-bg-lowest[class~="z-[102]!"]'),
  }),
};

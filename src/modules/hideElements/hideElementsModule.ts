import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import type { ModuleCleanup } from '~/modules/moduleDefinition';
import type { ReactFiber } from '~/composables/UseReactHook';
import { hideElement } from '~/modules/hideElements/HideElement';
import {
  isNavigationSearch,
  isRecommendedChannels,
  isChatPanel,
  isPinnedKicks,
} from '~/modules/hideElements/nativeHiddenElements';

function hideWhenEnabled(
  enabled: boolean,
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
): ModuleCleanup | undefined {
  return enabled ? hideElement(matches) : undefined;
}

export const Modules = {
  'hide-search-bar': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Nav'],
    label: 'Hide Search Bar',
    description: 'Hides the search bar.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, isNavigationSearch),
  }),
  'hide-left-sidebar': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Hide Left Sidebar',
    description: 'Hides the followed and recommended channel sidebar.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, (props) => props.id === 'sidebar-wrapper'),
  }),
  'hide-recommended-channels': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Hide Recommended Channels',
    description: 'Hides recommended channels from the sidebar.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, isRecommendedChannels),
  }),
  'hide-featured-stream': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Browse'],
    label: 'Hide Featured Stream',
    description: 'Hides the featured stream carousel.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props['data-testid'] === 'carousel'),
  }),
  'hide-top-categories': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Browse'],
    label: 'Hide Top Categories',
    description: 'Hides the top live categories.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props['data-testid'] === 'top-live-categories'),
  }),
  'hide-floating-player': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Browse'],
    label: 'Hide Floating Player',
    description: 'Hides the floating player while browsing.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props.id === 'injected-embedded-channel-player'),
  }),
  'hide-chat-panel': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Chat Panel',
    description: 'Hides the chat panel beside streams and videos.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, isChatPanel),
  }),
  'hide-chat-input': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Chat Input',
    description: 'Hides the chat input.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props.id === 'chat-input-wrapper'),
  }),
  'hide-chat-Button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Chat Button',
    description: 'Hides the chat send button.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props.id === 'send-message-button'),
  }),
  'hide-channel-points': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Channel Points',
    description: 'Hides the channel points button.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props['data-testid'] === 'channel-points-button'),
  }),
  'hide-channel-notifications': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Notification Button',
    description: 'Hides the channel notification bell.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(
        enabled,
        (props, fiber) =>
          fiber.type === 'button' &&
          (props['aria-label'] === 'Turn on notifications' || props['aria-label'] === 'Turn off notifications'),
      ),
  }),
  'hide-follow-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Follow Button',
    description: 'Hides the follow button on channel pages.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props['data-testid'] === 'follow-button'),
  }),
  'hide-gift-subs-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Gift Subs Button',
    description: 'Hides the gift subscriptions button on channel pages.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(
        enabled,
        (props, fiber) =>
          props['data-testid'] === 'gift-sub-button' ||
          (fiber.type === 'button' && props['aria-label'] === 'Gift Subs'),
      ),
  }),
  'hide-subscribe-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Channel'],
    label: 'Hide Subscribe Button',
    description: 'Hides the subscribe button, including when already subscribed.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(
        enabled,
        (props, fiber) =>
          props['data-testid'] === 'sub-button' ||
          (fiber.type === 'button' &&
            (props['aria-label'] === 'Subscribe' ||
              (typeof props['aria-label'] === 'string' && props['aria-label'].startsWith('Subscribed until')))),
      ),
  }),
  'hide-kicks-button': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Nav'],
    label: 'Hide Kicks Button',
    description: 'Hides the KICKs button from the top navigation.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props['data-testid'] === 'kicks-top-nav'),
  }),
  'hide-gift-shop': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Chat'],
    label: 'Hide Kicks gift shop',
    description: 'Hides the KICKs gift shop button.',
    defaultValue: false,
    effect: (enabled): ModuleCleanup | undefined =>
      hideWhenEnabled(enabled, (props) => props['data-testid'] === 'gift-shop-button'),
  }),
  'hide-pinned-kicks': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'KICKs'],
    label: 'Hide Pinned KICKs',
    description: 'Hides pinned KICKs above the chat header.',
    defaultValue: true,
    effect: (enabled): ModuleCleanup | undefined => hideWhenEnabled(enabled, isPinnedKicks),
  }),
};

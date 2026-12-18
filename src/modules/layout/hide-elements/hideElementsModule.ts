import { getKickRoute } from '~/common/kickRoute';
import type { HostWatchOptions, ReactFiber } from '~/composables/UseReactHook';
import { hideElement } from '~/modules/layout/hide-elements/HideElement';
import {
  isChatPanel,
  isChatSendButton,
  isNavigationSearch,
  isPinnedKicks,
  isRecommendedChannels,
} from '~/modules/layout/hide-elements/nativeHiddenElements';
import { defineModules, toggle } from '~/modules/moduleDefinition';
import type { ModuleCategory } from '~/modules/moduleDefinition';

const isChatRoute = (): boolean =>
  getKickRoute(window.location.pathname, window.location.search, window.location.hostname).kind !== 'unknown';

const hideToggle = (
  category: ModuleCategory,
  label: string,
  description: string,
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  defaultValue = false,
  options?: HostWatchOptions,
) =>
  toggle({
    category,
    label,
    description,
    defaultValue,
    start: () => hideElement(matches, options),
  });

export default defineModules({
  'hide-search-bar': hideToggle(
    ['Layout', 'Navigation'],
    'Hide Search Bar',
    'Hides the search bar.',
    isNavigationSearch,
    false,
    { tag: ['form', 'div', 'a'] },
  ),
  'hide-left-sidebar': hideToggle(
    ['Layout', 'Sidebar'],
    'Hide Left Sidebar',
    'Hides the followed and recommended channel sidebar.',
    (props) => props.id === 'sidebar-wrapper',
    false,
    { id: 'sidebar-wrapper' },
  ),
  'hide-recommended-channels': hideToggle(
    ['Layout', 'Sidebar'],
    'Hide Recommended Channels',
    'Hides recommended channels from the sidebar.',
    isRecommendedChannels,
    false,
    { tag: 'section' },
  ),
  'hide-featured-stream': hideToggle(
    ['Layout', 'Browse'],
    'Hide Featured Stream',
    'Hides the featured stream carousel.',
    (props) => props['data-testid'] === 'carousel',
    false,
    { testId: 'carousel' },
  ),
  'hide-top-categories': hideToggle(
    ['Layout', 'Browse'],
    'Hide Top Categories',
    'Hides the top live categories.',
    (props) => props['data-testid'] === 'top-live-categories' || props['data-testid'] === 'categories-for-you',
    false,
    { testId: ['top-live-categories', 'categories-for-you'] },
  ),
  'hide-floating-player': hideToggle(
    ['Layout', 'Browse'],
    'Hide Floating Player',
    'Hides the floating player while browsing.',
    (props) => props.id === 'injected-embedded-channel-player',
    false,
    { id: 'injected-embedded-channel-player' },
  ),
  'hide-chat-panel': hideToggle(
    ['Layout', 'Chat'],
    'Hide Chat Panel',
    'Hides the chat panel beside streams and videos.',
    isChatPanel,
    false,
    { tag: ['aside', 'div'], enabled: isChatRoute },
  ),
  'hide-chat-input': hideToggle(
    ['Layout', 'Chat'],
    'Hide Chat Input',
    'Hides the chat input.',
    (props) => props.id === 'chat-input-wrapper',
    false,
    { id: 'chat-input-wrapper' },
  ),
  'hide-chat-Button': hideToggle(
    ['Layout', 'Chat'],
    'Hide Chat Button',
    'Hides the chat send button.',
    isChatSendButton,
    false,
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-channel-points': hideToggle(
    ['Layout', 'Chat'],
    'Hide Channel Points',
    'Hides the channel points button.',
    (props) => props['data-testid'] === 'channel-points-button',
    false,
    { testId: 'channel-points-button' },
  ),
  'hide-channel-notifications': hideToggle(
    ['Layout', 'Channel'],
    'Hide Notification Button',
    'Hides the channel notification bell.',
    (props, fiber) =>
      fiber.type === 'button' &&
      (props['aria-label'] === 'Turn on notifications' || props['aria-label'] === 'Turn off notifications'),
    false,
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-follow-button': hideToggle(
    ['Layout', 'Channel'],
    'Hide Follow Button',
    'Hides the follow button on channel pages.',
    (props) => props['data-testid'] === 'follow-button',
    false,
    { testId: 'follow-button' },
  ),
  'hide-gift-subs-button': hideToggle(
    ['Layout', 'Channel'],
    'Hide Gift Subs Button',
    'Hides the gift subscriptions button on channel pages.',
    (props, fiber) =>
      props['data-testid'] === 'gift-sub-button' || (fiber.type === 'button' && props['aria-label'] === 'Gift Subs'),
    false,
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-subscribe-button': hideToggle(
    ['Layout', 'Channel'],
    'Hide Subscribe Button',
    'Hides Subscribe, even when already subscribed.',
    (props, fiber) =>
      props['data-testid'] === 'sub-button' ||
      (fiber.type === 'button' &&
        (props['aria-label'] === 'Subscribe' ||
          (typeof props['aria-label'] === 'string' && props['aria-label'].startsWith('Subscribed until')))),
    false,
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-kicks-button': hideToggle(
    ['Layout', 'Navigation'],
    'Hide KICKs Button',
    'Hides the KICKs button from the top navigation.',
    (props) => props['data-testid'] === 'kicks-top-nav',
    false,
    { testId: 'kicks-top-nav' },
  ),
  'hide-gift-shop': hideToggle(
    ['Layout', 'Chat'],
    'Hide KICKs Gift Shop',
    'Hides the KICKs gift shop button.',
    (props) => props['data-testid'] === 'gift-shop-button',
    false,
    { testId: 'gift-shop-button' },
  ),
  'hide-pinned-kicks': hideToggle(
    ['Layout', 'Chat'],
    'Hide Pinned KICKs',
    'Hides pinned KICKs above the chat header.',
    isPinnedKicks,
    true,
    { tag: 'div', enabled: isChatRoute },
  ),
});

import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { hideElement } from '~/modules/hideElements/HideElement';

export const Modules = {
  'hide-search-bar': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Browsing'],
    label: 'Hide Search Bar',
    description: 'Hide the search bar in the top navigation.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('nav form'),
  }),
  'hide-left-sidebar': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Layout'],
    label: 'Hide Left Sidebar',
    description: 'Hide the followed and recommended channels sidebar.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#sidebar-wrapper'),
  }),
  'hide-recommended-channels': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Browsing'],
    label: 'Hide Recommended Channels',
    description: 'Hide recommended channels without hiding followed channels.',
    defaultValue: false,
    effect: (): (() => void) =>
      hideElement('#sidebar-wrapper section:has([data-testid^="sidebar-recommended-channel"])'),
  }),
  'hide-featured-stream': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Browsing'],
    label: 'Hide Featured Stream',
    description: 'Hide the featured stream carousel on the home page.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="carousel"]'),
  }),
  'hide-top-categories': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Browsing'],
    label: 'Hide Top Categories',
    description: 'Hide the top live categories row on the home page.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="top-live-categories"]'),
  }),
  'hide-floating-player': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Layout'],
    label: 'Hide Floating Player',
    description: 'Hide the floating video player shown while browsing Kick.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#injected-embedded-channel-player'),
  }),
  'hide-chat-panel': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Layout'],
    label: 'Hide Chat Panel',
    description: 'Hide the chat panel beside streams and videos.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('aside:has(#chatroom-messages)'),
  }),
  'hide-chat-input': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Chat Controls'],
    label: 'Hide Chat Input',
    description: 'Hide the chat input box',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#chat-input-wrapper'),
  }),
  'hide-chat-Button': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Chat Controls'],
    label: 'Hide Chat Button',
    description: 'Hide the chat Send Button',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#send-message-button'),
  }),
  'hide-channel-points': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Chat Controls'],
    label: 'Hide Channel Points',
    description: 'Hide the Channels Points under the input',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="channel-points-button"]'),
  }),
  'hide-kicks-button': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Browsing'],
    label: 'Hide Kicks Button',
    description: 'Hide the Kicks Button on the Top nav',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="kicks-top-nav"]'),
  }),
  'hide-gift-shop': DefineModule('TOGGLE', {
    category: [Categorys.General, 'Chat Controls'],
    label: 'Hide Kicks gift shop',
    description: 'Hide the Kicks gift shop under the input box',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="gift-shop-button"]'),
  }),
};

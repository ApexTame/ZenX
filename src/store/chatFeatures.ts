export type ChatFeature =
  | 'chatSearch'
  | 'emoteSuggestions'
  | 'emoteTabCompletion'
  | 'allBadges'
  | 'emoteTooltipImages'
  | 'sevenTvBadges'
  | 'sevenTvUsernamePaints'
  | 'moderationEvents'
  | 'ignoreClearChat'
  | 'inlineAutoMod'
  | 'inlineModeration'
  | 'dragToModerate'
  | 'moderationLogs'
  | 'mentionAlerts'
  | 'actionCommand'
  | 'clipPreviews';

type FeatureListener = () => void;

const features: Record<ChatFeature, boolean> = {
  chatSearch: false,
  emoteSuggestions: false,
  emoteTabCompletion: false,
  allBadges: false,
  emoteTooltipImages: false,
  sevenTvBadges: false,
  sevenTvUsernamePaints: false,
  moderationEvents: false,
  ignoreClearChat: false,
  inlineAutoMod: false,
  inlineModeration: false,
  dragToModerate: false,
  moderationLogs: false,
  mentionAlerts: false,
  actionCommand: false,
  clipPreviews: false,
};

const listeners: Record<ChatFeature, Set<FeatureListener>> = {
  chatSearch: new Set(),
  emoteSuggestions: new Set(),
  emoteTabCompletion: new Set(),
  allBadges: new Set(),
  emoteTooltipImages: new Set(),
  sevenTvBadges: new Set(),
  sevenTvUsernamePaints: new Set(),
  moderationEvents: new Set(),
  ignoreClearChat: new Set(),
  inlineAutoMod: new Set(),
  inlineModeration: new Set(),
  dragToModerate: new Set(),
  moderationLogs: new Set(),
  mentionAlerts: new Set(),
  actionCommand: new Set(),
  clipPreviews: new Set(),
};

export function getChatFeature(feature: ChatFeature): boolean {
  return features[feature];
}

export function setChatFeature(feature: ChatFeature, enabled: boolean): void {
  if (features[feature] === enabled) return;
  features[feature] = enabled;
  listeners[feature].forEach((listener) => listener());
}

export function subscribeChatFeature(feature: ChatFeature, listener: FeatureListener): () => void {
  listeners[feature].add(listener);
  return (): void => {
    listeners[feature].delete(listener);
  };
}

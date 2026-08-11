export type ChatFeature =
  'emoteSuggestions' | 'allBadges' | 'emoteTooltipImages' | 'moderationEvents' | 'moderationSlider' | 'moderationLogs';

type FeatureListener = () => void;

const features: Record<ChatFeature, boolean> = {
  emoteSuggestions: false,
  allBadges: false,
  emoteTooltipImages: false,
  moderationEvents: false,
  moderationSlider: false,
  moderationLogs: false,
};

const listeners: Record<ChatFeature, Set<FeatureListener>> = {
  emoteSuggestions: new Set(),
  allBadges: new Set(),
  emoteTooltipImages: new Set(),
  moderationEvents: new Set(),
  moderationSlider: new Set(),
  moderationLogs: new Set(),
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

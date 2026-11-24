export type KeywordRuleMatchMode = 'contains' | 'exact' | 'pattern';
export type KeywordRuleAction = 'delete' | 'timeout' | 'ban';
export type KeywordRuleScope = 'shared' | 'channel';

export interface KeywordModerationRule {
  id: string;
  phrase: string;
  matchMode: KeywordRuleMatchMode;
  action: KeywordRuleAction;
  timeoutMinutes: number;
  scope: KeywordRuleScope;
  channelSlug: string;
  enabled: boolean;
  note: string;
}

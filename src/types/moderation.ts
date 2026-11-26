import type { ProtectedRoleLevel } from '~/common/chat/protectedRoles';

export type KeywordRuleMatchMode = 'contains' | 'word' | 'exact' | 'pattern';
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
  protectRoles?: ProtectedRoleLevel;
  reason?: string;
}

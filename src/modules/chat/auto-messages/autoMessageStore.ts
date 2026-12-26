import { readModuleSetting, subscribeModuleSetting, updateModuleSetting } from '~/db/moduleSettings';
import {
  AutoMessageRulesSettingId,
  AutoMessageLimit,
  parseAutoMessageRules,
  validateAutoMessageRule,
} from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';

export function readAutoMessageRules(): AutoMessageRule[] {
  return parseAutoMessageRules(readModuleSetting(AutoMessageRulesSettingId));
}

export function subscribeAutoMessageRules(listener: () => void): () => void {
  return subscribeModuleSetting(AutoMessageRulesSettingId, listener);
}

function updateRules(update: (rules: AutoMessageRule[]) => AutoMessageRule[]): Promise<void> {
  return updateModuleSetting(AutoMessageRulesSettingId, (current) =>
    JSON.stringify(update(parseAutoMessageRules(current))),
  );
}

export function saveAutoMessageRule(rule: AutoMessageRule, original?: AutoMessageRule): Promise<void> {
  const error = validateAutoMessageRule(rule);
  if (error) return Promise.reject(new Error(error));
  return updateRules((rules) => {
    const existing = rules.find(({ id }) => id === rule.id);
    if (original && JSON.stringify(existing) !== JSON.stringify(original))
      throw new Error('This message changed in another tab. Reopen it before saving.');
    if (!existing && rules.length >= AutoMessageLimit) throw new Error('You can save up to 50 rules.');
    return existing ? rules.map((current) => (current.id === rule.id ? rule : current)) : [...rules, rule];
  });
}

export function deleteAutoMessageRule(id: string): Promise<void> {
  return updateRules((rules) => rules.filter((rule) => rule.id !== id));
}

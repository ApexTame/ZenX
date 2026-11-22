import { getModuleSetting, readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import {
  AutoMessageRulesSettingId,
  AutoMessageLimit,
  parseAutoMessageRules,
  validateAutoMessageRule,
} from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';

let writes = Promise.resolve();

export function readAutoMessageRules(): AutoMessageRule[] {
  return parseAutoMessageRules(readModuleSetting(AutoMessageRulesSettingId));
}

export function subscribeAutoMessageRules(listener: () => void): () => void {
  return subscribeModuleSetting(AutoMessageRulesSettingId, listener);
}

function updateRules(update: (rules: AutoMessageRule[]) => AutoMessageRule[]): Promise<void> {
  const result = writes.then(async () => {
    const rules = parseAutoMessageRules(await getModuleSetting(AutoMessageRulesSettingId));
    await setModuleSetting(AutoMessageRulesSettingId, JSON.stringify(update(rules)));
  });
  writes = result.catch(() => undefined);
  return result;
}

export function saveAutoMessageRule(rule: AutoMessageRule): Promise<void> {
  const error = validateAutoMessageRule(rule);
  if (error) return Promise.reject(new Error(error));
  return updateRules((rules) => {
    const existing = rules.some(({ id }) => id === rule.id);
    if (!existing && rules.length >= AutoMessageLimit) throw new Error('You can save up to 50 rules.');
    return existing ? rules.map((current) => (current.id === rule.id ? rule : current)) : [...rules, rule];
  });
}

export function deleteAutoMessageRule(id: string): Promise<void> {
  return updateRules((rules) => rules.filter((rule) => rule.id !== id));
}

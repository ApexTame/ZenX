import { asRecord } from '~/common/objects';

interface Attempt {
  key: string;
  at: number;
}

const storageKey = 'zenx-auto-message-attempts';
const retention = 24 * 60 * 60_000;

export function autoMessageFingerprint(value: string): string {
  const state = { first: 2_166_136_261, second: 5381 };
  for (const character of value) {
    const code = character.codePointAt(0)!;
    state.first = Math.imul(state.first ^ code, 16_777_619);
    state.second = Math.imul(state.second, 33) ^ code;
  }
  return `${value.length}:${state.first >>> 0}:${state.second >>> 0}`;
}

function readEntries(value: unknown, now: number): Attempt[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((value): Attempt[] => {
    const entry = asRecord(value);
    return typeof entry?.key === 'string' &&
      typeof entry.at === 'number' &&
      Number.isFinite(entry.at) &&
      entry.at <= now &&
      entry.at > now - retention
      ? [{ key: entry.key, at: entry.at }]
      : [];
  });
}

/** Called under the shared send lock; record before POST because a failed response can still mean delivery. */
export function claimAutoMessageAttempt(
  accountId: number,
  chatroomId: number,
  ruleId: string,
  triggerId: string,
  cooldown: number,
  roomSpacing: number,
): boolean {
  const now = Date.now();
  const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
  const value = asRecord(stored);
  const attempts = readEntries(value?.attempts, now).slice(-1_999);
  const cooldowns = readEntries(value?.cooldowns, now).slice(-199);
  const accounts = readEntries(value?.accounts, now).slice(-19);
  const rooms = readEntries(value?.rooms, now).slice(-99);
  const roomKey = `${accountId}:${chatroomId}`;
  const ruleKey = `${accountId}:${chatroomId}:${ruleId}`;
  const triggerKey = `${ruleKey}:${autoMessageFingerprint(triggerId)}`;
  const accountKey = String(accountId);
  if (
    attempts.some(({ key }) => key === triggerKey) ||
    cooldowns.some(({ key, at }) => key === ruleKey && now - at < cooldown) ||
    accounts.some(({ key, at }) => key === accountKey && now - at < 5_000) ||
    rooms.some(({ key, at }) => key === roomKey && now - at < roomSpacing)
  )
    return false;
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      attempts: [...attempts, { key: triggerKey, at: now }],
      cooldowns: [...cooldowns.filter(({ key }) => key !== ruleKey), { key: ruleKey, at: now }],
      accounts: [...accounts.filter(({ key }) => key !== accountKey), { key: accountKey, at: now }],
      rooms: [...rooms.filter(({ key }) => key !== roomKey), { key: roomKey, at: now }],
    }),
  );
  return true;
}

import { asRecord } from '~/common/objects';

interface Attempt {
  key: string;
  at: number;
}

const storageKey = 'zenx-auto-message-attempts';
const retention = 24 * 60 * 60_000;
let known: { cooldowns: Attempt[]; accounts: Attempt[]; rooms: Attempt[] } | undefined;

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

/** Only a hint until the shared send lock refreshes these bounded lists. */
export function isAutoMessageCoolingDown(
  accountId: number,
  chatroomId: number,
  ruleId: string,
  cooldown: number,
  roomSpacing: number,
  now = Date.now(),
): boolean {
  if (!known) return false;
  const roomKey = `${accountId}:${chatroomId}`;
  const ruleKey = `${roomKey}:${ruleId}`;
  const accountKey = String(accountId);
  return (
    known.cooldowns.some(({ key, at }) => key === ruleKey && at <= now && now - at < cooldown) ||
    known.accounts.some(({ key, at }) => key === accountKey && at <= now && now - at < 5_000) ||
    known.rooms.some(({ key, at }) => key === roomKey && at <= now && now - at < roomSpacing)
  );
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
  known = { cooldowns, accounts, rooms };
  const roomKey = `${accountId}:${chatroomId}`;
  const ruleKey = `${accountId}:${chatroomId}:${ruleId}`;
  const triggerKey = `${ruleKey}:${autoMessageFingerprint(triggerId)}`;
  const accountKey = String(accountId);
  if (
    attempts.some(({ key }) => key === triggerKey) ||
    isAutoMessageCoolingDown(accountId, chatroomId, ruleId, cooldown, roomSpacing, now)
  )
    return false;
  const next = {
    cooldowns: [...cooldowns.filter(({ key }) => key !== ruleKey), { key: ruleKey, at: now }],
    accounts: [...accounts.filter(({ key }) => key !== accountKey), { key: accountKey, at: now }],
    rooms: [...rooms.filter(({ key }) => key !== roomKey), { key: roomKey, at: now }],
  };
  localStorage.setItem(storageKey, JSON.stringify({ attempts: [...attempts, { key: triggerKey, at: now }], ...next }));
  known = next;
  return true;
}

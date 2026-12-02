/**
 * 人和人之间的关系。记在角色存档上，不写进世界目录。
 *
 * 没有这一行，就是互不认识。交情只记一种：熟悉、朋友、同门。
 * 仇另外记成一笔一笔的账，每笔记多重、是什么、哪一场事件结下的。
 * 有仇的时候，相遇先按仇走，交情仍留在同一行上。
 */

export const SELF = 'self';

export const MEETING_KINDS = ['stranger', 'familiar', 'friend', 'sect', 'grudge'] as const;

export type MeetingKind = (typeof MEETING_KINDS)[number];

export type Bond = 'familiar' | 'friend' | 'sect';

/** 一笔仇。几次是笔数，多少是各笔 weight 加起来。 */
export interface Grudge {
  weight: number;
  what: string;
  eventId: string;
  day: number;
}

/** 一对人。pair 按字典序排好，同一对只存一行。主角用 `self`。 */
export interface Relation {
  pair: [string, string];
  bond?: Bond;
  grudges?: Grudge[];
}

const BONDS = new Set<Bond>(['familiar', 'friend', 'sect']);

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'] as const;

export function personKeyFromNpc(npc: { avatarSet?: string; id?: string }): string {
  const set = npc.avatarSet ?? '';
  if (set.startsWith('npc-') && set.length > 4) return set.slice(4);
  return npc.id ?? '';
}

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function samePair(row: Relation, a: string, b: string): boolean {
  const [x, y] = orderedPair(a, b);
  return row.pair[0] === x && row.pair[1] === y;
}

export function relationBetween(
  relations: readonly Relation[] | undefined,
  a: string,
  b: string,
): Relation | undefined {
  if (a === '' || b === '' || a === b) return undefined;
  return (relations ?? []).find((row) => samePair(row, a, b));
}

export function meetingKind(relation: Relation | undefined): MeetingKind {
  if (relation?.grudges !== undefined && relation.grudges.length > 0) return 'grudge';
  if (relation?.bond !== undefined) return relation.bond;
  return 'stranger';
}

function countText(value: number): string {
  if (value >= 0 && value < CN.length) return CN[value];
  return String(value);
}

/** 把最近一笔仇说成对话里能嵌进去的一句。没有账时给一句空着的旧账。 */
export function grudgeSpeech(relation: Relation | undefined): string {
  const entries = relation?.grudges ?? [];
  if (entries.length === 0) return '旧账还在。';
  const last = entries[entries.length - 1];
  if (last === undefined) return '旧账还在。';
  const what = /[。！？]$/u.test(last.what) ? last.what : `${last.what}。`;
  if (entries.length === 1) return what;
  const weight = entries.reduce((sum, item) => sum + item.weight, 0);
  return `${what}这已是第${countText(entries.length)}次，仇积到${countText(weight)}。`;
}

export function relationLabel(relation: Relation | undefined): string {
  const kind = meetingKind(relation);
  if (kind === 'stranger') return '不相识';
  if (kind === 'familiar') return '熟悉';
  if (kind === 'friend') return '朋友';
  if (kind === 'sect') return '同门';
  const entries = relation?.grudges ?? [];
  const weight = entries.reduce((sum, item) => sum + item.weight, 0);
  const last = entries[entries.length - 1];
  const what = last === undefined ? '' : last.what;
  return `仇 · ${entries.length} 次 · 积 ${weight}${what === '' ? '' : ` · ${what}`}`;
}

function cleanGrudge(value: unknown): Grudge | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const row = value as Grudge;
  if (typeof row.what !== 'string' || row.what.trim() === '') return undefined;
  if (typeof row.eventId !== 'string' || row.eventId.trim() === '') return undefined;
  if (typeof row.weight !== 'number' || !Number.isFinite(row.weight) || row.weight <= 0) return undefined;
  if (typeof row.day !== 'number' || !Number.isFinite(row.day)) return undefined;
  return {
    weight: row.weight,
    what: row.what.trim(),
    eventId: row.eventId.trim(),
    day: Math.trunc(row.day),
  };
}

/** 坏行丢掉。没有交情也没有仇的行不留，缺席就是生人。 */
export function normalizeRelations(raw: unknown): Relation[] {
  if (!Array.isArray(raw)) return [];
  const kept: Relation[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== 'object') continue;
    const row = item as Relation;
    if (!Array.isArray(row.pair) || row.pair.length !== 2) continue;
    const [a, b] = row.pair;
    if (typeof a !== 'string' || typeof b !== 'string' || a.trim() === '' || b.trim() === '' || a === b) {
      continue;
    }
    const bond = BONDS.has(row.bond as Bond) ? row.bond : undefined;
    const grudges = Array.isArray(row.grudges)
      ? row.grudges.flatMap((entry) => {
          const cleaned = cleanGrudge(entry);
          return cleaned === undefined ? [] : [cleaned];
        })
      : [];
    if (bond === undefined && grudges.length === 0) continue;
    kept.push({
      pair: orderedPair(a.trim(), b.trim()),
      ...(bond !== undefined ? { bond } : {}),
      ...(grudges.length > 0 ? { grudges } : {}),
    });
  }
  return kept;
}

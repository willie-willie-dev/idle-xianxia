/**
 * 历练按周走。一条事件只消耗自己的周数，钟仍按天存。
 */

export const DAYS_PER_WEEK = 7;

/** 事件周数。只认 1、2、3；没写时用 id 稳定地落到这三档，避免全库同一天。 */
export function eventWeeks(event: { id: string; weeks?: number }): 1 | 2 | 3 {
  const raw = event.weeks;
  if (raw === 1 || raw === 2 || raw === 3) return raw;
  let sum = 0;
  for (const char of event.id) sum += char.charCodeAt(0);
  return ((sum % 3) + 1) as 1 | 2 | 3;
}

/** 这条历练要推进的天数。 */
export function eventAdvanceDays(event: { id: string; weeks?: number }): number {
  return eventWeeks(event) * DAYS_PER_WEEK;
}

/** 第几天落在第几周。第 1 天是第 1 周，满 7 天进下一周。 */
export function weekOfDay(day: number): number {
  const safe = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  return Math.floor((safe - 1) / DAYS_PER_WEEK) + 1;
}

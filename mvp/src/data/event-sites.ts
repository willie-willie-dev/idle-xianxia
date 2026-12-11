/**
 * 把事件上的灵地名字展开成灵气种类。
 *
 * 名字写在事件数据里。同一境界、同一阶位、同一类别按顺序轮流铺到当前可历练的灵地。
 * 没写名字的旧数据仍按这个顺序补一块地。空寂和混沌不参与补位。
 */

import type { EventSite, GameEvent } from '../event/types.ts';
import { findLocation, findLocationByName, PLAYABLE_LOCATIONS } from './locations.ts';

export function bindEventSites<T extends GameEvent>(events: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const event of events) {
    if (findLocationByName(event.location) !== undefined) continue;
    const key = `${event.kind}:${event.realm}:${event.stage}`;
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [event]);
    else list.push(event);
  }
  const fallback = new Map<string, string>();
  for (const list of groups.values()) {
    list.forEach((event, index) => {
      fallback.set(event.id, PLAYABLE_LOCATIONS[index % PLAYABLE_LOCATIONS.length].name);
    });
  }
  return events.map((event) => {
    const name = findLocationByName(event.location) !== undefined
      ? event.location
      : fallback.get(event.id);
    const land = findLocationByName(name) ?? findLocation(undefined);
    const sites: EventSite[] = [{ land: land.id, qi: land.dominant }];
    return { ...event, location: land.name, sites };
  });
}

/** 这条历练收入的灵气种类。只看事件自己的灵地。 */
export function qiForEvent(event: GameEvent): EventSite['qi'] {
  const named = findLocationByName(event.location);
  if (named !== undefined) return named.dominant;
  const sites = event.sites ?? [];
  return sites[0]?.qi ?? 'chaos';
}

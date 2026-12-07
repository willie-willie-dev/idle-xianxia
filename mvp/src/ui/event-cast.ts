/**
 * 历练舞台上该露出谁。
 *
 * 地点画一直铺着。半身只在这一页写到对应的人时才站出来：
 * 主角认「你」和自己的名字。最先出场的同行还认「那人」「对方」「一个人」。
 */

export interface StageCompanion {
  name: string;
  avatarSet?: string;
  id?: string;
}

export interface StagePlayer {
  name: string;
  avatarSet?: string;
}

export interface StagePerson {
  key: string;
  name: string;
  side: 'player' | 'other';
  aliases: readonly string[];
  avatarSet?: string;
}

export interface EventPageFace {
  kind: 'narration' | 'speech' | 'thought';
  text: string;
  speaker?: string;
}

export interface ShownPerson {
  person: StagePerson;
  speaking: boolean;
}

const OTHER_PRONOUNS = ['那人', '对方', '一个人'] as const;

export function stageCast(
  player: StagePlayer | null,
  companions: readonly StageCompanion[],
): StagePerson[] {
  const people: StagePerson[] = [];
  if (player !== null) {
    const name = player.name.trim();
    const aliases = ['你'];
    if (name !== '' && name !== '你') aliases.push(name);
    people.push({
      key: 'player',
      name: name === '' ? '你' : name,
      side: 'player',
      aliases,
      avatarSet: player.avatarSet,
    });
  }
  const named = companions.flatMap((item) => {
    const name = item.name.trim();
    return name === '' ? [] : [{ ...item, name }];
  });
  named.forEach((item, index) => {
    people.push({
      key: item.id !== undefined && item.id !== '' ? item.id : item.name,
      name: item.name,
      side: 'other',
      aliases: index === 0 ? [item.name, ...OTHER_PRONOUNS] : [item.name],
      avatarSet: item.avatarSet,
    });
  });
  return people;
}

function mentioned(text: string, person: StagePerson): boolean {
  return person.aliases.some((alias) => alias !== '' && text.includes(alias));
}

/** 这一页写到的人。说话的人即使台词里没写名字也算在场。 */
export function peopleOnPage(page: EventPageFace, cast: readonly StagePerson[]): ShownPerson[] {
  const speaker = page.speaker?.trim() ?? '';
  const voiced = page.kind !== 'narration';
  const speaking = voiced
    ? cast.find((person) => person.name === speaker || person.aliases.includes(speaker))
    : undefined;
  return cast.flatMap((person) => {
    const isSpeaker = speaking?.key === person.key;
    if (!isSpeaker && !mentioned(page.text, person)) return [];
    return [{ person, speaking: isSpeaker }];
  });
}

/** 舞台左右各留一个位。多名同行同时被写到时，正在说话的优先。 */
export function stageSlots(shown: readonly ShownPerson[]): {
  player?: ShownPerson;
  other?: ShownPerson;
} {
  const player = shown.find((item) => item.person.side === 'player');
  const others = shown.filter((item) => item.person.side === 'other');
  const speaking = others.find((item) => item.speaking);
  return {
    player,
    other: speaking ?? others[0],
  };
}

/**
 * 故事线：情节类型 × 事物类型。
 *
 * 模板只定骨架。人物、修为、宝物形态是参数。
 * 夺宝三条链的正文和前后拍由 gen-lianxi.py 写出。
 * 这一层不发修为，避免和历练奖励结算混在一起。
 */

import chainFile from '../../../tools/event-gen/out/storyline-chains.json' with { type: 'json' };

export const PLOT_TYPES = [
  '开头',
  '矛盾起点',
  '主角成长',
  '伏笔',
  '铺垫',
  '转折',
  '低谷',
  '机缘',
  '抉择',
  '矛盾爆发',
  '收束',
  '余波',
] as const;

export type PlotType = (typeof PLOT_TYPES)[number];

export interface StoryEntity {
  id: string;
  name: string;
  /** 这个世界里该事物的形态。 */
  form: string;
  /**
   * 只占位。为真时不推进情节、不结算。
   * 多人抢同一件宝物的规则以后再接。
   */
  placeholder?: boolean;
}

export interface EntityWorld {
  id: string;
  name: string;
  entities: readonly StoryEntity[];
}

/** 夺宝世界里的三件宝物。现在只占位，没有争夺功能。 */
export const TREASURE_WORLD: EntityWorld = {
  id: 'treasure-vault',
  name: '夺宝',
  entities: [
    { id: 'treasure-a', name: '宝物甲', form: '玉简', placeholder: true },
    { id: 'treasure-b', name: '宝物乙', form: '铜镜', placeholder: true },
    { id: 'treasure-c', name: '宝物丙', form: '残剑', placeholder: true },
  ],
};

/** 这件宝物是否只占位。 */
export function isTreasurePlaceholder(entity: StoryEntity): boolean {
  return entity.placeholder === true;
}

export interface StorylineParams {
  who: string;
  cultivation: number;
  world: string;
  treasure: string;
  form: string;
}

export interface StorylineBeat {
  id: string;
  templateId: string;
  plotType: PlotType;
  entityId: string;
  entityName: string;
  title: string;
  text: string;
  /** 同一条叙事链上的前一拍、后一拍。链头链尾为空。 */
  prevId?: string | null;
  nextId?: string | null;
}

interface ChainBeatRaw {
  id: string;
  plotType: PlotType;
  prevId: string | null;
  nextId: string | null;
  text: string;
}

function linkedBeats(entityId: string): readonly ChainBeatRaw[] | null {
  const sequence = chainFile.sequences.find((item) => item.entityId === entityId);
  return sequence === undefined ? null : (sequence.beats as readonly ChainBeatRaw[]);
}

function fillChainText(template: string, params: StorylineParams): string {
  return template
    .replaceAll('{who}', params.who)
    .replaceAll('{world}', params.world)
    .replaceAll('{treasure}', params.treasure)
    .replaceAll('{form}', params.form)
    .replaceAll('{cultivation}', String(params.cultivation));
}

const TEMPLATE_ID = '争夺宝物';

function beatText(plot: PlotType, params: StorylineParams): string {
  switch (plot) {
    case '开头':
      return `${params.who}在${params.world}看见${params.treasure}，形态是${params.form}。`;
    case '矛盾起点':
      return `有人要夺这件${params.form}，冲突从这里起。`;
    case '主角成长':
      return `${params.who}以当前修为 ${params.cultivation} 接住这场争夺，性格决定怎么表现。`;
    case '伏笔':
      return `${params.form}上留着还没揭开的痕迹。`;
    case '铺垫':
      return `争夺${params.treasure}之前，四周先静了一静。`;
    case '转折':
      return `本来要拿到的${params.form}，走向忽然偏了。`;
    case '低谷':
      return `${params.who}在争夺里落下风，${params.treasure}离手更远。`;
    case '机缘':
      return `${params.form}自己露出一条能继续争的缝。`;
    case '抉择':
      return `${params.who}要决定还夺不夺这件${params.form}。`;
    case '矛盾爆发':
      return `争夺变成动手，抢的是${params.treasure}。`;
    case '收束':
      return `动手结束，一方拿走${params.form}。`;
    case '余波':
      return `${params.treasure}换了主人，${params.world}还留着这场争夺。`;
  }
}

/** 一个模板按固定事物展开十二条情节。有叙事链时按前后拍接上。 */
export function expandTemplate(entity: StoryEntity, world: EntityWorld, params: Omit<StorylineParams, 'treasure' | 'form' | 'world'>): readonly StorylineBeat[] {
  const filled: StorylineParams = {
    ...params,
    world: world.name,
    treasure: entity.name,
    form: entity.form,
  };
  const linked = linkedBeats(entity.id);
  if (linked !== null) {
    return linked.map((beat) => ({
      id: beat.id,
      templateId: TEMPLATE_ID,
      plotType: beat.plotType,
      entityId: entity.id,
      entityName: entity.name,
      title: TEMPLATE_ID,
      text: fillChainText(beat.text, filled),
      prevId: beat.prevId,
      nextId: beat.nextId,
    }));
  }
  return PLOT_TYPES.map((plotType) => ({
    id: `${TEMPLATE_ID}:${entity.id}:${plotType}`,
    templateId: TEMPLATE_ID,
    plotType,
    entityId: entity.id,
    entityName: entity.name,
    title: TEMPLATE_ID,
    text: beatText(plotType, filled),
  }));
}

/**
 * 先定世界，再按情节顺序取对得上的一条。
 * 占位宝物不往下演，直接没有可走的一拍。
 */
export function selectBeat(
  world: EntityWorld,
  plotIndex: number,
  params: Omit<StorylineParams, 'treasure' | 'form' | 'world'>,
): StorylineBeat | null {
  const plotType = PLOT_TYPES[plotIndex];
  const entity = world.entities[0];
  if (plotType === undefined || entity === undefined || isTreasurePlaceholder(entity)) return null;
  const pool = expandTemplate(entity, world, params);
  return pool.find((beat) => beat.plotType === plotType && beat.entityId === entity.id) ?? null;
}

/** 故事拍不走历练奖励结算。 */
export function storylineSettlement(): { cultivationGain: 0 } {
  return { cultivationGain: 0 };
}

export interface StorylineTreasureRow {
  name: string;
  form: string;
  placeholder: boolean;
  /** 链上的情节名。占位宝物也能列出，但不会开演。 */
  plots: readonly PlotType[];
}

/** 故事线卷轴要摊开的内容。占位宝物不结算，数值保持为零。 */
export interface StorylineBoard {
  worldName: string;
  who: string;
  cultivation: number;
  treasures: readonly StorylineTreasureRow[];
  cultivationGain: 0;
  staminaCost: 0;
  qiSpent: 0;
  daysElapsed: 0;
  settled: false;
}

export function storylineBoard(who: string, cultivation: number): StorylineBoard {
  return {
    worldName: TREASURE_WORLD.name,
    who,
    cultivation,
    treasures: TREASURE_WORLD.entities.map((entity) => ({
      name: entity.name,
      form: entity.form,
      placeholder: isTreasurePlaceholder(entity),
      plots: expandTemplate(entity, TREASURE_WORLD, { who, cultivation }).map((beat) => beat.plotType),
    })),
    cultivationGain: 0,
    staminaCost: 0,
    qiSpent: 0,
    daysElapsed: 0,
    settled: false,
  };
}

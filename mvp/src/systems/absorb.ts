/**
 * 《登仙·最小可玩循环》第 1 步：灵气吸收纯函数。
 *
 * 纯计算，无副作用、无 I/O、不读时间、不读文件、不随机：
 * 相同输入永远得到相同输出。
 */

/** 灵根，值为百分比（金木水火土合计 100）。 */
export interface Roots {
  fire: number;
  water: number;
  wood: number;
  metal: number;
  earth: number;
}

/** 五行灵气属性。 */
export type SpiritType = '火' | '水' | '木' | '金' | '土';

export interface Spirit {
  type: SpiritType;
  amount: number;
}

export interface Location {
  id: string;
  name: string;
  spirits: Spirit[];
}

/** 金木水火土五种比例。闭关和地点吸收都只乘这五个数。 */
export type ElementRatios = Record<keyof Roots, number>;

/** 功法参数。换算只看五种比例。 */
export interface Technique {
  ratios: ElementRatios;
}

export interface AbsorbResult {
  /** 每个通道的入池量，已经乘过该行的比例。 */
  absorbed: Record<string, number>;
  /** 入池总量。等于各通道之和。 */
  totalAbsorbed: number;
  /** 转出的修为。与入池 1:1。 */
  cultivationGain: number;
}

/** 五行属性 -> 对应灵根通道。 */
const ELEMENT_CHANNEL: Record<SpiritType, keyof Roots> = {
  火: 'fire',
  水: 'water',
  木: 'wood',
  金: 'metal',
  土: 'earth',
};

/** 灵根百分比换算为系数（30 -> 0.3）。 */
const PERCENT = 100;

/**
 * 计算一个地点的灵气吸收结果。
 *
 * 对每种灵气（amount = A）：入池 = A × roots[对应五行] × 功法该行的比例。
 * 五种比例就是功法的全部换算。修为与入池 1:1。
 */
export function absorb(
  location: Location,
  roots: Roots,
  technique: Technique,
): AbsorbResult {
  const absorbed: Record<keyof Roots, number> = {
    fire: 0,
    water: 0,
    wood: 0,
    metal: 0,
    earth: 0,
  };

  for (const spirit of location.spirits) {
    const amount = spirit.amount;
    const elementChannel = ELEMENT_CHANNEL[spirit.type];

    if (elementChannel !== undefined) {
      const rate = technique.ratios[elementChannel];
      absorbed[elementChannel] += amount * (roots[elementChannel] / PERCENT) * rate;
    }
  }

  const channelTotal = Object.values(absorbed).reduce(
    (sum, value) => sum + value,
    0,
  );
  const totalAbsorbed = channelTotal;
  const cultivationGain = channelTotal;

  return { absorbed, totalAbsorbed, cultivationGain };
}

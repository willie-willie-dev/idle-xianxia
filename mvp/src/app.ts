/**
 * 应用层：把「读档 → 领域函数 → 写档」编排成一次操作。
 *
 * 这里不含规则（规则在 `systems/`）、不含 DOM（在 `ui/`）、不含存储细节
 * （在 `storage/`）。UI 每点一下按钮，调用这里的一个方法。
 */

import {
  ABSORB_STAMINA_COST,
  ACTION_DAYS,
  BREAKTHROUGH_SUCCESS_RATE,
  FAIL_LOSS_RATE,
  POJING_ITEM_ID,
  POJING_SUCCESS_RATE,
  REST_DAYS,
  REST_STAMINA_GAIN,
  assertTechniqueSlot,
  findTechnique,
  nextStageOf,
  stageLabel,
  techniqueById,
} from './data/balance.ts';
import type { TechniqueDef } from './data/balance.ts';
import { qiForEvent } from './data/event-sites.ts';
import { LOCATIONS } from './data/locations.ts';
import { planProtagonistAdvance } from './event/advance.ts';
import type { AdvancePlan } from './event/advance.ts';
import { createEventSystem } from './event/index.ts';
import { stepWorld } from './world/step.ts';
import type { WorldEventIn } from './world/step.ts';
import type { TimeReason, TimeState } from './time/types.ts';
import type { EventSystem } from './event/index.ts';
import { findEventKind, recordCompletion } from './event/registry.ts';
import { eventAdvanceDays, weekOfDay } from './event/weeks.ts';
import { RemoteCharacterRepository } from './storage/remote.ts';
import { MemoryCharacterRepository } from './storage/repository.ts';
import type { CharacterRepository } from './storage/repository.ts';
import {
  breakdownHeldQi,
  convertHeldQi,
  normalizeQi,
  totalQi,
} from './systems/qi.ts';
import type { QiConvertLine, QiPool } from './systems/qi.ts';
import type { AbsorbResult, Location } from './systems/absorb.ts';
import { tryBreakthrough } from './systems/breakthrough.ts';
import type { BreakthroughResult } from './types.ts';
import { useConsumable } from './systems/consumables.ts';
import type { ConsumableEffect } from './systems/consumables.ts';
import {
  activeTechnique,
  addItem,
  equip,
  findItemByUid,
  hasTechnique,
} from './systems/inventory.ts';
import { nextSeed, seedToUnit } from './systems/rng.ts';
import { canAbsorb, restoreStamina, spendStamina } from './systems/stamina.ts';
import { createTimeService } from './time/time-service.ts';
import type { TimeService } from './time/time-service.ts';
import type {
  CharacterSummary,
  GameEvent,
  Gender,
  InventoryItem,
  MvpCharacter,
  OptionOutcome,
  WorldNpc,
  Roots,
  TechniqueId,
} from './types.ts';

/** 闭关打坐弹窗用的完整数值变动快照（不入存档）。 */
export interface AbsorbSummary {
  techniqueId: TechniqueId;
  techniqueName: string;
  qiBefore: QiPool;
  qiAfter: QiPool;
  qiLines: QiConvertLine[];
  totalQiSpent: number;
  totalQiCleared: number;
  cultivationBefore: number;
  cultivationAfter: number;
  cultivationRawGain: number;
  cultivationApplied: number;
  cultivationMax: number;
  nextThreshold: number;
  canBreakthroughNow: boolean;
  staminaBefore: number;
  staminaAfter: number;
  staminaCost: number;
  dayBefore: number;
  dayAfter: number;
  daysElapsed: number;
  weekBefore: number;
  weekAfter: number;
  npcDeltas: { name: string; gain: number; realmStage: string }[];
}

/** 一次吸收的回报（含 UI 明细用的灵气入池量，不入存档）。 */
export interface AbsorbTurn {
  character: MvpCharacter;
  /** 无功法时不计算灵气入池，为 null。 */
  absorption: AbsorbResult | null;
  /** 本次名义产出（未封顶前）；被功法门禁挡住时为 0。 */
  gain: number;
  /** 是否被修为上限截断。 */
  capped: boolean;
  /** 当前生效槽位没有功法，或体力不够：修为 +0、不推进时间。 */
  blocked: boolean;
  /** 被挡住的原因。无功法为 technique，体力不够为 stamina，池里没有能化的灵气为 qi。 */
  blockedReason?: 'technique' | 'stamina' | 'qi';
  /** 闭关成功时的全部前后数值与逐行灵气转化明细。 */
  summary?: AbsorbSummary;
}

/** 打坐弹窗用的完整数值变动快照（不入存档）。 */
export interface RestSummary {
  staminaBefore: number;
  staminaAfter: number;
  staminaMax: number;
  staminaGain: number;
  /** 打坐前距离体力上限还差多少。 */
  staminaRoom: number;
  /** 单次打坐的回复上限。 */
  restoreCap: number;
  cultivationBefore: number;
  cultivationAfter: number;
  qiTotalBefore: number;
  qiTotalAfter: number;
  dayBefore: number;
  dayAfter: number;
  daysElapsed: number;
  weekBefore: number;
  weekAfter: number;
  npcDeltas: { name: string; gain: number; realmStage: string }[];
}

/** 一次打坐的回报。`gained` 是实际回复的体力（不超过上限）。 */
export interface RestTurn {
  character: MvpCharacter;
  gained: number;
  summary: RestSummary;
}

/** 使用一件消耗品的回报。 */
export interface UseItemTurn {
  character: MvpCharacter;
  effect: ConsumableEffect;
}

/** 突破弹窗用的完整数值变动快照（不入存档）。 */
export interface BreakthroughSummary {
  success: boolean;
  realmBefore: string;
  realmAfter: string;
  cultivationBefore: number;
  cultivationAfter: number;
  thresholdBefore: number;
  thresholdAfter: number;
  maxBefore: number;
  maxAfter: number;
  lost: number;
  /** 失败扣修为的比例，成功时仍记下，便于算式对照。 */
  failLossRate: number;
  successRate: number;
  /** 本次掷点，范围 [0, 1)。小于成功率则破境。 */
  roll: number;
  pillBefore: number;
  pillAfter: number;
  pillUsed: boolean;
  qiTotalBefore: number;
  qiTotalAfter: number;
  dayBefore: number;
  dayAfter: number;
  daysElapsed: number;
  weekBefore: number;
  weekAfter: number;
  npcDeltas: { name: string; gain: number; realmStage: string }[];
}

/** 一次突破的回报。 */
export interface BreakthroughTurn {
  character: MvpCharacter;
  result: BreakthroughResult;
  summary: BreakthroughSummary;
}

/** 这一次和主角坐在一起的同世。 */
export interface EventPartner {
  id: string;
  name: string;
}

/** 一次抽事件的回报。本阶还有事件时 `event` 不会是 null。 */
export interface DrawEventTurn {
  character: MvpCharacter;
  event: GameEvent | null;
  /** 两边都坐了双人时才有。单人推进是 null。 */
  partner: EventPartner | null;
}

/** 一次事件结算的回报。 */
export interface EventTurn {
  character: MvpCharacter;
  outcome: OptionOutcome;
  event: GameEvent;
  /** 本次新进背包的功法（重复获得的不在这里）。 */
  granted: InventoryItem[];
  /** 本次重复获得、已被忽略的功法 id。 */
  duplicates: string[];
  /** 本次扣除的体力。 */
  staminaCost: number;
  /** 本次进入背包的消耗品 id（同一 id 可重复出现，表示继续堆叠）。 */
  grantedItems: string[];
}

export interface GameApp {
  readonly locations: readonly Location[];
  list(): Promise<CharacterSummary[]>;
  getActiveId(): Promise<string | null>;
  create(name: string): Promise<MvpCharacter>;
  enter(id: string): Promise<MvpCharacter>;
  resume(): Promise<MvpCharacter | null>;
  leave(): Promise<void>;
  current(): MvpCharacter | null;
  absorb(locationId?: string): Promise<AbsorbTurn>;
  /** 打坐：时间前进，回复体力。不修炼、不推进种子。 */
  rest(): Promise<RestTurn>;
  /** 使用背包里的一件消耗品（按 uid）。 */
  useItem(uid: string): Promise<UseItemTurn>;
  breakthrough(): Promise<BreakthroughTurn>;
  drawEvent(): Promise<DrawEventTurn>;
  resolveEvent(event: GameEvent, optionIndex: number): Promise<EventTurn>;
  /** 切换生效功法槽位（0 / 1 / 2），吸收立即改用新功法。 */
  setActiveSlot(index: number): Promise<MvpCharacter>;
  /** 把背包里的一条物品（按 uid）装备到指定槽位。 */
  equipTechnique(slot: number, itemUid: string): Promise<MvpCharacter>;
  /** 把第 slot 槽换成功法库里的某条（必须已拥有；未知 id / 越界抛错）。 */
  setSlotTechnique(slot: number, techniqueId: string): Promise<MvpCharacter>;
  /** 当前已拥有的功法（按背包顺序，含库外脏数据已过滤）。 */
  ownedTechniques(): readonly TechniqueDef[];
  /** 当前背包条目的副本。 */
  inventory(): InventoryItem[];
  remove(id: string): Promise<void>;
}

/** 背包里破境丹的枚数（同 id 的多条堆叠合计）。 */
function poJingCount(character: MvpCharacter): number {
  const inventory = Array.isArray(character.inventory) ? character.inventory : [];
  let total = 0;
  for (const item of inventory) {
    if (item.kind !== 'consumable' || item.itemId !== POJING_ITEM_ID) continue;
    const count = Number.isFinite(item.count) ? item.count : 0;
    if (count > 0) total += count;
  }
  return total;
}

/** 背包里是否还有至少一枚破境丹。 */
function hasPoJing(character: MvpCharacter): boolean {
  return poJingCount(character) > 0;
}

/** 从背包扣 1 枚破境丹；减到 0 则移除该条。 */
function consumePoJing(inventory: InventoryItem[]): InventoryItem[] {
  const next = inventory.map((item) => ({ ...item }));
  const index = next.findIndex(
    (entry) =>
      entry.kind === 'consumable' &&
      entry.itemId === POJING_ITEM_ID &&
      entry.count > 0,
  );
  if (index < 0) return next;
  const current = next[index];
  if (current.kind !== 'consumable') return next;
  if (current.count <= 1) {
    next.splice(index, 1);
  } else {
    next[index] = { ...current, count: current.count - 1 };
  }
  return next;
}

/** 修为达到阈值、且还没到顶阶时，才可以点突破。 */
export function canBreakthrough(character: MvpCharacter): boolean {
  return (
    nextStageOf(character.realm, character.stage) !== null &&
    character.cultivation >= character.nextThreshold
  );
}

class GameAppImpl implements GameApp {
  readonly locations: readonly Location[] = LOCATIONS;
  #repo: CharacterRepository;
  #time: TimeService;
  #events: EventSystem;
  #character: MvpCharacter | null = null;
  /** 刚抽出、还没结算的这次推进。结算时同世照这个座位走。 */
  #advance: AdvancePlan | null = null;

  constructor(repo: CharacterRepository, events?: EventSystem) {
    this.#repo = repo;
    this.#time = createTimeService();
    this.#events = events ?? createEventSystem();
  }

  async list(): Promise<CharacterSummary[]> {
    return this.#repo.list();
  }

  async getActiveId(): Promise<string | null> {
    return this.#repo.getActiveId();
  }

  async create(
    name: string,
    extra?: { spiritRoots?: Roots; avatarSet?: string; gender?: Gender; age?: number },
  ): Promise<MvpCharacter> {
    const character = await this.#repo.create({
      name,
      spiritRoots: extra?.spiritRoots,
      avatarSet: extra?.avatarSet,
      gender: extra?.gender,
      age: extra?.age,
    });
    await this.#repo.setActiveId(character.id);
    this.#character = character;
    this.#advance = null;
    return character;
  }

  async enter(id: string): Promise<MvpCharacter> {
    const character = await this.#repo.get(id);
    if (character === null) throw new Error(`角色不存在：${id}`);
    await this.#repo.setActiveId(id);
    this.#character = character;
    this.#advance = null;
    return character;
  }

  /** 刷新页面后按 activeId 自动回到上次的角色。 */
  async resume(): Promise<MvpCharacter | null> {
    const activeId = await this.#repo.getActiveId();
    if (activeId === null) return null;
    const character = await this.#repo.get(activeId);
    if (character === null) {
      await this.#repo.setActiveId(null);
      return null;
    }
    this.#character = character;
    this.#advance = null;
    return character;
  }

  async leave(): Promise<void> {
    await this.#repo.setActiveId(null);
    this.#character = null;
    this.#advance = null;
  }

  current(): MvpCharacter | null {
    return this.#character;
  }

  async #require(): Promise<MvpCharacter> {
    if (this.#character === null) throw new Error('还没有进入任何角色');
    return this.#character;
  }

  /**
   * 吸收一次：灵气 → 修为（R1=A，灵气池只做 UI 明细）。
   *
   * 当前生效槽位没有功法时：修为 +0、不推进时间、不推进种子 ——
   * 「无功法不消耗」。
   * 体力不够支付吸收消耗时同样不推进时间、不推进种子。
   */
  /**
   * 这个角色的世界走一拍。
   *
   * 钟只推进一次。主角的修为增量从外面送进来，五名同世修士按天数慢走。
   */
  #stepWorld(
    character: MvpCharacter,
    days: number,
    reason: TimeReason,
    cultivationDelta: number,
    events: readonly WorldEventIn[] = [],
    qi?: QiPool,
    npcBeats?: AdvancePlan['beats'],
    partnerId?: string | null,
  ): { clock: TimeState; cultivation: number; qi: QiPool; npcs: WorldNpc[] } {
    return stepWorld(
      {
        clock: character.time,
        days,
        reason,
        protagonistId: character.id,
        protagonistCultivation: character.cultivation,
        protagonistQi: qi ?? character.qi,
        protagonistRoots: character.spiritRoots,
        protagonistTechnique: activeTechnique(character.techniques, character.activeSlot),
        npcs: character.npcs ?? [],
        deltas: [{ actorId: character.id, cultivationDelta }],
        events,
        npcBeats,
        partnerId,
      },
      this.#time,
    );
  }

  async absorb(locationId?: string): Promise<AbsorbTurn> {
    const character = await this.#require();
    const technique = activeTechnique(
      character.techniques,
      character.activeSlot,
    );
    if (technique === null) {
      return {
        character,
        absorption: null,
        gain: 0,
        capped: false,
        blocked: true,
        blockedReason: 'technique',
      };
    }

    const held = normalizeQi(character.qi);
    const preview = convertHeldQi(held, character.spiritRoots, technique);
    if (preview.spent <= 0) {
      return {
        character,
        absorption: null,
        gain: 0,
        capped: false,
        blocked: true,
        blockedReason: 'qi',
      };
    }

    if (!canAbsorb(character.stamina, ABSORB_STAMINA_COST)) {
      return {
        character,
        absorption: null,
        gain: 0,
        capped: false,
        blocked: true,
        blockedReason: 'stamina',
      };
    }

    const staminaBefore = character.stamina;
    const stamina = spendStamina(staminaBefore, ABSORB_STAMINA_COST);
    void locationId;
    const converted = preview;
    const qiLines = breakdownHeldQi(held, character.spiritRoots, technique);
    const totalQiCleared = totalQi(held);
    const absorption: AbsorbResult = {
      absorbed: { ...held },
      totalAbsorbed: converted.spent,
      cultivationGain: converted.cultivationGain,
    };
    const cultivationBefore = character.cultivation;
    const raw = Math.max(0, cultivationBefore + converted.cultivationGain);
    const cultivationAfter = Math.min(raw, character.cultivationMax);
    const closedDays = Math.max(1, ACTION_DAYS.absorb);
    const prevNpcMap = new Map(
      (character.npcs ?? []).map((npc) => [npc.id, npc.cultivation]),
    );
    const stepped = this.#stepWorld(
      character,
      closedDays,
      { kind: 'absorb' },
      converted.cultivationGain,
      [],
      converted.qi,
    );

    const updated = await this.#repo.update(character.id, {
      cultivation: cultivationAfter,
      qi: stepped.qi,
      stamina,
      time: stepped.clock,
      npcs: stepped.npcs,
      rngSeed: nextSeed(character.rngSeed),
    });
    this.#character = updated;
    const techId = character.techniques[character.activeSlot] as TechniqueId;
    const techDef = findTechnique(techId);
    const npcDeltas = stepped.npcs.map((npc) => ({
      name: npc.name,
      gain: npc.cultivation - (prevNpcMap.get(npc.id) ?? npc.cultivation),
      realmStage: stageLabel(npc.realm, npc.stage),
    }));
    const summary: AbsorbSummary = {
      techniqueId: techId,
      techniqueName: techDef?.name ?? technique.name,
      qiBefore: { ...held },
      qiAfter: normalizeQi(stepped.qi),
      qiLines,
      totalQiSpent: converted.spent,
      totalQiCleared,
      cultivationBefore,
      cultivationAfter,
      cultivationRawGain: converted.cultivationGain,
      cultivationApplied: cultivationAfter - cultivationBefore,
      cultivationMax: character.cultivationMax,
      nextThreshold: updated.nextThreshold,
      canBreakthroughNow: canBreakthrough(updated),
      staminaBefore,
      staminaAfter: stamina,
      staminaCost: staminaBefore - stamina,
      dayBefore: character.time.day,
      dayAfter: stepped.clock.day,
      daysElapsed: stepped.clock.day - character.time.day,
      weekBefore: weekOfDay(character.time.day),
      weekAfter: weekOfDay(stepped.clock.day),
      npcDeltas,
    };
    return {
      character: updated,
      absorption,
      gain: converted.cultivationGain,
      capped: raw > character.cultivationMax,
      blocked: false,
      summary,
    };
  }

  /** 打坐：时间 +REST_DAYS，体力 +REST_STAMINA_GAIN（不超过上限）。不修炼、不推进种子。 */
  async rest(): Promise<RestTurn> {
    const character = await this.#require();
    const staminaBefore = Number.isFinite(character.stamina) ? character.stamina : 0;
    const stamina = restoreStamina(
      character.stamina,
      REST_STAMINA_GAIN,
      character.staminaMax,
    );
    const cultivationBefore = character.cultivation;
    const qiTotalBefore = totalQi(character.qi);
    const prevNpcMap = new Map(
      (character.npcs ?? []).map((npc) => [npc.id, npc.cultivation]),
    );
    const stepped = this.#stepWorld(
      character,
      REST_DAYS,
      { kind: 'manual', label: '打坐' },
      0,
    );
    const updated = await this.#repo.update(character.id, {
      cultivation: stepped.cultivation,
      qi: stepped.qi,
      stamina,
      time: stepped.clock,
      npcs: stepped.npcs,
    });
    this.#character = updated;
    const npcDeltas = stepped.npcs.map((npc) => ({
      name: npc.name,
      gain: npc.cultivation - (prevNpcMap.get(npc.id) ?? npc.cultivation),
      realmStage: stageLabel(npc.realm, npc.stage),
    }));
    const summary: RestSummary = {
      staminaBefore,
      staminaAfter: stamina,
      staminaMax: character.staminaMax,
      staminaGain: stamina - staminaBefore,
      staminaRoom: Math.max(0, character.staminaMax - staminaBefore),
      restoreCap: REST_STAMINA_GAIN,
      cultivationBefore,
      cultivationAfter: updated.cultivation,
      qiTotalBefore,
      qiTotalAfter: totalQi(updated.qi),
      dayBefore: character.time.day,
      dayAfter: stepped.clock.day,
      daysElapsed: stepped.clock.day - character.time.day,
      weekBefore: weekOfDay(character.time.day),
      weekAfter: weekOfDay(stepped.clock.day),
      npcDeltas,
    };
    return { character: updated, gained: stamina - staminaBefore, summary };
  }

  /** 使用背包里 uid 对应的消耗品，并把库存、体力、修为写回存档。 */
  async useItem(uid: string): Promise<UseItemTurn> {
    const character = await this.#require();
    const { character: next, effect } = useConsumable(character, uid);
    const updated = await this.#repo.update(character.id, {
      inventory: next.inventory,
      stamina: next.stamina,
      cultivation: next.cultivation,
    });
    this.#character = updated;
    return { character: updated, effect };
  }

  /**
   * 尝试突破。有破境丹则按丹的成功率结算并消耗 1 枚；
   * 没有则按基础成功率掷骰。无论成败都写回境界、修为与种子。
   */
  async breakthrough(): Promise<BreakthroughTurn> {
    const character = await this.#require();
    const withPill = hasPoJing(character);
    const pillBefore = poJingCount(character);
    const successRate = withPill ? POJING_SUCCESS_RATE : BREAKTHROUGH_SUCCESS_RATE;
    const cultivationBefore = character.cultivation;
    const qiTotalBefore = totalQi(character.qi);
    const realmBefore = stageLabel(character.realm, character.stage);
    const prevNpcMap = new Map(
      (character.npcs ?? []).map((npc) => [npc.id, npc.cultivation]),
    );
    const result = tryBreakthrough(
      {
        cultivation: character.cultivation,
        nextThreshold: character.nextThreshold,
        realm: character.realm,
        stage: character.stage,
        successRate,
      },
      character.rngSeed,
    );
    // 突破不耗天（0 天），但仍走一遍世界节拍。同世修士这一拍不涨修为。
    const stepped = this.#stepWorld(
      character,
      ACTION_DAYS.breakthrough,
      { kind: 'breakthrough' },
      result.cultivation - character.cultivation,
    );
    const updated = await this.#repo.update(character.id, {
      realm: result.realm,
      stage: result.stage,
      cultivation: stepped.cultivation,
      cultivationMax: result.cultivationMax,
      nextThreshold: result.nextThreshold,
      qi: stepped.qi,
      time: stepped.clock,
      npcs: stepped.npcs,
      rngSeed: result.nextSeed,
      ...(withPill
        ? {
            inventory: consumePoJing(
              Array.isArray(character.inventory) ? character.inventory : [],
            ),
          }
        : {}),
    });
    this.#character = updated;
    const npcDeltas = stepped.npcs.map((npc) => ({
      name: npc.name,
      gain: npc.cultivation - (prevNpcMap.get(npc.id) ?? npc.cultivation),
      realmStage: stageLabel(npc.realm, npc.stage),
    }));
    const summary: BreakthroughSummary = {
      success: result.success,
      realmBefore,
      realmAfter: stageLabel(updated.realm, updated.stage),
      cultivationBefore,
      cultivationAfter: updated.cultivation,
      thresholdBefore: character.nextThreshold,
      thresholdAfter: updated.nextThreshold,
      maxBefore: character.cultivationMax,
      maxAfter: updated.cultivationMax,
      lost: result.lost,
      failLossRate: FAIL_LOSS_RATE,
      successRate,
      roll: seedToUnit(result.nextSeed),
      pillBefore,
      pillAfter: poJingCount(updated),
      pillUsed: withPill,
      qiTotalBefore,
      qiTotalAfter: totalQi(updated.qi),
      dayBefore: character.time.day,
      dayAfter: stepped.clock.day,
      daysElapsed: stepped.clock.day - character.time.day,
      weekBefore: weekOfDay(character.time.day),
      weekAfter: weekOfDay(stepped.clock.day),
      npcDeltas,
    };
    return { character: updated, result, summary };
  }

  /**
   * 主角开始推进一次历练，同世跟着一起选座位。
   * 两边都坐双人时，演的是再抽的那条双人事件，同行只此一人。
   * 种子推进写回存档。本阶还有事件时不会抽空。
   */
  async drawEvent(): Promise<DrawEventTurn> {
    const character = await this.#require();
    const plan = planProtagonistAdvance(
      {
        realm: character.realm,
        stage: character.stage,
        doneIds: character.eventState.doneIds,
        dailyDone: character.dailyDone ?? {},
        day: character.time.day,
        seed: character.rngSeed,
        personality: character.personality,
        npcs: character.npcs ?? [],
      },
      this.#events.pool,
    );
    this.#advance = plan;
    const updated = await this.#repo.update(character.id, {
      rngSeed: plan.seed,
    });
    this.#character = updated;
    const npc = plan.partnerId === null
      ? undefined
      : updated.npcs.find((item) => item.id === plan.partnerId);
    return {
      character: updated,
      event: plan.event,
      partner: npc === undefined ? null : { id: npc.id, name: npc.name },
    };
  }

  /**
   * 结算事件选项：修为 + 剧情标记 + 选项级功法掉落。
   *
   * 掉落先进背包（每种一本，重复则忽略并在 `duplicates` 里回报）；
   * 不进槽位，玩家需要自己装备才生效。
   */
  async resolveEvent(event: GameEvent, optionIndex: number): Promise<EventTurn> {
    const character = await this.#require();
    const outcome = this.#events.resolve(character, event.id, optionIndex);
    const kindRule = findEventKind(event.kind);
    const base = Array.isArray(character.plotFlags) ? character.plotFlags : [];
    const flags = Array.isArray(outcome.plotFlags) ? outcome.plotFlags : [];
    const plotFlags = flags.length === 0 ? base : Array.from(new Set([...base, ...flags]));
    const eventDays = eventAdvanceDays(event);
    const plan = this.#advance;
    this.#advance = null;
    const seated = plan !== null && plan.event?.id === event.id ? plan : null;
    const qiKey = qiForEvent(event);
    const worldEvents: WorldEventIn[] = [
      {
        id: event.id,
        actorId: character.id,
        title: event.title,
        cultivationGain: 0,
        qiGain: outcome.cultivationGain,
        qiKey,
      },
    ];
    if (seated?.partnerId) {
      worldEvents.push({
        id: event.id,
        actorId: seated.partnerId,
        title: event.title,
        cultivationGain: 0,
        qiGain: outcome.cultivationGain,
        qiKey,
      });
    }
    const stepped = this.#stepWorld(
      character,
      eventDays,
      { kind: 'event' },
      0,
      worldEvents,
      undefined,
      seated?.beats,
      seated?.partnerId ?? null,
    );

    // 选项级掉落：addItem 按 techniqueId 去重，重复获得只回报不叠加。
    let inventory = Array.isArray(character.inventory)
      ? [...character.inventory]
      : [];
    const granted: InventoryItem[] = [];
    const duplicates: string[] = [];
    const grantedItems: string[] = [];
    const obtainedAt = Date.now();
    for (const techniqueId of outcome.grants) {
      const item: InventoryItem = {
        uid: crypto.randomUUID(),
        kind: 'technique',
        techniqueId,
        fromEventId: event.id,
        obtainedAt,
      };
      const result = addItem(inventory, item);
      inventory = result.inventory;
      if (result.added) {
        granted.push(item);
      } else {
        duplicates.push(techniqueId);
      }
    }

    for (const itemId of outcome.itemGrants) {
      const index = inventory.findIndex(
        (entry) => entry.kind === 'consumable' && entry.itemId === itemId,
      );
      if (index >= 0) {
        const current = inventory[index];
        if (current.kind === 'consumable') {
          inventory[index] = { ...current, count: current.count + 1 };
        }
      } else {
        inventory.push({
          uid: crypto.randomUUID(),
          kind: 'consumable',
          itemId,
          count: 1,
          fromEventId: event.id,
          obtainedAt,
        });
      }
      grantedItems.push(itemId);
    }

    const stamina = spendStamina(character.stamina, outcome.staminaCost);
    const completion = kindRule === null
      ? {}
      : recordCompletion(
          kindRule,
          event.id,
          {
            doneIds: character.eventState.doneIds,
            lastDay: character.dailyDone ?? {},
            day: character.time.day,
          },
          stepped.clock.day,
        );
    const doneIds = completion.doneIds ?? character.eventState.doneIds;
    const dailyDone = completion.lastDay ?? character.dailyDone;
    const updated = await this.#repo.update(character.id, {
      cultivation: Math.min(stepped.cultivation, character.cultivationMax),
      qi: stepped.qi,
      stamina,
      rngSeed: outcome.nextSeed,
      eventState: { doneIds, count: character.eventState.count + 1 },
      ...(dailyDone !== undefined ? { dailyDone } : {}),
      plotFlags,
      time: stepped.clock,
      npcs: stepped.npcs,
      inventory,
    });
    this.#character = updated;
    return {
      character: updated,
      outcome,
      event,
      granted,
      duplicates,
      staminaCost: outcome.staminaCost,
      grantedItems,
    };
  }

  /** 切换生效槽位；吸收始终用 `techniques[activeSlot]`。 */
  async setActiveSlot(index: number): Promise<MvpCharacter> {
    const character = await this.#require();
    assertTechniqueSlot(index);
    const updated = await this.#repo.update(character.id, { activeSlot: index });
    this.#character = updated;
    return updated;
  }

  /** 把背包里的一条物品装备到指定槽位（按 uid 定位）。 */
  async equipTechnique(
    slot: number,
    itemUid: string,
  ): Promise<MvpCharacter> {
    const character = await this.#require();
    assertTechniqueSlot(slot);
    const inventory = character.inventory ?? [];
    const item = findItemByUid(inventory, itemUid);
    if (item === null) throw new Error(`背包里没有这件物品：${itemUid}`);
    const techniques = equip(character.techniques, slot, item.techniqueId, inventory);
    const updated = await this.#repo.update(character.id, { techniques });
    this.#character = updated;
    return updated;
  }

  /**
   * 兼容旧入口：按功法 id 换槽。
   * 与 `equipTechnique` 同一条规则 —— 必须已在背包里，未知 id / 槽位越界抛错。
   */
  async setSlotTechnique(
    slot: number,
    techniqueId: string,
  ): Promise<MvpCharacter> {
    const character = await this.#require();
    assertTechniqueSlot(slot);
    const def = techniqueById(techniqueId);
    const inventory = character.inventory ?? [];
    if (!hasTechnique(inventory, def.id)) {
      throw new Error(`功法不在背包里：${def.name}`);
    }
    const techniques = equip(character.techniques, slot, def.id, inventory);
    const updated = await this.#repo.update(character.id, { techniques });
    this.#character = updated;
    return updated;
  }

  /** 当前已拥有的功法定义（背包顺序，库外脏数据过滤掉）。 */
  ownedTechniques(): readonly TechniqueDef[] {
    if (this.#character === null) return [];
    return this.#character.inventory
      .map((item) => findTechnique(item.techniqueId))
      .filter((def): def is TechniqueDef => def !== null);
  }

  /** 当前背包条目副本（UI 只读渲染用）。 */
  inventory(): InventoryItem[] {
    if (this.#character === null) return [];
    return this.#character.inventory.map((item) => ({ ...item }));
  }

  async remove(id: string): Promise<void> {
    await this.#repo.remove(id);
    if (this.#character !== null && this.#character.id === id) {
      this.#character = null;
    }
  }
}

/** 用给定存储实现装配一个 app（测试与浏览器共用）。 */
export function createApp(repo: CharacterRepository, events?: EventSystem): GameApp {
  return new GameAppImpl(repo, events);
}

/** 纯内存 app，单测用。可注入事件系统。 */
export function createMemoryApp(events?: EventSystem): GameApp {
  return createApp(new MemoryCharacterRepository(), events);
}

/**
 * 浏览器里的角色只进数据库。
 * 地址上的参数不再改存档位置。数据库连不上就停在失败页。
 */
export async function createBrowserApp(): Promise<{ app: GameApp }> {
  const remote = new RemoteCharacterRepository();
  await remote.ping();
  return { app: createApp(remote) };
}

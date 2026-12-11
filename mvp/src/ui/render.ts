/**
 * UI 层：最小 DOM 渲染 + 事件绑定。
 *
 * 只做两件事：把存档画成页面、把点击翻译成 `GameApp` 调用。
 * 任何规则判断（能不能突破、抽到哪条事件）都在 app / systems 里。
 */

import { canBreakthrough, createBrowserApp } from '../app.ts';
import { qiForEvent } from '../data/event-sites.ts';
import { findLocationByName } from '../data/locations.ts';
import { fillNpcSlot } from '../event/npc-slot.ts';
import {
  SELF,
  grudgeSpeech,
  meetingKind,
  personKeyFromNpc,
  relationBetween,
  relationLabel,
  type MeetingKind,
} from '../world/relations.ts';
import type { EventPartner } from '../app.ts';
import { personalityPair } from '../event/response.ts';
import { lianxiLogText } from '../event/lianxi-log.ts';
import { weekOfDay } from '../event/weeks.ts';
import { QI_KEYS, normalizeQi, qiMeterSlots, totalQi } from '../systems/qi.ts';
import type { QiKey, QiPool } from '../systems/qi.ts';
import { requestExpressions, requestMaster } from '../avatar/api.ts';
import { avatarLineFor, randomAvatarLine } from '../avatar/lines.ts';
import { AGE_MAX, AGE_MIN, DEFAULT_AGE, genderLabel, resolveAge, resolveGender } from '../identity.ts';
import { storylineBoard } from '../event/storyline.ts';
import { npcRecentLine } from '../world/roster.ts';
import { rollWuxing } from '../wuxing/roll.ts';
import { randomDaoName } from './dao-name.ts';
import { clearOracle, mountOracle, playOracle } from './oracle.ts';
import { attachQiField } from './qi-field.ts';
import { peopleOnPage, stageCast, stageSlots, type StagePerson } from './event-cast.ts';
import { createSceneStage } from './scene-stage.ts';
import type { AbsorbSummary, BreakthroughSummary, EventTurn, GameApp, RestSummary } from '../app.ts';
import {
  POJING_ITEM_ID,
  PERSONALITY_WORDS,
  findConsumable,
  findTechnique,
  nextStageOf,
  stageLabel,
} from '../data/balance.ts';
import type { ConsumableDef, TechniqueDef } from '../data/balance.ts';
import { tierLabel } from '../systems/personality.ts';
import type { AdventureCheck } from '../systems/personality.ts';
import type {
  CharacterSummary,
  GameEvent,
  MvpCharacter,
  Roots,
  WorldNpc,
  TechniqueSlot,
} from '../types.ts';

const LOG_LIMIT = 60;

/** 雷达图五个轴，金木水火土，从顶上顺时针。 */
const RADAR_AXES = [
  ['metal', '金'],
  ['wood', '木'],
  ['water', '水'],
  ['fire', '火'],
  ['earth', '土'],
] as const satisfies readonly (readonly [keyof Roots, string])[];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 五行主属性 -> 灵根通道，用来标出主属那一轴。 */
const ELEMENT_ROOT: Record<MvpCharacter['element'], keyof Roots> = {
  金: 'metal',
  木: 'wood',
  水: 'water',
  火: 'fire',
  土: 'earth',
};

interface ViewState {
  app: GameApp;
  character: MvpCharacter | null;
  pendingEvent: GameEvent | null;
  /** 这次历练坐在一起的那一名同世。单人是 null。 */
  eventPartner: EventPartner | null;
  /** 历练已抽出、选项还没结算。这段时间别的按钮不能改内容。 */
  awaitingChoice: boolean;
  /** 同世修士的详情开着。这段时间主界面别的操作先停下。 */
  npcOpen: boolean;
  /** 闭关打坐结算弹窗开着。 */
  absorbOpen: boolean;
  /** 打坐结算弹窗开着。 */
  restOpen: boolean;
  /** 突破结算弹窗开着。 */
  breakOpen: boolean;
  /** 故事线卷轴开着。这一拍不结算。 */
  storyOpen: boolean;
  openNpcId: string | null;
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`页面缺少节点 #${id}`);
  return node as unknown as T;
}

/** 消耗品效果说明。名称之外的文案只取自 `CONSUMABLE_LIBRARY` 的 kind / amount。 */
function consumableEffectText(def: Pick<ConsumableDef, 'kind' | 'amount'>): string {
  if (def.kind === 'stamina') return `体力恢复 +${def.amount}`;
  if (def.kind === 'cultivation') return `修为增加 +${def.amount}`;
  return '下次突破必成';
}

/** 显示一位小数，避免浮点尾巴刷屏。 */
function fmt(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const QI_LABELS: Record<QiKey, string> = {
  metal: '金',
  wood: '木',
  water: '水',
  fire: '火',
  earth: '土',
  void: '空',
  chaos: '混沌',
};

const ORNAMENT_URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(
  import.meta.glob('./ornaments/*.png', { eager: true, import: 'default' }),
)) {
  const file = path.split('/').pop();
  if (file === undefined) continue;
  ORNAMENT_URLS[file.replace(/\.png$/, '')] = url as string;
}

const FRAME_URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(
  import.meta.glob('./frame/*.png', { eager: true, import: 'default' }),
)) {
  const file = path.split('/').pop();
  if (file === undefined) continue;
  FRAME_URLS[file.replace(/\.png$/, '')] = url as string;
}

function frameImg(className: string, name: string): HTMLImageElement {
  const img = document.createElement('img');
  img.className = className;
  img.src = FRAME_URLS[name] ?? '';
  img.alt = '';
  return img;
}

function mountOrnaments(): void {
  const root = document.documentElement;
  if (ORNAMENT_URLS.flourish !== undefined) {
    root.style.setProperty('--orn-flourish', `url("${ORNAMENT_URLS.flourish}")`);
  }
  if (ORNAMENT_URLS['bar-cap'] !== undefined) {
    root.style.setProperty('--orn-bar-cap', `url("${ORNAMENT_URLS['bar-cap']}")`);
  }
  if (ORNAMENT_URLS['slot-frame'] !== undefined) {
    root.style.setProperty('--orn-slot', `url("${ORNAMENT_URLS['slot-frame']}")`);
  }
  if (FRAME_URLS['jade-seal'] !== undefined) {
    root.style.setProperty('--jade-seal', `url("${FRAME_URLS['jade-seal']}")`);
  }
  const cloud = FRAME_URLS.cloud;
  if (cloud !== undefined) {
    for (const img of document.querySelectorAll<HTMLImageElement>('.sky img')) img.src = cloud;
  }
  for (const host of document.querySelectorAll('.ornament-host')) {
    if (host.querySelector(':scope > .ornament-layer') !== null) continue;
    const layer = document.createElement('div');
    layer.className = 'ornament-layer';
    layer.setAttribute('aria-hidden', 'true');
    for (const place of ['tl', 'tr', 'bl', 'br']) {
      layer.append(frameImg(`orn-corner is-${place}`, 'corner'));
    }
    for (const place of ['left', 'right']) {
      layer.append(frameImg(`orn-side is-${place}`, 'rail'));
    }
    for (const place of ['top', 'bottom']) {
      layer.append(frameImg(`orn-edge is-${place}`, 'rail-h'));
    }
    if (host.classList.contains('game-main')) {
      layer.append(frameImg('orn-mountains', 'mountains'));
    }
    if (host.classList.contains('is-modal-scroll') && FRAME_URLS.cloud !== undefined) {
      layer.append(frameImg('orn-cloud-top', 'cloud'));
    }
    host.append(layer);
  }
}

const ICON_URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(
  import.meta.glob('./icons/*.png', { eager: true, import: 'default' }),
)) {
  const file = path.split('/').pop();
  if (file === undefined) continue;
  ICON_URLS[file.replace(/\.png$/, '')] = url as string;
}

function itemSeal(id: string, tone: string, label: string): HTMLElement {
  const frame = make('span', `item-seal ${tone}`);
  frame.title = label;
  const src = ICON_URLS[id];
  if (src !== undefined) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = label;
    img.addEventListener('error', () => {
      img.remove();
    });
    frame.append(img);
  }
  return frame;
}

function renderQi(host: HTMLElement, qi: QiPool, roots: MvpCharacter['spiritRoots']): void {
  const slots = qiMeterSlots(roots, qi);
  const signature = slots.map((slot) => `${slot.key}:${slot.stored}:${slot.cap}`).join(',');
  if (host.dataset.qi === signature) return;
  const changed = host.dataset.qi !== undefined;
  host.dataset.qi = signature;
  clear(host);
  const head = make('div', 'qi-head');
  head.append(make('span', 'qi-title', '灵气'));
  host.append(head);
  const track = make('div', 'qi-track');
  track.title = slots
    .map((slot) => `${QI_LABELS[slot.key]} ${fmt(slot.stored)} / ${fmt(slot.cap)}`)
    .join(' · ');
  for (const slot of slots) {
    const cell = make('span', `qi-slot is-${slot.key}`);
    cell.style.flexGrow = String(slot.cap);
    cell.style.flexBasis = '0';
    cell.title = `${QI_LABELS[slot.key]} ${fmt(slot.stored)} / ${fmt(slot.cap)}`;
    const fill = make('span', `qi-fill is-${slot.key}`);
    fill.style.width = `${(slot.fill * 100).toFixed(1)}%`;
    cell.append(fill);
    track.append(cell);
  }
  host.append(track);
  const legend = make('div', 'qi-legend');
  for (const slot of slots) {
    const item = make('span', `qi-key is-${slot.key}`);
    item.append(
      make('i', 'qi-dot'),
      document.createTextNode(` ${QI_LABELS[slot.key]} ${fmt(slot.stored)}`),
    );
    legend.append(item);
  }
  if (changed) legend.classList.add('is-tick');
  host.append(legend);
}

function clear(node: HTMLElement): void {
  while (node.firstChild !== null) node.removeChild(node.firstChild);
}

/** 数值变动的那一下闪。用动画接口重放，不再读布局。 */
function flashTick(node: HTMLElement): void {
  if (reducedMotion()) return;
  node.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 420, easing: 'ease' });
}

/** 文字变了才闪一下。第一次写入不闪，避免进界面就跳。 */
function paintText(node: HTMLElement, text: string): void {
  if (node.textContent === text) return;
  const first = node.dataset.painted !== '1';
  node.dataset.painted = '1';
  node.textContent = text;
  if (first) return;
  flashTick(node);
}

const numberAnimFrames = new WeakMap<HTMLElement, number>();

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 同一角色内数值变动时平滑滚动，换人或首次绘制直接落字。 */
function paintRatio(
  node: HTMLElement,
  charId: string,
  value: number,
  max: number,
): void {
  const targetText = `${fmt(value)} / ${fmt(max)}`;
  const prevChar = node.dataset.numChar;
  const prevVal = Number(node.dataset.numVal);
  node.dataset.numChar = charId;
  node.dataset.numVal = String(value);

  const pending = numberAnimFrames.get(node);
  if (pending !== undefined) {
    window.cancelAnimationFrame(pending);
    numberAnimFrames.delete(node);
  }

  if (
    prevChar !== charId ||
    !Number.isFinite(prevVal) ||
    Math.abs(prevVal - value) < 0.05 ||
    reducedMotion()
  ) {
    paintText(node, targetText);
    return;
  }

  const duration = 300;
  const start = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const cur = prevVal + (value - prevVal) * eased;
    node.textContent = t >= 1 ? targetText : `${fmt(cur)} / ${fmt(max)}`;
    if (t < 1) {
      numberAnimFrames.set(node, window.requestAnimationFrame(step));
    } else {
      numberAnimFrames.delete(node);
    }
  };
  flashTick(node);
  numberAnimFrames.set(node, window.requestAnimationFrame(step));
}

/** 在对应状态位浮出轻量数值提示。 */
function floatDelta(
  host: HTMLElement | null,
  text: string,
  tone: 'gold' | 'jade' | 'blood',
): void {
  if (host === null || reducedMotion()) return;
  const tag = make('span', `float-delta is-${tone}`, text);
  tag.setAttribute('aria-hidden', 'true');
  host.append(tag);
  const cleanup = (): void => {
    tag.remove();
  };
  tag.addEventListener('animationend', cleanup, { once: true });
  window.setTimeout(cleanup, 1200);
}

/** 受阻或失手时的轻微震动提示。 */
function tremor(host: HTMLElement | null): void {
  if (host === null || reducedMotion()) return;
  host.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-3px)', offset: 0.22 },
      { transform: 'translateX(3px)', offset: 0.45 },
      { transform: 'translateX(-2px)', offset: 0.68 },
      { transform: 'translateX(1.5px)', offset: 0.85 },
      { transform: 'translateX(0)' },
    ],
    { duration: 340, easing: 'ease' },
  );
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * 括弧分两类。性格注释留在括弧里、用浅色；其余解释拿掉括弧，
 * 句末的单独成行并放大，句中的就地换色放大。
 */
function fillAnnotated(host: HTMLElement, text: string): void {
  clear(host);
  const pattern = /（([^）]*)）/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) host.append(document.createTextNode(text.slice(last, index)));
    const inner = match[1] ?? '';
    const end = index + match[0].length;
    const personality = inner.startsWith('性格：') || inner.startsWith('性格:');
    const trailing = text.slice(end).trim().length === 0;
    const span = make(
      'span',
      personality ? 'paren-note' : trailing ? 'paren-callout is-block' : 'paren-callout',
      personality ? `（${inner}）` : inner,
    );
    host.append(span);
    last = end;
  }
  if (last < text.length) host.append(document.createTextNode(text.slice(last)));
  if (last === 0) host.textContent = text;
}

export async function bootstrap(): Promise<void> {
  mountOrnaments();
  const { app } = await createBrowserApp();
  const state: ViewState = {
    app,
    character: null,
    pendingEvent: null,
    eventPartner: null,
    awaitingChoice: false,
    npcOpen: false,
    absorbOpen: false,
    restOpen: false,
    breakOpen: false,
    storyOpen: false,
    openNpcId: null,
  };

  const screenList = el<HTMLElement>('screen-list');
  const screenCreate = el<HTMLElement>('screen-create');
  const screenGame = el<HTMLElement>('screen-game');
  const qiField = attachQiField(el<HTMLCanvasElement>('qi-field'), el<HTMLElement>('screen-game').querySelector('.game-main') as HTMLElement);
  const charList = el<HTMLElement>('char-list');
  const listEmpty = el<HTMLElement>('list-empty');
  const listError = el<HTMLElement>('list-error');
  const nameInput = el<HTMLInputElement>('name-input');
  const btnRandomName = el<HTMLButtonElement>('btn-random-name');
  const btnCreate = el<HTMLButtonElement>('btn-create');
  const btnOpenCreate = el<HTMLButtonElement>('btn-open-create');
  const btnCreateBack = el<HTMLButtonElement>('btn-create-back');
  const createError = el<HTMLElement>('create-error');
  const wuxingRoll = el<HTMLElement>('wuxing-roll');
  const btnRerollWuxing = el<HTMLButtonElement>('btn-reroll-wuxing');
  const avatarDesc = el<HTMLTextAreaElement>('avatar-desc');
  const btnAvatarRandom = el<HTMLButtonElement>('btn-avatar-random');
  const btnAvatarDesc = el<HTMLButtonElement>('btn-avatar-desc');
  const btnAvatarAccept = el<HTMLButtonElement>('btn-avatar-accept');
  const avatarStatus = el<HTMLElement>('avatar-status');
  const avatarPreview = el<HTMLImageElement>('avatar-preview');
  const ageSelect = el<HTMLSelectElement>('age-select');
  const charAvatar = el<HTMLImageElement>('char-avatar');
  const charSeal = el<HTMLElement>('char-seal');
  const realmBanner = el<HTMLElement>('realm-banner');
  const commandDeck = el<HTMLElement>('screen-game').querySelector<HTMLElement>('.command-deck');
  const vitalCultivation = el<HTMLElement>('screen-game').querySelector<HTMLElement>('.vital.is-cultivation');
  const vitalStamina = el<HTMLElement>('screen-game').querySelector<HTMLElement>('.vital.is-stamina');
  const qiHost = el<HTMLElement>('char-qi');
  const npcSnapshots = new Map<string, string>();
  const unreadNpcIds = new Set<string>();
  let bannerTimer = 0;

  function showRealmBanner(title: string, subtitle?: string): void {
    clear(realmBanner);
    realmBanner.append(make('span', 'realm-banner-title', title));
    if (subtitle !== undefined && subtitle.length > 0) {
      realmBanner.append(make('span', 'realm-banner-sub', subtitle));
    }
    realmBanner.classList.remove('hidden', 'is-showing');
    window.requestAnimationFrame(() => {
      realmBanner.classList.add('is-showing');
    });
    if (bannerTimer !== 0) window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => {
      realmBanner.classList.remove('is-showing');
      realmBanner.classList.add('hidden');
      bannerTimer = 0;
    }, 2000);
  }
  let rolledRoots: Roots = rollWuxing();
  let avatarSetName = '';
  let avatarAccepted = false;
  /**
   * 建号时暂时不跑八表情。生成函数仍留在下面，改回 true 即可恢复。
   * 定妆预览已经在的话，连定妆也不再生成，直接用这张建号。
   */
  const GENERATE_EXPRESSIONS_ON_CREATE = false;
  const npcBar = el<HTMLElement>('npc-bar');
  const npcModal = el<HTMLElement>('npc-modal');
  const npcName = el<HTMLElement>('npc-name');
  const npcStatus = el<HTMLElement>('npc-status');
  const npcRecent = el<HTMLElement>('npc-recent');
  const npcRoots = el<HTMLElement>('npc-roots');
  const npcPersonality = el<HTMLElement>('npc-personality');
  const npcRelation = el<HTMLElement>('npc-relation');
  const npcHistory = el<HTMLElement>('npc-history');
  const btnNpcClose = el<HTMLButtonElement>('btn-npc-close');
  const eventModal = el<HTMLElement>('event-modal');
  const eventPanel = el<HTMLElement>('event-panel');
  const eventTitle = el<HTMLElement>('event-title');
  const eventAxes = el<HTMLElement>('event-axes');
  const eventStageEl = el<HTMLElement>('event-stage');
  const eventReader = el<HTMLElement>('event-reader-scroll');
  const eventPage = el<HTMLElement>('event-page');
  const eventPageHint = el<HTMLElement>('event-page-hint');
  const eventPageIndex = el<HTMLElement>('event-page-index');
  const btnEventPrev = el<HTMLButtonElement>('btn-event-prev');
  const btnEventNext = el<HTMLButtonElement>('btn-event-next');
  const btnEventSkip = el<HTMLButtonElement>('btn-event-skip');
  const eventOptions = el<HTMLElement>('event-options');
  const eventResult = el<HTMLElement>('event-result');
  const eventResultChoice = el<HTMLElement>('event-result-choice');
  const eventResultCheck = el<HTMLElement>('event-result-check');
  const eventResultDeltas = el<HTMLElement>('event-result-deltas');
  const btnEventContinue = el<HTMLButtonElement>('btn-event-continue');
  const absorbModal = el<HTMLElement>('absorb-modal');
  const absorbTechBadge = el<HTMLElement>('absorb-tech-badge');
  const absorbTimeBadge = el<HTMLElement>('absorb-time-badge');
  const absorbStageEl = el<HTMLElement>('absorb-stage');
  const btnAbsorbReplay = el<HTMLButtonElement>('btn-absorb-replay');
  const absorbStats = el<HTMLElement>('absorb-stats');
  const absorbBreakdown = el<HTMLElement>('absorb-breakdown');
  const absorbCallout = el<HTMLElement>('absorb-callout');
  const absorbNpcs = el<HTMLElement>('absorb-npcs');
  const btnAbsorbClose = el<HTMLButtonElement>('btn-absorb-close');
  const restModal = el<HTMLElement>('rest-modal');
  const restBadge = el<HTMLElement>('rest-badge');
  const restTimeBadge = el<HTMLElement>('rest-time-badge');
  const restStageEl = el<HTMLElement>('rest-stage');
  const btnRestReplay = el<HTMLButtonElement>('btn-rest-replay');
  const restStats = el<HTMLElement>('rest-stats');
  const restBreakdown = el<HTMLElement>('rest-breakdown');
  const restCallout = el<HTMLElement>('rest-callout');
  const restNpcs = el<HTMLElement>('rest-npcs');
  const btnRestClose = el<HTMLButtonElement>('btn-rest-close');
  const breakModal = el<HTMLElement>('break-modal');
  const breakBadge = el<HTMLElement>('break-badge');
  const breakTimeBadge = el<HTMLElement>('break-time-badge');
  const breakStageEl = el<HTMLElement>('break-stage');
  const btnBreakReplay = el<HTMLButtonElement>('btn-break-replay');
  const breakStats = el<HTMLElement>('break-stats');
  const breakBreakdown = el<HTMLElement>('break-breakdown');
  const breakCallout = el<HTMLElement>('break-callout');
  const breakNpcs = el<HTMLElement>('break-npcs');
  const btnBreakClose = el<HTMLButtonElement>('btn-break-close');
  const storyModal = el<HTMLElement>('story-modal');
  const storyBadge = el<HTMLElement>('story-badge');
  const storyTimeBadge = el<HTMLElement>('story-time-badge');
  const storyStageEl = el<HTMLElement>('story-stage');
  const btnStoryReplay = el<HTMLButtonElement>('btn-story-replay');
  const storyStats = el<HTMLElement>('story-stats');
  const storyTreasures = el<HTMLElement>('story-treasures');
  const storyPlots = el<HTMLElement>('story-plots');
  const storyCallout = el<HTMLElement>('story-callout');
  const btnStoryClose = el<HTMLButtonElement>('btn-story-close');
  const eventStage = createSceneStage(eventStageEl);
  const eventPortraitSlots = {
    player: eventStageEl.querySelector<HTMLElement>('.scene-portrait.is-player'),
    other: eventStageEl.querySelector<HTMLElement>('.scene-portrait.is-other'),
  };
  const absorbStage = createSceneStage(absorbStageEl);
  const restStage = createSceneStage(restStageEl);
  const breakStage = createSceneStage(breakStageEl);
  const storyStage = createSceneStage(storyStageEl);
  const logBox = el<HTMLElement>('log');
  const btnAbsorb = el<HTMLButtonElement>('btn-absorb');
  const btnBreakthrough = el<HTMLButtonElement>('btn-breakthrough');
  const btnEvent = el<HTMLButtonElement>('btn-event');
  const btnStoryline = el<HTMLButtonElement>('btn-storyline');
  const btnRest = el<HTMLButtonElement>('btn-rest');
  const breakthroughHint = el<HTMLElement>('breakthrough-hint');
  const charRoots = el<HTMLElement>('char-roots');
  const charPersonalityYang = el<HTMLElement>('char-personality-yang');
  const charPersonalityYin = el<HTMLElement>('char-personality-yin');
  const techniqueSlots = el<HTMLElement>('technique-slots');
  const techniqueHint = el<HTMLElement>('char-technique-hint');
  const inventoryBox = el<HTMLElement>('inventory');
  const charProgress = el<HTMLElement>('char-progress');
  const charProgressBar = el<HTMLElement>('char-progress-bar');
  const charStaminaBar = el<HTMLElement>('char-stamina-bar');

  /** 往日志里追加一条，最多保留 LOG_LIMIT 条。 */
  function log(message: string, kind?: string): void {
    const row = make('div', kind === undefined ? 'log-row' : `log-row ${kind}`);
    fillAnnotated(row, message);
    logBox.prepend(row);
    while (logBox.childElementCount > LOG_LIMIT) {
      const last = logBox.lastElementChild;
      if (last === null) break;
      logBox.removeChild(last);
    }
  }

  function showScreen(name: 'list' | 'create' | 'game'): void {
    screenList.classList.toggle('hidden', name !== 'list');
    screenCreate.classList.toggle('hidden', name !== 'create');
    screenGame.classList.toggle('hidden', name !== 'game');
    qiField.setRunning(name === 'game');
  }

  const WUXING_LABELS: readonly (readonly [keyof Roots, string])[] = [
    ['metal', '金'],
    ['wood', '木'],
    ['water', '水'],
    ['fire', '火'],
    ['earth', '土'],
  ];

  function renderWuxingRoll(): void {
    clear(wuxingRoll);
    for (const [key, label] of WUXING_LABELS) {
      const chip = make('span', 'root-chip');
      chip.append(make('span', 'root-key', label), make('span', 'root-value', `${fmt(rolledRoots[key])}%`));
      wuxingRoll.append(chip);
    }
  }

  function setAvatarBusy(busy: boolean): void {
    btnAvatarRandom.disabled = busy;
    btnAvatarDesc.disabled = busy;
    btnAvatarAccept.disabled = busy || avatarSetName === '';
    btnCreate.disabled = busy;
  }

  function readIdentity(): { gender: 'male' | 'female'; age: number } {
    const picked = document.querySelector<HTMLInputElement>('input[name="gender"]:checked');
    return {
      gender: resolveGender(picked?.value),
      age: resolveAge(Number(ageSelect.value)),
    };
  }

  function resetIdentity(): void {
    const male = document.querySelector<HTMLInputElement>('input[name="gender"][value="male"]');
    if (male !== null) male.checked = true;
    ageSelect.value = String(DEFAULT_AGE);
  }

  /** 性别或年龄变了，已出的定妆不再对应当前选择。 */
  function dropStaleAvatar(): void {
    if (avatarSetName === '' && !avatarAccepted) return;
    avatarSetName = '';
    avatarAccepted = false;
    avatarPreview.classList.add('hidden');
    avatarStatus.textContent = '性别或年龄变了，定妆需要按新的选择重出。';
  }

  /** 描述词跟着当前性别走。男号不用女相的脸和发式。 */
  function syncAvatarLine(): void {
    avatarDesc.value = avatarLineFor(readIdentity().gender);
  }

  async function paintMaster(description: string): Promise<void> {
    const text = description.trim();
    if (!text) {
      createError.textContent = '头像描述不能为空';
      return;
    }
    createError.textContent = '';
    avatarStatus.textContent = '正在生成定妆…';
    setAvatarBusy(true);
    try {
      const identity = readIdentity();
      const master = await requestMaster(text, identity);
      avatarDesc.value = master.description;
      avatarSetName = master.setName;
      avatarAccepted = false;
      avatarPreview.src = master.masterUrl;
      avatarPreview.classList.remove('hidden');
      avatarStatus.textContent = '定妆已出。可以直接新建角色。';
    } catch (error) {
      avatarStatus.textContent = '';
      createError.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      setAvatarBusy(false);
    }
  }

  function axisPoint(index: number, cx: number, cy: number, radius: number): { x: number; y: number } {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / RADAR_AXES.length;
    return {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    };
  }

  function radarPolygon(values: readonly number[], max: number, cx: number, cy: number, radius: number): string {
    return values
      .map((value, index) => {
        const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, value) / max);
        const point = axisPoint(index, cx, cy, radius * ratio);
        return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
      })
      .join(' ');
  }

  function svgNode<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string>,
  ): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  let radarUid = 0;

  /** 五边形雷达。series 每一条是一圈填充。 */
  function mountRadar(
    host: HTMLElement,
    series: readonly { className: string; values: readonly number[] }[],
    labels: readonly string[],
    max: number,
    options?: { elementDots?: boolean; mainIndex?: number; tone?: 'root' | 'yang' | 'yin' },
  ): void {
    clear(host);
    radarUid += 1;
    const gradId = `radar-grad-${options?.tone ?? 'root'}-${radarUid}`;
    const cx = 190;
    const cy = 150;
    const radius = 72;
    const chart = svgNode('svg', {
      class: 'radar-chart',
      viewBox: '0 0 380 300',
      role: 'img',
    });
    chart.setAttribute('aria-label', labels.map((text) => text.replaceAll('\n', ' ')).join('，'));

    const defs = svgNode('defs', {});
    const grad = svgNode('radialGradient', {
      id: gradId,
      cx: '50%',
      cy: '50%',
      r: '55%',
    });
    const toneColors =
      options?.tone === 'yang'
        ? ['rgba(206, 152, 54, 0.44)', 'rgba(182, 130, 42, 0.14)']
        : options?.tone === 'yin'
          ? ['rgba(58, 128, 178, 0.42)', 'rgba(44, 108, 156, 0.12)']
          : ['rgba(52, 144, 104, 0.42)', 'rgba(42, 125, 92, 0.12)'];
    grad.append(
      svgNode('stop', { offset: '0%', 'stop-color': toneColors[0] }),
      svgNode('stop', { offset: '100%', 'stop-color': toneColors[1] }),
    );
    defs.append(grad);
    chart.append(defs);

    for (const step of [0.25, 0.5, 0.75, 1]) {
      const ring = RADAR_AXES.map((_, index) => {
        const point = axisPoint(index, cx, cy, radius * step);
        return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
      }).join(' ');
      chart.append(
        svgNode('polygon', {
          class: step === 1 ? 'radar-web is-outer' : 'radar-web',
          points: ring,
        }),
      );
    }
    for (const [index] of RADAR_AXES.entries()) {
      const end = axisPoint(index, cx, cy, radius);
      const isMain = options?.mainIndex === index;
      chart.append(
        svgNode('line', {
          class: isMain ? 'radar-axis is-main' : 'radar-axis',
          x1: String(cx),
          y1: String(cy),
          x2: end.x.toFixed(1),
          y2: end.y.toFixed(1),
        }),
      );
    }
    for (const item of series) {
      const poly = svgNode('polygon', {
        class: item.className,
        points: radarPolygon(item.values, max, cx, cy, radius),
      });
      poly.style.fill = `url(#${gradId})`;
      chart.append(poly);

      item.values.forEach((value, index) => {
        if (value <= 0 || max <= 0) return;
        const ratio = Math.min(1, Math.max(0, value) / max);
        const pt = axisPoint(index, cx, cy, radius * ratio);
        const isMain = options?.mainIndex === index;
        chart.append(
          svgNode('circle', {
            class: isMain
              ? `radar-vertex is-${options?.tone ?? 'root'} is-main`
              : `radar-vertex is-${options?.tone ?? 'root'}`,
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: isMain ? '4.4' : '3.2',
          }),
        );
      });
    }
    const iconSize = 28;
    RADAR_AXES.forEach(([key], index) => {
      const point = axisPoint(index, cx, cy, 98);
      if (options?.mainIndex === index) {
        chart.append(
          svgNode('circle', {
            class: 'radar-main-halo',
            cx: point.x.toFixed(1),
            cy: point.y.toFixed(1),
            r: '18',
          }),
        );
      }
      const icon = svgNode('image', {
        class: 'radar-icon',
        href: `/assets/ui/wuxing/${key}.png`,
        x: (point.x - iconSize / 2).toFixed(1),
        y: (point.y - iconSize / 2).toFixed(1),
        width: String(iconSize),
        height: String(iconSize),
      });
      chart.append(icon);
    });
    if (options?.elementDots === true) {
      RADAR_AXES.forEach(([key], index) => {
        const point = axisPoint(index, cx, cy, 118);
        chart.append(
          svgNode('circle', {
            class: `radar-dot is-${key}`,
            cx: point.x.toFixed(1),
            cy: point.y.toFixed(1),
            r: '4.5',
          }),
        );
      });
    }
    labels.forEach((text, index) => {
      const point = axisPoint(index, cx, cy, 128);
      const lines = text.split('\n');
      const isMain = options?.mainIndex === index;
      const label = svgNode('text', {
        class: isMain ? 'radar-label is-main' : 'radar-label',
        x: point.x.toFixed(1),
        y: point.y.toFixed(1),
        'text-anchor': point.x < cx - 8 ? 'end' : point.x > cx + 8 ? 'start' : 'middle',
        'dominant-baseline': 'middle',
      });
      const lineHeight = 13;
      lines.forEach((line, lineIndex) => {
        const span = svgNode('tspan', {
          x: point.x.toFixed(1),
          dy: lineIndex === 0 ? String(-((lines.length - 1) * lineHeight) / 2) : String(lineHeight),
        });
        span.textContent = line;
        label.append(span);
      });
      chart.append(label);
    });
    host.append(chart);
  }

  /** 灵根五行：百分比铺成一圈。 */
  function renderRoots(character: MvpCharacter): void {
    const main = ELEMENT_ROOT[character.element];
    const mainIndex = RADAR_AXES.findIndex(([key]) => key === main);
    const values = RADAR_AXES.map(([key]) => {
      const raw = character.spiritRoots?.[key];
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
    });
    const signature = `${character.element}:${values.join(',')}`;
    if (charRoots.dataset.sig === signature) return;
    charRoots.dataset.sig = signature;
    const labels = RADAR_AXES.map(([key, label], index) => {
      const mark = key === main ? '主' : '';
      return `${label}${mark} ${fmt(values[index])}%`;
    });
    charRoots.setAttribute('aria-label', `灵根 ${labels.join('，')}`);
    mountRadar(charRoots, [{ className: 'radar-fill is-root', values }], labels, 100, {
      elementDots: true,
      mainIndex: mainIndex >= 0 ? mainIndex : undefined,
      tone: 'root',
    });
  }

  /** 性格五行：阳、阴各画一只五边形，形状按各自数值分开。 */
  function renderPersonality(character: MvpCharacter): void {
    const yang: number[] = [];
    const yin: number[] = [];
    const yangLabels: string[] = [];
    const yinLabels: string[] = [];
    const signature = RADAR_AXES.map(([key]) => {
      const pole = character.personality?.[key];
      const yangValue = pole !== undefined && Number.isFinite(pole.yang) ? pole.yang : 0;
      const yinValue = pole !== undefined && Number.isFinite(pole.yin) ? pole.yin : 0;
      return `${yangValue}/${yinValue}`;
    }).join(',');
    if (charPersonalityYang.dataset.sig === signature && charPersonalityYin.dataset.sig === signature) {
      return;
    }
    charPersonalityYang.dataset.sig = signature;
    charPersonalityYin.dataset.sig = signature;
    for (const [key, label] of RADAR_AXES) {
      const pole = character.personality?.[key];
      const yangValue = pole !== undefined && Number.isFinite(pole.yang) ? pole.yang : 0;
      const yinValue = pole !== undefined && Number.isFinite(pole.yin) ? pole.yin : 0;
      yang.push(yangValue);
      yin.push(yinValue);
      const words = PERSONALITY_WORDS[key];
      yangLabels.push(`${label} ${words.yang}${fmt(yangValue)}`);
      yinLabels.push(`${label} ${words.yin}${fmt(yinValue)}`);
    }
    charPersonalityYang.setAttribute('aria-label', `性格阳 ${yangLabels.join('，')}`);
    charPersonalityYin.setAttribute('aria-label', `性格阴 ${yinLabels.join('，')}`);
    mountRadar(
      charPersonalityYang,
      [{ className: 'radar-fill is-yang', values: yang }],
      yangLabels,
      100,
      { tone: 'yang' },
    );
    mountRadar(
      charPersonalityYin,
      [{ className: 'radar-fill is-yin', values: yin }],
      yinLabels,
      100,
      { tone: 'yin' },
    );
  }

  /** 背包里已拥有的功法定义（按背包顺序，过滤消耗品与库外脏数据）。 */
  function ownedDefs(character: MvpCharacter): TechniqueDef[] {
    return character.inventory.flatMap((item) => {
      if (item.kind !== 'technique') return [];
      const def = findTechnique(item.techniqueId);
      return def === null ? [] : [def];
    });
  }

  /** 槽位里那本功法的定义；空槽 / 库外 id 返回 null。 */
  function slotDef(
    character: MvpCharacter,
    slot: TechniqueSlot,
  ): TechniqueDef | null {
    const id = character.techniques[slot];
    return id === null || id === undefined ? null : findTechnique(id);
  }

  /** 已有功法的五种比例。 */
  function renderAbsorbTable(host: HTMLElement, defs: readonly TechniqueDef[]): void {
    if (defs.length === 0) return;
    const keys = ['metal', 'wood', 'water', 'fire', 'earth'] as const;
    const table = make('div', 'absorb-table');
    table.setAttribute('aria-label', '功法五种比例');
    const head = make('div', 'absorb-row is-head');
    head.append(make('span', 'absorb-name', '功法'));
    for (const key of keys) head.append(make('span', 'absorb-cell', QI_LABELS[key]));
    table.append(head);
    for (const def of defs) {
      const row = make('div', 'absorb-row');
      row.append(make('span', 'absorb-name', def.name));
      for (const key of keys) {
        const pct = Math.round(def.ratios[key] * 100);
        const tone = pct === 0 ? 'is-zero' : pct >= 100 ? 'is-full' : 'is-mid';
        row.append(make('span', `absorb-cell ${tone}`, `${pct}%`));
      }
      table.append(row);
    }
    host.append(table);
  }

  /**
   * 功法只有一槽：按钮显示当前功法，下拉只列背包里已拥有的功法。
   */
  function renderTechniqueSlots(character: MvpCharacter): void {
    const owned = ownedDefs(character);
    const slot: TechniqueSlot = 0;
    const current = slotDef(character, slot);
    const signature = `${current?.id ?? ''}|${character.activeSlot}|${owned.map((def) => def.id).join(',')}`;
    if (techniqueSlots.dataset.sig === signature) return;
    techniqueSlots.dataset.sig = signature;
    clear(techniqueSlots);

    const row = make('div', 'technique-slot is-active');
    const button = make('button', 'slot-button is-active');
    const face = make('span', 'slot-face');
    if (current !== null) face.append(itemSeal(current.id, `is-${current.element}`, current.name));
    face.append(document.createTextNode(current === null ? '空' : current.name));
    button.append(face);
    button.type = 'button';
    button.id = 'slot-0';
    button.title =
      current === null
        ? '空槽：先去历练获得功法，再从背包装备'
        : `当前功法：${current.name}`;
    button.addEventListener('click', () => {
      void chooseSlot(slot);
    });

    const select = make('select', 'slot-select');
    select.id = 'slot-select-0';
    select.title = '从背包选择要装备的功法';
    if (current === null) {
      const placeholder = make('option', undefined, '空');
      placeholder.value = '';
      placeholder.selected = true;
      placeholder.disabled = true;
      select.append(placeholder);
    }
    for (const def of owned) {
      const option = make(
        'option',
        undefined,
        `${def.name}`,
      );
      option.value = def.id;
      if (current !== null && def.id === current.id) option.selected = true;
      select.append(option);
    }
    select.addEventListener('change', () => {
      if (select.value === '') return;
      void chooseTechnique(slot, select.value);
    });

    row.append(button, select);
    techniqueSlots.append(row);
    renderAbsorbTable(techniqueSlots, current === null ? [] : [current]);

    // 无功法提示：背包空 → 先去历练；只是当前槽空 → 去背包装备。
    if (slotDef(character, character.activeSlot) === null) {
      techniqueHint.textContent =
        owned.length === 0
          ? '尚未习得功法，先去历练'
          : '当前生效槽位为空，从背包装备一本功法';
      techniqueHint.classList.remove('hidden');
    } else {
      techniqueHint.classList.add('hidden');
    }
  }

  /** 背包里是否还有至少一枚破境丹（itemId 为 pojing-dan 且 count > 0）。 */
  function holdsPoJing(character: MvpCharacter): boolean {
    return character.inventory.some(
      (item) =>
        item.kind === 'consumable' &&
        item.itemId === POJING_ITEM_ID &&
        item.count > 0,
    );
  }

  /**
   * 突破提示常驻，不隐藏。
   * 有破境丹：本次必定成功，并会消耗 1 枚；没有则显示基础成功率（弱化配色）。
   */
  function renderBreakthroughHint(character: MvpCharacter): void {
    const signature = holdsPoJing(character) ? 'pill' : 'base';
    if (breakthroughHint.dataset.sig === signature) return;
    breakthroughHint.dataset.sig = signature;
    if (holdsPoJing(character)) {
      fillAnnotated(breakthroughHint, '持有破境丹：本次突破必定成功（将消耗 1 枚）');
      breakthroughHint.classList.remove('is-weak');
    } else {
      breakthroughHint.textContent = '无破境丹：本次突破成功率 80%';
      breakthroughHint.classList.add('is-weak');
    }
    breakthroughHint.classList.remove('hidden');
  }

  /**
   * 背包面板：按 `item.kind` 分行。
   * 功法：名称 + 效率 + 装备到唯一槽。
   * 消耗品：名称 ×count + 效果说明，并给一个「使用」。
   * 破境丹不能手动使用：效果说明为「突破消耗」，不给「使用」按钮。
   * 功法只能从历练事件获得，这里不提供「凭空获得」的入口。
   */
  function renderInventory(character: MvpCharacter): void {
    const signature = [
      character.techniques[0] ?? '',
      ...character.inventory.map((item) =>
        item.kind === 'technique'
          ? `t:${item.uid}:${item.techniqueId}`
          : `c:${item.uid}:${item.itemId}:${item.count}`,
      ),
    ].join('|');
    if (inventoryBox.dataset.sig === signature) return;
    inventoryBox.dataset.sig = signature;
    clear(inventoryBox);
    let shown = 0;
    for (const item of character.inventory) {
      if (item.kind === 'technique') {
        const def = findTechnique(item.techniqueId);
        if (def === null) continue;
        shown += 1;

        const equipped = character.techniques[0] === def.id;
        const row = make('div', equipped ? 'inventory-row is-equipped' : 'inventory-row');
        row.append(itemSeal(def.id, `is-${def.element}`, def.name));
        const info = make('div', 'inventory-info');
        info.append(
          make('span', 'inventory-name', def.name),
          make(
            'span',
            'inventory-meta',
            '五种比例',
          ),
        );

        const actions = make('div', 'inventory-actions');
        const button = make(
          'button',
          equipped ? 'inventory-equip is-equipped' : 'inventory-equip',
          equipped ? '已装备' : '装备',
        );
        button.type = 'button';
        button.id = `equip-${def.id}`;
        button.disabled = equipped;
        button.title = equipped
          ? `「${def.name}」已装备`
          : `把「${def.name}」装备到功法槽`;
        button.addEventListener('click', () => {
          void equipItem(0, item.uid);
        });
        actions.append(button);

        row.append(info, actions);
        inventoryBox.append(row);
      } else if (item.kind === 'consumable') {
        const def = findConsumable(item.itemId);
        if (def === null) continue;
        shown += 1;

        const isPoJing = item.itemId === POJING_ITEM_ID;
        const effect = isPoJing ? '突破消耗' : consumableEffectText(def);
        const tone =
          def.kind === 'breakthrough' ? 'is-seal' : def.id === 'zhixue-cao' ? 'is-herb' : 'is-pill';
        const row = make('div', 'inventory-row');
        row.append(itemSeal(def.id, tone, def.name));
        const info = make('div', 'inventory-info');
        info.append(
          make('span', 'inventory-name', `${def.name} ×${item.count}`),
          make('span', 'inventory-meta', effect),
        );
        row.append(info);

        if (!isPoJing) {
          const actions = make('div', 'inventory-actions');
          const button = make('button', 'inventory-equip', '使用');
          button.type = 'button';
          button.id = `use-${item.uid}`;
          button.title = `使用「${def.name}」：${effect}`;
          button.addEventListener('click', () => {
            void useInventoryItem(item.uid);
          });
          actions.append(button);
          row.append(actions);
        }

        inventoryBox.append(row);
      }
    }

    if (shown === 0) {
      inventoryBox.append(
        make('p', 'inventory-empty', '背包空空。功法只能从历练事件中获得。'),
      );
    }
  }

  /**
   * 修为进度：条宽 = cultivation / nextThreshold。
   * 突破成功时 cultivation 已被扣掉旧阈值，所以这里天然显示「余下修为 / 新阈值」。
   */
  function renderProgress(character: MvpCharacter): void {
    const threshold = character.nextThreshold;
    const ratio =
      threshold > 0 && Number.isFinite(character.cultivation)
        ? character.cultivation / threshold
        : 0;
    const percent = Math.min(100, Math.max(0, ratio * 100));
    charProgressBar.style.width = `${percent.toFixed(1)}%`;
    paintRatio(charProgress, character.id, character.cultivation, threshold);

    const track = charProgressBar.parentElement;
    if (track !== null) {
      track.setAttribute('aria-valuenow', fmt(character.cultivation));
      track.setAttribute('aria-valuemax', fmt(threshold));
    }
  }

  let avatarToken = 0;

  /** 主页面头像：有套装就先试定妆，图不在再退回正常表情；都没有则露篆意首字印。 */
  function showCharacterAvatar(setName: string | undefined, name: string): void {
    const sealChar = name.trim().slice(0, 1) || '道';
    if (charSeal.textContent !== sealChar) charSeal.textContent = sealChar;
    const key = `${setName ?? ''}|${name}`;
    const hasSet = typeof setName === 'string' && setName.length > 0;
    const master = hasSet
      ? `/avatars/${encodeURIComponent(setName)}/${encodeURIComponent('定妆-1.jpg')}`
      : '';
    const normal = hasSet ? `/avatars/${encodeURIComponent(setName)}/1-正常.jpg` : '';
    const current = charAvatar.getAttribute('src') ?? '';
    const showingPicture =
      hasSet && !charAvatar.classList.contains('hidden') && (current === master || current === normal);
    const showingSeal = !hasSet && charAvatar.classList.contains('hidden');
    if (charAvatar.dataset.avatarKey === key && (showingPicture || showingSeal)) return;
    charAvatar.dataset.avatarKey = key;
    avatarToken += 1;
    const token = avatarToken;
    const showSeal = (): void => {
      charAvatar.removeAttribute('src');
      charAvatar.alt = '';
      charAvatar.classList.add('hidden');
      charSeal.classList.remove('hidden');
    };
    if (!hasSet) {
      showSeal();
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      if (token !== avatarToken) return;
      charAvatar.alt = `${name}的定妆`;
      charAvatar.src = master;
      charAvatar.classList.remove('hidden');
      charSeal.classList.add('hidden');
    };
    probe.onerror = () => {
      if (token !== avatarToken) return;
      const fallback = new Image();
      fallback.onload = () => {
        if (token !== avatarToken) return;
        charAvatar.alt = `${name}的头像`;
        charAvatar.src = normal;
        charAvatar.classList.remove('hidden');
        charSeal.classList.add('hidden');
      };
      fallback.onerror = () => {
        if (token !== avatarToken) return;
        showSeal();
      };
      fallback.src = normal;
    };
    probe.src = master;
  }

  function renderGame(character: MvpCharacter): void {
    state.character = character;
    el<HTMLElement>('char-name').textContent = character.name;
    el<HTMLElement>('char-gender').textContent = genderLabel(character.gender);
    el<HTMLElement>('char-age').textContent = String(character.age);
    showCharacterAvatar(character.avatarSet, character.name);
    const realmEl = el<HTMLElement>('char-realm');
    realmEl.dataset.realm = character.realm;
    paintText(realmEl, stageLabel(character.realm, character.stage));
    renderQi(qiHost, normalizeQi(character.qi), character.spiritRoots);
    qiField.setQi(normalizeQi(character.qi));
    paintText(el<HTMLElement>('char-day'), String(weekOfDay(character.time.day)));
    paintRatio(
      el<HTMLElement>('char-stamina'),
      character.id,
      character.stamina,
      character.staminaMax,
    );
    const staminaRatio =
      character.staminaMax > 0 ? character.stamina / character.staminaMax : 0;
    charStaminaBar.style.width = `${Math.min(100, Math.max(0, staminaRatio * 100)).toFixed(1)}%`;
    renderRoots(character);
    renderPersonality(character);
    renderNpcs(character);
    renderTechniqueSlots(character);
    renderInventory(character);
    renderBreakthroughHint(character);
    renderProgress(character);

    const top = nextStageOf(character.realm, character.stage) === null;
    const ready = canBreakthrough(character);
    btnBreakthrough.disabled = !ready;
    btnBreakthrough.textContent = top ? '已至顶阶' : '突破';
    btnBreakthrough.title = top
        ? `${stageLabel(character.realm, character.stage)}是当前顶阶`
      : ready
        ? '修为已足，可尝试突破'
        : `还差 ${fmt(character.nextThreshold - character.cultivation)} 修为`;
    syncAdventureLock();
  }

  function paintNpc(npc: WorldNpc): void {
    npcName.textContent = npc.name;
    const stamina = typeof npc.stamina === 'number' ? ` · 体力 ${fmt(npc.stamina)}` : '';
    npcStatus.textContent = `${stageLabel(npc.realm, npc.stage)} · 修为 ${fmt(npc.cultivation)}${stamina}`;
    const latest = npc.history[npc.history.length - 1];
    npcRecent.textContent = latest === undefined ? '尚无近况' : `近况：第 ${weekOfDay(latest.day)} 周 · ${latest.text}`;
    npcRoots.textContent = `灵根：${RADAR_AXES.map(([key, label]) => `${label} ${fmt(npc.spiritRoots[key])}`).join('、')}`;
    npcRelation.textContent = `关系：${relationLabel(relationBetween(state.character?.relations, SELF, personKeyFromNpc(npc)))}`;
    npcPersonality.textContent = `性格：${RADAR_AXES.map(([key, label]) => {
      const pole = npc.personality[key];
      const words = PERSONALITY_WORDS[key];
      return `${label} ${words.yang} ${fmt(pole.yang)} / ${words.yin} ${fmt(pole.yin)}`;
    }).join('，')}`;
    clear(npcHistory);
    for (const entry of npc.history) {
      npcHistory.append(make('p', '', `第 ${weekOfDay(entry.day)} 周 · ${entry.text}`));
    }
  }

  function syncNpcPips(): void {
    for (const button of npcBar.querySelectorAll<HTMLButtonElement>('button[data-npc-id]')) {
      const id = button.dataset.npcId ?? '';
      const has = unreadNpcIds.has(id);
      button.classList.toggle('has-update', has);
      const pip = button.querySelector('.npc-pip');
      if (has && pip === null) {
        const node = make('span', 'npc-pip');
        node.setAttribute('aria-hidden', 'true');
        node.title = '近日修为有变动';
        button.append(node);
      } else if (!has && pip !== null) {
        pip.remove();
      }
    }
  }

  function paintOpenNpc(character: MvpCharacter): void {
    if (state.openNpcId === null) return;
    const current = (character.npcs ?? []).find((npc) => npc.id === state.openNpcId);
    if (current === undefined) {
      state.npcOpen = false;
      state.openNpcId = null;
      npcModal.classList.add('hidden');
      return;
    }
    paintNpc(current);
  }

  function renderNpcs(character: MvpCharacter): void {
    const signature = (character.npcs ?? [])
      .map((npc) => {
        const latest = npc.history[npc.history.length - 1]?.text ?? '';
        return `${npc.id}:${npc.realm}:${npc.stage}:${npc.cultivation}:${latest}`;
      })
      .join('|');
    const sameChar = npcBar.dataset.charId === character.id;
    if (sameChar && npcBar.dataset.roster === signature) {
      syncNpcPips();
      paintOpenNpc(character);
      return;
    }
    const changed = sameChar && npcBar.dataset.roster !== undefined && npcBar.dataset.roster !== signature;
    npcBar.dataset.charId = character.id;
    npcBar.dataset.roster = signature;
    clear(npcBar);
    for (const npc of character.npcs ?? []) {
      const snapKey = `${character.id}:${npc.id}`;
      const snapVal = `${npc.realm}:${npc.stage}:${fmt(npc.cultivation)}`;
      const prevSnap = npcSnapshots.get(snapKey);
      if (sameChar && prevSnap !== undefined && prevSnap !== snapVal) {
        unreadNpcIds.add(npc.id);
      }
      npcSnapshots.set(snapKey, snapVal);

      const hasUpdate = unreadNpcIds.has(npc.id);
      const button = make('button', hasUpdate ? 'npc-chip has-update' : 'npc-chip');
      button.type = 'button';
      button.dataset.npcId = npc.id;
      button.dataset.realm = npc.realm;
      if (changed) button.classList.add('is-tick');
      const glyph = make('span', 'npc-glyph', npc.name.slice(0, 1));
      glyph.setAttribute('aria-hidden', 'true');
      const text = make('span', 'npc-text');
      text.append(
        make('span', 'npc-name', npc.name),
        make('small', '', `${stageLabel(npc.realm, npc.stage)} · 修为 ${fmt(npc.cultivation)}`),
        make('span', 'npc-note', npcRecentLine(npc.history)),
      );
      button.append(glyph, text);
      if (hasUpdate) {
        const pip = make('span', 'npc-pip');
        pip.setAttribute('aria-hidden', 'true');
        pip.title = '近日修为有变动';
        button.append(pip);
      }
      button.addEventListener('click', () => {
        openNpc(npc.id);
      });
      npcBar.append(button);
    }
    paintOpenNpc(character);
  }

  function openNpc(id: string): void {
    if (state.awaitingChoice || state.storyOpen || state.character === null) return;
    const npc = (state.character.npcs ?? []).find((item) => item.id === id);
    if (npc === undefined) return;
    unreadNpcIds.delete(id);
    state.npcOpen = true;
    state.openNpcId = id;
    paintNpc(npc);
    npcModal.classList.remove('hidden');
    syncAdventureLock();
  }

  function closeNpc(): void {
    state.npcOpen = false;
    state.openNpcId = null;
    npcModal.classList.add('hidden');
    if (state.character !== null) renderGame(state.character);
    else syncAdventureLock();
  }

  /** 历练、闭关或同世详情开着时，主界面不能改内容。关掉后按各自原本的可用状态恢复。 */
  function syncAdventureLock(): void {
    const locked =
      state.awaitingChoice ||
      state.npcOpen ||
      state.absorbOpen ||
      state.restOpen ||
      state.breakOpen ||
      state.storyOpen;
    btnAbsorb.disabled = locked;
    btnRest.disabled = locked;
    btnEvent.disabled = locked;
    btnStoryline.disabled = locked;
    el<HTMLButtonElement>('btn-back').disabled = locked;
    if (state.character !== null) {
      const top = nextStageOf(state.character.realm, state.character.stage) === null;
      const ready = canBreakthrough(state.character);
      btnBreakthrough.disabled = locked || !ready;
      btnBreakthrough.textContent = top ? '已至顶阶' : '突破';
      btnBreakthrough.title = top
        ? `${stageLabel(state.character.realm, state.character.stage)}是当前顶阶`
        : ready
          ? '修为已足，可尝试突破'
          : `还差 ${fmt(state.character.nextThreshold - state.character.cultivation)} 修为`;
    } else if (locked) {
      btnBreakthrough.disabled = true;
    }
    for (const node of npcBar.querySelectorAll<HTMLButtonElement>('button')) {
      node.disabled = locked;
    }
    for (const node of techniqueSlots.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(
      'button, select',
    )) {
      node.disabled = locked;
    }
    for (const node of inventoryBox.querySelectorAll<HTMLButtonElement>('button')) {
      node.disabled = locked || node.classList.contains('is-equipped');
    }
    qiField.setPaused(
      state.awaitingChoice ||
        state.absorbOpen ||
        state.restOpen ||
        state.breakOpen ||
        state.storyOpen,
    );
  }

  /** 点击槽位按钮：切换生效槽位（空槽也允许切，吸收会提示无功法）。 */
  async function chooseSlot(slot: TechniqueSlot): Promise<void> {
    if (state.awaitingChoice) return;
    try {
      const character = await state.app.setActiveSlot(slot);
      const def = slotDef(character, slot);
      log(
        def === null
          ? '功法槽是空的，先去历练再装备。'
          : `当前功法：「${def.name}」。`,
        'muted',
      );
      renderGame(character);
    } catch (error) {
      logError(error);
    }
  }

  /** 改槽位下拉：把该槽换成背包里的另一本功法。 */
  async function chooseTechnique(
    slot: TechniqueSlot,
    techniqueId: string,
  ): Promise<void> {
    if (techniqueId === '' || state.awaitingChoice) return;
    try {
      const character = await state.app.setSlotTechnique(slot, techniqueId);
      const def = slotDef(character, slot);
      log(
        `功法槽换为「${def?.name ?? '未知功法'}」。`,
        'muted',
      );
      renderGame(character);
    } catch (error) {
      logError(error);
    }
  }

  /** 从背包装备到某个槽位（不自动切换生效槽）。 */
  async function equipItem(slot: TechniqueSlot, itemUid: string): Promise<void> {
    if (state.awaitingChoice) return;
    try {
      const character = await state.app.equipTechnique(slot, itemUid);
      const def = slotDef(character, slot);
      log(`「${def?.name ?? '功法'}」已装备。`, 'muted');
      renderGame(character);
    } catch (error) {
      logError(error);
    }
  }

  function renderCharList(summaries: readonly CharacterSummary[]): void {
    clear(charList);
    listEmpty.classList.toggle('hidden', summaries.length > 0);
    for (const summary of summaries) {
      const item = make('li', 'char-item');

      const info = make('div', 'char-info');
      info.append(
        make('strong', 'char-item-name', summary.name),
        make(
          'span',
          'char-item-meta',
          `${stageLabel(summary.realm, summary.stage)} · 修为 ${fmt(summary.cultivation)} · 第 ${weekOfDay(summary.day)} 周`,
        ),
      );

      const actions = make('div', 'char-item-actions');
      const enterBtn = make('button', undefined, '进入');
      enterBtn.type = 'button';
      enterBtn.addEventListener('click', () => {
        void enterGame(summary.id);
      });

      const deleteBtn = make('button', 'danger', '删除');
      deleteBtn.type = 'button';
      deleteBtn.addEventListener('click', () => {
        void removeCharacter(summary.id);
      });

      actions.append(enterBtn, deleteBtn);
      item.append(info, actions);
      charList.append(item);
    }
  }

  async function refreshList(): Promise<void> {
    renderCharList(await state.app.list());
    showScreen('list');
  }

  async function enterGame(id: string): Promise<void> {
    listError.textContent = '';
    clear(logBox);
    try {
      const character = await state.app.enter(id);
      state.pendingEvent = null;
      state.eventPartner = null;
      state.awaitingChoice = false;
      state.npcOpen = false;
      state.openNpcId = null;
      unreadNpcIds.clear();
      npcModal.classList.add('hidden');
      hideAbsorb();
      hideRest();
      hideBreak();
      hideStory();
      setEventOpen(false);
      eventStage.stop();
      log(
        `进入「${character.name}」，当前境界 ${stageLabel(character.realm, character.stage)}。`,
        'muted',
      );
      renderGame(character);
      showScreen('game');
    } catch (error) {
      logError(error);
    }
  }

  /** 标题旁的类型标签：奇遇 / 日常。已有则只改文案，避免重复追加。 */
  function renderEventKind(event: GameEvent): void {
    const label = event.kind === 'story' ? '奇遇' : '日常';
    let badge = eventPanel.querySelector<HTMLSpanElement>('span.event-kind');
    if (badge === null) {
      badge = make('span', 'event-kind', label);
      eventTitle.after(badge);
    } else {
      badge.textContent = label;
    }
    badge.classList.toggle('is-daily', event.kind === 'daily');
  }

  function siteText(event: GameEvent): string {
    const land = findLocationByName(event.location);
    const name = land?.name ?? event.location ?? '未知灵地';
    return `${name} · ${QI_LABELS[qiForEvent(event)]}灵气`;
  }

  function voiceIdentity(speaker: string): { name: string; setName: string | undefined } {
    const character = state.character;
    if (speaker === '你' && character !== null) {
      return { name: character.name, setName: character.avatarSet };
    }
    const npc = character?.npcs?.find((item) => item.name === speaker);
    return { name: speaker, setName: npc?.avatarSet };
  }

  function mountVoiceFace(host: HTMLElement, setName: string | undefined, name: string): void {
    const sealChar = name.trim().slice(0, 1) || '道';
    const seal = make('span', 'event-voice-seal', sealChar);
    seal.setAttribute('aria-hidden', 'true');
    host.append(seal);
    if (setName === undefined || setName === '') return;
    const img = document.createElement('img');
    img.className = 'event-voice-avatar hidden';
    img.alt = `${name}的头像`;
    host.append(img);
    const master = `/avatars/${encodeURIComponent(setName)}/${encodeURIComponent('定妆-1.jpg')}`;
    const normal = `/avatars/${encodeURIComponent(setName)}/1-正常.jpg`;
    const show = (src: string): void => {
      img.src = src;
      img.classList.remove('hidden');
      seal.classList.add('hidden');
    };
    const probe = new Image();
    probe.onload = () => show(master);
    probe.onerror = () => {
      const fallback = new Image();
      fallback.onload = () => show(normal);
      fallback.src = normal;
    };
    probe.src = master;
  }

  function voiceCard(spoken: boolean, speaker: string, text: string): HTMLElement {
    const who = voiceIdentity(speaker);
    const card = make('article', `event-voice ${spoken ? 'is-speech' : 'is-thought'}${speaker === '你' ? ' is-player' : ''}`);
    const face = make('div', 'event-voice-face');
    mountVoiceFace(face, who.setName, who.name);
    const body = make('div', 'event-voice-body');
    const head = make('div', 'event-voice-head');
    const mode = make('span', 'event-voice-mode', spoken ? '对话' : '心理活动');
    if (!spoken) {
      const cue = make('span', 'event-voice-thought');
      cue.setAttribute('aria-hidden', 'true');
      cue.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
      mode.append(cue);
    }
    head.append(make('span', 'event-voice-name', who.name), mode);
    const said = spoken ? (text.startsWith('「') ? text : `「${text}」`) : text;
    const line = make('p', 'event-voice-say', said);
    body.append(head, line);
    card.append(face, body);
    return card;
  }

  type ReaderPage =
    | { kind: 'narration'; text: string }
    | { kind: 'speech' | 'thought'; speaker: string; text: string };

  let readerPages: ReaderPage[] = [];
  let eventCastPeople: StagePerson[] = [];
  let readerIndex = 0;
  /** 故事正文的最后一页。走到这里才放出选项。 */
  let readerGate = 0;
  let readerPhase: 'story' | 'result' = 'story';
  let readerTimer = 0;

  /** 一段叙述停在一页上。空行才另起一段，不再按句号切开。 */
  function narrationPages(text: string): string[] {
    const trimmed = text.trim();
    if (trimmed === '') return [];
    const parts = trimmed
      .split(/\n+/u)
      .map((part) => part.trim())
      .filter((part) => part !== '');
    return parts.length > 0 ? parts : [trimmed];
  }

  function storyFromSlots(
    slots: readonly { label: string; text: string; phase?: string }[] | undefined,
    override: readonly { label: string; text: string; phase?: string }[] | undefined,
  ): { label: string; text: string }[] {
    const base = slots ?? [];
    if (base.length === 0) return [];
    const map = new Map((override ?? []).map((slot) => [slot.label, slot]));
    return base
      .filter((slot) => (slot.phase ?? 'story') === 'story')
      .map((slot) => map.get(slot.label) ?? slot);
  }

  function stopReaderSkip(): void {
    if (readerTimer !== 0) window.clearInterval(readerTimer);
    readerTimer = 0;
    btnEventSkip.classList.remove('is-on');
    btnEventSkip.textContent = '快进';
    btnEventSkip.disabled = readerAtStop();
  }

  function readerAtStop(): boolean {
    if (readerPages.length === 0) return true;
    if (readerPhase === 'story') return readerIndex >= readerGate;
    return readerIndex >= readerPages.length - 1;
  }

  let portraitToken = 0;

  function paintPortraitSlot(
    slot: HTMLElement | null,
    shown: { person: StagePerson; speaking: boolean } | undefined,
    voiced: boolean,
  ): void {
    if (slot === null) return;
    portraitToken += 1;
    const token = portraitToken;
    slot.dataset.token = String(token);
    if (shown === undefined) {
      slot.classList.add('hidden');
      slot.classList.remove('is-speaking', 'is-aside');
      return;
    }
    slot.classList.remove('hidden');
    slot.classList.toggle('is-speaking', voiced && shown.speaking);
    slot.classList.toggle('is-aside', voiced && !shown.speaking);
    const name = slot.querySelector<HTMLElement>('.scene-portrait-name');
    const seal = slot.querySelector<HTMLElement>('.scene-portrait-seal');
    const img = slot.querySelector<HTMLImageElement>('.scene-portrait-art');
    if (name !== null) name.textContent = shown.person.name;
    const sealChar = shown.person.name.trim().slice(0, 1) || '道';
    if (seal !== null) seal.textContent = sealChar;
    const setName = shown.person.avatarSet ?? '';
    const showSeal = (): void => {
      if (slot.dataset.token !== String(token)) return;
      img?.classList.add('hidden');
      seal?.classList.remove('hidden');
    };
    const showImage = (src: string): void => {
      if (slot.dataset.token !== String(token) || img === null) return;
      img.src = src;
      img.alt = `${shown.person.name}的半身`;
      img.classList.remove('hidden');
      seal?.classList.add('hidden');
    };
    if (setName === '' || img === null) {
      img?.removeAttribute('src');
      showSeal();
      return;
    }
    const master = `/avatars/${encodeURIComponent(setName)}/${encodeURIComponent('定妆-1.jpg')}`;
    const normal = `/avatars/${encodeURIComponent(setName)}/1-正常.jpg`;
    const current = img.getAttribute('src') ?? '';
    if (!img.classList.contains('hidden') && (current === master || current === normal)) return;
    showSeal();
    const probe = new Image();
    probe.onload = () => showImage(master);
    probe.onerror = () => {
      const fallback = new Image();
      fallback.onload = () => showImage(normal);
      fallback.onerror = () => showSeal();
      fallback.src = normal;
    };
    probe.src = master;
  }

  function paintEventCast(page: ReaderPage | undefined): void {
    const shown = page === undefined ? [] : peopleOnPage(page, eventCastPeople);
    const slots = stageSlots(shown);
    const voiced = page !== undefined && page.kind !== 'narration';
    paintPortraitSlot(eventPortraitSlots.player, slots.player, voiced);
    paintPortraitSlot(eventPortraitSlots.other, slots.other, voiced);
  }

  function renderReader(): void {
    const page = readerPages[readerIndex];
    clear(eventPage);
    paintEventCast(page);
    if (page !== undefined) {
      if (page.kind === 'narration') {
        const line = make('p', 'event-narration');
        fillAnnotated(line, page.text);
        eventPage.append(line);
      } else {
        eventPage.append(voiceCard(page.kind === 'speech', page.speaker, page.text));
      }
    }
    const last = Math.max(readerPages.length, 1);
    eventPageIndex.textContent = `${readerIndex + 1} / ${last}`;
    const stopped = readerAtStop();
    eventPageHint.classList.toggle('hidden', stopped);
    btnEventPrev.disabled = readerIndex <= 0;
    btnEventNext.disabled = stopped;
    btnEventSkip.disabled = stopped && readerTimer === 0;
    const showChoices = readerPhase === 'story' && readerIndex === readerGate && readerPages.length > 0;
    eventOptions.classList.toggle('hidden', !showChoices);
    const showResult = readerPhase === 'result' && readerIndex === readerPages.length - 1;
    eventResult.classList.toggle('hidden', !showResult);
    btnEventContinue.classList.toggle('hidden', !showResult);
    if (showResult && eventResultCheck.classList.contains('oracle')) {
      const readerBox = eventReader.getBoundingClientRect();
      const resultBox = eventResult.getBoundingClientRect();
      eventReader.scrollTop += resultBox.top - readerBox.top;
      if (eventResultCheck.dataset.played !== '1') {
        eventResultCheck.dataset.played = '1';
        playOracle(eventResultCheck);
      }
    } else {
      eventReader.scrollTop = 0;
      if (!showResult) delete eventResultCheck.dataset.played;
    }
  }

  function readerNext(): void {
    if (readerAtStop()) return;
    readerIndex += 1;
    renderReader();
    if (readerAtStop()) stopReaderSkip();
  }

  function readerPrev(): void {
    stopReaderSkip();
    if (readerIndex <= 0) return;
    readerIndex -= 1;
    renderReader();
  }

  function readerSkip(): void {
    if (readerTimer !== 0) {
      stopReaderSkip();
      return;
    }
    if (readerAtStop()) return;
    btnEventSkip.classList.add('is-on');
    btnEventSkip.textContent = '停止';
    readerTimer = window.setInterval(() => {
      readerNext();
    }, 140);
  }

  function showEvent(event: GameEvent, partner: EventPartner | null): void {
    state.pendingEvent = event;
    state.eventPartner = partner;
    eventTitle.textContent = event.title;
    clear(eventAxes);
    const place = siteText(event);
    if (place !== '') eventAxes.append(make('span', 'event-axis', place));
    if (partner !== null) {
      eventAxes.append(make('span', 'event-axis', `同行 · ${partner.name}`));
    }
    const npcName = partner?.name;
    const fellow = (state.character?.npcs ?? []).find((npc) => npc.id === partner?.id);
    const relation = relationBetween(
      state.character?.relations,
      SELF,
      fellow === undefined ? '' : personKeyFromNpc(fellow),
    );
    const kind: MeetingKind = event.together === true ? meetingKind(relation) : 'stranger';
    const meeting = event.meetings?.[kind];
    const opening = event.lead !== undefined && meeting !== undefined
      ? event.lead + meeting.tail
      : (event.background ?? event.text);
    const beats = meeting?.performance ?? event.performance ?? [];
    const storySlots = storyFromSlots(event.slots, meeting?.slots);
    const face = (text: string) => fillNpcSlot(text.replaceAll('〈grudge〉', grudgeSpeech(relation)), npcName);
    renderEventKind(event);
    const companyNames = partner === null ? [] : [partner.name];
    eventCastPeople = stageCast(
      state.character === null
        ? null
        : { name: state.character.name, avatarSet: state.character.avatarSet },
      companyNames.map((name) => {
        const npc = state.character?.npcs?.find((item) => item.name === name);
        return { name, avatarSet: npc?.avatarSet, id: npc?.id };
      }),
    );
    eventStageEl.classList.remove('hidden');
    const pages: ReaderPage[] = [];
    const spoken = event.together === true;
    if (storySlots.length > 0) {
      for (const slot of storySlots) {
        for (const text of narrationPages(face(slot.text))) {
          pages.push({ kind: 'narration', text });
        }
      }
    } else {
      for (const text of narrationPages(face(opening))) {
        pages.push({ kind: 'narration', text });
      }
      for (const beat of beats) {
        for (const text of narrationPages(face(beat.action))) {
          pages.push({ kind: 'narration', text });
        }
        for (const line of beat.lines) {
          pages.push({
            kind: spoken ? 'speech' : 'thought',
            speaker: face(line.speaker),
            text: face(line.text),
          });
        }
      }
    }
    if (pages.length === 0) pages.push({ kind: 'narration', text: '……' });
    stopReaderSkip();
    readerPages = pages;
    readerIndex = 0;
    readerGate = pages.length - 1;
    readerPhase = 'story';
    clear(eventOptions);
    eventOptions.classList.remove('is-confirm');
    eventResult.classList.add('hidden');
    clear(eventResultCheck);
    eventResultCheck.classList.add('hidden');
    clear(eventResultDeltas);
    const pair = personalityPair(state.character?.personality, event.responses ?? []);
    const choices =
      pair === undefined
        ? event.options.slice(0, 2).map((option, index) => ({ option, index }))
        : pair.flatMap((response) => {
            const index = event.options.findIndex((option) => option.text.includes(response.word));
            const option = event.options[index];
            return option === undefined ? [] : [{ option, index }];
          });
    const shown = choices.length === 2 ? choices : event.options.slice(0, 2).map((option, index) => ({ option, index }));
    for (const { option, index } of shown) {
      const button = make('button', 'event-option');
      fillAnnotated(button, face(option.text));
      button.type = 'button';
      button.addEventListener('click', () => {
        void resolveEvent(event, index);
      });
      eventOptions.append(button);
    }
    setEventOpen(true);
    renderReader();
    eventReader.scrollTop = 0;
    eventStage.showLianxi({
      qiKey: qiForEvent(event),
      caption: place,
    });
  }

  function showStoryline(): void {
    if (state.character === null) return;
    if (
      state.awaitingChoice ||
      state.npcOpen ||
      state.absorbOpen ||
      state.restOpen ||
      state.breakOpen ||
      state.storyOpen
    ) {
      return;
    }
    const board = storylineBoard(state.character.name, state.character.cultivation);
    const qiNow = totalQi(state.character.qi);
    storyBadge.textContent = '夺宝 · 占位';
    storyTimeBadge.textContent = `第 ${weekOfDay(state.character.time.day)} 周 · 不耗天`;

    const cards = [
      { label: '修为', before: fmt(board.cultivation), after: fmt(board.cultivation), delta: '+0' },
      { label: '体力', before: fmt(state.character.stamina), after: fmt(state.character.stamina), delta: '−0' },
      { label: '灵气', before: fmt(qiNow), after: fmt(qiNow), delta: '−0' },
      { label: '历时', before: `第 ${state.character.time.day} 天`, after: `第 ${state.character.time.day} 天`, delta: '不耗天' },
    ];
    clear(storyStats);
    cards.forEach((card, idx) => {
      const box = make('div', 'absorb-stat');
      box.style.setProperty('--i', String(idx));
      const top = make('div', 'absorb-stat-top');
      top.append(
        make('span', 'absorb-stat-label', card.label),
        make('span', 'absorb-stat-delta is-time', card.delta),
      );
      const values = make('div', 'absorb-stat-values');
      values.append(document.createTextNode(card.before), make('span', 'arrow', '→'), document.createTextNode(card.after));
      box.append(top, values);
      storyStats.append(box);
    });

    clear(storyTreasures);
    board.treasures.forEach((treasure, idx) => {
      const line = make('div', 'absorb-line');
      line.style.setProperty('--i', String(idx));
      line.append(
        make('span', 'absorb-line-key', treasure.name),
        make('span', '', treasure.form),
        make('span', 'absorb-line-note', '多人争夺尚未接上'),
        make('span', 'absorb-line-gain is-zero', treasure.placeholder ? '占位 · 未开演' : '可开演'),
      );
      storyTreasures.append(line);
    });

    clear(storyPlots);
    const chain = board.treasures[0];
    for (const plot of chain?.plots ?? []) {
      storyPlots.append(make('span', 'story-plot', `${plot} · 未开演`));
    }

    storyCallout.textContent =
      '宝物甲、宝物乙、宝物丙先占着位子。多人抢同一件宝物的规则还没接上，这一拍修为、体力、灵气和天数都是 0。';
    state.storyOpen = true;
    syncAdventureLock();
    storyModal.classList.remove('hidden');
    storyStage.showStory({ caption: `${board.worldName} · 未开演` });
  }

  function hideStory(): void {
    state.storyOpen = false;
    storyStage.stop();
    storyModal.classList.add('hidden');
    syncAdventureLock();
  }

  /** 历练走这层遮罩。点遮罩不能关掉，只能自己收束。 */
  function setEventOpen(open: boolean): void {
    eventModal.classList.toggle('hidden', !open);
    eventPanel.classList.toggle('hidden', !open);
  }

  function hideEvent(): void {
    state.pendingEvent = null;
    state.eventPartner = null;
    state.awaitingChoice = false;
    stopReaderSkip();
    eventCastPeople = [];
    paintEventCast(undefined);
    eventStage.stop();
    setEventOpen(false);
    eventResult.classList.add('hidden');
    clear(eventResultCheck);
    eventResultCheck.classList.add('hidden');
    eventOptions.classList.remove('hidden');
    syncAdventureLock();
  }

  function formatSigned(value: number): string {
    if (value > 0) return `+${fmt(value)}`;
    if (value < 0) return `-${fmt(Math.abs(value))}`;
    return '0';
  }

  function showAbsorb(summary: AbsorbSummary, capped: boolean): void {
    state.absorbOpen = true;
    syncAdventureLock();

    clear(absorbTechBadge);
    const techDef = findTechnique(summary.techniqueId);
    const tone = techDef !== null ? `is-${techDef.element}` : 'is-metal';
    absorbTechBadge.append(
      itemSeal(summary.techniqueId, tone, summary.techniqueName),
      document.createTextNode(summary.techniqueName),
    );
    absorbTimeBadge.textContent = `+${summary.daysElapsed} 天 · 第 ${summary.weekAfter} 周`;

    clear(absorbStats);
    const statCards: {
      label: string;
      before: string;
      after: string;
      delta: string;
      deltaClass: string;
    }[] = [
      {
        label: '修为',
        before: fmt(summary.cultivationBefore),
        after: `${fmt(summary.cultivationAfter)} / ${fmt(summary.nextThreshold)}`,
        delta: `${formatSigned(summary.cultivationApplied)}`,
        deltaClass:
          summary.cultivationApplied > 0
            ? 'is-gold'
            : summary.cultivationApplied < 0
              ? 'is-cost'
              : 'is-time',
      },
      {
        label: '体力',
        before: fmt(summary.staminaBefore),
        after: fmt(summary.staminaAfter),
        delta: summary.staminaCost > 0 ? `-${fmt(summary.staminaCost)}` : '0',
        deltaClass: summary.staminaCost > 0 ? 'is-cost' : 'is-time',
      },
      {
        label: '灵气池',
        before: fmt(summary.totalQiCleared),
        after: '0',
        delta: `炼化 ${fmt(summary.totalQiSpent)}`,
        deltaClass: 'is-gain',
      },
      {
        label: '历时',
        before: `第 ${summary.dayBefore} 天`,
        after: `第 ${summary.dayAfter} 天`,
        delta:
          summary.weekAfter > summary.weekBefore
            ? `+${summary.daysElapsed} 天（入第 ${summary.weekAfter} 周）`
            : `+${summary.daysElapsed} 天`,
        deltaClass: 'is-time',
      },
    ];
    statCards.forEach((card, idx) => {
      const box = make('div', 'absorb-stat');
      box.style.setProperty('--i', String(idx));
      const top = make('div', 'absorb-stat-top');
      top.append(
        make('span', 'absorb-stat-label', card.label),
        make('span', `absorb-stat-delta ${card.deltaClass}`, card.delta),
      );
      const values = make('div', 'absorb-stat-values');
      values.append(
        document.createTextNode(card.before),
        make('span', 'arrow', '→'),
        document.createTextNode(card.after),
      );
      box.append(top, values);
      absorbStats.append(box);
    });

    clear(absorbBreakdown);
    const head = make('div', 'absorb-line is-head');
    head.append(
      make('span', '', '灵气'),
      make('span', '', '消耗'),
      make('span', '', '转化算式'),
      make('span', '', '修为'),
    );
    absorbBreakdown.append(head);

    summary.qiLines.forEach((line, idx) => {
      const row = make('div', 'absorb-line');
      row.style.setProperty('--i', String(idx));
      const keyCell = make('span', `absorb-line-key qi-key is-${line.key}`);
      keyCell.style.border = 'none';
      keyCell.style.background = 'transparent';
      keyCell.style.padding = '0';
      keyCell.append(make('i', 'qi-dot'), document.createTextNode(QI_LABELS[line.key]));

      const amountCell = make('span', '', `-${fmt(line.amount)}`);

      let note = '';
      if (line.reason === 'technique') {
        const pct = Math.round(line.rate * 100);
        note = `${summary.techniqueName} × ${pct}%`;
      } else if (line.reason === 'chaos') {
        note = '混沌固率 × 5%';
      } else if (line.reason === 'no-root') {
        note = '无此灵根，随打坐消散';
      } else {
        note = '空灵气不化修为，清散';
      }
      const noteCell = make('span', 'absorb-line-note', note);

      const gainClass =
        line.cultivationGain > 0
          ? 'absorb-line-gain'
          : line.cultivationGain < 0
            ? 'absorb-line-gain is-neg'
            : 'absorb-line-gain is-zero';
      const gainCell = make('span', gainClass, formatSigned(line.cultivationGain));

      row.append(keyCell, amountCell, noteCell, gainCell);
      absorbBreakdown.append(row);
    });

    const totalRow = make('div', 'absorb-line is-total');
    totalRow.style.setProperty('--i', String(summary.qiLines.length));
    const totalNote = capped
      ? `有效炼化 ${fmt(summary.totalQiSpent)} 点（上限截断，实增 ${formatSigned(summary.cultivationApplied)}）`
      : `有效炼化 ${fmt(summary.totalQiSpent)} 点`;
    totalRow.append(
      make('span', '', '合计'),
      make('span', '', `-${fmt(summary.totalQiCleared)}`),
      make('span', 'absorb-line-note', totalNote),
      make(
        'span',
        summary.cultivationRawGain < 0 ? 'absorb-line-gain is-neg' : 'absorb-line-gain',
        formatSigned(summary.cultivationRawGain),
      ),
    );
    absorbBreakdown.append(totalRow);

    if (summary.canBreakthroughNow) {
      absorbCallout.textContent = `✦ 修为已达破境门槛（${fmt(summary.cultivationAfter)} / ${fmt(summary.nextThreshold)}），现可尝试突破！`;
      absorbCallout.classList.remove('hidden');
    } else if (capped) {
      absorbCallout.textContent = `修为已触及本阶上限（${fmt(summary.cultivationMax)}），超出部分未计入。`;
      absorbCallout.classList.remove('hidden');
    } else {
      absorbCallout.textContent = '';
      absorbCallout.classList.add('hidden');
    }

    const movedNpcs = summary.npcDeltas.filter((item) => Math.abs(item.gain) > 0.01);
    if (movedNpcs.length > 0) {
      const parts = movedNpcs.map((item) => `${item.name} ${formatSigned(item.gain)}`);
      absorbNpcs.textContent = `同世修士随天时各行 ${summary.daysElapsed} 日：${parts.join(' · ')}`;
      absorbNpcs.classList.remove('hidden');
    } else {
      absorbNpcs.textContent = '';
      absorbNpcs.classList.add('hidden');
    }

    absorbModal.classList.remove('hidden');
    absorbStage.showMeditate({
      qiLines: summary.qiLines,
      caption: `${summary.techniqueName} · 引气归元`,
    });
  }

  function hideAbsorb(): void {
    state.absorbOpen = false;
    absorbStage.stop();
    absorbModal.classList.add('hidden');
    syncAdventureLock();
  }

  function showRest(summary: RestSummary): void {
    state.restOpen = true;
    syncAdventureLock();

    restBadge.textContent = '调息回气';
    restTimeBadge.textContent = `+${summary.daysElapsed} 天 · 第 ${summary.weekAfter} 周`;

    clear(restStats);
    const cultivationDelta = summary.cultivationAfter - summary.cultivationBefore;
    const qiDelta = summary.qiTotalAfter - summary.qiTotalBefore;
    const statCards: {
      label: string;
      before: string;
      after: string;
      delta: string;
      deltaClass: string;
    }[] = [
      {
        label: '体力',
        before: fmt(summary.staminaBefore),
        after: `${fmt(summary.staminaAfter)} / ${fmt(summary.staminaMax)}`,
        delta: summary.staminaGain > 0 ? `+${fmt(summary.staminaGain)}` : '0',
        deltaClass: summary.staminaGain > 0 ? 'is-gain' : 'is-time',
      },
      {
        label: '修为',
        before: fmt(summary.cultivationBefore),
        after: fmt(summary.cultivationAfter),
        delta: formatSigned(cultivationDelta),
        deltaClass:
          cultivationDelta > 0 ? 'is-gold' : cultivationDelta < 0 ? 'is-cost' : 'is-time',
      },
      {
        label: '灵气池',
        before: fmt(summary.qiTotalBefore),
        after: fmt(summary.qiTotalAfter),
        delta: formatSigned(qiDelta),
        deltaClass: qiDelta === 0 ? 'is-time' : qiDelta > 0 ? 'is-gain' : 'is-cost',
      },
      {
        label: '历时',
        before: `第 ${summary.dayBefore} 天`,
        after: `第 ${summary.dayAfter} 天`,
        delta:
          summary.weekAfter > summary.weekBefore
            ? `+${summary.daysElapsed} 天（入第 ${summary.weekAfter} 周）`
            : `+${summary.daysElapsed} 天`,
        deltaClass: 'is-time',
      },
    ];
    statCards.forEach((card, idx) => {
      const box = make('div', 'absorb-stat');
      box.style.setProperty('--i', String(idx));
      const top = make('div', 'absorb-stat-top');
      top.append(
        make('span', 'absorb-stat-label', card.label),
        make('span', `absorb-stat-delta ${card.deltaClass}`, card.delta),
      );
      const values = make('div', 'absorb-stat-values');
      values.append(
        document.createTextNode(card.before),
        make('span', 'arrow', '→'),
        document.createTextNode(card.after),
      );
      box.append(top, values);
      restStats.append(box);
    });

    clear(restBreakdown);
    const head = make('div', 'absorb-line is-head');
    head.append(
      make('span', '', '项目'),
      make('span', '', '变化'),
      make('span', '', '算式'),
      make('span', '', '结果'),
    );
    restBreakdown.append(head);

    const room = summary.staminaRoom;
    const rows: { label: string; change: string; note: string; result: string; gain: number }[] = [
      {
        label: '体力',
        change: summary.staminaGain > 0 ? `+${fmt(summary.staminaGain)}` : '0',
        note: `回复上限 ${fmt(summary.restoreCap)}，距满 ${fmt(room)}，实回 ${fmt(summary.staminaGain)}`,
        result: `${fmt(summary.staminaBefore)} → ${fmt(summary.staminaAfter)}`,
        gain: summary.staminaGain,
      },
      {
        label: '修为',
        change: formatSigned(cultivationDelta),
        note: '打坐不增修为',
        result: `${fmt(summary.cultivationBefore)} → ${fmt(summary.cultivationAfter)}`,
        gain: cultivationDelta,
      },
      {
        label: '灵气池',
        change: formatSigned(qiDelta),
        note: '打坐不耗灵气',
        result: `${fmt(summary.qiTotalBefore)} → ${fmt(summary.qiTotalAfter)}`,
        gain: qiDelta,
      },
      {
        label: '历时',
        change: `+${fmt(summary.daysElapsed)} 天`,
        note: `过 ${fmt(summary.daysElapsed)} 日`,
        result: `第 ${summary.dayBefore} 天 → 第 ${summary.dayAfter} 天`,
        gain: summary.daysElapsed,
      },
    ];
    rows.forEach((row, idx) => {
      const line = make('div', 'absorb-line');
      line.style.setProperty('--i', String(idx));
      const gainClass =
        row.gain > 0 ? 'absorb-line-gain' : row.gain < 0 ? 'absorb-line-gain is-neg' : 'absorb-line-gain is-zero';
      line.append(
        make('span', 'absorb-line-key', row.label),
        make('span', '', row.change),
        make('span', 'absorb-line-note', row.note),
        make('span', gainClass, row.result),
      );
      restBreakdown.append(line);
    });

    if (summary.staminaGain === 0) {
      restCallout.textContent = '体力已满。这一日只用来调息，天时仍向前走了一天。';
      restCallout.classList.remove('hidden');
    } else if (summary.staminaAfter >= summary.staminaMax) {
      restCallout.textContent = `体力已回到满值（${fmt(summary.staminaMax)}）。`;
      restCallout.classList.remove('hidden');
    } else {
      restCallout.textContent = '';
      restCallout.classList.add('hidden');
    }

    const movedNpcs = summary.npcDeltas.filter((item) => Math.abs(item.gain) > 0.01);
    if (movedNpcs.length > 0) {
      const parts = movedNpcs.map((item) => `${item.name} ${formatSigned(item.gain)}`);
      restNpcs.textContent = `同世修士随天时各行 ${summary.daysElapsed} 日：${parts.join(' · ')}`;
      restNpcs.classList.remove('hidden');
    } else {
      restNpcs.textContent = '';
      restNpcs.classList.add('hidden');
    }

    restModal.classList.remove('hidden');
    restStage.showRest({
      gained: summary.staminaGain,
      caption: '竹院调息 · 回气',
    });
  }

  function hideRest(): void {
    state.restOpen = false;
    restStage.stop();
    restModal.classList.add('hidden');
    syncAdventureLock();
  }

  function showBreak(summary: BreakthroughSummary): void {
    state.breakOpen = true;
    syncAdventureLock();

    breakBadge.textContent = summary.success ? '破境成' : '未成';
    breakTimeBadge.textContent =
      summary.daysElapsed === 0
        ? `不耗天 · 第 ${summary.weekAfter} 周`
        : `+${summary.daysElapsed} 天 · 第 ${summary.weekAfter} 周`;

    clear(breakStats);
    const cultivationDelta = summary.cultivationAfter - summary.cultivationBefore;
    const pillDelta = summary.pillAfter - summary.pillBefore;
    const statCards: {
      label: string;
      before: string;
      after: string;
      delta: string;
      deltaClass: string;
    }[] = [
      {
        label: '境界',
        before: summary.realmBefore,
        after: summary.realmAfter,
        delta: summary.success ? '破境' : '未成',
        deltaClass: summary.success ? 'is-gold' : 'is-cost',
      },
      {
        label: '修为',
        before: fmt(summary.cultivationBefore),
        after: `${fmt(summary.cultivationAfter)} / ${fmt(summary.thresholdAfter)}`,
        delta: formatSigned(cultivationDelta),
        deltaClass: summary.success ? 'is-gold' : cultivationDelta < 0 ? 'is-cost' : 'is-time',
      },
      {
        label: '破境丹',
        before: fmt(summary.pillBefore),
        after: fmt(summary.pillAfter),
        delta: pillDelta === 0 ? '0' : formatSigned(pillDelta),
        deltaClass: pillDelta < 0 ? 'is-cost' : 'is-time',
      },
      {
        label: '历时',
        before: `第 ${summary.dayBefore} 天`,
        after: `第 ${summary.dayAfter} 天`,
        delta: summary.daysElapsed === 0 ? '不耗天' : `+${summary.daysElapsed} 天`,
        deltaClass: 'is-time',
      },
    ];
    statCards.forEach((card, idx) => {
      const box = make('div', 'absorb-stat');
      box.style.setProperty('--i', String(idx));
      const top = make('div', 'absorb-stat-top');
      top.append(
        make('span', 'absorb-stat-label', card.label),
        make('span', `absorb-stat-delta ${card.deltaClass}`, card.delta),
      );
      const values = make('div', 'absorb-stat-values');
      values.append(
        document.createTextNode(card.before),
        make('span', 'arrow', '→'),
        document.createTextNode(card.after),
      );
      box.append(top, values);
      breakStats.append(box);
    });

    clear(breakBreakdown);
    const head = make('div', 'absorb-line is-head');
    head.append(
      make('span', '', '项目'),
      make('span', '', '变化'),
      make('span', '', '算式'),
      make('span', '', '结果'),
    );
    breakBreakdown.append(head);

    const rateText = `${Math.round(summary.successRate * 100)}%`;
    const rollText = `${(summary.roll * 100).toFixed(1)}%`;
    const lossPct = `${Math.round(summary.failLossRate * 100)}%`;
    const cultivationNote = summary.success
      ? `${fmt(summary.cultivationBefore)} − 门槛 ${fmt(summary.thresholdBefore)} = ${fmt(summary.cultivationAfter)}`
      : summary.lost > 0
        ? `⌊${fmt(summary.cultivationBefore)} × ${lossPct}⌋ = ${fmt(summary.lost)}`
        : '修为未过门槛，不扣';
    const qiDelta = summary.qiTotalAfter - summary.qiTotalBefore;
    const rows: { label: string; change: string; note: string; result: string; gain: number }[] = [
      {
        label: '境界',
        change: summary.success ? '破境' : '未成',
        note: summary.success ? '阶位向前一阶' : '阶位保持',
        result: `${summary.realmBefore} → ${summary.realmAfter}`,
        gain: summary.success ? 1 : 0,
      },
      {
        label: '修为',
        change: formatSigned(cultivationDelta),
        note: cultivationNote,
        result: `${fmt(summary.cultivationBefore)} → ${fmt(summary.cultivationAfter)}`,
        gain: cultivationDelta,
      },
      {
        label: '门槛',
        change: formatSigned(summary.thresholdAfter - summary.thresholdBefore),
        note: summary.success ? '按新阶重算' : '失败不改门槛',
        result: `${fmt(summary.thresholdBefore)} → ${fmt(summary.thresholdAfter)}`,
        gain: summary.success ? 1 : 0,
      },
      {
        label: '上限',
        change: formatSigned(summary.maxAfter - summary.maxBefore),
        note: summary.success ? '按新阶重算' : '失败不改上限',
        result: `${fmt(summary.maxBefore)} → ${fmt(summary.maxAfter)}`,
        gain: summary.success ? 1 : 0,
      },
      {
        label: '破境丹',
        change: summary.pillUsed ? '-1' : '0',
        note: summary.pillUsed ? '持丹则必定成功，消耗 1 枚' : `无丹，成功率 ${rateText}`,
        result: `${fmt(summary.pillBefore)} → ${fmt(summary.pillAfter)}`,
        gain: summary.pillUsed ? -1 : 0,
      },
      {
        label: '掷点',
        change: rollText,
        note: `成功率 ${rateText}，掷点低于此线则成`,
        result: summary.success ? '破境' : '未成',
        gain: summary.success ? 1 : -1,
      },
      {
        label: '灵气池',
        change: formatSigned(qiDelta),
        note: '突破不耗灵气',
        result: `${fmt(summary.qiTotalBefore)} → ${fmt(summary.qiTotalAfter)}`,
        gain: qiDelta,
      },
      {
        label: '历时',
        change: summary.daysElapsed === 0 ? '0' : `+${fmt(summary.daysElapsed)} 天`,
        note: '突破不耗天',
        result: `第 ${summary.dayBefore} 天 → 第 ${summary.dayAfter} 天`,
        gain: 0,
      },
    ];
    rows.forEach((row, idx) => {
      const line = make('div', 'absorb-line');
      line.style.setProperty('--i', String(idx));
      const gainClass =
        row.gain > 0 ? 'absorb-line-gain' : row.gain < 0 ? 'absorb-line-gain is-neg' : 'absorb-line-gain is-zero';
      line.append(
        make('span', 'absorb-line-key', row.label),
        make('span', '', row.change),
        make('span', 'absorb-line-note', row.note),
        make('span', gainClass, row.result),
      );
      breakBreakdown.append(line);
    });

    if (summary.success) {
      breakCallout.textContent = `✦ ${summary.realmBefore} → ${summary.realmAfter}。门槛 ${fmt(summary.thresholdBefore)} 已扣，余修为 ${fmt(summary.cultivationAfter)}。`;
      breakCallout.classList.remove('hidden');
    } else if (summary.lost > 0) {
      breakCallout.textContent = `雷光散去。修为 −${fmt(summary.lost)}，仍是${summary.realmBefore}，可再试。`;
      breakCallout.classList.remove('hidden');
    } else {
      breakCallout.textContent = '修为未过门槛，这一次没有扣修为。';
      breakCallout.classList.remove('hidden');
    }

    const movedNpcs = summary.npcDeltas.filter((item) => Math.abs(item.gain) > 0.01);
    if (movedNpcs.length > 0) {
      const parts = movedNpcs.map((item) => `${item.name} ${formatSigned(item.gain)}`);
      breakNpcs.textContent = `同世修士：${parts.join(' · ')}`;
    } else {
      breakNpcs.textContent = '同世修士这一拍不随突破涨修为。';
    }
    breakNpcs.classList.remove('hidden');

    breakModal.classList.remove('hidden');
    breakStage.showBreakthrough({
      success: summary.success,
      caption: summary.success ? '云台破境 · 金光贯顶' : '云台破境 · 雷光散去',
    });
  }

  function hideBreak(): void {
    state.breakOpen = false;
    breakStage.stop();
    breakModal.classList.add('hidden');
    syncAdventureLock();
  }

  /** 性格和修为画成灵纹尺。倍数里的 0.25 在尺的文案里按原值写。 */
  function renderAdventureCheck(check: AdventureCheck | undefined): void {
    if (check === undefined) {
      clearOracle(eventResultCheck);
      return;
    }
    mountOracle(eventResultCheck, check);
  }

  /** 选完后的结果仍留在弹窗里，锁要等到按下「完成」才解开。 */
  function showEventResult(turn: EventTurn): void {
    const npcName = state.eventPartner?.name;
    if (turn.outcome.stance !== undefined && turn.outcome.tier !== undefined) {
      eventResultChoice.textContent = `${turn.outcome.stance} · ${tierLabel(turn.outcome.tier)}`;
    } else {
      eventResultChoice.textContent = `你的选择：${fillNpcSlot(turn.outcome.optionText, npcName)}`;
    }
    const outcomeStart = readerPages.length;
    for (const text of narrationPages(fillNpcSlot(turn.outcome.outcome, npcName))) {
      readerPages.push({ kind: 'narration', text });
    }
    if (readerPages.length === outcomeStart) {
      readerPages.push({ kind: 'narration', text: '……' });
    }
    readerPhase = 'result';
    readerIndex = outcomeStart;
    stopReaderSkip();
    renderAdventureCheck(turn.outcome.check);
    clear(eventResultDeltas);
    if (turn.outcome.cultivationGain > 0) {
      const qiName = QI_LABELS[qiForEvent(turn.event)];
      eventResultDeltas.append(
        make('span', 'event-delta', `${qiName}灵气 +${fmt(turn.outcome.cultivationGain)}`),
      );
    }
    if (turn.staminaCost > 0) {
      eventResultDeltas.append(
        make('span', 'event-delta', `体力 -${turn.staminaCost}`),
      );
    }
    for (const item of turn.granted) {
      if (item.kind !== 'technique') continue;
      const name = findTechnique(item.techniqueId)?.name ?? item.techniqueId;
      eventResultDeltas.append(make('span', 'event-delta', `获得功法「${name}」`));
    }
    for (const itemId of turn.grantedItems) {
      const name = findConsumable(itemId)?.name ?? itemId;
      eventResultDeltas.append(make('span', 'event-delta', `获得〈${name}〉`));
    }
    for (const flag of turn.outcome.plotFlags) {
      if (flag.trim().length === 0) continue;
      eventResultDeltas.append(make('span', 'event-delta', `剧情标记「${flag}」`));
    }
    Array.from(eventResultDeltas.children).forEach((child, idx) => {
      (child as HTMLElement).style.setProperty('--i', String(idx));
    });
    renderReader();
  }

  function afterUpdate(character: MvpCharacter): void {
    renderGame(character);
    if (canBreakthrough(character)) {
      log('修为已足，可以尝试突破。', 'good');
    }
  }

  async function resolveEvent(event: GameEvent, optionIndex: number): Promise<void> {
    try {
      const turn = await state.app.resolveEvent(event, optionIndex);
      const flags =
        turn.outcome.plotFlags.length > 0
          ? `（剧情标记：${turn.outcome.plotFlags.join('、')}）`
          : '';
      log(
        lianxiLogText({
          title: turn.event.title,
          landName: findLocationByName(turn.event.location)?.name ?? '未知灵地',
          qiLabel: QI_LABELS[qiForEvent(turn.event)],
          qiGain: turn.outcome.cultivationGain,
          flags,
          week: weekOfDay(turn.character.time.day),
        }),
        'good',
      );
      const techniqueNames = turn.granted.flatMap((item) =>
        item.kind === 'technique'
          ? [findTechnique(item.techniqueId)?.name ?? item.techniqueId]
          : [],
      );
      if (techniqueNames.length > 0) {
        log(`获得功法：「${techniqueNames.join('、')}」，已放入背包。`, 'good');
      }
      if (turn.duplicates.length > 0) {
        const names = turn.duplicates
          .map((id) => findTechnique(id)?.name ?? id)
          .join('、');
        log(`已拥有「${names}」，重复掉落已忽略。`, 'muted');
      }
      showEventResult(turn);
      eventStage.triggerOutcome(turn.outcome.tier);
      afterUpdate(turn.character);
      qiField.pulse('event');
      if (turn.outcome.cultivationGain > 0) {
        const qiName = QI_LABELS[qiForEvent(turn.event)];
        floatDelta(qiHost, `+${fmt(turn.outcome.cultivationGain)} ${qiName}灵气`, 'jade');
      }
      if (turn.staminaCost > 0) {
        floatDelta(vitalStamina, `-${turn.staminaCost} 体力`, 'blood');
      }
    } catch (error) {
      logError(error);
    }
  }

  async function doAbsorb(): Promise<void> {
    if (state.character === null || state.awaitingChoice || state.storyOpen) return;
    try {
      const turn = await state.app.absorb();
      if (turn.blocked) {
        log(
          turn.blockedReason === 'stamina'
            ? '体力不足，先打坐恢复'
            : turn.blockedReason === 'qi'
              ? '没有能化的灵气，闭关打坐修为 +0，未耗时间。'
              : '没有功法，灵气散于经脉（修为 +0，未耗时间）。',
          'bad',
        );
        afterUpdate(turn.character);
        qiField.pulse('fail');
        tremor(commandDeck);
        return;
      }
      const tail = turn.capped ? '（已至修为上限）' : '';
      log(
        `闭关打坐：灵气按功法五种比例化成修为 +${fmt(turn.gain)}${tail}，第 ${weekOfDay(turn.character.time.day)} 周`,
      );
      afterUpdate(turn.character);
      qiField.pulse('absorb');
      if (turn.gain > 0) floatDelta(vitalCultivation, `+${fmt(turn.gain)} 修为`, 'gold');
      if (turn.summary !== undefined) {
        showAbsorb(turn.summary, turn.capped);
      }
    } catch (error) {
      logError(error);
    }
  }

  async function doRest(): Promise<void> {
    if (state.character === null || state.awaitingChoice || state.storyOpen) return;
    try {
      const turn = await state.app.rest();
      log(
        turn.gained === 0
          ? `打坐：体力已满，第 ${weekOfDay(turn.character.time.day)} 周`
          : `打坐：体力 +${fmt(turn.gained)}，第 ${weekOfDay(turn.character.time.day)} 周`,
      );
      afterUpdate(turn.character);
      qiField.pulse('rest');
      if (turn.gained > 0) floatDelta(vitalStamina, `+${fmt(turn.gained)} 体力`, 'jade');
      showRest(turn.summary);
    } catch (error) {
      logError(error);
    }
  }

  /** 使用背包里的一件消耗品。名称与效果说明取自消耗品库。 */
  async function useInventoryItem(uid: string): Promise<void> {
    if (state.character === null || state.awaitingChoice) return;
    const item = state.character.inventory.find((entry) => entry.uid === uid);
    const def =
      item !== undefined && item.kind === 'consumable'
        ? findConsumable(item.itemId)
        : null;
    try {
      const turn = await state.app.useItem(uid);
      const name = def?.name ?? '消耗品';
      log(`使用「${name}」：${consumableEffectText(turn.effect)}`, 'good');
      afterUpdate(turn.character);
      if (turn.effect.kind === 'stamina') {
        qiField.pulse('rest');
        floatDelta(vitalStamina, `+${turn.effect.amount} 体力`, 'jade');
      } else if (turn.effect.kind === 'cultivation') {
        qiField.pulse('absorb');
        floatDelta(vitalCultivation, `+${turn.effect.amount} 修为`, 'gold');
      }
    } catch (error) {
      logError(error);
    }
  }

  async function doBreakthrough(): Promise<void> {
    if (state.character === null || state.awaitingChoice || state.storyOpen) return;
    const before = stageLabel(state.character.realm, state.character.stage);
    try {
      const turn = await state.app.breakthrough();
      if (turn.blocked === true) {
        log('缺少破境丹，无法突破', 'bad');
        afterUpdate(turn.character);
        qiField.pulse('fail');
        tremor(commandDeck);
      } else if (turn.result.success) {
        const after = stageLabel(turn.character.realm, turn.character.stage);
        log(
          `突破成功：${before} → ${after}，修为 ${fmt(turn.character.cultivation)}`,
          'good',
        );
        afterUpdate(turn.character);
        qiField.pulse('breakthrough');
        floatDelta(vitalCultivation, '破境成', 'gold');
        showBreak(turn.summary);
      } else if (turn.result.lost > 0) {
        log(`突破失败：损失修为 ${fmt(turn.result.lost)}，可立即重试`, 'bad');
        afterUpdate(turn.character);
        qiField.pulse('fail');
        tremor(commandDeck);
        floatDelta(vitalCultivation, `-${fmt(turn.result.lost)} 修为`, 'blood');
        showBreak(turn.summary);
      } else {
        log('突破未成：先攒够修为。', 'bad');
        afterUpdate(turn.character);
        qiField.pulse('fail');
        tremor(commandDeck);
        showBreak(turn.summary);
      }
    } catch (error) {
      logError(error);
    }
  }

  async function doEvent(): Promise<void> {
    if (state.character === null || state.awaitingChoice || state.storyOpen) return;
    state.awaitingChoice = true;
    syncAdventureLock();
    try {
      const turn = await state.app.drawEvent();
      afterUpdate(turn.character);
      if (turn.event === null) {
        state.awaitingChoice = false;
        syncAdventureLock();
        return;
      }
      showEvent(turn.event, turn.partner);
    } catch (error) {
      state.awaitingChoice = false;
      syncAdventureLock();
      logError(error);
    }
  }

  async function removeCharacter(id: string): Promise<void> {
    try {
      await state.app.remove(id);
      if (state.character !== null && state.character.id === id) {
        state.character = null;
        hideEvent();
        hideAbsorb();
        hideRest();
        hideBreak();
        hideStory();
        clear(logBox);
      }
      await refreshList();
    } catch (error) {
      logError(error);
    }
  }

  function logError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    log(`出错了：${message}`, 'bad');
    listError.textContent = message;
    createError.textContent = message;
  }

  // ── 性别与年龄 ────────────────────────────────────────────
  for (let year = AGE_MIN; year <= AGE_MAX; year += 1) {
    const option = make('option', undefined, String(year));
    option.value = String(year);
    if (year === DEFAULT_AGE) option.selected = true;
    ageSelect.append(option);
  }
  ageSelect.addEventListener('change', dropStaleAvatar);
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="gender"]')) {
    radio.addEventListener('change', () => {
      dropStaleAvatar();
      syncAvatarLine();
    });
  }

  // ── 按钮绑定 ──────────────────────────────────────────────
  btnOpenCreate.addEventListener('click', () => {
    listError.textContent = '';
    createError.textContent = '';
    rolledRoots = rollWuxing();
    renderWuxingRoll();
    avatarSetName = '';
    avatarAccepted = false;
    avatarPreview.classList.add('hidden');
    avatarStatus.textContent = '';
    resetIdentity();
    syncAvatarLine();
    showScreen('create');
  });

  btnCreateBack.addEventListener('click', () => {
    showScreen('list');
  });

  btnRandomName.addEventListener('click', () => {
    createError.textContent = '';
    nameInput.value = randomDaoName();
  });

  btnRerollWuxing.addEventListener('click', () => {
    rolledRoots = rollWuxing();
    renderWuxingRoll();
  });

  btnAvatarRandom.addEventListener('click', () => {
    const line = randomAvatarLine(readIdentity().gender);
    avatarDesc.value = line;
    void paintMaster(line);
  });

  btnAvatarDesc.addEventListener('click', () => {
    void paintMaster(avatarDesc.value);
  });

  btnAvatarAccept.addEventListener('click', () => {
    if (avatarSetName === '') {
      createError.textContent = '先生成一张定妆';
      return;
    }
    avatarAccepted = true;
    avatarStatus.textContent = '已选定这张定妆。新建角色会直接用这张。';
  });

  btnCreate.addEventListener('click', () => {
    void (async () => {
      createError.textContent = '';
      const name = nameInput.value;
      if (name.trim().length === 0) {
        try {
          await state.app.create(name);
        } catch (error) {
          logError(error);
        }
        return;
      }
      setAvatarBusy(true);
      try {
        let avatarSet: string | undefined;
        const description = avatarDesc.value.trim();
        const previewReady =
          avatarSetName !== '' && !avatarPreview.classList.contains('hidden');
        if (previewReady) {
          avatarSet = avatarSetName;
        } else if (avatarAccepted && avatarSetName !== '') {
          if (GENERATE_EXPRESSIONS_ON_CREATE) {
            avatarStatus.textContent = '正在生成八种表情…';
            await requestExpressions(avatarSetName);
          }
          avatarSet = avatarSetName;
        } else if (description !== '') {
          avatarStatus.textContent = GENERATE_EXPRESSIONS_ON_CREATE
            ? '正在生成定妆和八种表情…'
            : '正在生成定妆…';
          const master = await requestMaster(description, readIdentity());
          if (GENERATE_EXPRESSIONS_ON_CREATE) {
            await requestExpressions(master.setName);
          }
          avatarSet = master.setName;
        }
        const identity = readIdentity();
        const character = await state.app.create(name, {
          spiritRoots: rolledRoots,
          avatarSet,
          gender: identity.gender,
          age: identity.age,
        });
        nameInput.value = '';
        avatarDesc.value = '';
        avatarSetName = '';
        avatarAccepted = false;
        await enterGame(character.id);
      } catch (error) {
        logError(error);
      } finally {
        setAvatarBusy(false);
      }
    })();
  });

  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') btnCreate.click();
  });

  btnAbsorb.addEventListener('click', () => {
    void doAbsorb();
  });
  btnBreakthrough.addEventListener('click', () => {
    void doBreakthrough();
  });
  btnEvent.addEventListener('click', () => {
    void doEvent();
  });
  btnStoryline.addEventListener('click', () => {
    showStoryline();
  });
  btnRest.addEventListener('click', () => {
    void doRest();
  });
  btnEventContinue.addEventListener('click', () => {
    hideEvent();
  });
  btnEventPrev.addEventListener('click', () => {
    readerPrev();
  });
  btnEventNext.addEventListener('click', () => {
    readerNext();
  });
  btnEventSkip.addEventListener('click', () => {
    readerSkip();
  });
  eventPage.addEventListener('click', () => {
    if (readerTimer !== 0) {
      stopReaderSkip();
      return;
    }
    readerNext();
  });
  window.addEventListener('keydown', (event) => {
    if (eventModal.classList.contains('hidden')) return;
    if (event.key === 'ArrowLeft') {
      readerPrev();
      event.preventDefault();
    } else if (event.key === 'ArrowRight') {
      readerNext();
      event.preventDefault();
    }
  });
  btnAbsorbClose.addEventListener('click', () => {
    hideAbsorb();
  });
  btnAbsorbReplay.addEventListener('click', () => {
    absorbStage.replay();
  });
  btnRestClose.addEventListener('click', () => {
    hideRest();
  });
  btnRestReplay.addEventListener('click', () => {
    restStage.replay();
  });
  btnBreakClose.addEventListener('click', () => {
    hideBreak();
  });
  btnBreakReplay.addEventListener('click', () => {
    breakStage.replay();
  });
  btnStoryClose.addEventListener('click', () => {
    hideStory();
  });
  btnStoryReplay.addEventListener('click', () => {
    storyStage.replay();
  });
  btnNpcClose.addEventListener('click', () => {
    closeNpc();
  });
  el<HTMLButtonElement>('btn-back').addEventListener('click', () => {
    if (state.awaitingChoice || state.absorbOpen || state.restOpen || state.breakOpen || state.storyOpen) return;
    void (async () => {
      await state.app.leave();
      state.character = null;
      hideEvent();
      hideAbsorb();
      hideRest();
      hideBreak();
      hideStory();
      await refreshList();
    })();
  });
  // ── 启动：优先恢复上次的角色 ──────────────────────────────
  try {
    const resumed = await state.app.resume();
    await refreshList();
    if (resumed !== null) {
      await enterGame(resumed.id);
    }
  } catch (error) {
    logError(error);
    await refreshList().catch(() => undefined);
  }
}

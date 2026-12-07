/**
 * 历练检定的灵纹尺。
 *
 * 尺上四段是大成、成功、失手、大败。灵珠先落在掷点，再按阳减阴滑到落点。
 * 滑过的距离是心性把结果推开了多少，珠边的余量是离下一档还有多远。
 */

import { PERSONALITY_TIER_LINES } from '../data/balance.ts';
import type { AdventureCheck, OutcomeTier } from '../systems/personality.ts';
import { tierLabel } from '../systems/personality.ts';

const LINE_HUGE = PERSONALITY_TIER_LINES.hugeSuccess;
const LINE_SUCCESS = PERSONALITY_TIER_LINES.success;
const LINE_FAILURE = PERSONALITY_TIER_LINES.failure;

const PHASES = ['is-draw', 'is-fall', 'is-slide', 'is-seal'] as const;

const ELEMENT_CLASS: Record<AdventureCheck['element'], string> = {
  金: 'is-metal',
  木: 'is-wood',
  水: 'is-water',
  火: 'is-fire',
  土: 'is-earth',
};

const BANDS: readonly { tier: OutcomeTier; label: string; from: number; to: number | null }[] = [
  { tier: 'huge-success', label: '大成', from: Number.NEGATIVE_INFINITY, to: LINE_HUGE },
  { tier: 'success', label: '成功', from: LINE_HUGE, to: LINE_SUCCESS },
  { tier: 'failure', label: '失手', from: LINE_SUCCESS, to: LINE_FAILURE },
  { tier: 'huge-failure', label: '大败', from: LINE_FAILURE, to: null },
];

export interface OracleBand {
  tier: OutcomeTier;
  label: string;
  left: number;
  width: number;
  active: boolean;
  hint: string;
}

export interface OracleTick {
  value: number;
  left: number;
}

export interface OracleLayout {
  domainLo: number;
  domainHi: number;
  rollPct: number;
  landPct: number;
  trailLeft: number;
  trailWidth: number;
  trailOrigin: 'left center' | 'right center';
  marginLeft: number;
  marginWidth: number;
  bands: OracleBand[];
  ticks: OracleTick[];
  yangWidth: number;
  yinWidth: number;
}

export interface OracleView {
  aria: string;
  fall: string;
  slide: string;
  seal: string;
  verse: string;
  qi: string;
  still: boolean;
  close: boolean;
  elementClass: string;
  tier: OutcomeTier;
  /** 灵珠滑动的毫秒数。心性推得越远，滑得越久。 */
  travelMs: number;
}

const plays = new WeakMap<HTMLElement, number[]>();

function num(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function cssPct(value: number): string {
  return `${Math.round(value * 100) / 100}%`;
}

function pct(value: number, lo: number, hi: number): number {
  const span = hi - lo;
  if (!(span > 0)) return 0;
  const raw = ((value - lo) / span) * 100;
  return Math.min(100, Math.max(0, raw));
}

/** 可见尺面盖住 0–100、掷点和落点，两边再留一截，珠子不贴边。 */
export function oracleDomain(roll: number, adjusted: number): { lo: number; hi: number } {
  const lo0 = Math.min(0, roll, adjusted);
  const hi0 = Math.max(100, roll, adjusted);
  const span = Math.max(1, hi0 - lo0);
  const pad = Math.max(4, span * 0.06);
  return { lo: lo0 - pad, hi: hi0 + pad };
}

/** 离最近一道档线还有多远。大成、大败只看内侧那一道。 */
export function nearestGap(adjusted: number, tier: OutcomeTier): number {
  if (tier === 'huge-success') return LINE_HUGE - adjusted;
  if (tier === 'huge-failure') return adjusted - LINE_FAILURE;
  if (tier === 'success') return Math.min(adjusted - LINE_HUGE, LINE_SUCCESS - adjusted);
  return Math.min(adjusted - LINE_SUCCESS, LINE_FAILURE - adjusted);
}

function marginEnds(adjusted: number, tier: OutcomeTier): { from: number; to: number } {
  if (tier === 'huge-success') return { from: adjusted, to: LINE_HUGE };
  if (tier === 'huge-failure') return { from: LINE_FAILURE, to: adjusted };
  if (tier === 'success') {
    const up = LINE_SUCCESS - adjusted;
    const down = adjusted - LINE_HUGE;
    return up <= down
      ? { from: adjusted, to: LINE_SUCCESS }
      : { from: LINE_HUGE, to: adjusted };
  }
  const up = LINE_FAILURE - adjusted;
  const down = adjusted - LINE_SUCCESS;
  return up <= down
    ? { from: adjusted, to: LINE_FAILURE }
    : { from: LINE_SUCCESS, to: adjusted };
}

function tone(gap: number): string {
  if (gap < 3) return '一线之隔';
  if (gap < 10) return '余量不多';
  if (gap < 25) return '余量充裕';
  return '拉开了一大截';
}

function shiftSentence(check: AdventureCheck): string {
  if (Math.abs(check.lean) < 0.05) {
    return `心性持平，灵珠停在掷点 ${num(check.roll)}。`;
  }
  if (check.lean > 0) {
    return `${check.yangWord}压过${check.yinWord}，灵珠从 ${num(check.roll)} 托到 ${num(check.adjusted)}。`;
  }
  return `${check.yinWord}压过${check.yangWord}，灵珠从 ${num(check.roll)} 拽到 ${num(check.adjusted)}。`;
}

function marginSentence(adjusted: number, tier: OutcomeTier): string {
  const gap = nearestGap(adjusted, tier);
  const said = num(gap);
  const feel = tone(gap);
  if (tier === 'huge-success') {
    return gap < 8
      ? `再高 ${said} 就落到成功，${feel}。`
      : `大成里深入 ${said}，${feel}。`;
  }
  if (tier === 'huge-failure') {
    return gap < 8
      ? `再低 ${said} 就能拉回失手，${feel}。`
      : `大败里深入 ${said}，${feel}。`;
  }
  if (tier === 'success') {
    const up = LINE_SUCCESS - adjusted;
    const down = adjusted - LINE_HUGE;
    if (up <= down) return `再高 ${num(up)} 就落到失手，${tone(up)}。`;
    return `再低 ${num(down)} 就进入大成。距失手还有 ${num(up)}。`;
  }
  const up = LINE_FAILURE - adjusted;
  const down = adjusted - LINE_SUCCESS;
  if (up <= down) return `再高 ${num(up)} 就落到大败，${tone(up)}。`;
  return `再低 ${num(down)} 就拉回成功。距大败还有 ${num(up)}。`;
}

function factorText(factor: number): string {
  return factor === 0.25 ? '0.25' : num(factor);
}

function sealStep(tier: OutcomeTier, adjusted: number): string {
  const gap = nearestGap(adjusted, tier);
  const label = tierLabel(tier);
  if (tier === 'huge-success' || tier === 'huge-failure') {
    return gap < 8 ? `${label} · 贴线 ${num(gap)}` : `${label} · 深入 ${num(gap)}`;
  }
  return `${label} · 余 ${num(gap)}`;
}

export function layoutOracle(check: AdventureCheck): OracleLayout {
  const domain = oracleDomain(check.roll, check.adjusted);
  const { lo, hi } = domain;
  const rollPct = pct(check.roll, lo, hi);
  const landPct = pct(check.adjusted, lo, hi);
  const ends = marginEnds(check.adjusted, check.tier);
  const marginA = pct(ends.from, lo, hi);
  const marginB = pct(ends.to, lo, hi);
  const peak = Math.max(check.yang, check.yin, 1);
  const bands = BANDS.map((band) => {
    const from = band.from === Number.NEGATIVE_INFINITY ? lo : band.from;
    const to = band.to === null ? hi : band.to;
    const left = pct(from, lo, hi);
    const right = pct(to, lo, hi);
    const hint =
      band.to === null
        ? `${LINE_FAILURE} 及以上`
        : band.from === Number.NEGATIVE_INFINITY
          ? `小于 ${band.to}`
          : `${band.from} 至 ${band.to} 之间`;
    return {
      tier: band.tier,
      label: band.label,
      left,
      width: Math.max(0, right - left),
      active: band.tier === check.tier,
      hint,
    };
  });
  return {
    domainLo: lo,
    domainHi: hi,
    rollPct,
    landPct,
    trailLeft: Math.min(rollPct, landPct),
    trailWidth: Math.abs(landPct - rollPct),
    trailOrigin: landPct < rollPct ? 'right center' : 'left center',
    marginLeft: Math.min(marginA, marginB),
    marginWidth: Math.abs(marginB - marginA),
    bands,
    ticks: [LINE_HUGE, LINE_SUCCESS, LINE_FAILURE].map((value) => ({
      value,
      left: pct(value, lo, hi),
    })),
    yangWidth: (check.yang / peak) * 100,
    yinWidth: (check.yin / peak) * 100,
  };
}

export function describeOracle(check: AdventureCheck): OracleView {
  const still = Math.abs(check.lean) < 0.05;
  const verse = `${shiftSentence(check)}落入「${tierLabel(check.tier)}」。${marginSentence(check.adjusted, check.tier)}`;
  const qi = `灵气 ${num(check.baseGain)} × ${factorText(check.factor)} = ${num(check.gain)}`;
  const slide = still
    ? '心性持平'
    : check.lean > 0
      ? `${check.yangWord}托 ${num(check.lean)}`
      : `${check.yinWord}拽 ${num(-check.lean)}`;
  const travelMs = still ? 280 : Math.round(Math.min(1400, 520 + Math.abs(check.lean) * 16));
  return {
    aria: `${check.element}行检定。${verse}${qi}`,
    fall: `落子 ${num(check.roll)}`,
    slide,
    seal: sealStep(check.tier, check.adjusted),
    verse,
    qi,
    still,
    close: nearestGap(check.adjusted, check.tier) < 8,
    elementClass: ELEMENT_CLASS[check.element],
    tier: check.tier,
    travelMs,
  };
}

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className !== undefined && className.length > 0) made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function stop(host: HTMLElement): void {
  const ids = plays.get(host);
  if (ids === undefined) return;
  for (const id of ids) window.clearTimeout(id);
  plays.delete(host);
}

/** 从头再演一遍。结果页露出来时，以及按下「再看」时调用。 */
export function playOracle(host: HTMLElement): void {
  stop(host);
  for (const name of PHASES) host.classList.remove(name);
  if (prefersReducedMotion()) {
    for (const name of PHASES) host.classList.add(name);
    return;
  }
  void host.offsetWidth;
  const travel = Number(host.dataset.travel);
  const slideMs = Number.isFinite(travel) ? travel : 900;
  const ids = [
    window.setTimeout(() => host.classList.add('is-draw'), 40),
    window.setTimeout(() => host.classList.add('is-fall'), 400),
    window.setTimeout(() => host.classList.add('is-slide'), 860),
    window.setTimeout(() => host.classList.add('is-seal'), 860 + slideMs + 90),
  ];
  plays.set(host, ids);
}

export function clearOracle(host: HTMLElement): void {
  stop(host);
  delete host.dataset.played;
  delete host.dataset.travel;
  delete host.dataset.tier;
  host.className = 'event-check hidden';
  host.removeAttribute('aria-label');
  host.style.removeProperty('--travel');
  host.replaceChildren();
}

/** 把一次检定画成灵纹尺。动画等到结果露出来再放。 */
export function mountOracle(host: HTMLElement, check: AdventureCheck): void {
  stop(host);
  const view = describeOracle(check);
  const layout = layoutOracle(check);
  host.className = `event-check oracle ${view.elementClass}${view.close ? ' is-close' : ''}${view.still ? ' is-still' : ''}`;
  host.dataset.tier = view.tier;
  host.dataset.travel = String(view.travelMs);
  delete host.dataset.played;
  host.style.setProperty('--travel', `${view.travelMs}ms`);
  host.setAttribute('aria-label', view.aria);

  const head = node('div', 'oracle-head');
  head.setAttribute('aria-hidden', 'true');
  head.append(node('span', 'oracle-mark', check.element));

  const poles = node('div', 'oracle-poles');
  for (const pole of [
    { side: 'is-yang', name: check.yangWord, value: check.yang, width: layout.yangWidth },
    { side: 'is-yin', name: check.yinWord, value: check.yin, width: layout.yinWidth },
  ]) {
    const row = node('div', `oracle-pole ${pole.side}`);
    row.append(node('span', 'oracle-pole-name', pole.name));
    const bar = node('span', 'oracle-pole-bar');
    const fill = node('i');
    fill.style.setProperty('--w', cssPct(pole.width));
    bar.append(fill);
    row.append(bar, node('span', 'oracle-pole-num', num(pole.value)));
    poles.append(row);
  }
  head.append(poles);

  const replay = node('button', 'oracle-replay', '再看');
  replay.type = 'button';
  replay.addEventListener('click', (event) => {
    event.stopPropagation();
    playOracle(host);
  });
  head.append(replay);

  const steps = node('div', 'oracle-steps');
  steps.setAttribute('aria-hidden', 'true');
  steps.append(
    node('span', 'oracle-step is-fall', view.fall),
    node('span', 'oracle-step is-slide', view.slide),
    node('span', 'oracle-step is-seal', view.seal),
  );

  const ruler = node('div', 'oracle-ruler');
  ruler.setAttribute('aria-hidden', 'true');
  ruler.style.setProperty('--roll', cssPct(layout.rollPct));
  ruler.style.setProperty('--land', cssPct(layout.landPct));
  ruler.style.setProperty('--trail-left', cssPct(layout.trailLeft));
  ruler.style.setProperty('--trail-width', cssPct(layout.trailWidth));
  ruler.style.setProperty('--trail-origin', layout.trailOrigin);
  ruler.style.setProperty('--margin-left', cssPct(layout.marginLeft));
  ruler.style.setProperty('--margin-width', cssPct(layout.marginWidth));

  const bands = node('div', 'oracle-bands');
  for (const band of layout.bands) {
    const piece = node('div', `oracle-band is-${band.tier}${band.active ? ' is-on' : ''}`);
    piece.style.left = cssPct(band.left);
    piece.style.width = cssPct(band.width);
    piece.title = band.hint;
    bands.append(piece);
  }
  ruler.append(bands);

  const ticks = node('div', 'oracle-ticks');
  for (const tick of layout.ticks) {
    const mark = node('span', 'oracle-tick');
    mark.style.left = cssPct(tick.left);
    mark.append(node('b', '', String(tick.value)));
    ticks.append(mark);
  }
  ruler.append(ticks, node('div', 'oracle-trail'), node('div', 'oracle-margin'), node('div', 'oracle-ghost'), node('div', 'oracle-bead'));

  const axis = node('div', 'oracle-axis');
  axis.setAttribute('aria-hidden', 'true');
  axis.append(node('span', '', '阳托 · 大成'), node('span', '', '阴拽 · 大败'));

  const names = node('div', 'oracle-names');
  names.setAttribute('aria-hidden', 'true');
  for (const band of layout.bands) {
    if (band.width < 11) continue;
    const item = node('span', band.active ? `is-${band.tier} is-on` : `is-${band.tier}`, band.label);
    item.style.left = cssPct(band.left + band.width / 2);
    item.title = band.hint;
    names.append(item);
  }

  const verse = node('p', 'oracle-verse', view.verse);
  const qi = node('p', 'oracle-qi', view.qi);

  host.replaceChildren(head, steps, ruler, names, axis, verse, qi);
}

/**
 * 浮生背后的灵气粒子。只画气氛，不接点击。
 * 数量跟灵气池走。离开浮生或标签进后台时停。
 */

import { QI_KEYS, emptyQi } from '../systems/qi.ts';
import type { QiKey, QiPool } from '../systems/qi.ts';

export const QI_FIELD_CAP = 36;

export type QiPulseKind = 'absorb' | 'breakthrough' | 'fail' | 'event' | 'rest';

export interface QiPulse {
  kind: QiPulseKind;
  age: number;
  duration: number;
}

export const PULSE_DURATION: Record<QiPulseKind, number> = {
  absorb: 1.15,
  breakthrough: 1.65,
  fail: 0.72,
  event: 0.9,
  rest: 1.0,
};

const PULSE_COLOR: Record<QiPulseKind, readonly [number, number, number]> = {
  absorb: [176, 126, 38],
  breakthrough: [196, 142, 34],
  fail: [184, 68, 52],
  event: [44, 134, 96],
  rest: [44, 118, 164],
};

export function createPulse(kind: QiPulseKind): QiPulse {
  return { kind, age: 0, duration: PULSE_DURATION[kind] };
}

export function stepPulse(pulse: QiPulse | null, dt: number): QiPulse | null {
  if (pulse === null) return null;
  const age = pulse.age + Math.max(0, dt);
  if (age >= pulse.duration) return null;
  return { ...pulse, age };
}

/** 脉冲强度曲线：快起慢收，值域 [0, 1]。 */
export function pulseStrength(pulse: QiPulse | null): number {
  if (pulse === null || pulse.duration <= 0) return 0;
  const t = Math.min(1, Math.max(0, pulse.age / pulse.duration));
  return Math.sin(Math.pow(t, 0.72) * Math.PI);
}

const REST_METAL = 4;
const REST_VOID = 2;

const COLOR: Record<QiKey, readonly [number, number, number]> = {
  metal: [184, 138, 48],
  wood: [52, 138, 92],
  water: [52, 122, 174],
  fire: [194, 78, 56],
  earth: [162, 114, 48],
  void: [130, 124, 116],
  chaos: [132, 92, 186],
};

export interface Mote {
  key: QiKey;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  /** 轻摆的相位。旧粒子没有也行。 */
  phase?: number;
}

/** 每种灵气要几颗。池空时只留几颗淡的，避免一进浮生就满屏。 */
export function moteCounts(qi: QiPool): Record<QiKey, number> {
  const counts = {} as Record<QiKey, number>;
  for (const key of QI_KEYS) counts[key] = 0;
  const total = QI_KEYS.reduce((sum, key) => sum + Math.max(0, qi[key]), 0);
  if (total <= 0) {
    counts.metal = REST_METAL;
    counts.void = REST_VOID;
    return counts;
  }
  let used = 0;
  for (const key of QI_KEYS) {
    const amount = Math.max(0, qi[key]);
    if (amount <= 0) continue;
    const count = Math.min(10, Math.max(1, Math.round(amount / 4)));
    counts[key] = count;
    used += count;
  }
  if (used <= QI_FIELD_CAP) return counts;
  const scale = QI_FIELD_CAP / used;
  let left = QI_FIELD_CAP;
  for (const key of QI_KEYS) {
    if (counts[key] === 0) continue;
    const next = Math.max(1, Math.floor(counts[key] * scale));
    counts[key] = Math.min(next, left);
    left -= counts[key];
  }
  return counts;
}

export function stepMote(
  mote: Mote,
  width: number,
  height: number,
  dt: number,
  pulse: QiPulse | null = null,
): void {
  const sway = mote.phase === undefined ? 0 : Math.sin(mote.phase) * 6;
  let fx = 0;
  let fy = 0;
  const strength = pulseStrength(pulse);
  if (pulse !== null && strength > 0 && width > 0 && height > 0) {
    const cx = width * 0.5;
    const cy = height * 0.24;
    const dx = cx - mote.x;
    const dy = cy - mote.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (pulse.kind === 'absorb') {
      // 轻柔内敛：向案头上方聚拢并略带回旋
      const pull = 34 * strength;
      fx = (dx / dist) * pull - (dy / dist) * (12 * strength);
      fy = (dy / dist) * pull + (dx / dist) * (12 * strength);
    } else if (pulse.kind === 'breakthrough') {
      // 破境气散：向外舒展
      const push = 48 * strength;
      fx = -(dx / dist) * push;
      fy = -(dy / dist) * push - 10 * strength;
    } else if (pulse.kind === 'rest') {
      fy = -16 * strength;
    } else if (pulse.kind === 'fail') {
      fx = Math.sin((mote.phase ?? 0) * 8) * 18 * strength;
    }
  }
  mote.x += (mote.vx + fx) * dt;
  mote.y += (mote.vy + fy) * dt + sway * dt;
  if (mote.phase !== undefined) mote.phase += dt * (0.45 + strength * 0.7);
  const pad = mote.r + 2;
  if (mote.x < -pad) mote.x = width + pad;
  if (mote.x > width + pad) mote.x = -pad;
  if (mote.y < -pad) mote.y = height + pad;
  if (mote.y > height + pad) mote.y = -pad;
}

function spawn(key: QiKey, width: number, height: number, random: () => number): Mote {
  const speed = 3 + random() * 6;
  const angle = random() * Math.PI * 2;
  return {
    key,
    x: random() * width,
    y: random() * height,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed - (2 + random() * 5),
    r: 1.5 + random() * 2.1,
    a: 0.16 + random() * 0.2,
    phase: random() * Math.PI * 2,
  };
}

/** 把现有粒子收成目标数量。多的删，少的补。 */
export function reconcileMotes(
  motes: Mote[],
  counts: Record<QiKey, number>,
  width: number,
  height: number,
  random: () => number,
): Mote[] {
  const next: Mote[] = [];
  const kept: Record<QiKey, number> = {} as Record<QiKey, number>;
  for (const key of QI_KEYS) kept[key] = 0;
  for (const mote of motes) {
    if (kept[mote.key] >= counts[mote.key]) continue;
    kept[mote.key] += 1;
    next.push(mote);
  }
  for (const key of QI_KEYS) {
    while (kept[key] < counts[key]) {
      next.push(spawn(key, Math.max(width, 1), Math.max(height, 1), random));
      kept[key] += 1;
    }
  }
  return next;
}

const HALO_PX = 64;
const haloCache = new Map<string, HTMLCanvasElement>();
let veilCache: { w: number; h: number; canvas: HTMLCanvasElement } | null = null;

/** 七种灵气各备一张光晕。动画帧里只贴这张图。 */
export function prepareQiHalos(): void {
  if (typeof document === 'undefined') return;
  for (const key of QI_KEYS) ensureHalo(COLOR[key]);
}

function ensureHalo(rgb: readonly [number, number, number]): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const id = `${rgb[0]},${rgb[1]},${rgb[2]}`;
  const hit = haloCache.get(id);
  if (hit !== undefined) return hit;
  const sprite = document.createElement('canvas');
  sprite.width = HALO_PX;
  sprite.height = HALO_PX;
  const ctx = sprite.getContext('2d');
  if (ctx === null) return null;
  const c = HALO_PX / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.42)`);
  glow.addColorStop(0.4, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.12)`);
  glow.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  haloCache.set(id, sprite);
  return sprite;
}

/** 底纱按画布尺寸备一张。尺寸没变就沿用。 */
export function prepareQiVeil(width: number, height: number): void {
  if (width < 2 || height < 2 || typeof document === 'undefined') return;
  if (veilCache !== null && veilCache.w === width && veilCache.h === height) return;
  const sprite = document.createElement('canvas');
  sprite.width = Math.max(1, Math.round(width));
  sprite.height = Math.max(1, Math.round(height));
  const ctx = sprite.getContext('2d');
  if (ctx === null) return;
  const veil = ctx.createRadialGradient(
    width * 0.5,
    height * 0.22,
    0,
    width * 0.5,
    height * 0.35,
    Math.max(width, height) * 0.65,
  );
  veil.addColorStop(0, 'rgba(196, 152, 68, 0.070)');
  veil.addColorStop(0.42, 'rgba(64, 138, 116, 0.045)');
  veil.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, sprite.width, sprite.height);
  veilCache = { w: width, h: height, canvas: sprite };
}

export function drawMotes(
  context: CanvasRenderingContext2D,
  motes: readonly Mote[],
  width: number,
  height: number,
  pulse: QiPulse | null = null,
): void {
  context.clearRect(0, 0, width, height);
  const strength = pulseStrength(pulse);
  if (veilCache !== null && veilCache.w === width && veilCache.h === height) {
    context.drawImage(veilCache.canvas, 0, 0, width, height);
  }

  if (pulse !== null && strength > 0.01) {
    const [pr, pg, pb] = PULSE_COLOR[pulse.kind];
    const progress = Math.min(1, pulse.age / Math.max(0.01, pulse.duration));
    const cx = width * 0.5;
    const cy = height * 0.24;
    const mistRadius = Math.max(width, height) * (0.38 + progress * 0.24);
    const mist = context.createRadialGradient(cx, cy, 0, cx, cy, mistRadius);
    const peak = pulse.kind === 'breakthrough' ? 0.14 : 0.085;
    mist.addColorStop(0, `rgba(${pr}, ${pg}, ${pb}, ${(peak * strength).toFixed(3)})`);
    mist.addColorStop(0.55, `rgba(${pr}, ${pg}, ${pb}, ${(peak * 0.35 * strength).toFixed(3)})`);
    mist.addColorStop(1, `rgba(${pr}, ${pg}, ${pb}, 0)`);
    context.fillStyle = mist;
    context.fillRect(0, 0, width, height);

    if (pulse.kind === 'breakthrough' || pulse.kind === 'absorb') {
      const ringR =
        pulse.kind === 'breakthrough'
          ? 24 + progress * Math.min(width, height) * 0.44
          : Math.min(width, height) * (0.34 - progress * 0.22);
      if (ringR > 6) {
        context.save();
        context.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, ${(0.24 * strength).toFixed(3)})`;
        context.lineWidth = pulse.kind === 'breakthrough' ? 1.6 : 1.1;
        context.beginPath();
        context.arc(cx, cy, ringR, 0, Math.PI * 2);
        context.stroke();
        context.restore();
      }
    }
  }

  for (const mote of motes) {
    const [r, g, b] = COLOR[mote.key];
    const boost = 1 + strength * 0.45;
    const halo = mote.r * (7 + strength * 2.4);
    const sprite = ensureHalo(COLOR[mote.key]);
    if (sprite !== null) {
      context.save();
      context.globalAlpha = Math.min(1, mote.a * boost);
      context.drawImage(sprite, mote.x - halo, mote.y - halo, halo * 2, halo * 2);
      context.restore();
    }
    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.min(0.92, (mote.a + 0.22) * boost).toFixed(3)})`;
    context.beginPath();
    context.arc(mote.x, mote.y, mote.r * (1 + strength * 0.18), 0, Math.PI * 2);
    context.fill();
  }
}

export interface QiField {
  setQi(qi: QiPool): void;
  pulse(kind: QiPulseKind): void;
  setRunning(running: boolean): void;
  /** 卷轴盖住浮生时暂停。关掉再接着走，不把「还在角色页」清掉。 */
  setPaused(paused: boolean): void;
  stop(): void;
}

/** 绑到一块画布。宿主不可见、卷轴盖住或标签在后台时不申请帧。 */
export function attachQiField(canvas: HTMLCanvasElement, host: HTMLElement): QiField {
  const context = canvas.getContext('2d');
  let qi = emptyQi();
  let motes: Mote[] = [];
  let activePulse: QiPulse | null = null;
  let running = false;
  let paused = false;
  let frame = 0;
  let last = 0;
  const random = Math.random;

  let width = 0;
  let height = 0;
  let appliedDpr = 0;

  prepareQiHalos();

  function prefersReducedMotion(): boolean {
    return typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function canRun(): boolean {
    return running && !paused && !document.hidden && context !== null;
  }

  function applySize(nextWidth: number, nextHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(0, Math.round(nextWidth));
    const h = Math.max(0, Math.round(nextHeight));
    if (w === width && h === height && dpr === appliedDpr && canvas.width !== 0) return;
    width = w;
    height = h;
    appliedDpr = dpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (context !== null) context.setTransform(dpr, 0, 0, dpr, 0, 0);
    prepareQiVeil(width, height);
  }

  function paint(time: number): void {
    frame = 0;
    if (!canRun() || context === null) return;
    if (width < 2 || height < 2) return;
    if (prefersReducedMotion()) {
      motes = reconcileMotes(motes, moteCounts(qi), width, height, random);
      drawMotes(context, motes, width, height, null);
      return;
    }
    const dt = last === 0 ? 0.016 : Math.min(0.05, (time - last) / 1000);
    last = time;
    activePulse = stepPulse(activePulse, dt);
    motes = reconcileMotes(motes, moteCounts(qi), width, height, random);
    for (const mote of motes) stepMote(mote, width, height, dt, activePulse);
    drawMotes(context, motes, width, height, activePulse);
    frame = window.requestAnimationFrame(paint);
  }

  function kick(): void {
    if (!canRun() || frame !== 0) return;
    last = 0;
    frame = window.requestAnimationFrame(paint);
  }

  function halt(): void {
    if (frame !== 0) window.cancelAnimationFrame(frame);
    frame = 0;
  }

  const onHide = (): void => {
    if (document.hidden) {
      halt();
      return;
    }
    kick();
  };
  document.addEventListener('visibilitychange', onHide);

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => {
        const box = entries[0]?.contentRect;
        if (box === undefined) return;
        applySize(box.width, box.height);
        kick();
      })
    : null;
  observer?.observe(host);
  applySize(host.clientWidth, host.clientHeight);

  return {
    setQi(next) {
      qi = next;
      kick();
    },
    pulse(kind) {
      if (prefersReducedMotion()) return;
      activePulse = createPulse(kind);
      kick();
    },
    setRunning(next) {
      running = next;
      if (running) kick();
      else {
        activePulse = null;
        halt();
      }
    },
    setPaused(next) {
      paused = next;
      if (paused) halt();
      else kick();
    },
    stop() {
      running = false;
      paused = false;
      activePulse = null;
      halt();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onHide);
    },
  };
}

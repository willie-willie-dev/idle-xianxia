/**
 * 历练与闭关打坐的卷轴动画舞台。
 *
 * 底层是宋画工笔山水/静坐场景图（带轻缓推镜呼吸），
 * 顶层是 60fps Canvas 灵气粒子与周天光轮叠加：
 * - 闭关打坐：按本次实际吸收的灵气种类，从四周旋入打坐者丹田，汇成金莲光环与上升修为星火。
 * - 打坐：同一套周天光轮与旋聚，锚在竹院调息的新画上，青玉回气汇入膝上。
 * - 突破：云台引雷的新画上，金光旋入身躯，成则金莲炸开，败则光轮转暗。
 * - 故事线：宝库三宝的新画上，金尘缓缓绕着铜镜，这一拍不结算。
 * - 历练：按灵地五行呈现对应天象（金芒 / 翠叶 / 灵雾水纹 / 火星 / 尘金 / 空环 / 紫金涡流），
 *   并在玩家做出选择后响应大成 / 成功 / 失手 / 大败的粒子爆发。
 */

import type { QiConvertLine, QiKey } from '../systems/qi.ts';
import type { AdventureTier } from '../types.ts';

export type SceneKey = 'meditate' | 'rest' | 'breakthrough' | 'story' | QiKey;

export interface SceneParticle {
  kind: 'spiral' | 'ambient' | 'burst';
  qiKey: QiKey;
  /** 归一化或像素位置（ambient/burst 用 0..1 归一化坐标）。 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 螺旋粒子用的极坐标参数。 */
  angle: number;
  radius: number;
  startRadius: number;
  angularSpeed: number;
  delay: number;
  life: number;
  maxLife: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface MeditateStageOptions {
  qiLines?: readonly QiConvertLine[];
  caption?: string;
}

export interface RestStageOptions {
  /** 本次实际回复的体力，用来决定回气粒子的多少。 */
  gained?: number;
  caption?: string;
}

export interface BreakthroughStageOptions {
  success?: boolean;
  caption?: string;
}

export interface LianxiStageOptions {
  qiKey: QiKey;
  caption?: string;
}

export interface SceneStageController {
  showMeditate(options: MeditateStageOptions): void;
  showRest(options: RestStageOptions): void;
  showBreakthrough(options: BreakthroughStageOptions): void;
  showStory(options?: { caption?: string }): void;
  showLianxi(options: LianxiStageOptions): void;
  replay(): void;
  triggerOutcome(tier?: AdventureTier): void;
  stop(): void;
}

const SCENE_URLS: Record<SceneKey, string> = {
  meditate: new URL('./scenes/scene-meditate.jpg', import.meta.url).href,
  rest: new URL('./scenes/scene-rest.jpg', import.meta.url).href,
  breakthrough: new URL('./scenes/scene-breakthrough.jpg', import.meta.url).href,
  story: new URL('./scenes/scene-story.jpg', import.meta.url).href,
  metal: new URL('./scenes/scene-metal.jpg', import.meta.url).href,
  wood: new URL('./scenes/scene-wood.jpg', import.meta.url).href,
  water: new URL('./scenes/scene-water.jpg', import.meta.url).href,
  fire: new URL('./scenes/scene-fire.jpg', import.meta.url).href,
  earth: new URL('./scenes/scene-earth.jpg', import.meta.url).href,
  void: new URL('./scenes/scene-void.jpg', import.meta.url).href,
  chaos: new URL('./scenes/scene-chaos.jpg', import.meta.url).href,
};

/** 矿物颜料色，适配亮色宣纸工笔画。 */
const QI_RGB: Record<QiKey, [number, number, number]> = {
  metal: [198, 148, 38],
  wood: [46, 146, 86],
  water: [42, 134, 186],
  fire: [212, 78, 48],
  earth: [176, 126, 46],
  void: [148, 144, 136],
  chaos: [134, 88, 198],
};

/** 闭关打坐图中修士丹田的归一化锚点（16:9 构图偏右，合掌丹田处）。 */
const MEDITATE_CENTER = { x: 0.625, y: 0.56 };

/** 打坐图中膝上手掌的归一化锚点（竹院晨景，人物偏左）。 */
export const REST_CENTER = { x: 0.4, y: 0.62 };

/** 突破图中立于云台中央的修士胸口。 */
export const BREAK_CENTER = { x: 0.5, y: 0.47 };

/** 故事线图中案上铜镜的中心。 */
export const STORY_CENTER = { x: 0.48, y: 0.58 };

export type SceneMode = 'meditate' | 'rest' | 'breakthrough' | 'story' | 'lianxi';

function spiralCenter(mode: SceneMode): { x: number; y: number } {
  if (mode === 'rest') return REST_CENTER;
  if (mode === 'breakthrough') return BREAK_CENTER;
  if (mode === 'story') return STORY_CENTER;
  if (mode === 'meditate') return MEDITATE_CENTER;
  return { x: 0.5, y: 0.52 };
}

export function sceneArtUrl(key: SceneKey): string {
  return SCENE_URLS[key];
}

export function sceneKeyForQi(key: QiKey): SceneKey {
  return key;
}

function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

const PARTICLE_PX = 64;
const particleHalos = new Map<QiKey, HTMLCanvasElement>();
let auraSprite: HTMLCanvasElement | null = null;

function ensureParticleHalo(qiKey: QiKey): HTMLCanvasElement | null {
  const hit = particleHalos.get(qiKey);
  if (hit !== undefined) return hit;
  if (typeof document === 'undefined') return null;
  const sprite = document.createElement('canvas');
  sprite.width = PARTICLE_PX;
  sprite.height = PARTICLE_PX;
  const ctx = sprite.getContext('2d');
  if (ctx === null) return null;
  const c = PARTICLE_PX / 2;
  const rgb = QI_RGB[qiKey];
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(255, 252, 238, 1)');
  glow.addColorStop(0.38, rgba(rgb, 0.85));
  glow.addColorStop(1, rgba(rgb, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  particleHalos.set(qiKey, sprite);
  return sprite;
}

function ensureAura(): HTMLCanvasElement | null {
  if (auraSprite !== null) return auraSprite;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext('2d');
  if (ctx === null) return null;
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 4, c, c, c);
  glow.addColorStop(0, 'rgba(255, 246, 206, 0.56)');
  glow.addColorStop(0.42, 'rgba(206, 152, 46, 0.28)');
  glow.addColorStop(0.75, 'rgba(42, 138, 96, 0.11)');
  glow.addColorStop(1, 'rgba(255, 248, 224, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  auraSprite = sprite;
  return sprite;
}

/** 构造闭关打坐时的旋聚灵气粒子列表（纯函数，便于单测）。 */
export function buildMeditateParticles(
  qiLines: readonly QiConvertLine[],
  rand: () => number = Math.random,
): SceneParticle[] {
  const activeKeys: QiKey[] = [];
  const totalAmount = qiLines.reduce((sum, line) => sum + Math.max(0, line.amount), 0);
  if (totalAmount > 0) {
    for (const line of qiLines) {
      if (line.amount <= 0) continue;
      const count = Math.max(4, Math.round((line.amount / totalAmount) * 44));
      for (let i = 0; i < count; i++) activeKeys.push(line.key);
    }
  }
  if (activeKeys.length === 0) {
    for (let i = 0; i < 28; i++) activeKeys.push('metal');
  }
  const capped = activeKeys.slice(0, 56);
  const particles: SceneParticle[] = capped.map((qiKey, index) => {
    const angle = (index / capped.length) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const startRadius = 0.28 + rand() * 0.34;
    return {
      kind: 'spiral',
      qiKey,
      x: MEDITATE_CENTER.x + Math.cos(angle) * startRadius,
      y: MEDITATE_CENTER.y + Math.sin(angle) * startRadius * 0.65,
      vx: 0,
      vy: 0,
      angle,
      radius: startRadius,
      startRadius,
      angularSpeed: 2.3 + rand() * 1.4,
      delay: rand() * 0.42,
      life: 0,
      maxLife: 1.05 + rand() * 0.45,
      size: 2.2 + rand() * 2.4,
      alpha: 0.72 + rand() * 0.25,
      phase: rand() * Math.PI * 2,
    };
  });
  // 额外加一批轻飘常驻的灵雾/香烟微粒，让动画收敛后画面依旧鲜活
  for (let i = 0; i < 18; i++) {
    const qiKey = capped[i % capped.length] ?? 'metal';
    particles.push({
      kind: 'ambient',
      qiKey,
      x: 0.1 + rand() * 0.82,
      y: 0.15 + rand() * 0.78,
      vx: (rand() - 0.45) * 0.018,
      vy: -0.022 - rand() * 0.028,
      angle: 0,
      radius: 0,
      startRadius: 0,
      angularSpeed: 0,
      delay: 0,
      life: rand() * 3,
      maxLife: 3.5 + rand() * 2,
      size: 1.5 + rand() * 2.1,
      alpha: 0.36 + rand() * 0.32,
      phase: rand() * Math.PI * 2,
    });
  }
  return particles;
}

/** 构造打坐回气的旋聚粒子（青玉为主，间以晨金与水雾）。 */
export function buildRestParticles(
  gained = 0,
  rand: () => number = Math.random,
): SceneParticle[] {
  const amount = Number.isFinite(gained) ? Math.max(0, gained) : 0;
  const count = amount <= 0 ? 24 : Math.min(52, 20 + Math.round(amount * 0.7));
  const particles: SceneParticle[] = [];
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    const startRadius = 0.22 + rand() * 0.32;
    const qiKey: QiKey = index % 6 === 0 ? 'metal' : index % 5 === 0 ? 'water' : 'wood';
    particles.push({
      kind: 'spiral',
      qiKey,
      x: REST_CENTER.x + Math.cos(angle) * startRadius,
      y: REST_CENTER.y + Math.sin(angle) * startRadius * 0.66,
      vx: 0,
      vy: 0,
      angle,
      radius: startRadius,
      startRadius,
      angularSpeed: 1.8 + rand() * 1.1,
      delay: rand() * 0.5,
      life: 0,
      maxLife: 1.15 + rand() * 0.4,
      size: 2 + rand() * 2.2,
      alpha: 0.7 + rand() * 0.26,
      phase: rand() * Math.PI * 2,
    });
  }
  for (let i = 0; i < 16; i++) {
    particles.push({
      kind: 'ambient',
      qiKey: i % 3 === 0 ? 'water' : 'wood',
      x: 0.08 + rand() * 0.84,
      y: 0.12 + rand() * 0.8,
      vx: (rand() - 0.5) * 0.012,
      vy: -0.012 - rand() * 0.018,
      angle: 0,
      radius: 0,
      startRadius: 0,
      angularSpeed: 0,
      delay: 0,
      life: rand() * 3,
      maxLife: 4 + rand() * 2,
      size: 1.4 + rand() * 1.8,
      alpha: 0.28 + rand() * 0.28,
      phase: rand() * Math.PI * 2,
    });
  }
  return particles;
}

/** 构造突破时旋向云台修士的粒子。成功偏金火，失败偏土与空。 */
export function buildBreakthroughParticles(
  success = true,
  rand: () => number = Math.random,
): SceneParticle[] {
  const count = success ? 48 : 28;
  const particles: SceneParticle[] = [];
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const startRadius = 0.18 + rand() * 0.34;
    const qiKey: QiKey = success
      ? index % 4 === 0
        ? 'fire'
        : 'metal'
      : index % 3 === 0
        ? 'void'
        : 'earth';
    particles.push({
      kind: 'spiral',
      qiKey,
      x: BREAK_CENTER.x + Math.cos(angle) * startRadius,
      y: BREAK_CENTER.y + Math.sin(angle) * startRadius * 0.66,
      vx: 0,
      vy: 0,
      angle,
      radius: startRadius,
      startRadius,
      angularSpeed: (success ? 2.4 : 1.3) + rand() * 1.2,
      delay: rand() * (success ? 0.28 : 0.55),
      life: 0,
      maxLife: (success ? 0.95 : 1.2) + rand() * 0.35,
      size: 2.1 + rand() * 2.3,
      alpha: success ? 0.78 + rand() * 0.2 : 0.45 + rand() * 0.25,
      phase: rand() * Math.PI * 2,
    });
  }
  return particles;
}

/** 构造故事线宝库里的常驻金尘。不旋聚、不爆发，因为这一拍不结算。 */
export function buildStoryParticles(rand: () => number = Math.random): SceneParticle[] {
  const particles: SceneParticle[] = [];
  for (let i = 0; i < 28; i++) {
    particles.push({
      kind: 'ambient',
      qiKey: i % 4 === 0 ? 'earth' : 'metal',
      x: 0.12 + rand() * 0.76,
      y: 0.18 + rand() * 0.7,
      vx: (rand() - 0.5) * 0.01,
      vy: -0.008 - rand() * 0.014,
      angle: rand() * Math.PI * 2,
      radius: 0.08 + rand() * 0.16,
      startRadius: 0,
      angularSpeed: 0,
      delay: 0,
      life: rand() * 3,
      maxLife: 4 + rand() * 2,
      size: 1.3 + rand() * 1.8,
      alpha: 0.32 + rand() * 0.3,
      phase: rand() * Math.PI * 2,
    });
  }
  return particles;
}

/** 构造历练灵地的常驻天象粒子列表（纯函数，便于单测）。 */
export function buildLianxiParticles(
  qiKey: QiKey,
  rand: () => number = Math.random,
): SceneParticle[] {
  const count = qiKey === 'void' ? 20 : 34;
  const particles: SceneParticle[] = [];
  for (let i = 0; i < count; i++) {
    let vx = (rand() - 0.5) * 0.026;
    let vy = -0.02 - rand() * 0.025;
    if (qiKey === 'wood') {
      vx = 0.022 + rand() * 0.028;
      vy = 0.014 + rand() * 0.022;
    } else if (qiKey === 'fire') {
      vx = (rand() - 0.5) * 0.032;
      vy = -0.045 - rand() * 0.048;
    } else if (qiKey === 'water') {
      vx = (rand() - 0.35) * 0.016;
      vy = -0.012 - rand() * 0.018;
    } else if (qiKey === 'metal') {
      vx = 0.025 + rand() * 0.02;
      vy = -0.024 - rand() * 0.02;
    } else if (qiKey === 'earth') {
      vx = 0.018 + rand() * 0.022;
      vy = (rand() - 0.5) * 0.01;
    } else if (qiKey === 'chaos') {
      const a = rand() * Math.PI * 2;
      vx = Math.cos(a) * 0.025;
      vy = Math.sin(a) * 0.018;
    }
    particles.push({
      kind: 'ambient',
      qiKey,
      x: rand(),
      y: rand(),
      vx,
      vy,
      angle: rand() * Math.PI * 2,
      radius: 0.06 + rand() * 0.32,
      startRadius: 0,
      angularSpeed: (rand() > 0.5 ? 1 : -1) * (0.45 + rand() * 0.55),
      delay: 0,
      life: rand() * 3,
      maxLife: 3 + rand() * 2.5,
      size: qiKey === 'wood' ? 3.2 + rand() * 2.6 : 1.8 + rand() * 2.4,
      alpha: 0.42 + rand() * 0.38,
      phase: rand() * Math.PI * 2,
    });
  }
  return particles;
}

/** 构造一次结果爆发粒子（历练选择完成 / 闭关汇聚圆满）。 */
export function buildOutcomeBurst(
  qiKey: QiKey,
  cx: number,
  cy: number,
  tier: AdventureTier | 'meditate-peak',
  rand: () => number = Math.random,
): SceneParticle[] {
  const positive = tier === 'huge-success' || tier === 'success' || tier === 'meditate-peak';
  const count = tier === 'huge-success' || tier === 'meditate-peak' ? 36 : positive ? 24 : 18;
  const particles: SceneParticle[] = [];
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const speed = positive ? 0.08 + rand() * 0.18 : 0.05 + rand() * 0.1;
    particles.push({
      kind: 'burst',
      qiKey: positive && i % 3 === 0 ? 'metal' : qiKey,
      x: cx + (rand() - 0.5) * 0.04,
      y: cy + (rand() - 0.5) * 0.04,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed * 0.72 - (positive ? 0.06 : -0.02),
      angle: a,
      radius: 0,
      startRadius: 0,
      angularSpeed: 0,
      delay: 0,
      life: 0,
      maxLife: 0.75 + rand() * 0.55,
      size: positive ? 2.4 + rand() * 2.6 : 1.8 + rand() * 1.8,
      alpha: positive ? 0.92 : 0.65,
      phase: rand() * Math.PI * 2,
    });
  }
  return particles;
}

/** 推进一步粒子状态（纯函数，dt 单位秒）。返回是否仍存活。 */
export function stepSceneParticle(
  particle: SceneParticle,
  dt: number,
  mode: SceneMode,
): boolean {
  if (particle.delay > 0) {
    if (dt <= particle.delay) {
      particle.delay -= dt;
      return true;
    }
    dt -= particle.delay;
    particle.delay = 0;
  }
  particle.life += dt;
  if (particle.kind === 'spiral') {
    const t = Math.min(1, particle.life / particle.maxLife);
    // 缓入加速旋向丹田中心
    const eased = 1 - Math.pow(1 - t, 2.1);
    particle.radius = particle.startRadius * (1 - eased);
    particle.angle += particle.angularSpeed * (1 + t * 1.6) * dt;
    const center = spiralCenter(mode);
    particle.x = center.x + Math.cos(particle.angle) * particle.radius;
    particle.y = center.y + Math.sin(particle.angle) * particle.radius * 0.66;
    return particle.life < particle.maxLife;
  }
  if (particle.kind === 'burst') {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 0.96;
    particle.vy *= 0.96;
    return particle.life < particle.maxLife;
  }
  // ambient 常驻粒子
  if (mode === 'lianxi' && particle.qiKey === 'chaos') {
    particle.angle += particle.angularSpeed * dt;
    particle.x = 0.5 + Math.cos(particle.angle) * particle.radius;
    particle.y = 0.5 + Math.sin(particle.angle) * particle.radius * 0.65;
    return true;
  }
  particle.x += (particle.vx + Math.sin(particle.life * 1.6 + particle.phase) * 0.008) * dt;
  particle.y += particle.vy * dt;
  if (particle.x < -0.04) particle.x = 1.04;
  if (particle.x > 1.04) particle.x = -0.04;
  if (particle.y < -0.05) particle.y = 1.05;
  if (particle.y > 1.05) particle.y = -0.05;
  return true;
}

/**
 * 挂载一个卷轴动画舞台。
 * host 内需包含 `img.scene-art`、`canvas.scene-fx`、可选 `.scene-caption`。
 */
export function createSceneStage(host: HTMLElement): SceneStageController {
  const art = host.querySelector<HTMLImageElement>('.scene-art');
  const canvas = host.querySelector<HTMLCanvasElement>('.scene-fx');
  const captionEl = host.querySelector<HTMLElement>('.scene-caption');
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let mode: SceneMode = 'lianxi';
  let activeQiKey: QiKey = 'metal';
  let lastMeditateOptions: MeditateStageOptions = {};
  let lastRestOptions: RestStageOptions = {};
  let lastBreakOptions: BreakthroughStageOptions = { success: true };
  let lastStoryCaption = '宝库 · 未开演';
  let particles: SceneParticle[] = [];
  let elapsed = 0;
  let peakBurstFired = false;
  let ringWave = 0;
  let ringColor: [number, number, number] = [214, 166, 58];
  let ringOrigin = { x: 0.5, y: 0.5 };
  let rafId = 0;
  let lastTs = 0;
  let playing = false;
  let viewW = 0;
  let viewH = 0;
  let appliedDpr = 0;
  const ctx = canvas?.getContext('2d') ?? null;

  for (const key of Object.keys(QI_RGB) as QiKey[]) ensureParticleHalo(key);
  ensureAura();

  function applySize(cssW: number, cssH: number): void {
    if (canvas === null || ctx === null) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(0, Math.round(cssW));
    const h = Math.max(0, Math.round(cssH));
    if (w === viewW && h === viewH && dpr === appliedDpr && canvas.width !== 0) return;
    viewW = w;
    viewH = h;
    appliedDpr = dpr;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => {
        const box = entries[0]?.contentRect;
        if (box === undefined) return;
        applySize(box.width, box.height);
      })
    : null;
  observer?.observe(host);

  function drawMeditateAura(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    center: { x: number; y: number },
    radiusScale = 1,
  ): void {
    const cx = center.x * w;
    const cy = center.y * h;
    const baseR = Math.min(w, h) * 0.31 * radiusScale;
    const breath = 1 + Math.sin(elapsed * 2.1) * 0.045;
    const convergeBoost = Math.exp(-Math.pow((elapsed - 1.05) / 0.45, 2));

    const aura = ensureAura();
    if (aura !== null) {
      const radius = baseR * 1.7 * (1 + convergeBoost * 0.18);
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.82 + convergeBoost * 0.18);
      ctx.drawImage(aura, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();
    }

    // 双重逆向旋转周天金环
    ctx.save();
    ctx.translate(cx, cy);
    const rOuter = baseR * breath;
    const rInner = baseR * 0.66 * (2 - breath);

    ctx.rotate(elapsed * 0.36);
    ctx.strokeStyle = `rgba(154, 108, 24, ${(0.56 + convergeBoost * 0.34).toFixed(3)})`;
    ctx.lineWidth = 1.75;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
    ctx.stroke();

    // 八方位节气刻点
    ctx.setLineDash([]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const px = Math.cos(a) * rOuter;
      const py = Math.sin(a) * rOuter;
      ctx.fillStyle = `rgba(176, 122, 24, ${(0.76 + convergeBoost * 0.24).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, i % 2 === 0 ? 3.1 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.rotate(-elapsed * 0.82);
    ctx.strokeStyle = `rgba(34, 126, 88, ${(0.48 + convergeBoost * 0.32).toFixed(3)})`;
    ctx.lineWidth = 1.35;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, rInner, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticle(
    ctx: CanvasRenderingContext2D,
    p: SceneParticle,
    w: number,
    h: number,
  ): void {
    if (p.delay > 0) return;
    const px = p.x * w;
    const py = p.y * h;
    const rgb = QI_RGB[p.qiKey];
    let alpha = p.alpha;
    if (p.kind === 'spiral') {
      const t = Math.min(1, p.life / p.maxLife);
      alpha *= Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (1 - Math.max(0, (t - 0.85) / 0.15));
      // 螺旋曳尾（高对比矿物彩流光）
      const prevAngle = p.angle - p.angularSpeed * 0.095;
      const prevR = Math.min(p.startRadius, p.radius + 0.055);
      const center = spiralCenter(mode);
      const tx = (center.x + Math.cos(prevAngle) * prevR) * w;
      const ty = (center.y + Math.sin(prevAngle) * prevR * 0.66) * h;
      ctx.strokeStyle = rgba(rgb, Math.min(1, alpha * 0.72));
      ctx.lineWidth = Math.max(1.8, p.size * 0.95);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(px, py);
      ctx.stroke();
    } else if (p.kind === 'burst') {
      const t = Math.min(1, p.life / p.maxLife);
      alpha *= 1 - t * t;
    } else {
      alpha *= 0.65 + 0.35 * Math.sin(elapsed * 2.2 + p.phase);
    }

    if (mode === 'lianxi' && p.kind === 'ambient' && p.qiKey === 'wood') {
      // 飘落竹叶形态
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.sin(elapsed * 1.8 + p.phase) * 0.7 + 0.45);
      ctx.fillStyle = rgba(rgb, alpha * 0.82);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 1.45, p.size * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (mode === 'lianxi' && p.kind === 'ambient' && p.qiKey === 'void') {
      // 空寂淡银圈环
      ctx.strokeStyle = rgba(rgb, alpha * 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, p.size * 1.8, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }

    const sprite = ensureParticleHalo(p.qiKey);
    if (sprite === null) return;
    const drawR = p.size * 2.8;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(sprite, px - drawR, py - drawR, drawR * 2, drawR * 2);
    ctx.restore();
  }

  function paintFrame(dt: number): void {
    if (canvas === null || ctx === null) return;
    const w = viewW;
    const h = viewH;
    if (w <= 1 || h <= 1) return;

    ctx.clearRect(0, 0, w, h);

    if (mode === 'meditate' || mode === 'rest' || mode === 'breakthrough' || mode === 'story') {
      const center = spiralCenter(mode);
      const broke = lastBreakOptions.success !== false;
      const radiusScale = mode === 'story' ? 0.42 : mode === 'breakthrough' ? 0.58 : 1;
      drawMeditateAura(ctx, w, h, center, radiusScale);
      if (mode !== 'story' && !peakBurstFired && elapsed >= 1.0) {
        peakBurstFired = true;
        ringWave = 0.01;
        ringColor =
          mode === 'breakthrough'
            ? broke
              ? [232, 196, 92]
              : [150, 124, 108]
            : mode === 'rest'
              ? [72, 158, 112]
              : [214, 166, 58];
        ringOrigin = { ...center };
        const burstKey: QiKey =
          mode === 'breakthrough'
            ? broke
              ? 'metal'
              : 'earth'
            : mode === 'rest'
              ? 'wood'
              : (lastMeditateOptions.qiLines?.[0]?.key ?? 'metal');
        const burst = buildOutcomeBurst(
          burstKey,
          center.x,
          center.y,
          mode === 'breakthrough' && !broke ? 'failure' : 'meditate-peak',
        );
        particles.push(...burst);
      }
    }

    // 冲击波/灵气涟漪
    if (ringWave > 0) {
      ringWave += dt * 1.15;
      if (ringWave >= 1) {
        ringWave = 0;
      } else {
        const cx = ringOrigin.x * w;
        const cy = ringOrigin.y * h;
        const maxR = Math.min(w, h) * 0.58;
        const r = ringWave * maxR;
        const fade = (1 - ringWave) * (1 - ringWave);
        ctx.strokeStyle = rgba(ringColor, fade * 0.72);
        ctx.lineWidth = 2.2 * (1 - ringWave * 0.5);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = rgba([255, 246, 212], fade * 0.65);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const alive: SceneParticle[] = [];
    for (const p of particles) {
      if (stepSceneParticle(p, dt, mode)) {
        drawParticle(ctx, p, w, h);
        alive.push(p);
      }
    }
    particles = alive;
  }

  function loop(ts: number): void {
    if (!playing || document.hidden) {
      rafId = 0;
      return;
    }
    const dt = lastTs === 0 ? 0.016 : Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    elapsed += dt;
    paintFrame(dt);
    rafId = requestAnimationFrame(loop);
  }

  function halt(): void {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function resume(): void {
    if (!playing || reduced || document.hidden || rafId !== 0) return;
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }

  function start(): void {
    halt();
    elapsed = 0;
    lastTs = 0;
    playing = true;
    applySize(host.clientWidth, host.clientHeight);
    if (reduced) {
      paintFrame(0.016);
      return;
    }
    resume();
  }

  function stop(): void {
    playing = false;
    halt();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt();
    else resume();
  });

  function triggerKenBurns(): void {
    if (art === null) return;
    art.classList.remove('is-animating');
    window.requestAnimationFrame(() => {
      art.classList.add('is-animating');
    });
  }

  function showMeditate(options: MeditateStageOptions): void {
    mode = 'meditate';
    lastMeditateOptions = options;
    activeQiKey = options.qiLines?.[0]?.key ?? 'metal';
    peakBurstFired = false;
    ringWave = 0;
    host.dataset.scene = 'meditate';
    if (art !== null) {
      art.src = sceneArtUrl('meditate');
      art.alt = '闭关打坐';
      triggerKenBurns();
    }
    if (captionEl !== null) {
      captionEl.textContent = options.caption ?? '闭关吐纳 · 引气归元';
    }
    particles = buildMeditateParticles(options.qiLines ?? []);
    start();
  }

  function showRest(options: RestStageOptions): void {
    mode = 'rest';
    lastRestOptions = options;
    activeQiKey = 'wood';
    peakBurstFired = false;
    ringWave = 0;
    host.dataset.scene = 'rest';
    if (art !== null) {
      art.src = sceneArtUrl('rest');
      art.alt = '打坐';
      triggerKenBurns();
    }
    if (captionEl !== null) {
      captionEl.textContent = options.caption ?? '竹院调息 · 回气';
    }
    particles = buildRestParticles(options.gained ?? 0);
    start();
  }

  function showBreakthrough(options: BreakthroughStageOptions): void {
    mode = 'breakthrough';
    lastBreakOptions = options;
    const success = options.success !== false;
    activeQiKey = success ? 'metal' : 'earth';
    peakBurstFired = false;
    ringWave = 0;
    host.dataset.scene = 'breakthrough';
    if (art !== null) {
      art.src = sceneArtUrl('breakthrough');
      art.alt = '突破';
      triggerKenBurns();
    }
    if (captionEl !== null) {
      captionEl.textContent = options.caption ?? (success ? '云台破境 · 金光贯顶' : '云台破境 · 雷光散去');
    }
    particles = buildBreakthroughParticles(success);
    start();
  }

  function showStory(options: { caption?: string } = {}): void {
    mode = 'story';
    lastStoryCaption = options.caption ?? '宝库 · 未开演';
    activeQiKey = 'metal';
    peakBurstFired = true;
    ringWave = 0;
    host.dataset.scene = 'story';
    if (art !== null) {
      art.src = sceneArtUrl('story');
      art.alt = '故事线';
      triggerKenBurns();
    }
    if (captionEl !== null) captionEl.textContent = lastStoryCaption;
    particles = buildStoryParticles();
    start();
  }

  function showLianxi(options: LianxiStageOptions): void {
    mode = 'lianxi';
    activeQiKey = options.qiKey;
    peakBurstFired = true;
    ringWave = 0;
    host.dataset.scene = options.qiKey;
    if (art !== null) {
      art.src = sceneArtUrl(sceneKeyForQi(options.qiKey));
      art.alt = options.caption ?? '灵地历练';
      triggerKenBurns();
    }
    if (captionEl !== null) {
      captionEl.textContent = options.caption ?? '灵地历练';
    }
    particles = buildLianxiParticles(options.qiKey);
    start();
  }

  function replay(): void {
    if (mode === 'meditate') {
      showMeditate(lastMeditateOptions);
    } else if (mode === 'rest') {
      showRest(lastRestOptions);
    } else if (mode === 'breakthrough') {
      showBreakthrough(lastBreakOptions);
    } else if (mode === 'story') {
      showStory({ caption: lastStoryCaption });
    } else {
      showLianxi({
        qiKey: activeQiKey,
        caption: captionEl?.textContent ?? undefined,
      });
    }
  }

  function triggerOutcome(tier: AdventureTier = 'success'): void {
    const center = spiralCenter(mode);
    const cx = center.x;
    const cy = center.y;
    const positive = tier === 'huge-success' || tier === 'success';
    ringWave = 0.01;
    ringOrigin = { x: cx, y: cy };
    ringColor = positive ? [208, 158, 46] : [168, 128, 118];
    particles.push(...buildOutcomeBurst(activeQiKey, cx, cy, tier));
    if (reduced) paintFrame(0.016);
  }

  return {
    showMeditate,
    showRest,
    showBreakthrough,
    showStory,
    showLianxi,
    replay,
    triggerOutcome,
    stop,
  };
}

/**
 * 历练日志一行。
 */

function trimNum(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function lianxiLogText(input: {
  title: string;
  landName: string;
  qiLabel: string;
  qiGain: number;
  flags: string;
  week: number;
}): string {
  return `历练「${input.title}」送到${input.landName}：${input.qiLabel}灵气 +${trimNum(input.qiGain)}${input.flags}，第 ${input.week} 周`;
}

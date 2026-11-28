/**
 * 头像描述的可替换词表。随机按钮从这里抽一句，再交给生成接口。
 */

const AVATAR_LINES = [
  '鹅蛋脸，杏眼，双丫髻，右侧一支青玉簪，浅紫交领道袍',
  '长脸，细长眼，高束道髻，素银簪，深青交领道袍，不添耳饰',
  '圆脸，眼尾微垂，单髻，无发饰，月白交领，衣身没有绣纹',
  '瘦脸，剑眉，短发束在脑后，无簪，玄色交领，神情沉静',
  '方脸，凤眼，双环髻，左侧一枝红绒，正红交领，金线只沿领口',
] as const;

export function randomAvatarLine(random: () => number = Math.random): string {
  const index = Math.min(AVATAR_LINES.length - 1, Math.floor(random() * AVATAR_LINES.length));
  return AVATAR_LINES[index];
}

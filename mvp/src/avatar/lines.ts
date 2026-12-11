/**
 * 头像描述的可替换词表。男女分开，随机和切换性别都从对应的一组里取。
 */

const MALE_LINES = [
  '长脸，剑眉，眉骨清楚，下颌有棱角，高束道髻，无耳饰，深青交领道袍',
  '方脸，细长眼，短发束在脑后，无簪，玄色交领，神情沉静',
  '瘦脸，眉稍平，单髻，无发饰，月白交领，衣身没有绣纹',
] as const;

const FEMALE_LINES = [
  '鹅蛋脸，杏眼，双丫髻，右侧一支青玉簪，浅紫交领道袍',
  '圆脸，眼尾微垂，单髻，无发饰，月白交领，衣身没有绣纹',
  '方脸，凤眼，双环髻，左侧一枝红绒，正红交领，金线只沿领口',
] as const;

export type AvatarGender = 'male' | 'female';

function linesFor(gender: AvatarGender): readonly string[] {
  return gender === 'female' ? FEMALE_LINES : MALE_LINES;
}

/** 切换性别时用这一句，同一性别每次都落到同一条，方便看清换过了。 */
export function avatarLineFor(gender: AvatarGender): string {
  return linesFor(gender)[0];
}

export function randomAvatarLine(
  gender: AvatarGender = 'male',
  random: () => number = Math.random,
): string {
  const lines = linesFor(gender);
  const index = Math.min(lines.length - 1, Math.floor(random() * lines.length));
  return lines[index];
}

/** 空道号时用的修仙名。短、具体，不超过输入框的 12 字。 */
const DAO_NAMES = [
  '云中鹤',
  '孤鸿',
  '听雨楼',
  '青冥子',
  '疏影',
  '晚舟',
  '拾月',
  '寒江',
  '栖梧',
  '问剑',
  '浮生',
  '照水',
  '归云',
  '听松',
  '凌虚',
  '南风',
  '抱朴',
  '清商',
  '望舒',
  '白鹿',
] as const;

/** 从名册里抽一个道号。`random` 返回 [0, 1)。 */
export function randomDaoName(random: () => number = Math.random): string {
  const index = Math.floor(random() * DAO_NAMES.length);
  return DAO_NAMES[Math.min(DAO_NAMES.length - 1, Math.max(0, index))] ?? '云中鹤';
}

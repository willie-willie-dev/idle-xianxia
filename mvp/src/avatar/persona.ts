/**
 * 把头像描述、性别、年龄收成一条气质，交给生成脚本的 --persona。
 * 性别和年龄写进同一句，定妆和八表情都读这句。
 */

import { resolveAge, resolveGender } from '../identity.ts';
import type { Gender } from '../types.ts';

export function avatarPersona(description: string, gender: Gender, age: number): string {
  const text = description.trim();
  const side = resolveGender(gender);
  const years = resolveAge(age);
  const look = side === 'male'
    ? '性别：男性。成年男子，男相，眉骨清楚，下颌有棱角，不要女相，不要女性身体'
    : '性别：女性。成年女子，女相，不要胡须，不要男性身体';
  return `${look}。${text}。年龄：${years}岁。`;
}

/**
 * 建号时选定的性别和年龄。老存档缺字段时用默认值，显式非法值则拒绝建号。
 */

import type { Gender } from './types.ts';

export const DEFAULT_GENDER: Gender = 'male';
export const DEFAULT_AGE = 18;
export const AGE_MIN = 16;
export const AGE_MAX = 80;

export function genderLabel(gender: Gender): string {
  return gender === 'female' ? '女性' : '男性';
}

/** 缺省为男性。写了就必须是 male 或 female。 */
export function resolveGender(value: unknown): Gender {
  if (value === undefined) return DEFAULT_GENDER;
  if (value === 'male' || value === 'female') return value;
  throw new Error('性别无效');
}

/** 缺省 18 岁。写了就必须是范围内的整数。 */
export function resolveAge(value: unknown): number {
  if (value === undefined) return DEFAULT_AGE;
  if (typeof value === 'number' && Number.isInteger(value) && value >= AGE_MIN && value <= AGE_MAX) {
    return value;
  }
  throw new Error(`年龄必须是${AGE_MIN}到${AGE_MAX}的整数`);
}

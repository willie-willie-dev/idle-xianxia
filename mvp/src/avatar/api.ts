/** 建号页调用本机头像接口。图片不进存档，只拿套装名。 */

import type { Gender } from '../types.ts';

export interface AvatarMaster {
  setName: string;
  description: string;
  masterUrl: string;
}

export interface AvatarSet {
  setName: string;
  files: string[];
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const payload = text.length === 0 ? null : JSON.parse(text);
  if (!res.ok) {
    const message =
      payload !== null && typeof payload === 'object' && typeof payload.error === 'string'
        ? payload.error
        : `头像接口失败：${res.status}`;
    throw new Error(message);
  }
  return payload as T;
}

/** 定妆。走生成脚本的 generations。性别和年龄一并交给气质。 */
export function requestMaster(
  description: string,
  identity: { gender: Gender; age: number },
): Promise<AvatarMaster> {
  return postJson<AvatarMaster>('/api/game/avatars/master', {
    description,
    gender: identity.gender,
    age: identity.age,
  });
}

/** 八表情。走生成脚本的 edits，套装名不变。 */
export function requestExpressions(setName: string): Promise<AvatarSet> {
  return postJson<AvatarSet>('/api/game/avatars/expressions', { setName });
}

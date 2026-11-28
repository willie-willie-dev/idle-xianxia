/**
 * 存储层：远程存档。角色经本机服务写入 dengxian_mvp。
 * 规则仍在客户端；这里只搬运已经建好的 MvpCharacter。
 */
import type {
  CharacterSummary,
  CreateCharacterInput,
  MvpCharacter,
} from '../types.ts';
import {
  buildCharacter,
  withDefaults,
  type CharacterRepository,
} from './repository.ts';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const text = await res.text();
  const body = text.length === 0 ? null : JSON.parse(text);
  if (!res.ok) {
    const message =
      body !== null && typeof body === 'object' && typeof body.error === 'string'
        ? body.error
        : `存档接口失败：${res.status}`;
    throw new Error(message);
  }
  return body as T;
}

export class RemoteCharacterRepository implements CharacterRepository {
  async ping(): Promise<void> {
    await request<{ characters: CharacterSummary[] }>('/api/saves');
  }

  async list(): Promise<CharacterSummary[]> {
    const body = await request<{ characters: CharacterSummary[] }>('/api/saves');
    return body.characters;
  }

  async get(id: string): Promise<MvpCharacter | null> {
    const res = await fetch(`/api/saves/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404) return null;
    const text = await res.text();
    const body = text.length === 0 ? null : JSON.parse(text);
    if (!res.ok) {
      const message =
        body !== null && typeof body === 'object' && typeof body.error === 'string'
          ? body.error
          : `存档接口失败：${res.status}`;
      throw new Error(message);
    }
    return withDefaults(body as MvpCharacter);
  }

  async create(input: CreateCharacterInput): Promise<MvpCharacter> {
    const character = buildCharacter(input);
    return request<MvpCharacter>(`/api/saves/${encodeURIComponent(character.id)}`, {
      method: 'PUT',
      body: JSON.stringify(character),
    }).then((saved) => withDefaults(saved));
  }

  async update(id: string, patch: Partial<MvpCharacter>): Promise<MvpCharacter> {
    const current = await this.get(id);
    if (current === null) throw new Error(`角色不存在：${id}`);
    const next: MvpCharacter = {
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
    };
    const saved = await request<MvpCharacter>(`/api/saves/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(next),
    });
    return withDefaults(saved);
  }

  async remove(id: string): Promise<void> {
    await request(`/api/saves/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async getActiveId(): Promise<string | null> {
    const body = await request<{ id: string | null }>('/api/saves/active');
    return typeof body.id === 'string' ? body.id : null;
  }

  async setActiveId(id: string | null): Promise<void> {
    await request('/api/saves/active', {
      method: 'PUT',
      body: JSON.stringify({ id }),
    });
  }
}

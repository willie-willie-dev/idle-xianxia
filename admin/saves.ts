/**
 * 游戏存档：经本机 3306 隧道写入 dengxian_mvp。
 * 整份角色放在 character_saves.document，当前角色 id 放在 save_meta。
 */
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

const ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), '..');
const ENV_PATH = path.join(ROOT, 'mvp', '.env');

let pool: mysql.Pool | null = null;
let ready: Promise<void> | null = null;

function readEnv(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  const text = fs.readFileSync(file, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
  return out;
}

function db() {
  if (pool !== null) return pool;
  const env = readEnv(ENV_PATH);
  const user = env.DB_USER ?? '';
  const password = env.DB_PASSWORD ?? '';
  const database = env.DB_NAME ?? '';
  if (user.length === 0 || password.length === 0 || password === 'CHANGE_ME' || database.length === 0) {
    throw Object.assign(new Error('数据库配置还是占位符，不能写入存档'), { status: 503 });
  }
  pool = mysql.createPool({
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 4,
    enableKeepAlive: true,
  });
  return pool;
}

async function ensure(): Promise<void> {
  if (ready !== null) return ready;
  ready = db()
    .query('SELECT 1')
    .then(() => undefined)
    .catch((error: unknown) => {
      ready = null;
      throw error;
    });
  return ready;
}

function asCharacter(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw Object.assign(new Error('存档必须是对象'), { status: 400 });
  }
  const doc = value as Record<string, unknown>;
  if (typeof doc.id !== 'string' || doc.id.length === 0) {
    throw Object.assign(new Error('存档缺少 id'), { status: 400 });
  }
  if (typeof doc.name !== 'string' || doc.name.trim().length === 0) {
    throw Object.assign(new Error('存档缺少名字'), { status: 400 });
  }
  return doc;
}

function parseDocument(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') return asCharacter(JSON.parse(value));
  return asCharacter(value);
}

/** 旧的三槽存档收成一槽：第一槽有功法就留下，否则用后面第一个非空槽。 */
function collapseDocument(doc: Record<string, unknown>): Record<string, unknown> {
  const raw = doc.techniques;
  const ids = Array.isArray(raw)
    ? raw.map((item) => (typeof item === 'string' && item.length > 0 ? item : null))
    : [];
  const slotOne = ids[0] ?? null;
  const fallback = ids.find((id) => id !== null) ?? null;
  return {
    ...doc,
    techniques: [slotOne !== null ? slotOne : fallback],
    activeSlot: 0,
  };
}

function summaryOf(doc: Record<string, unknown>): Record<string, unknown> {
  const time = doc.time;
  const day =
    time !== null && typeof time === 'object' && !Array.isArray(time) && typeof (time as { day?: unknown }).day === 'number'
      ? (time as { day: number }).day
      : 1;
  return {
    id: doc.id,
    name: doc.name,
    realm: doc.realm,
    stage: doc.stage,
    cultivation: doc.cultivation,
    stamina: doc.stamina,
    staminaMax: doc.staminaMax,
    day,
    createdAt: doc.createdAt,
  };
}

async function activeId(): Promise<string | null> {
  const [rows] = await db().query<mysql.RowDataPacket[]>(
    'SELECT meta_value FROM save_meta WHERE meta_key = ?',
    ['activeId'],
  );
  const value = rows[0]?.meta_value;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export async function listSaves(): Promise<{ status: number; body: unknown }> {
  await ensure();
  const [rows] = await db().query<mysql.RowDataPacket[]>(
    'SELECT document FROM character_saves ORDER BY updated_at DESC',
  );
  const characters = rows.map((row) => summaryOf(parseDocument(row.document)));
  characters.sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  return { status: 200, body: { characters, activeId: await activeId() } };
}

export async function getSave(id: string): Promise<{ status: number; body: unknown }> {
  await ensure();
  const [rows] = await db().query<mysql.RowDataPacket[]>(
    'SELECT document FROM character_saves WHERE id = ?',
    [id],
  );
  if (rows.length === 0) return { status: 404, body: { error: '角色不存在' } };
  return { status: 200, body: collapseDocument(parseDocument(rows[0].document)) };
}

export async function putSave(id: string, raw: unknown): Promise<{ status: number; body: unknown }> {
  await ensure();
  const doc = collapseDocument(asCharacter(raw));
  if (doc.id !== id) return { status: 400, body: { error: '路径 id 与存档 id 不一致' } };
  const name = String(doc.name).slice(0, 80);
  const updated = typeof doc.updatedAt === 'number' ? doc.updatedAt : Date.now();
  await db().query(
    `INSERT INTO character_saves (id, name, document, updated_at)
     VALUES (?, ?, CAST(? AS JSON), ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), document = VALUES(document), updated_at = VALUES(updated_at)`,
    [id, name, JSON.stringify(doc), updated],
  );
  return { status: 200, body: doc };
}

export async function deleteSave(id: string): Promise<{ status: number; body: unknown }> {
  await ensure();
  await db().query('DELETE FROM character_saves WHERE id = ?', [id]);
  await db().query(
    'UPDATE save_meta SET meta_value = NULL WHERE meta_key = ? AND meta_value = ?',
    ['activeId', id],
  );
  return { status: 200, body: { ok: true } };
}

export async function getActiveSave(): Promise<{ status: number; body: unknown }> {
  await ensure();
  return { status: 200, body: { id: await activeId() } };
}

export async function setActiveSave(raw: unknown): Promise<{ status: number; body: unknown }> {
  await ensure();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { status: 400, body: { error: '请求体必须是对象' } };
  }
  const id = (raw as { id?: unknown }).id;
  if (id !== null && typeof id !== 'string') {
    return { status: 400, body: { error: 'id 必须是字符串或 null' } };
  }
  await db().query(
    `INSERT INTO save_meta (meta_key, meta_value) VALUES ('activeId', ?)
     ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)`,
    [id],
  );
  return { status: 200, body: { id } };
}

import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3210';

test('游戏页返回登仙 · MVP', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>登仙 · MVP<\/title>/);
});

test('后台页可以打开', async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>登仙 · Admin<\/title>/);
});

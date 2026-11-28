import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3210';

test('游戏页返回登仙 · MVP，并带上玩家循环入口', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>登仙 · MVP<\/title>/);
  assert.match(html, /id="btn-random-name"/);
  assert.match(html, /id="btn-create"/);
  assert.match(html, />闭关打坐</);
  assert.match(html, /id="btn-rest"/);
  assert.match(html, /id="btn-event"/);
  assert.match(html, /id="btn-breakthrough"/);
});

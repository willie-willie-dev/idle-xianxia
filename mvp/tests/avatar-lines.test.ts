import assert from 'node:assert/strict';
import { test } from 'node:test';

import { avatarLineFor, randomAvatarLine } from '../src/avatar/lines.ts';

test('默认头像描述按性别分开', () => {
  const male = avatarLineFor('male');
  const female = avatarLineFor('female');
  assert.notEqual(male, female);
  assert.match(male, /剑眉/);
  assert.doesNotMatch(male, /双丫髻|杏眼|凤眼/);
  assert.match(female, /双丫髻/);
  assert.equal(randomAvatarLine('male', () => 0), male);
  assert.equal(randomAvatarLine('female', () => 0), female);
  assert.doesNotMatch(randomAvatarLine('male', () => 0.99), /双丫髻|杏眼|凤眼/);
});

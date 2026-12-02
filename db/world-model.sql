-- 意图：写入极小世界的第一套设定。七块灵地，以及种子 1 抽出的灵植、灵兽、神器。
-- 每条都带着已经定下的颜色、形态、性子，并挂在一块灵地上。事件生成以后读这套，不再临场现编。
-- 请在 dengxian_mvp 上执行。

CREATE TABLE spirit_lands (
  id VARCHAR(32) NOT NULL,
  name VARCHAR(16) NOT NULL,
  dominant VARCHAR(16) NOT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE world_beings (
  world_seed INT NOT NULL,
  being_key VARCHAR(32) NOT NULL,
  kind ENUM('plant', 'beast', 'artifact') NOT NULL,
  name VARCHAR(32) NOT NULL,
  land_id VARCHAR(32) NOT NULL,
  color VARCHAR(64) NOT NULL,
  form VARCHAR(128) NOT NULL,
  nature VARCHAR(255) NOT NULL,
  PRIMARY KEY (world_seed, being_key),
  CONSTRAINT fk_world_being_land FOREIGN KEY (land_id) REFERENCES spirit_lands (id)
);

INSERT INTO spirit_lands (id, name, dominant) VALUES
  ('metal-vein', '金脉', 'metal'),
  ('wood-grove', '青林', 'wood'),
  ('spirit-spring', '灵泉', 'water'),
  ('volcano', '火山', 'fire'),
  ('earth-field', '厚土', 'earth'),
  ('void-rift', '空寂', 'void'),
  ('chaos-sea', '混沌', 'chaos');

INSERT INTO world_beings (world_seed, being_key, kind, name, land_id, color, form, nature) VALUES
  (1, 'mogen', 'plant', '墨根止渴藤', 'spirit-spring', '藤墨色', '沿井栏垂下来', '叶能吸潮，离了水一夜就卷边。'),
  (1, 'kongxin', 'plant', '空心兰', 'void-rift', '花近乎透明', '一茎直立，没有叶子', '花里没有香，折断之后什么也不留。'),
  (1, 'qingzhen', 'plant', '青针草', 'wood-grove', '针叶青绿', '一丛竖在雾里', '针尖见血即合，合上之后不再张开。'),
  (1, 'molin', 'beast', '墨鳞蛟', 'spirit-spring', '鳞墨色', '只有一臂长', '离水就喘，人影覆到水面它就沉下去。'),
  (1, 'hundunshou', 'beast', '混沌兽', 'chaos-sea', '毛色随光变', '四肢不对称', '上一息靠近，下一息躲开，没有认准的人。'),
  (1, 'tuming', 'beast', '土鸣', 'earth-field', '皮色如土', '圆，几乎没有颈', '不动时像一块土，被翻出来才露出眼。'),
  (1, 'jiping', 'artifact', '汲水瓶', 'spirit-spring', '釉色水青', '小口鼓腹', '只盛得住刚汲上的那一桶，放下超过一刻，水就回到井里。'),
  (1, 'kongling', 'artifact', '空铃', 'void-rift', '铃身透明', '没有铃舌', '摇起来没有声音，人却会忘了刚才要做的事。'),
  (1, 'changming', 'artifact', '长明灯', 'earth-field', '铜座，灯芯短', '一盏，油壶是另件', '吃进灯油才把夜里的灵气收成一缕。油不进芯，这一缕不回头。');

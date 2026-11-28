-- 升级草图，不要在服务器上执行。
-- 一条事件 = 共同经过 + 十种性格说法 + 成功/失败两种检定说法。
-- 括弧和检定原因不入库，结算时拼出来。
-- 档线和倍数是全局的：掷点 − (阳 − 阴)。
--   <15 大成 ×2，<45 成功 ×1，<75 失手 ×0.5，否则大败 ×0.25。
-- 大成、成功用成功说法；失手、大败用失败说法。档名写进括弧，两档可以共用一句正文。

CREATE TABLE personality_faces (
  element ENUM('fire', 'water', 'wood', 'metal', 'earth') NOT NULL,
  side ENUM('yang', 'yin') NOT NULL,
  word VARCHAR(16) NOT NULL,
  PRIMARY KEY (element, side)
);

CREATE TABLE check_tiers (
  tier ENUM('huge-success', 'success', 'failure', 'huge-failure') NOT NULL,
  check_side ENUM('success', 'failure') NOT NULL,
  label VARCHAR(8) NOT NULL,
  line_below TINYINT NULL,
  cultivation_factor DECIMAL(4, 2) NOT NULL,
  PRIMARY KEY (tier)
);

CREATE TABLE events (
  id VARCHAR(64) NOT NULL,
  kind ENUM('story', 'daily') NOT NULL,
  realm ENUM('炼气', '筑基', '金丹') NOT NULL,
  stage ENUM('前期', '中期', '后期') NOT NULL,
  title VARCHAR(128) NOT NULL,
  body TEXT NOT NULL,
  days TINYINT NULL,
  PRIMARY KEY (id)
);

CREATE TABLE event_options (
  event_id VARCHAR(64) NOT NULL,
  option_index TINYINT NOT NULL,
  text VARCHAR(255) NOT NULL,
  outcome TEXT NOT NULL,
  cultivation_gain DECIMAL(8, 2) NOT NULL,
  stamina_cost INT NULL,
  plot_flag VARCHAR(64) NULL,
  item_grants JSON NULL,
  technique_grants JSON NULL,
  PRIMARY KEY (event_id, option_index),
  CONSTRAINT chk_event_option_index CHECK (option_index BETWEEN 0 AND 2),
  CONSTRAINT fk_event_option
    FOREIGN KEY (event_id) REFERENCES events (id)
);

-- 每个选项 10 行：五行 × 阳阴。line 是这种性格下不同的那一句。
CREATE TABLE event_option_personality (
  event_id VARCHAR(64) NOT NULL,
  option_index TINYINT NOT NULL,
  element ENUM('fire', 'water', 'wood', 'metal', 'earth') NOT NULL,
  side ENUM('yang', 'yin') NOT NULL,
  line VARCHAR(255) NOT NULL,
  PRIMARY KEY (event_id, option_index, element, side),
  CONSTRAINT fk_option_personality_face
    FOREIGN KEY (element, side) REFERENCES personality_faces (element, side),
  CONSTRAINT fk_option_personality
    FOREIGN KEY (event_id, option_index)
    REFERENCES event_options (event_id, option_index)
);

-- 每个选项 2 行：成功一句，失败一句。
CREATE TABLE event_option_checks (
  event_id VARCHAR(64) NOT NULL,
  option_index TINYINT NOT NULL,
  check_side ENUM('success', 'failure') NOT NULL,
  line VARCHAR(255) NOT NULL,
  PRIMARY KEY (event_id, option_index, check_side),
  CONSTRAINT fk_option_check
    FOREIGN KEY (event_id, option_index)
    REFERENCES event_options (event_id, option_index)
);

-- 一次实际历练。shown_text 是当时拼好的整段，避免以后改文案把旧记录改掉。
CREATE TABLE event_plays (
  id BIGINT NOT NULL AUTO_INCREMENT,
  character_id VARCHAR(64) NOT NULL,
  event_id VARCHAR(64) NOT NULL,
  option_index TINYINT NOT NULL,
  element ENUM('fire', 'water', 'wood', 'metal', 'earth') NOT NULL,
  side ENUM('yang', 'yin') NOT NULL,
  tier ENUM('huge-success', 'success', 'failure', 'huge-failure') NOT NULL,
  roll TINYINT NOT NULL,
  lean DECIMAL(8, 2) NOT NULL,
  adjusted DECIMAL(8, 2) NOT NULL,
  shown_text TEXT NOT NULL,
  played_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_play_option
    FOREIGN KEY (event_id, option_index)
    REFERENCES event_options (event_id, option_index)
);

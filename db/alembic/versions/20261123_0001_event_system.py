"""事件系统：共同经过、十种性格、成败两种检定说法。

Revision ID: 20261123_0001
Revises:
Create Date: 2026-11-23

"""

from typing import Sequence, Union

from alembic import op

revision: str = "20261123_0001"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE personality_faces (
          element ENUM('fire', 'water', 'wood', 'metal', 'earth') NOT NULL,
          side ENUM('yang', 'yin') NOT NULL,
          word VARCHAR(16) NOT NULL,
          PRIMARY KEY (element, side)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE check_tiers (
          tier ENUM('huge-success', 'success', 'failure', 'huge-failure') NOT NULL,
          check_side ENUM('success', 'failure') NOT NULL,
          label VARCHAR(8) NOT NULL,
          line_below TINYINT NULL,
          cultivation_factor DECIMAL(4, 2) NOT NULL,
          PRIMARY KEY (tier)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE events (
          id VARCHAR(64) NOT NULL,
          kind ENUM('story', 'daily') NOT NULL,
          realm ENUM('炼气', '筑基', '金丹') NOT NULL,
          stage ENUM('前期', '中期', '后期') NOT NULL,
          title VARCHAR(128) NOT NULL,
          body TEXT NOT NULL,
          days TINYINT NULL,
          PRIMARY KEY (id)
        )
        """
    )
    op.execute(
        """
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
        )
        """
    )
    op.execute(
        """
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
        )
        """
    )
    op.execute(
        """
        CREATE TABLE event_option_checks (
          event_id VARCHAR(64) NOT NULL,
          option_index TINYINT NOT NULL,
          check_side ENUM('success', 'failure') NOT NULL,
          line VARCHAR(255) NOT NULL,
          PRIMARY KEY (event_id, option_index, check_side),
          CONSTRAINT fk_option_check
            FOREIGN KEY (event_id, option_index)
            REFERENCES event_options (event_id, option_index)
        )
        """
    )
    op.execute(
        """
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
        )
        """
    )
    op.execute(
        """
        INSERT INTO personality_faces (element, side, word) VALUES
          ('fire', 'yang', '热血'),
          ('fire', 'yin', '贪婪'),
          ('water', 'yang', '包容'),
          ('water', 'yin', '沉溺'),
          ('wood', 'yang', '传承'),
          ('wood', 'yin', '侵夺'),
          ('metal', 'yang', '守正'),
          ('metal', 'yin', '冷酷'),
          ('earth', 'yang', '厚德'),
          ('earth', 'yin', '吝啬')
        """
    )
    op.execute(
        """
        INSERT INTO check_tiers (tier, check_side, label, line_below, cultivation_factor) VALUES
          ('huge-success', 'success', '大成', 15, 2.00),
          ('success', 'success', '成功', 45, 1.00),
          ('failure', 'failure', '失手', 75, 0.50),
          ('huge-failure', 'failure', '大败', NULL, 0.25)
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS event_plays")
    op.execute("DROP TABLE IF EXISTS event_option_checks")
    op.execute("DROP TABLE IF EXISTS event_option_personality")
    op.execute("DROP TABLE IF EXISTS event_options")
    op.execute("DROP TABLE IF EXISTS events")
    op.execute("DROP TABLE IF EXISTS check_tiers")
    op.execute("DROP TABLE IF EXISTS personality_faces")

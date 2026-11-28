"""Alembic 环境。连库地址从 mvp/.env 或进程环境读取，不写进仓库。"""

from logging.config import fileConfig
from pathlib import Path
from urllib.parse import quote_plus

from alembic import context
from sqlalchemy import engine_from_config, pool

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = None


def database_url() -> str:
    values: dict[str, str] = {}
    env_path = Path(__file__).resolve().parents[2] / "mvp" / ".env"
    if env_path.is_file():
        for raw in env_path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()

    def pick(name: str, fallback: str) -> str:
        import os

        return os.environ.get(name) or values.get(name) or fallback

    user = quote_plus(pick("DB_USER", "dengxian_app"))
    password = quote_plus(pick("DB_PASSWORD", "CHANGE_ME"))
    host = pick("DB_HOST", "127.0.0.1")
    port = pick("DB_PORT", "3306")
    name = pick("DB_NAME", "dengxian_mvp")
    return f"mysql+pymysql://{user}:{password}@{host}:{port}/{name}"


def run_migrations_offline() -> None:
    context.configure(
        url=database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = database_url()
    connectable = engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

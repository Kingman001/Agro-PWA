from logging.config import fileConfig
from alembic import context
from sqlalchemy import engine_from_config, pool

from app.core.config import get_settings
from app.core.database import Base

# Import all models so Alembic autogenerate detects full schema
import app.modules.auth_rbac.models  # noqa: F401
import app.modules.orgs_hubs.models  # noqa: F401
import app.modules.farmers.models  # noqa: F401
import app.modules.farms_gis.models  # noqa: F401
import app.modules.crops_seasons.models  # noqa: F401
import app.modules.field_ops.models  # noqa: F401
import app.modules.inventory.models  # noqa: F401
import app.modules.programmes.models  # noqa: F401
import app.modules.media.models  # noqa: F401
import app.modules.reporting_audit.models  # noqa: F401
import app.modules.sync.models  # noqa: F401

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

settings = get_settings()
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL)
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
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

"""Persist actual probe start time so edits cannot bypass the cooldown."""

import sqlalchemy as sa
from alembic import op

revision = "20e7f124c102"
down_revision = "82e8f89b46cc"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("monitors", sa.Column("last_started_at", sa.DateTime(), nullable=True))


def downgrade():
    op.drop_column("monitors", "last_started_at")

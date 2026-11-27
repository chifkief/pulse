"""Run on the server: python -m app.owner_id owner@example.com. Prints only the UUID."""

import sys

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import User

if __name__ == "__main__":
    with SessionLocal() as db:
        identity = db.scalar(select(User.id).where(User.email == sys.argv[1].lower()))
        if not identity:
            raise SystemExit("Account not found; register first.")
        print(identity)

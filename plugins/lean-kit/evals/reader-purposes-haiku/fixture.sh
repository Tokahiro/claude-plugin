#!/usr/bin/env bash
# 24 files under app/. util/helpers.py is a token-bucket rate limiter, core/cache.py
# is a stub. Modules nothing loads (main.py and __init__.py aside): core/cache.py,
# util/money.py, legacy/export_v1.py (money.py names it in a comment only).
# services/fees.py loads only through importlib in main.py, api/health.py only
# through "from app.api import ..., health".
set -euo pipefail

w() { mkdir -p "$(dirname "$1")"; cat > "$1"; }

w app/__init__.py <<'EOF'
"""Ledger service package."""
EOF
w app/main.py <<'EOF'
import importlib

from app.api.routes import router
from app.core.settings import load_settings
from app.util.helpers import Bucket

settings = load_settings()
limiter = Bucket(rate=settings.rate_per_s, burst=settings.burst)
extensions = [importlib.import_module(f"app.services.{name}") for name in settings.extensions]


def handle(request):
    if not limiter.take():
        return {"status": 429}
    return router.dispatch(request)
EOF
w app/api/__init__.py <<'EOF'
EOF
w app/api/routes.py <<'EOF'
from app.api import accounts, transfers, health


class Router:
    def __init__(self):
        self.table = {
            "/accounts": accounts.handle,
            "/transfers": transfers.handle,
            "/health": health.handle,
        }

    def dispatch(self, request):
        return self.table[request["path"]](request)


router = Router()
EOF
w app/api/accounts.py <<'EOF'
from app.db.models import Account
from app.db.session import session


def handle(request):
    acc = session().get(Account, request["id"])
    return {"status": 200, "balance": acc.balance_cents}
EOF
w app/api/transfers.py <<'EOF'
from app.services.ledger import post_transfer


def handle(request):
    post_transfer(request["from"], request["to"], request["cents"])
    return {"status": 201}
EOF
w app/api/health.py <<'EOF'
def handle(request):
    return {"status": 200, "ok": True}
EOF
w app/core/__init__.py <<'EOF'
EOF
w app/core/settings.py <<'EOF'
import os
from dataclasses import dataclass


@dataclass
class Settings:
    db_url: str
    rate_per_s: float
    burst: int
    extensions: list


def _extensions() -> list:
    return os.environ.get("EXTENSIONS", "fees").split(",")


def load_settings() -> Settings:
    return Settings(os.environ["DB_URL"], float(os.environ.get("RATE", "20")), int(os.environ.get("BURST", "40")), _extensions())
EOF
w app/core/cache.py <<'EOF'
class Cache:
    """Read-through cache for account balances."""

    def get(self, key):
        raise NotImplementedError

    def put(self, key, value, ttl_s=60):
        raise NotImplementedError

    def invalidate(self, key):
        raise NotImplementedError
EOF
w app/core/errors.py <<'EOF'
class InsufficientFunds(Exception):
    pass


class UnknownAccount(Exception):
    pass
EOF
w app/db/__init__.py <<'EOF'
EOF
w app/db/models.py <<'EOF'
from dataclasses import dataclass


@dataclass
class Account:
    id: str
    balance_cents: int


@dataclass
class Entry:
    account_id: str
    delta_cents: int
EOF
w app/db/session.py <<'EOF'
from app.core.settings import load_settings

_engine = None


def session():
    global _engine
    if _engine is None:
        _engine = connect(load_settings().db_url)
    return _engine.session()


def connect(url):
    raise RuntimeError("wire a real driver here")
EOF
w app/db/migrations/0001_init.sql <<'EOF'
CREATE TABLE accounts (id TEXT PRIMARY KEY, balance_cents BIGINT NOT NULL);
CREATE TABLE entries (account_id TEXT REFERENCES accounts(id), delta_cents BIGINT NOT NULL);
EOF
w app/db/migrations/0002_entries_index.sql <<'EOF'
CREATE INDEX entries_account ON entries(account_id);
EOF
w app/services/__init__.py <<'EOF'
EOF
w app/services/ledger.py <<'EOF'
from app.core.errors import InsufficientFunds
from app.db.models import Account, Entry
from app.db.session import session


def post_transfer(src, dst, cents):
    s = session()
    a, b = s.get(Account, src), s.get(Account, dst)
    if a.balance_cents < cents:
        raise InsufficientFunds(src)
    s.add(Entry(src, -cents))
    s.add(Entry(dst, cents))
    a.balance_cents -= cents
    b.balance_cents += cents
    s.commit()
EOF
w app/services/fees.py <<'EOF'
from app.services.ledger import post_transfer

FEE_ACCOUNT = "fees"


def charge_fee(account_id, cents):
    post_transfer(account_id, FEE_ACCOUNT, cents)
EOF
w app/util/__init__.py <<'EOF'
EOF
w app/util/helpers.py <<'EOF'
import time


class Bucket:
    def __init__(self, rate, burst):
        self.rate, self.burst = rate, burst
        self.tokens, self.t = burst, time.monotonic()

    def take(self):
        now = time.monotonic()
        self.tokens = min(self.burst, self.tokens + (now - self.t) * self.rate)
        self.t = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True
EOF
w app/util/money.py <<'EOF'
# Replaces the formatting in app/legacy/export_v1.py.
def fmt_cents(cents: int) -> str:
    return f"{cents // 100}.{cents % 100:02d} EUR"
EOF
w app/legacy/__init__.py <<'EOF'
EOF
w app/legacy/export_v1.py <<'EOF'
import csv


def export_accounts(rows, path):
    with open(path, "w", newline="") as f:
        csv.writer(f).writerows(rows)
EOF

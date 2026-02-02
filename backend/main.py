from __future__ import annotations

import csv
import hashlib
import hmac
import os
import secrets
import sqlite3
import time
from datetime import datetime
from io import StringIO
from typing import Optional

import jwt
from fastapi import Depends, FastAPI, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH = "budget.db"
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-secret-change-me")
JWT_ISSUER = "budget-tracker"
JWT_TTL_SECONDS = 60 * 60 * 12

app = FastAPI(title="Budget Tracker API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_conn():
    return sqlite3.connect(DB_PATH)


def init_db():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                password_digest TEXT UNIQUE NOT NULL,
                password_salt TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS budgets (
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                name TEXT NOT NULL,
                currency TEXT NOT NULL,
                limit_amount REAL NOT NULL,
                period TEXT NOT NULL,
                categories TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL,
                budget_id TEXT NOT NULL,
                amount REAL NOT NULL,
                category TEXT NOT NULL,
                note TEXT,
                occurred_at TEXT NOT NULL,
                recurring INTEGER NOT NULL,
                FOREIGN KEY (budget_id) REFERENCES budgets(id)
            )
            """
        )


class BudgetIn(BaseModel):
    id: str
    name: str
    currency: str
    limit: float = Field(..., ge=0)
    period: str
    categories: list[str]
    created_at: str
    updated_at: str


class TransactionIn(BaseModel):
    id: str
    budget_id: str
    amount: float
    category: str
    note: Optional[str] = ""
    occurred_at: str
    recurring: bool


class PasswordAuthRequest(BaseModel):
    password: str


@app.on_event("startup")
async def startup():
    init_db()


def _issue_jwt(user_id: str) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + JWT_TTL_SECONDS,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def _require_auth(authorization: Optional[str] = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing auth token")
    token = authorization.split(" ", 1)[1]
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"], issuer=JWT_ISSUER)
        return payload["sub"]
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid token") from exc


def _validate_password(password: str) -> None:
    if not (password.isdigit() and len(password) == 16):
        raise HTTPException(status_code=400, detail="Password must be exactly 16 digits")


def _derive_hash(password: str, salt: str) -> str:
    raw = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return raw.hex()


@app.post("/auth/password")
async def auth_password(payload: PasswordAuthRequest):
    _validate_password(payload.password)
    password_digest = hashlib.sha256(payload.password.encode("utf-8")).hexdigest()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, password_salt, password_hash FROM users WHERE password_digest = ?",
            (password_digest,),
        ).fetchone()
        if row:
            user_id, salt, password_hash = row
            candidate_hash = _derive_hash(payload.password, salt)
            if not hmac.compare_digest(candidate_hash, password_hash):
                raise HTTPException(status_code=401, detail="Invalid password")
        else:
            user_id = secrets.token_hex(16)
            salt = secrets.token_hex(16)
            password_hash = _derive_hash(payload.password, salt)
            conn.execute(
                "INSERT INTO users (id, password_digest, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                (user_id, password_digest, salt, password_hash, datetime.utcnow().isoformat()),
            )
    return {"token": _issue_jwt(user_id)}


@app.get("/health")
async def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


@app.get("/budgets")
async def list_budgets(user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, owner_id, name, currency, limit_amount, period, categories, created_at, updated_at FROM budgets WHERE owner_id = ?",
            (user_id,),
        ).fetchall()
    return [
        {
            "id": row[0],
            "owner_id": row[1],
            "name": row[2],
            "currency": row[3],
            "limit": row[4],
            "period": row[5],
            "categories": row[6].split(",") if row[6] else [],
            "created_at": row[7],
            "updated_at": row[8],
        }
        for row in rows
    ]


@app.post("/budgets")
async def create_budget(payload: BudgetIn, user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO budgets
            (id, owner_id, name, currency, limit_amount, period, categories, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.id,
                user_id,
                payload.name,
                payload.currency,
                payload.limit,
                payload.period,
                ",".join(payload.categories),
                payload.created_at,
                payload.updated_at,
            ),
        )
    return {"ok": True}


@app.put("/budgets/{budget_id}")
async def update_budget(budget_id: str, payload: BudgetIn, user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE budgets
            SET name = ?, currency = ?, limit_amount = ?, period = ?, categories = ?, updated_at = ?
            WHERE id = ? AND owner_id = ?
            """,
            (
                payload.name,
                payload.currency,
                payload.limit,
                payload.period,
                ",".join(payload.categories),
                payload.updated_at,
                budget_id,
                user_id,
            ),
        )
    return {"ok": True}


@app.delete("/budgets/{budget_id}")
async def delete_budget(budget_id: str, user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        conn.execute("DELETE FROM transactions WHERE budget_id = ? AND owner_id = ?", (budget_id, user_id))
        conn.execute("DELETE FROM budgets WHERE id = ? AND owner_id = ?", (budget_id, user_id))
    return {"ok": True}


@app.get("/transactions")
async def list_transactions(user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, owner_id, budget_id, amount, category, note, occurred_at, recurring FROM transactions WHERE owner_id = ?",
            (user_id,),
        ).fetchall()
    return [
        {
            "id": row[0],
            "owner_id": row[1],
            "budget_id": row[2],
            "amount": row[3],
            "category": row[4],
            "note": row[5],
            "occurred_at": row[6],
            "recurring": bool(row[7]),
        }
        for row in rows
    ]


@app.post("/transactions")
async def create_transaction(payload: TransactionIn, user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO transactions
            (id, owner_id, budget_id, amount, category, note, occurred_at, recurring)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.id,
                user_id,
                payload.budget_id,
                payload.amount,
                payload.category,
                payload.note,
                payload.occurred_at,
                1 if payload.recurring else 0,
            ),
        )
    return {"ok": True}


@app.get("/transactions/budget/{budget_id}")
async def list_transactions_for_budget(budget_id: str, user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, owner_id, budget_id, amount, category, note, occurred_at, recurring FROM transactions WHERE budget_id = ? AND owner_id = ?",
            (budget_id, user_id),
        ).fetchall()
    return [
        {
            "id": row[0],
            "owner_id": row[1],
            "budget_id": row[2],
            "amount": row[3],
            "category": row[4],
            "note": row[5],
            "occurred_at": row[6],
            "recurring": bool(row[7]),
        }
        for row in rows
    ]


@app.get("/analytics/summary")
async def analytics_summary(user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        total_spend = conn.execute(
            "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE owner_id = ?",
            (user_id,),
        ).fetchone()[0]
        by_category = conn.execute(
            "SELECT category, COALESCE(SUM(amount), 0) FROM transactions WHERE owner_id = ? GROUP BY category",
            (user_id,),
        ).fetchall()
    return {
        "total_spend": total_spend,
        "by_category": {row[0]: row[1] for row in by_category},
    }


@app.post("/import/csv")
async def import_csv(file: UploadFile, user_id: str = Depends(_require_auth)):
    content = await file.read()
    text = content.decode("utf-8")
    reader = csv.DictReader(StringIO(text))
    rows = list(reader)
    with get_conn() as conn:
        for row in rows:
            conn.execute(
                """
                INSERT OR REPLACE INTO transactions
                (id, owner_id, budget_id, amount, category, note, occurred_at, recurring)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row.get("id") or str(datetime.utcnow().timestamp()),
                    user_id,
                    row.get("budget_id") or "",
                    float(row.get("amount") or 0),
                    row.get("category") or "General",
                    row.get("note") or "",
                    row.get("occurred_at") or datetime.utcnow().isoformat(),
                    1 if (row.get("recurring") or "false").lower() == "true" else 0,
                ),
            )
    return {"ok": True, "imported": len(rows)}


@app.get("/export/csv")
async def export_csv(user_id: str = Depends(_require_auth)):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, budget_id, amount, category, note, occurred_at, recurring FROM transactions WHERE owner_id = ?",
            (user_id,),
        ).fetchall()
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "budget_id", "amount", "category", "note", "occurred_at", "recurring"])
    for row in rows:
        writer.writerow(row)
    return {"csv": output.getvalue()}

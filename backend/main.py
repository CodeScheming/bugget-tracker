from __future__ import annotations

import csv
import sqlite3
from datetime import datetime
from io import StringIO
from typing import Optional

from fastapi import FastAPI, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH = "budget.db"

app = FastAPI(title="Budget Tracker API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"] ,
    allow_headers=["*"],
)


def get_conn():
    return sqlite3.connect(DB_PATH)


def init_db():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS budgets (
                id TEXT PRIMARY KEY,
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


@app.on_event("startup")
async def startup():
    init_db()


@app.get("/health")
async def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


@app.get("/budgets")
async def list_budgets():
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, name, currency, limit_amount, period, categories, created_at, updated_at FROM budgets"
        ).fetchall()
    return [
        {
            "id": row[0],
            "name": row[1],
            "currency": row[2],
            "limit": row[3],
            "period": row[4],
            "categories": row[5].split(",") if row[5] else [],
            "created_at": row[6],
            "updated_at": row[7],
        }
        for row in rows
    ]


@app.post("/budgets")
async def create_budget(payload: BudgetIn):
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO budgets
            (id, name, currency, limit_amount, period, categories, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.id,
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
async def update_budget(budget_id: str, payload: BudgetIn):
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE budgets
            SET name = ?, currency = ?, limit_amount = ?, period = ?, categories = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                payload.name,
                payload.currency,
                payload.limit,
                payload.period,
                ",".join(payload.categories),
                payload.updated_at,
                budget_id,
            ),
        )
    return {"ok": True}


@app.delete("/budgets/{budget_id}")
async def delete_budget(budget_id: str):
    with get_conn() as conn:
        conn.execute("DELETE FROM transactions WHERE budget_id = ?", (budget_id,))
        conn.execute("DELETE FROM budgets WHERE id = ?", (budget_id,))
    return {"ok": True}


@app.get("/transactions")
async def list_transactions():
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, budget_id, amount, category, note, occurred_at, recurring FROM transactions"
        ).fetchall()
    return [
        {
            "id": row[0],
            "budget_id": row[1],
            "amount": row[2],
            "category": row[3],
            "note": row[4],
            "occurred_at": row[5],
            "recurring": bool(row[6]),
        }
        for row in rows
    ]


@app.post("/transactions")
async def create_transaction(payload: TransactionIn):
    with get_conn() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO transactions
            (id, budget_id, amount, category, note, occurred_at, recurring)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.id,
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
async def list_transactions_for_budget(budget_id: str):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, budget_id, amount, category, note, occurred_at, recurring FROM transactions WHERE budget_id = ?",
            (budget_id,),
        ).fetchall()
    return [
        {
            "id": row[0],
            "budget_id": row[1],
            "amount": row[2],
            "category": row[3],
            "note": row[4],
            "occurred_at": row[5],
            "recurring": bool(row[6]),
        }
        for row in rows
    ]


@app.get("/analytics/summary")
async def analytics_summary():
    with get_conn() as conn:
        total_spend = conn.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions").fetchone()[0]
        by_category = conn.execute(
            "SELECT category, COALESCE(SUM(amount), 0) FROM transactions GROUP BY category"
        ).fetchall()
    return {
        "total_spend": total_spend,
        "by_category": {row[0]: row[1] for row in by_category},
    }


@app.post("/import/csv")
async def import_csv(file: UploadFile):
    content = await file.read()
    text = content.decode("utf-8")
    reader = csv.DictReader(StringIO(text))
    rows = list(reader)
    with get_conn() as conn:
        for row in rows:
            conn.execute(
                """
                INSERT OR REPLACE INTO transactions
                (id, budget_id, amount, category, note, occurred_at, recurring)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row.get("id") or str(datetime.utcnow().timestamp()),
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
async def export_csv():
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, budget_id, amount, category, note, occurred_at, recurring FROM transactions"
        ).fetchall()
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "budget_id", "amount", "category", "note", "occurred_at", "recurring"])
    for row in rows:
        writer.writerow(row)
    return {"csv": output.getvalue()}

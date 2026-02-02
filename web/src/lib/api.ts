import type { Budget, Transaction } from "../types";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
const TOKEN_KEY = "budget-tracker-token";

export function getToken() {
  return window.localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string) {
  if (!token) {
    window.localStorage.removeItem(TOKEN_KEY);
    return;
  }
  window.localStorage.setItem(TOKEN_KEY, token);
}

async function request<T>(path: string, options: RequestInit = {}) {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || "Request failed");
  }
  return (await response.json()) as T;
}

export async function signInWithPassword(password: string) {
  return request<{ token: string }>("/auth/password", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

type BudgetApi = {
  id: string;
  owner_id: string;
  name: string;
  currency: string;
  limit: number;
  period: Budget["period"];
  categories: string[];
  created_at: string;
  updated_at: string;
};

type TransactionApi = {
  id: string;
  owner_id: string;
  budget_id: string;
  amount: number;
  category: string;
  note: string;
  occurred_at: string;
  recurring: boolean;
};

export async function listBudgets() {
  const data = await request<BudgetApi[]>("/budgets");
  return data.map((budget) => ({
    id: budget.id,
    name: budget.name,
    currency: budget.currency,
    limit: budget.limit,
    period: budget.period,
    categories: budget.categories,
    createdAt: budget.created_at,
    updatedAt: budget.updated_at,
  })) as Budget[];
}

export async function createBudget(budget: Budget) {
  const payload = {
    id: budget.id,
    name: budget.name,
    currency: budget.currency,
    limit: budget.limit,
    period: budget.period,
    categories: budget.categories,
    created_at: budget.createdAt,
    updated_at: budget.updatedAt,
  };
  await request("/budgets", { method: "POST", body: JSON.stringify(payload) });
}

export async function deleteBudget(budgetId: string) {
  await request(`/budgets/${budgetId}`, { method: "DELETE" });
}

export async function listTransactions() {
  const data = await request<TransactionApi[]>("/transactions");
  return data.map((tx) => ({
    id: tx.id,
    budgetId: tx.budget_id,
    amount: tx.amount,
    category: tx.category,
    note: tx.note,
    occurredAt: tx.occurred_at,
    recurring: tx.recurring,
  })) as Transaction[];
}

export async function createTransaction(tx: Transaction) {
  const payload = {
    id: tx.id,
    budget_id: tx.budgetId,
    amount: tx.amount,
    category: tx.category,
    note: tx.note,
    occurred_at: tx.occurredAt,
    recurring: tx.recurring,
  };
  await request("/transactions", { method: "POST", body: JSON.stringify(payload) });
}

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  Area,
  AreaChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

import type { AppState, Budget, BudgetPeriod, Transaction, Alert } from "./types";
import { defaultState, loadState, saveState } from "./lib/storage";
import {
  createBudget as createBudgetApi,
  createTransaction as createTransactionApi,
  deleteBudget as deleteBudgetApi,
  getToken,
  listBudgets,
  listTransactions,
  setToken,
  signInWithPassword,
} from "./lib/api";

const periods: { label: string; value: BudgetPeriod }[] = [
  { label: "Weekly", value: "weekly" },
  { label: "Monthly", value: "monthly" },
  { label: "Quarterly", value: "quarterly" },
  { label: "Yearly", value: "yearly" },
];

const currencies = ["USD", "EUR", "GBP", "INR", "JPY", "AED"];

const categoryPalette = [
  "#fb7185",
  "#f59e0b",
  "#22c55e",
  "#0ea5e9",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
];

function clampAlerts(budgets: Budget[], transactions: Transaction[]): Alert[] {
  const alerts: Alert[] = [];
  budgets.forEach((budget) => {
    const spent = transactions
      .filter((tx) => tx.budgetId === budget.id)
      .reduce((sum, tx) => sum + tx.amount, 0);
    if (budget.limit <= 0) return;
    const ratio = spent / budget.limit;
    if (ratio >= 1) {
      alerts.push({
        id: crypto.randomUUID(),
        budgetId: budget.id,
        message: `${budget.name} is over budget by ${(spent - budget.limit).toFixed(2)} ${budget.currency}`,
        level: "critical",
        createdAt: new Date().toISOString(),
      });
    } else if (ratio >= 0.9) {
      alerts.push({
        id: crypto.randomUUID(),
        budgetId: budget.id,
        message: `${budget.name} has reached ${(ratio * 100).toFixed(0)}% of its limit`,
        level: "warning",
        createdAt: new Date().toISOString(),
      });
    }
  });
  return alerts.slice(0, 6);
}

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

export default function App() {
  const [state, setState] = useState<AppState>(defaultState);
  const [authToken, setAuthToken] = useState<string>(() => getToken());
  const [authMessage, setAuthMessage] = useState<string>("");
  const [authError, setAuthError] = useState<string>("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authPassword, setAuthPassword] = useState("");

  const [budgetForm, setBudgetForm] = useState({
    name: "",
    limit: "",
    currency: "USD",
    period: "monthly" as BudgetPeriod,
    categories: "Groceries, Rent, Travel",
  });

  const [transactionForm, setTransactionForm] = useState({
    budgetId: "",
    amount: "",
    category: "",
    note: "",
    occurredAt: new Date().toISOString().slice(0, 10),
    recurring: false,
  });

  useEffect(() => {
    setState(loadState());
  }, []);

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    if (!authToken) return;
    let isMounted = true;
    Promise.all([listBudgets(), listTransactions()])
      .then(([budgets, transactions]) => {
        if (!isMounted) return;
        setState((prev) => ({ ...prev, budgets, transactions }));
      })
      .catch(() => {
        if (!isMounted) return;
      });
    return () => {
      isMounted = false;
    };
  }, [authToken]);

  const budgets = state.budgets;
  const transactions = state.transactions;
  const alerts = useMemo(() => clampAlerts(budgets, transactions), [budgets, transactions]);

  const totalSpend = useMemo(() => {
    return transactions.reduce((sum, tx) => sum + tx.amount, 0);
  }, [transactions]);

  const chartData = useMemo(() => {
    const map = new Map<string, number>();
    transactions.forEach((tx) => {
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amount);
    });
    return Array.from(map.entries()).map(([name, value], idx) => ({
      name,
      value,
      fill: categoryPalette[idx % categoryPalette.length],
    }));
  }, [transactions]);

  const trendData = useMemo(() => {
    const byDate = new Map<string, number>();
    transactions.forEach((tx) => {
      const key = tx.occurredAt.slice(0, 10);
      byDate.set(key, (byDate.get(key) ?? 0) + tx.amount);
    });
    return Array.from(byDate.entries())
      .sort(([a], [b]) => (a > b ? 1 : -1))
      .map(([date, value]) => ({ date, value }));
  }, [transactions]);

  async function handleCreateBudget() {
    if (!budgetForm.name || !budgetForm.limit) return;
    const limitValue = Number(budgetForm.limit);
    const now = new Date().toISOString();
    const budget: Budget = {
      id: crypto.randomUUID(),
      name: budgetForm.name,
      currency: budgetForm.currency,
      limit: limitValue,
      period: budgetForm.period,
      createdAt: now,
      updatedAt: now,
      categories: budgetForm.categories
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    };

    if (authToken) {
      await createBudgetApi(budget);
    }

    setState((prev) => ({
      ...prev,
      budgets: [budget, ...prev.budgets],
    }));
    setBudgetForm((prev) => ({ ...prev, name: "", limit: "" }));
  }

  async function handleAddTransaction() {
    if (!transactionForm.budgetId || !transactionForm.amount) return;
    const amountValue = Number(transactionForm.amount);
    const tx: Transaction = {
      id: crypto.randomUUID(),
      budgetId: transactionForm.budgetId,
      amount: amountValue,
      category: transactionForm.category || "General",
      note: transactionForm.note,
      occurredAt: transactionForm.occurredAt,
      recurring: transactionForm.recurring,
    };

    if (authToken) {
      await createTransactionApi(tx);
    }

    setState((prev) => ({
      ...prev,
      transactions: [tx, ...prev.transactions],
    }));
    setTransactionForm((prev) => ({ ...prev, amount: "", note: "" }));
  }

  async function removeBudget(id: string) {
    if (authToken) {
      await deleteBudgetApi(id);
    }
    setState((prev) => ({
      ...prev,
      budgets: prev.budgets.filter((budget) => budget.id !== id),
      transactions: prev.transactions.filter((tx) => tx.budgetId !== id),
    }));
  }

  async function handleSignIn() {
    setAuthLoading(true);
    setAuthError("");
    try {
      const { token } = await signInWithPassword(authPassword);
      setToken(token);
      setAuthToken(token);
      setAuthMessage("Signed in. Sync is now enabled.");
    } catch (err) {
      setAuthError("Sign in failed. Ensure the password is exactly 16 digits.");
    } finally {
      setAuthLoading(false);
    }
  }

  function handleSignOut() {
    setToken("");
    setAuthToken("");
    setAuthMessage("Signed out.");
  }

  return (
    <div className="min-h-screen p-6 md:p-10">
      <div className="relative mx-auto max-w-6xl">
        <div className="grid-glow absolute inset-0 -z-10" />
        <header className="flex flex-col gap-6 rounded-3xl p-8 glass card-shadow fade-up">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-slate-500">Solana Budget Lab</p>
              <h1 className="text-3xl md:text-4xl font-semibold">Featureful budget tracking with on-chain anchors.</h1>
              <p className="mt-3 text-slate-600 max-w-xl">
                Track budgets, manage transactions, analyze spending, and sync with the backend.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <div className="rounded-2xl border border-slate-200 bg-white/80 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Sign in</p>
                <p className="mt-2 text-sm text-slate-600">
                  Use your 16-digit password to access your budgets across devices.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-white/90 px-4 py-2"
                    placeholder="16-digit password"
                    value={authPassword}
                    onChange={(event) => setAuthPassword(event.target.value.replace(/\D/g, ""))}
                    maxLength={16}
                  />
                  <button
                    className="rounded-full bg-slate-900 px-4 py-2 text-white disabled:opacity-60"
                    onClick={handleSignIn}
                    disabled={authLoading || authPassword.length !== 16}
                  >
                    {authToken ? "Re-authenticate" : authLoading ? "Signing..." : "Sign in"}
                  </button>
                  {authToken && (
                    <button
                      className="rounded-full border border-rose-200 px-4 py-2 text-rose-600"
                      onClick={handleSignOut}
                    >
                      Sign out
                    </button>
                  )}
                </div>
                {authMessage && <p className="mt-2 text-xs text-emerald-600">{authMessage}</p>}
                {authError && <p className="mt-2 text-xs text-rose-600">{authError}</p>}
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
                On-chain writes are routed through the treasury wallet (coming next). For now, budgets sync via backend.
              </div>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl bg-white/80 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-400">Active budgets</p>
              <p className="text-2xl font-semibold">{budgets.length}</p>
            </div>
            <div className="rounded-2xl bg-white/80 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-400">Total spend</p>
              <p className="text-2xl font-semibold">{formatMoney(totalSpend, "USD")}</p>
            </div>
            <div className="rounded-2xl bg-white/80 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-400">Sync status</p>
              <p className="text-2xl font-semibold">{authToken ? "Synced" : "Local"}</p>
              <p className="text-xs text-slate-500">
                {authToken ? "Backend sync enabled" : "Sign in to sync"}
              </p>
            </div>
          </div>
        </header>

        <section className="mt-10 grid gap-8 md:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <div className="rounded-3xl glass p-6 card-shadow">
              <h2 className="text-xl font-semibold">Create a budget</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <input
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  placeholder="Budget name"
                  value={budgetForm.name}
                  onChange={(event) => setBudgetForm({ ...budgetForm, name: event.target.value })}
                />
                <input
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  placeholder="Limit"
                  type="number"
                  value={budgetForm.limit}
                  onChange={(event) => setBudgetForm({ ...budgetForm, limit: event.target.value })}
                />
                <select
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  value={budgetForm.currency}
                  onChange={(event) => setBudgetForm({ ...budgetForm, currency: event.target.value })}
                >
                  {currencies.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  value={budgetForm.period}
                  onChange={(event) =>
                    setBudgetForm({ ...budgetForm, period: event.target.value as BudgetPeriod })
                  }
                >
                  {periods.map((period) => (
                    <option key={period.value} value={period.value}>
                      {period.label}
                    </option>
                  ))}
                </select>
                <input
                  className="md:col-span-2 rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  placeholder="Categories (comma separated)"
                  value={budgetForm.categories}
                  onChange={(event) => setBudgetForm({ ...budgetForm, categories: event.target.value })}
                />
                <button
                  className="md:col-span-2 rounded-xl bg-slate-900 py-3 text-white"
                  onClick={handleCreateBudget}
                >
                  Save budget
                </button>
              </div>
            </div>

            <div className="rounded-3xl glass p-6 card-shadow">
              <h2 className="text-xl font-semibold">Add a transaction</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <select
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  value={transactionForm.budgetId}
                  onChange={(event) => setTransactionForm({ ...transactionForm, budgetId: event.target.value })}
                >
                  <option value="">Select a budget</option>
                  {budgets.map((budget) => (
                    <option key={budget.id} value={budget.id}>
                      {budget.name}
                    </option>
                  ))}
                </select>
                <input
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  placeholder="Amount"
                  type="number"
                  value={transactionForm.amount}
                  onChange={(event) => setTransactionForm({ ...transactionForm, amount: event.target.value })}
                />
                <input
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  placeholder="Category"
                  value={transactionForm.category}
                  onChange={(event) => setTransactionForm({ ...transactionForm, category: event.target.value })}
                />
                <input
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  placeholder="Note"
                  value={transactionForm.note}
                  onChange={(event) => setTransactionForm({ ...transactionForm, note: event.target.value })}
                />
                <input
                  className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3"
                  type="date"
                  value={transactionForm.occurredAt}
                  onChange={(event) => setTransactionForm({ ...transactionForm, occurredAt: event.target.value })}
                />
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={transactionForm.recurring}
                    onChange={(event) =>
                      setTransactionForm({ ...transactionForm, recurring: event.target.checked })
                    }
                  />
                  Recurring expense
                </label>
                <button
                  className="md:col-span-2 rounded-xl bg-emerald-500 py-3 text-white"
                  onClick={handleAddTransaction}
                >
                  Add transaction
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl glass p-6 card-shadow">
              <h2 className="text-xl font-semibold">Spend by category</h2>
              <div className="mt-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie dataKey="value" data={chartData} innerRadius={50} outerRadius={80} />
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-3xl glass p-6 card-shadow">
              <h2 className="text-xl font-semibold">Spending trend</h2>
              <div className="mt-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData}>
                    <defs>
                      <linearGradient id="colorSpend" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.1} />
                      </linearGradient>
                    </defs>
                    <Tooltip />
                    <Area type="monotone" dataKey="value" stroke="#0ea5e9" fill="url(#colorSpend)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-3xl glass p-6 card-shadow">
              <h2 className="text-xl font-semibold">Alerts</h2>
              <div className="mt-4 space-y-3">
                {alerts.length === 0 && (
                  <p className="text-sm text-slate-500">No alerts yet. Keep tracking.</p>
                )}
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-3 text-sm ${
                      alert.level === "critical"
                        ? "border-rose-200 bg-rose-50"
                        : "border-amber-200 bg-amber-50"
                    }`}
                  >
                    <p className="font-medium">{alert.message}</p>
                    <p className="text-xs text-slate-400">{format(new Date(alert.createdAt), "MMM d, yyyy")}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-10 rounded-3xl glass p-6 card-shadow">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Budgets overview</h2>
            <span className="text-sm text-slate-500">{transactions.length} transactions tracked</span>
          </div>
          <div className="mt-4 grid gap-4">
            {budgets.map((budget) => {
              const spent = transactions
                .filter((tx) => tx.budgetId === budget.id)
                .reduce((sum, tx) => sum + tx.amount, 0);
              const ratio = budget.limit > 0 ? Math.min(spent / budget.limit, 1) : 0;
              return (
                <div key={budget.id} className="rounded-2xl border border-slate-200 bg-white/80 p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-lg font-semibold">{budget.name}</p>
                      <p className="text-sm text-slate-500">
                        {budget.period} • {budget.categories.join(", ")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-slate-500">{formatMoney(spent, budget.currency)} spent</p>
                      <p className="text-sm text-slate-500">Limit {formatMoney(budget.limit, budget.currency)}</p>
                    </div>
                  </div>
                  <div className="mt-3 h-2 w-full rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-slate-900"
                      style={{ width: `${ratio * 100}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span>Updated {format(new Date(budget.updatedAt), "MMM d")}</span>
                    <button className="text-rose-500" onClick={() => removeBudget(budget.id)}>
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
            {budgets.length === 0 && (
              <p className="text-sm text-slate-500">No budgets yet. Create one above to get started.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export type BudgetPeriod = "weekly" | "monthly" | "quarterly" | "yearly";

export type Budget = {
  id: string;
  onchainAddress?: string;
  name: string;
  currency: string;
  limit: number;
  period: BudgetPeriod;
  createdAt: string;
  updatedAt: string;
  categories: string[];
};

export type Transaction = {
  id: string;
  budgetId: string;
  amount: number;
  category: string;
  note: string;
  occurredAt: string;
  recurring: boolean;
};

export type Alert = {
  id: string;
  budgetId: string;
  message: string;
  level: "info" | "warning" | "critical";
  createdAt: string;
};

export type AppState = {
  budgets: Budget[];
  transactions: Transaction[];
  alerts: Alert[];
  useOnchain: boolean;
};

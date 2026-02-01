import type { AppState } from "../types";

const STORAGE_KEY = "budget-tracker-state";

export const defaultState: AppState = {
  budgets: [],
  transactions: [],
  alerts: [],
  useOnchain: false,
};

export function loadState(): AppState {
  if (typeof window === "undefined") return defaultState;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return defaultState;
  try {
    return { ...defaultState, ...JSON.parse(raw) } as AppState;
  } catch {
    return defaultState;
  }
}

export function saveState(state: AppState) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

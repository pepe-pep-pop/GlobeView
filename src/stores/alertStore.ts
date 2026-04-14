import { create } from "zustand";
import type { BriefingResult } from "../analysis/types";

const MAX_ALERTS = 50;

export interface AlertState {
  alerts: BriefingResult[];
  isRunning: boolean;
  lastRunAt: number | null;
  addAlert: (alert: BriefingResult) => void;
  removeAlert: (id: string) => void;
  clearAlerts: () => void;
  setRunning: (b: boolean) => void;
  setLastRun: (ts: number) => void;
}

export const useAlertStore = create<AlertState>((set) => ({
  alerts: [],
  isRunning: false,
  lastRunAt: null,

  addAlert: (alert) =>
    set((state) => {
      // Dedup by id (SSE broadcast + POST response could double-fire)
      if (state.alerts.some((a) => a.id === alert.id)) return state;
      const next = [alert, ...state.alerts];
      if (next.length > MAX_ALERTS) next.length = MAX_ALERTS;
      return { alerts: next };
    }),

  removeAlert: (id) =>
    set((state) => ({ alerts: state.alerts.filter((a) => a.id !== id) })),

  clearAlerts: () => set({ alerts: [] }),

  setRunning: (b) => set({ isRunning: b }),

  setLastRun: (ts) => set({ lastRunAt: ts }),
}));

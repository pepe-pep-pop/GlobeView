import { create } from "zustand";
import { askGlobe, type QaToolCallRecord } from "../analysis/qaClient";

export interface QaMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: number;
  toolCalls?: QaToolCallRecord[];
  isError?: boolean;
}

const MAX_MESSAGES = 20;

export interface QaState {
  messages: QaMessage[];
  isLoading: boolean;
  lastError: string | null;
  sendQuery: (query: string) => Promise<void>;
  clearChat: () => void;
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function trim(messages: QaMessage[]): QaMessage[] {
  if (messages.length <= MAX_MESSAGES) return messages;
  return messages.slice(messages.length - MAX_MESSAGES);
}

export const useQaStore = create<QaState>((set, get) => ({
  messages: [],
  isLoading: false,
  lastError: null,

  sendQuery: async (query: string) => {
    const trimmed = query.trim();
    if (trimmed.length === 0 || get().isLoading) return;

    const userMsg: QaMessage = {
      id: makeId(),
      role: "user",
      text: trimmed,
      timestamp: Date.now(),
    };
    set((s) => ({
      messages: trim([...s.messages, userMsg]),
      isLoading: true,
      lastError: null,
    }));

    try {
      const resp = await askGlobe(trimmed);
      const assistantMsg: QaMessage = {
        id: makeId(),
        role: "assistant",
        text: resp.answer || "(no response)",
        timestamp: Date.now(),
        toolCalls: resp.toolCalls,
      };
      set((s) => ({
        messages: trim([...s.messages, assistantMsg]),
        isLoading: false,
      }));
    } catch (err) {
      const message = (err as Error).message ?? "Q&A request failed";
      const assistantMsg: QaMessage = {
        id: makeId(),
        role: "assistant",
        text: message,
        timestamp: Date.now(),
        isError: true,
      };
      set((s) => ({
        messages: trim([...s.messages, assistantMsg]),
        isLoading: false,
        lastError: message,
      }));
    }
  },

  clearChat: () => set({ messages: [], lastError: null }),
}));

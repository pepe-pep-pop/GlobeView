/// <reference lib="webworker" />

import type { EntityPosition } from "../types/entities";
import type { BriefingResult } from "./types";
import { reduceSnapshot } from "./dataReducer";

interface RunMessage {
  type: "run";
  positions: EntityPosition[];
}

type InMessage = RunMessage;

type OutMessage =
  | { type: "result"; result: BriefingResult }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.addEventListener("message", async (e: MessageEvent<InMessage>) => {
  const msg = e.data;
  if (!msg || msg.type !== "run") return;

  try {
    // Rebuild a Map so the reducer signature matches the main-thread store.
    const map = new Map<string, EntityPosition>();
    for (const p of msg.positions) map.set(p.id, p);

    const reduced = reduceSnapshot(map);

    const resp = await fetch("/api/analysis/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context: reduced }),
    });

    const json = (await resp.json()) as { result?: BriefingResult; error?: string };
    if (!resp.ok) {
      const out: OutMessage = {
        type: "error",
        message: json.error ?? `HTTP ${resp.status}`,
      };
      // Still surface the fallback result if the server provided one
      if (json.result) {
        ctx.postMessage({ type: "result", result: json.result } satisfies OutMessage);
      } else {
        ctx.postMessage(out);
      }
      return;
    }

    if (json.result) {
      ctx.postMessage({ type: "result", result: json.result } satisfies OutMessage);
    } else {
      ctx.postMessage({
        type: "error",
        message: "malformed server response (missing 'result')",
      } satisfies OutMessage);
    }
  } catch (err) {
    ctx.postMessage({
      type: "error",
      message: (err as Error).message ?? "unknown error",
    } satisfies OutMessage);
  }
});

export {};

import { entityStore } from "../stores/entityStore";
import type { EntityPosition, LayerId } from "../types/entities";

export interface QaToolCallRecord {
  name: string;
  args: unknown;
  result: unknown;
}

export interface QaResponse {
  answer: string;
  toolCalls?: QaToolCallRecord[];
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
  error?: string;
}

const MAX_SNAPSHOT = 5000;

/**
 * Build a trimmed snapshot of the current entity store for the Q&A server.
 * Sampling strategy:
 *  - If ≤5000 entities, send everything.
 *  - Otherwise, allocate a quota per layer proportional to layer size, then
 *    pick entities from each layer preferring those with labels (more
 *    informative for the LLM).
 */
function buildQaSnapshot(): EntityPosition[] {
  const positions = Array.from(entityStore.getState().positions.values());
  if (positions.length <= MAX_SNAPSHOT) return positions;

  // Group by layer
  const groups = new Map<LayerId, EntityPosition[]>();
  for (const p of positions) {
    let g = groups.get(p.layerId);
    if (!g) {
      g = [];
      groups.set(p.layerId, g);
    }
    g.push(p);
  }

  // Proportional quota per layer; round up, ensure each layer gets at least 1
  const total = positions.length;
  const layerCount = groups.size;
  const minPerLayer = Math.max(1, Math.floor(MAX_SNAPSHOT / (layerCount * 4)));
  const quotas = new Map<LayerId, number>();
  let assigned = 0;
  for (const [layer, items] of groups) {
    const raw = Math.floor((items.length / total) * MAX_SNAPSHOT);
    const quota = Math.max(minPerLayer, raw);
    quotas.set(layer, quota);
    assigned += quota;
  }
  // Trim down proportionally if we overshot
  if (assigned > MAX_SNAPSHOT) {
    const scale = MAX_SNAPSHOT / assigned;
    let running = 0;
    for (const [layer, q] of quotas) {
      const scaled = Math.max(1, Math.floor(q * scale));
      quotas.set(layer, scaled);
      running += scaled;
    }
    // tiny rounding drift is fine
    void running;
  }

  const out: EntityPosition[] = [];
  for (const [layer, items] of groups) {
    const quota = quotas.get(layer) ?? 0;
    if (quota <= 0) continue;
    // Prefer entities with labels first, then fill with the rest
    const withLabel: EntityPosition[] = [];
    const withoutLabel: EntityPosition[] = [];
    for (const it of items) {
      if (it.label && it.label.length > 0) withLabel.push(it);
      else withoutLabel.push(it);
    }
    const picked = withLabel.concat(withoutLabel).slice(0, quota);
    out.push(...picked);
    if (out.length >= MAX_SNAPSHOT) break;
  }
  return out.slice(0, MAX_SNAPSHOT);
}

export async function askGlobe(query: string): Promise<QaResponse> {
  const snapshot = buildQaSnapshot();
  const res = await fetch("/api/analysis/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, snapshot }),
  });
  if (!res.ok) {
    let errText = `Q&A request failed (${res.status})`;
    try {
      const j = (await res.json()) as { answer?: string; error?: string };
      if (j.answer) errText = j.answer;
      else if (j.error) errText = j.error;
    } catch {
      // keep default
    }
    throw new Error(errText);
  }
  return (await res.json()) as QaResponse;
}

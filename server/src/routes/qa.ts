import type { FastifyInstance, FastifyRequest } from "fastify";
import type {
  ChatCompletionMessageParam,
  ChatCompletionAssistantMessageParam,
} from "openai/resources/chat/completions";
import { callLLMWithTools } from "../analysis/llmClient.js";
import { QA_SYSTEM_PROMPT } from "../analysis/qaPrompts.js";
import { QA_TOOL_SCHEMAS } from "../analysis/qaToolSchemas.js";
import { dispatchQaTool, type QaEntity, type QaSnapshot } from "../analysis/qaTools.js";

interface QaRequestBody {
  query: unknown;
  snapshot: unknown;
}

interface QaToolCallRecord {
  name: string;
  args: unknown;
  result: unknown;
}

const MAX_QUERY_LEN = 500;
const MAX_SNAPSHOT_ENTITIES = 5000;
const MAX_TOOL_ITERATIONS = 5;

// Rate limit: 10 requests per hour per IP
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const rateMap = new Map<string, number[]>();

function checkRateLimit(ip: string): { allowed: boolean; retryInMs?: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const existing = rateMap.get(ip) ?? [];
  const pruned = existing.filter((t) => t > windowStart);
  if (pruned.length >= RATE_LIMIT_MAX) {
    const oldest = pruned[0] ?? now;
    return { allowed: false, retryInMs: RATE_LIMIT_WINDOW_MS - (now - oldest) };
  }
  pruned.push(now);
  rateMap.set(ip, pruned);
  return { allowed: true };
}

function getClientIp(request: FastifyRequest): string {
  const fwd = request.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0]?.trim() ?? request.ip;
  }
  return request.ip;
}

function validateSnapshot(raw: unknown): QaEntity[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length > MAX_SNAPSHOT_ENTITIES) return null;
  const out: QaEntity[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const e = r as Record<string, unknown>;
    if (
      typeof e.id !== "string" ||
      typeof e.lat !== "number" ||
      typeof e.lon !== "number" ||
      typeof e.layerId !== "string"
    ) {
      continue;
    }
    const entry: QaEntity = {
      id: e.id,
      lat: e.lat,
      lon: e.lon,
      alt: typeof e.alt === "number" ? e.alt : 0,
      timestamp: typeof e.timestamp === "number" ? e.timestamp : 0,
      layerId: e.layerId,
      classification: typeof e.classification === "string" ? e.classification : "observed",
    };
    if (typeof e.heading === "number") entry.heading = e.heading;
    if (typeof e.speed === "number") entry.speed = e.speed;
    if (typeof e.label === "string") entry.label = e.label;
    out.push(entry);
  }
  return out;
}

export async function qaRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: QaRequestBody }>("/api/analysis/query", async (request, reply) => {
    const ip = getClientIp(request);
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      reply.code(429);
      return {
        answer: "Q&A rate limit reached. Try again later.",
        error: `rate limit: max ${RATE_LIMIT_MAX} queries/hour/IP`,
      };
    }

    const body = request.body;
    if (!body || typeof body !== "object") {
      reply.code(400);
      return { answer: "Q&A temporarily unavailable.", error: "missing body" };
    }

    const rawQuery = body.query;
    if (typeof rawQuery !== "string") {
      reply.code(400);
      return { answer: "Q&A temporarily unavailable.", error: "query must be a string" };
    }
    const query = rawQuery.trim();
    if (query.length === 0) {
      reply.code(400);
      return { answer: "Q&A temporarily unavailable.", error: "empty query" };
    }
    if (query.length > MAX_QUERY_LEN) {
      reply.code(400);
      return {
        answer: "Q&A temporarily unavailable.",
        error: `query too long (max ${MAX_QUERY_LEN} chars)`,
      };
    }

    const entities = validateSnapshot(body.snapshot);
    if (!entities) {
      reply.code(400);
      return {
        answer: "Q&A temporarily unavailable.",
        error: `snapshot must be an array of ≤${MAX_SNAPSHOT_ENTITIES} entities`,
      };
    }

    const snap: QaSnapshot = { entities, timestamp: Date.now() };
    console.log(`[qa] query from ${ip}: "${query}" (snapshot=${entities.length})`);

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: QA_SYSTEM_PROMPT },
      { role: "user", content: query },
    ];

    const toolCalls: QaToolCallRecord[] = [];
    let totalTokensIn = 0;
    let totalTokensOut = 0;
    let lastModel = "";

    try {
      for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
        const { message, tokensIn, tokensOut, model } = await callLLMWithTools(
          messages,
          QA_TOOL_SCHEMAS,
        );
        totalTokensIn += tokensIn;
        totalTokensOut += tokensOut;
        lastModel = model;

        const assistantMsg: ChatCompletionAssistantMessageParam = {
          role: "assistant",
          content: message.content ?? "",
        };
        if (message.tool_calls && message.tool_calls.length > 0) {
          assistantMsg.tool_calls = message.tool_calls;
        }
        messages.push(assistantMsg);

        if (!message.tool_calls || message.tool_calls.length === 0) {
          const answer = (message.content ?? "").trim() || "No response.";
          console.log(
            `[qa] done iter=${iter + 1} toolCalls=${toolCalls.length} tokens=${totalTokensIn}+${totalTokensOut}`,
          );
          return {
            answer,
            toolCalls,
            model: lastModel,
            tokensIn: totalTokensIn,
            tokensOut: totalTokensOut,
          };
        }

        for (const tc of message.tool_calls) {
          if (tc.type !== "function") continue;
          const name = tc.function.name;
          let parsedArgs: unknown = {};
          try {
            parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {
            parsedArgs = { error: "failed to parse args" };
          }
          const result = dispatchQaTool(name, parsedArgs, snap);
          toolCalls.push({ name, args: parsedArgs, result });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify(result),
          });
        }
      }

      // Ran out of iterations
      console.warn(`[qa] exceeded max iterations (${MAX_TOOL_ITERATIONS})`);
      return {
        answer:
          "I needed more tool calls than allowed to answer this. Try a more specific question.",
        toolCalls,
        model: lastModel,
        tokensIn: totalTokensIn,
        tokensOut: totalTokensOut,
      };
    } catch (err) {
      const message = (err as Error).message ?? "unknown error";
      console.error("[qa] query failed:", message);
      reply.code(500);
      return {
        answer: "Q&A temporarily unavailable. Try again in a moment.",
        error: message,
        toolCalls,
        model: lastModel,
        tokensIn: totalTokensIn,
        tokensOut: totalTokensOut,
      };
    }
  });
}

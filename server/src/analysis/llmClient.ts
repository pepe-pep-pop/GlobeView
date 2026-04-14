import OpenAI from "openai";
import type {
  ChatCompletionMessage,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

/**
 * OpenAI-compatible LLM client. Works with Groq, Mistral, OpenRouter, etc.
 * Config is driven by env vars:
 *   LLM_BASE_URL   — OpenAI-compatible base URL
 *   LLM_API_KEY    — bearer token
 *   LLM_MODEL_ID   — primary model
 *   LLM_MODEL_FALLBACK — model used on 429 / model errors
 */

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (client) return client;
  const apiKey = process.env.LLM_API_KEY ?? "";
  const baseURL = process.env.LLM_BASE_URL ?? "https://api.groq.com/openai/v1";
  client = new OpenAI({ apiKey, baseURL });
  return client;
}

export interface LLMCallResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  model: string;
}

function isRateLimitOrModelError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: string };
  if (e.status === 429) return true;
  if (e.status === 400 || e.status === 404) return true; // bad model id
  return false;
}

async function callOnce(
  systemPrompt: string,
  userMessage: string,
  model: string,
): Promise<LLMCallResult> {
  const c = getClient();
  const resp = await c.chat.completions.create({
    model,
    temperature: 0.2,
    max_tokens: 400,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
  });
  const text = resp.choices[0]?.message?.content ?? "";
  const tokensIn = resp.usage?.prompt_tokens ?? 0;
  const tokensOut = resp.usage?.completion_tokens ?? 0;
  console.log(`[analysis] LLM call: ${tokensIn}+${tokensOut} tokens (${model})`);
  return { text, tokensIn, tokensOut, model };
}

export async function callLLM(
  systemPrompt: string,
  userMessage: string,
  modelId?: string,
): Promise<LLMCallResult> {
  const primary = modelId ?? process.env.LLM_MODEL_ID ?? "llama-3.3-70b-versatile";
  const fallback = process.env.LLM_MODEL_FALLBACK ?? "llama-3.1-8b-instant";

  try {
    return await callOnce(systemPrompt, userMessage, primary);
  } catch (err) {
    if (isRateLimitOrModelError(err) && fallback && fallback !== primary) {
      console.warn(
        `[analysis] primary model ${primary} failed (${(err as Error).message}); retrying with ${fallback}`,
      );
      try {
        return await callOnce(systemPrompt, userMessage, fallback);
      } catch (err2) {
        throw new Error(
          `LLM call failed on both primary (${primary}) and fallback (${fallback}): ${(err2 as Error).message}`,
        );
      }
    }
    throw new Error(`LLM call failed (${primary}): ${(err as Error).message}`);
  }
}

// ── Tool-calling variant ────────────────────────────────────────────────────

export interface LLMToolCallResult {
  message: ChatCompletionMessage;
  tokensIn: number;
  tokensOut: number;
  model: string;
}

async function callToolsOnce(
  messages: ChatCompletionMessageParam[],
  tools: ChatCompletionTool[],
  model: string,
): Promise<LLMToolCallResult> {
  const c = getClient();
  const resp = await c.chat.completions.create({
    model,
    temperature: 0.2,
    max_tokens: 600,
    messages,
    tools,
    tool_choice: "auto",
  });
  const message = resp.choices[0]?.message as ChatCompletionMessage;
  const tokensIn = resp.usage?.prompt_tokens ?? 0;
  const tokensOut = resp.usage?.completion_tokens ?? 0;
  console.log(`[qa] LLM call: ${tokensIn}+${tokensOut} tokens (${model})`);
  return { message, tokensIn, tokensOut, model };
}

export async function callLLMWithTools(
  messages: ChatCompletionMessageParam[],
  tools: ChatCompletionTool[],
  modelId?: string,
): Promise<LLMToolCallResult> {
  const primary = modelId ?? process.env.LLM_MODEL_ID ?? "llama-3.3-70b-versatile";
  const fallback = process.env.LLM_MODEL_FALLBACK ?? "llama-3.1-8b-instant";

  try {
    return await callToolsOnce(messages, tools, primary);
  } catch (err) {
    if (isRateLimitOrModelError(err) && fallback && fallback !== primary) {
      console.warn(
        `[qa] primary model ${primary} failed (${(err as Error).message}); retrying with ${fallback}`,
      );
      try {
        return await callToolsOnce(messages, tools, fallback);
      } catch (err2) {
        throw new Error(
          `LLM tool call failed on both primary (${primary}) and fallback (${fallback}): ${(err2 as Error).message}`,
        );
      }
    }
    throw new Error(`LLM tool call failed (${primary}): ${(err as Error).message}`);
  }
}

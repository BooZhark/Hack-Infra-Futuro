import { config } from "../config.js";
import { withTimeout } from "../utils/http.js";

export interface LlmChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmChatOptions {
  messages: LlmChatMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

export interface LlmUsageStats {
  liveCalls: number;
  cacheHits: number;
  totalTokens: number;
  errors: number;
}

const stats: LlmUsageStats = {
  liveCalls: 0,
  cacheHits: 0,
  totalTokens: 0,
  errors: 0,
};

export function recordLlmCacheHit(): void {
  stats.cacheHits += 1;
}

export function getLlmUsageStats(): LlmUsageStats {
  return { ...stats };
}

export function isLlmConfigured(): boolean {
  return Boolean(config.llmApiKey && config.llmBaseUrl);
}

export async function callLlmChat(opts: LlmChatOptions): Promise<string | null> {
  if (!isLlmConfigured()) return null;

  const {
    messages,
    temperature = 0.2,
    maxTokens = 400,
    jsonMode = false,
    timeoutMs = 18000,
  } = opts;

  stats.liveCalls += 1;

  try {
    return await withTimeout(timeoutMs, async (signal) => {
      const effectiveMaxTokens = Math.max(maxTokens, 2600);
      const payload: Record<string, unknown> = {
        model: config.llmModel || "mistral-small-latest",
        temperature,
        max_tokens: effectiveMaxTokens,
        messages,
      };
      if ((config.llmModel || "").toLowerCase().includes("inkling")) {
        payload.reasoning_effort = "low";
      }
      if (jsonMode) {
        payload.response_format = { type: "json_object" };
      }

      const res = await fetch(`${config.llmBaseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.llmApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal,
      });

      if (!res.ok) {
        stats.errors += 1;
        const errBody = await res.text().catch(() => "");
        console.warn(`[llmClient] HTTP ${res.status}: ${errBody.slice(0, 180)}`);
        return null;
      }

      const json = (await res.json()) as {
        usage?: { total_tokens?: number };
        choices?: Array<{ message?: { content?: string } }>;
      };
      if (typeof json.usage?.total_tokens === "number") {
        stats.totalTokens += json.usage.total_tokens;
      }
      const content = json.choices?.[0]?.message?.content?.trim();
      if (!content) {
        stats.errors += 1;
        console.warn("[llmClient] Empty message content in LLM response");
        return null;
      }
      return content;
    });
  } catch (err) {
    stats.errors += 1;
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[llmClient] Request failed: ${msg}`);
    return null;
  }
}

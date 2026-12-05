import { config } from "../config.js";

export async function searchFirecrawl(query: string) {
  if (!config.firecrawlApiKey) {
    return {
      ok: false,
      configured: false,
      error: "FIRECRAWL_API_KEY no está configurada en .env",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch("https://api.firecrawl.dev/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.firecrawlApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: query.trim(),
        limit: 5,
        lang: "es",
        country: "cl",
      }),
      signal: controller.signal,
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        status: res.status,
        error: String(data.error || `HTTP ${res.status}`),
      };
    }

    return {
      ok: true,
      configured: true,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Error llamando a Firecrawl",
    };
  } finally {
    clearTimeout(timer);
  }
}

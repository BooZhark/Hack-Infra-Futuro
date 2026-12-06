import { config } from "../config.js";

export interface FirecrawlSearchItem {
  url: string;
  title: string;
  description: string;
  domain: string;
}

export interface FirecrawlSearchResult {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  status?: number;
  items?: FirecrawlSearchItem[];
  error?: string;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const firecrawlCache = new Map<string, { expiresAt: number; value: FirecrawlSearchResult }>();
const firecrawlStats = {
  liveCalls: 0,
  cacheHits: 0,
};

export function getFirecrawlUsageStats() {
  return { ...firecrawlStats, cacheEntries: firecrawlCache.size };
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function searchFirecrawl(query: string): Promise<FirecrawlSearchResult> {
  if (!config.firecrawlApiKey) {
    return {
      ok: false,
      configured: false,
      error: "FIRECRAWL_API_KEY no está configurada en .env",
    };
  }

  const normalizedQuery = query.trim();
  const cacheKey = normalizedQuery.toLowerCase();
  const hit = firecrawlCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    firecrawlStats.cacheHits += 1;
    return { ...hit.value, cached: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    firecrawlStats.liveCalls += 1;
    const res = await fetch("https://api.firecrawl.dev/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.firecrawlApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: normalizedQuery,
        limit: 4,
        lang: "es",
        country: "cl",
      }),
      signal: controller.signal,
    });

    const data = (await res.json()) as {
      success?: boolean;
      error?: string;
      data?: Array<{ url?: string; title?: string; description?: string }>;
    };

    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        status: res.status,
        error: String(data.error || `HTTP ${res.status}`),
      };
    }

    const rawItems = Array.isArray(data.data) ? data.data : [];
    const items: FirecrawlSearchItem[] = rawItems
      .filter((item) => item && (item.url || item.title))
      .map((item) => ({
        url: String(item.url || ""),
        title: String(item.title || item.url || "Documento municipal"),
        description: String(item.description || "").replace(/\s+/g, " ").trim().slice(0, 220),
        domain: getDomain(String(item.url || "")),
      }));

    const out: FirecrawlSearchResult = {
      ok: true,
      configured: true,
      cached: false,
      items,
    };

    firecrawlCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      value: out,
    });

    return out;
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

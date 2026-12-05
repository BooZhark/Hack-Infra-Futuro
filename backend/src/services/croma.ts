import { config } from "../config.js";

const CROMA_BASE_URL = "https://api.croma.run";
const CACHE_TTL_MS = 30 * 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  value: CromaResult<unknown>;
}

const cache = new Map<string, CacheEntry>();
const cromaStats = {
  liveCalls: 0,
  cacheHits: 0,
};

export function getCromaUsageStats() {
  return { ...cromaStats, cacheEntries: cache.size };
}

export interface CromaResult<T = unknown> {
  ok: boolean;
  configured: boolean;
  endpoint: string;
  cached?: boolean;
  status?: number;
  data?: T;
  error?: string;
}

async function postCroma<T>(endpoint: string, body: Record<string, unknown>): Promise<CromaResult<T>> {
  if (!config.cromaApiKey) {
    return {
      ok: false,
      configured: false,
      endpoint,
      error: "CROMA_API_KEY no está configurada en .env",
    };
  }

  const cacheKey = `${endpoint}:${JSON.stringify(body)}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    cromaStats.cacheHits += 1;
    return { ...(hit.value as CromaResult<T>), cached: true };
  }

  cromaStats.liveCalls += 1;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(`${CROMA_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.cromaApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      const errObj = parsed as { error?: string; message?: string; detail?: string };
      return {
        ok: false,
        configured: true,
        endpoint,
        status: res.status,
        error: errObj.error || errObj.message || errObj.detail || `HTTP ${res.status}`,
        data: parsed as T,
      };
    }

    const unwrapped =
      parsed && typeof parsed === "object" && "data" in (parsed as Record<string, unknown>)
        ? (parsed as Record<string, unknown>).data
        : parsed;

    const result: CromaResult<T> = {
      ok: true,
      configured: true,
      endpoint,
      status: res.status,
      data: unwrapped as T,
    };

    cache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      value: result,
    });

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido llamando a Croma";
    return {
      ok: false,
      configured: true,
      endpoint,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSiiProperty(comuna: string, block: number, lot: number) {
  return postCroma("/cl/sii-mapas/property/v1", {
    comuna: comuna.trim(),
    block: Number(block),
    lot: Number(lot),
  });
}

export async function searchLeyChile(query: string, type?: string) {
  const payload: Record<string, unknown> = { query: query.trim() };
  if (type && type.trim()) {
    payload.type = type.trim();
  }
  return postCroma("/cl/leychile/norms-search/v1", payload);
}

export async function searchContraloria(query: string, year?: number) {
  const payload: Record<string, unknown> = { query: query.trim() };
  if (year && Number.isFinite(year)) {
    payload.year = Number(year);
  }
  return postCroma("/cl/contraloria-cl/dictamenes-search/v1", payload);
}

export async function searchSiiOficios(query: string) {
  return postCroma("/cl/sii/oficios-search/v1", { query: query.trim() });
}

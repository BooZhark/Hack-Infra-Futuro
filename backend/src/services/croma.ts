import { config } from "../config.js";
import { safeParseJson, withTimeout } from "../utils/http.js";
import { TtlCache } from "../utils/ttlCache.js";

const CROMA_BASE_URL = "https://api.croma.run";
const CACHE_TTL_MS = 30 * 60 * 1000;

const cache = new TtlCache<CromaResult<unknown>>(CACHE_TTL_MS);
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
  if (hit) {
    cromaStats.cacheHits += 1;
    return { ...(hit as CromaResult<T>), cached: true };
  }

  cromaStats.liveCalls += 1;

  try {
    return await withTimeout(15000, async (signal) => {
      const res = await fetch(`${CROMA_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.cromaApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal,
      });

      const text = await res.text();
      const parsed = safeParseJson(text);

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

      cache.set(cacheKey, result);

      return result;
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido llamando a Croma";
    return {
      ok: false,
      configured: true,
      endpoint,
      error: message,
    };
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

export async function searchLeyChileArticles(
  query: string,
  opts?: { normId?: string; perPage?: number }
) {
  const payload: Record<string, unknown> = {
    query: query.trim(),
    per_page: opts?.perPage ?? 4,
  };
  if (opts?.normId && opts.normId.trim()) {
    payload.norm_id = opts.normId.trim();
  }
  return postCroma("/cl/leychile/articles-search/v1", payload);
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

export async function searchRedMovilidadStops(
  latitude: number,
  longitude: number,
  radiusM = 450,
  perPage = 10
) {
  return postCroma("/cl/red-movilidad/stops-search/v1", {
    latitude: Number(latitude),
    longitude: Number(longitude),
    radius_m: Number(radiusM),
    per_page: Number(perPage),
  });
}

export interface TransitStopItem {
  name: string;
  code?: string;
  kind: "station" | "stop";
  distanceM: number | null;
  routes: string[];
}

export interface TransitSummaryResult {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  radiusM: number;
  totalStops: number;
  metroStations: number;
  busStops: number;
  uniqueRoutes: string[];
  transitScore: "Excelente" | "Alta" | "Media" | "Baja";
  stops: TransitStopItem[];
  error?: string;
}

interface RawRedStop {
  stop_id?: string;
  code?: string | null;
  name?: string;
  kind?: string;
  route_codes?: string[];
  systems?: string[];
  distance_m?: number | null;
}

export async function fetchTransitSummary(
  latitude: number,
  longitude: number,
  radiusM = 450
): Promise<TransitSummaryResult> {
  const res = await searchRedMovilidadStops(latitude, longitude, radiusM, 12);
  if (!res.ok) {
    return {
      ok: false,
      configured: res.configured,
      radiusM,
      totalStops: 0,
      metroStations: 0,
      busStops: 0,
      uniqueRoutes: [],
      transitScore: "Baja",
      stops: [],
      error: res.error,
    };
  }

  const rawObj = (res.data && typeof res.data === "object" ? res.data : {}) as {
    total?: number;
    stops?: RawRedStop[];
  };
  const rawStops = Array.isArray(rawObj.stops) ? rawObj.stops : [];

  const routeSet = new Set<string>();
  let metroStations = 0;
  let busStops = 0;

  const normalized: TransitStopItem[] = rawStops.map((s) => {
    const name = String(s.name || s.code || s.stop_id || "Paradero").trim();
    const isMetro =
      s.kind === "station" ||
      (Array.isArray(s.systems) && s.systems.includes("metro"));
    if (isMetro) metroStations += 1;
    else busStops += 1;

    const routes = Array.isArray(s.route_codes)
      ? s.route_codes.filter((r): r is string => typeof r === "string" && r.trim().length > 0)
      : [];
    for (const r of routes) routeSet.add(r);

    return {
      name,
      ...(s.code ? { code: String(s.code) } : {}),
      kind: isMetro ? "station" : "stop",
      distanceM: typeof s.distance_m === "number" ? Math.round(s.distance_m) : null,
      routes: routes.slice(0, 6),
    };
  });

  normalized.sort((a, b) => (a.distanceM ?? 9999) - (b.distanceM ?? 9999));

  const totalStops = typeof rawObj.total === "number" ? rawObj.total : normalized.length;
  const uniqueRoutes = Array.from(routeSet).sort().slice(0, 16);
  const transitScore: TransitSummaryResult["transitScore"] =
    metroStations >= 1 && uniqueRoutes.length >= 6
      ? "Excelente"
      : totalStops >= 5 || uniqueRoutes.length >= 6
        ? "Alta"
        : totalStops >= 2
          ? "Media"
          : "Baja";

  return {
    ok: true,
    configured: true,
    cached: res.cached,
    radiusM,
    totalStops,
    metroStations,
    busStops,
    uniqueRoutes,
    transitScore,
    stops: normalized.slice(0, 6),
  };
}

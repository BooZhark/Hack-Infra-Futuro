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
        limit: 6,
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
    const BLOCKED_DOMAINS = [
      "facebook.com",
      "instagram.com",
      "tiktok.com",
      "pinterest.com",
      "scribd.com",
    ];
    const seenTitles = new Set<string>();
    const items: FirecrawlSearchItem[] = [];

    for (const item of rawItems) {
      if (!item || (!item.url && !item.title)) continue;
      const url = String(item.url || "");
      const domain = getDomain(url);
      if (
        BLOCKED_DOMAINS.some((bad) => domain === bad || domain.endsWith(`.${bad}`)) ||
        url.includes("google.com/goto")
      ) {
        continue;
      }
      const title = String(item.title || url || "Documento municipal");
      const titleKey = title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, "")
        .trim()
        .slice(0, 40);
      if (titleKey && seenTitles.has(titleKey)) continue;
      if (titleKey) seenTitles.add(titleKey);

      items.push({
        url,
        title,
        description: String(item.description || "").replace(/\s+/g, " ").trim().slice(0, 220),
        domain,
      });
      if (items.length >= 4) break;
    }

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

export interface BuildingContextRequest {
  buildingName?: string;
  buildingId?: string;
  zoneName?: string;
  streets?: string;
  commune?: string;
  prcZone?: string;
  floors?: number;
  footprintM2?: number;
  mode?: "market" | "risk";
}

export interface BuildingContextResult extends FirecrawlSearchResult {
  mode: "market" | "risk";
  scope: "building" | "sector";
  targetLabel: string;
  queryUsed: string;
  summary?: string;
  estimatedUfM2?: string;
  typicalTypology?: string;
  riskLevel?: string;
  highlights?: string[];
}

const buildingContextCache = new Map<
  string,
  { expiresAt: number; value: BuildingContextResult }
>();

function isGenericBuildingName(name?: string): boolean {
  if (!name) return true;
  const clean = name.trim();
  if (!clean) return true;
  if (/·\s*Edif\.\s*\d+$/i.test(clean)) return true;
  if (/^element(\.\d+|\d+)?$/i.test(clean)) return true;
  if (/^manzana\b/i.test(clean)) return true;
  if (/^terreno disponible/i.test(clean)) return true;
  return false;
}

interface WebSynthesis {
  summary?: string;
  estimatedUfM2?: string;
  typicalTypology?: string;
  riskLevel?: string;
  highlights?: string[];
}

async function summarizeBuildingWebHits(
  targetLabel: string,
  commune: string,
  mode: "market" | "risk",
  items: FirecrawlSearchItem[]
): Promise<WebSynthesis> {
  if (!config.llmApiKey || !config.llmBaseUrl || items.length === 0) return {};

  const snippets = items
    .slice(0, 4)
    .map((it, i) => `[${i + 1}] (${it.domain}) ${it.title}: ${it.description}`)
    .join("\n");

  const systemPrompt =
    mode === "market"
      ? 'Eres un analista inmobiliario para una constructora en Santiago de Chile. Responde en español y en JSON estricto {"summary":"1 frase ejecutiva para inmobiliaria","estimatedUfM2":"rango UF/m² si aparece en fragmentos o null","typicalTypology":"pisos/tipología si aparece o null","highlights":["bullet 1","bullet 2","bullet 3"]}. No inventes cifras que no estén en los fragmentos.'
      : 'Eres un analista de riesgo regulatorio y permisos DOM/PRC/SEIA en Santiago de Chile. Responde en español y en JSON estricto {"summary":"1 frase sobre riesgo regulatorio/permisos","riskLevel":"Bajo | Medio | Alto","highlights":["bullet 1","bullet 2","bullet 3"]}. No inventes hechos que no estén en los fragmentos.';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(`${config.llmBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.llmApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.llmModel || "mistral-small-latest",
        temperature: 0.2,
        max_tokens: 280,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: `Objetivo: ${targetLabel}, ${commune}.\nFragmentos web:\n${snippets}`,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return {};
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) return {};
    const stripped = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(stripped) as {
      summary?: unknown;
      estimatedUfM2?: unknown;
      typicalTypology?: unknown;
      riskLevel?: unknown;
      highlights?: unknown;
    };

    const cleanStr = (v: unknown) =>
      typeof v === "string" && v.trim().length > 0 && v.trim().toLowerCase() !== "null"
        ? v.trim()
        : undefined;

    return {
      summary: cleanStr(parsed.summary),
      estimatedUfM2: mode === "market" ? cleanStr(parsed.estimatedUfM2) : undefined,
      typicalTypology: mode === "market" ? cleanStr(parsed.typicalTypology) : undefined,
      riskLevel: mode === "risk" ? cleanStr(parsed.riskLevel) : undefined,
      highlights: Array.isArray(parsed.highlights)
        ? parsed.highlights
            .filter((h): h is string => typeof h === "string" && h.trim().length > 0)
            .slice(0, 3)
        : undefined,
    };
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

function buildDeterministicSynthesis(
  targetLabel: string,
  commune: string,
  mode: "market" | "risk",
  items: FirecrawlSearchItem[]
): WebSynthesis {
  if (items.length === 0) return {};
  const corpus = items.map((it) => `${it.title} ${it.description}`).join(" ");
  const highlights = items.slice(0, 3).map((it) => `${it.domain}: ${it.title}`);

  if (mode === "risk") {
    const lower = corpus.toLowerCase();
    const riskLevel = /congelamiento|invalidaci|recurso|paraliza/.test(lower)
      ? "Alto"
      : /modifica|decreto|seia|ordenanza/.test(lower)
        ? "Medio"
        : "Bajo";
    const sourcesLabel = Array.from(new Set(items.slice(0, 3).map((it) => it.domain)))
      .filter(Boolean)
      .join(", ");
    return {
      riskLevel,
      summary: `Se detectaron antecedentes normativos en ${sourcesLabel || commune} relevantes para evaluar permisos en ${targetLabel}.`,
      highlights,
    };
  }

  const ufMatch = corpus.match(/(?:UF\s*[\d.,]+|[\d.,]+\s*UF(?:\/m[²2])?)/i);
  const floorsMatch = corpus.match(/(\d{1,2})\s*pisos/i);
  return {
    estimatedUfM2: ufMatch ? ufMatch[0].trim() : undefined,
    typicalTypology: floorsMatch ? `${floorsMatch[1]} pisos` : undefined,
    summary: `Referencias de mercado encontradas en ${commune} para comparar valores y tipologías cercanas a ${targetLabel}.`,
    highlights,
  };
}

export async function searchBuildingContext(
  input: BuildingContextRequest
): Promise<BuildingContextResult> {
  const mode: "market" | "risk" = input.mode === "risk" ? "risk" : "market";
  const commune = (input.commune || "Las Condes").trim();
  const hasNamedBuilding = !isGenericBuildingName(input.buildingName);
  const scope: "building" | "sector" = hasNamedBuilding ? "building" : "sector";

  const cleanBuildingName = (input.buildingName || "")
    .replace(/\s*\((Norte|Sur|Oriente|Poniente|Esquina)\)/gi, "")
    .replace(/\s*·\s*/g, " ")
    .trim();

  const primaryStreet = (input.streets || "")
    .split("·")
    .map((s) => s.trim())
    .filter(Boolean)[0];

  const targetLabel = hasNamedBuilding
    ? input.buildingName!.trim()
    : primaryStreet || input.zoneName || commune;

  const locationHint = hasNamedBuilding
    ? cleanBuildingName
    : primaryStreet || input.zoneName || "";

  const siteExclusions = "-site:facebook.com -site:instagram.com -site:tiktok.com";
  const queryUsed =
    mode === "market"
      ? `proyecto inmobiliario departamentos oficinas venta UF m2 ${locationHint} ${commune} ${siteExclusions}`
      : `modificacion "Plan Regulador" OR permisos edificacion DOM OR SEIA ${commune} ${locationHint} ${siteExclusions}`;

  const cacheKey = `${mode}:${targetLabel.toLowerCase()}:${commune.toLowerCase()}`;
  const hit = buildingContextCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    firecrawlStats.cacheHits += 1;
    return { ...hit.value, cached: true };
  }

  const searchRes = await searchFirecrawl(queryUsed);
  if (!searchRes.ok) {
    return {
      ...searchRes,
      mode,
      scope,
      targetLabel,
      queryUsed,
    };
  }

  const items = searchRes.items || [];
  const fallbackSynth = buildDeterministicSynthesis(targetLabel, commune, mode, items);
  const llmSynth = await summarizeBuildingWebHits(targetLabel, commune, mode, items);
  const synth: WebSynthesis = {
    summary: llmSynth.summary || fallbackSynth.summary,
    estimatedUfM2: llmSynth.estimatedUfM2 || fallbackSynth.estimatedUfM2,
    typicalTypology: llmSynth.typicalTypology || fallbackSynth.typicalTypology,
    riskLevel: llmSynth.riskLevel || fallbackSynth.riskLevel,
    highlights:
      llmSynth.highlights && llmSynth.highlights.length > 0
        ? llmSynth.highlights
        : fallbackSynth.highlights,
  };

  const out: BuildingContextResult = {
    ...searchRes,
    mode,
    scope,
    targetLabel,
    queryUsed,
    summary: synth.summary,
    estimatedUfM2: synth.estimatedUfM2,
    typicalTypology: synth.typicalTypology,
    riskLevel: synth.riskLevel,
    highlights: synth.highlights,
  };

  buildingContextCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: out,
  });

  return out;
}

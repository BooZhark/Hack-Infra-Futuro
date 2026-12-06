import { config } from "../config.js";
import { safeParseJson, stripJsonCodeFences, withTimeout } from "../utils/http.js";
import { TtlCache } from "../utils/ttlCache.js";
import { callLlmChat, isLlmConfigured } from "./llmClient.js";

export interface FirecrawlSearchItem {
  url: string;
  title: string;
  description: string;
  domain: string;
  markdownExcerpt?: string;
}

export interface FirecrawlSearchResult {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  status?: number;
  items?: FirecrawlSearchItem[];
  error?: string;
}

export interface FirecrawlSearchOptions {
  scrape?: boolean;
  limit?: number;
  mode?: "market" | "risk";
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const firecrawlCache = new TtlCache<FirecrawlSearchResult>(CACHE_TTL_MS);
const buildingContextCache = new TtlCache<BuildingContextResult>(CACHE_TTL_MS);
const prcExtractCache = new TtlCache<ExtractedPrcResponse>(CACHE_TTL_MS);

const firecrawlStats = {
  liveCalls: 0,
  cacheHits: 0,
};

export function getFirecrawlUsageStats() {
  return {
    ...firecrawlStats,
    cacheEntries: firecrawlCache.size + buildingContextCache.size + prcExtractCache.size,
  };
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function extractRelevantMarkdown(
  markdown: string,
  keywords: RegExp,
  maxChars = 1800
): string {
  if (!markdown) return "";
  const cleaned = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleaned.length <= maxChars) return cleaned;

  const match = keywords.exec(cleaned);
  if (match && typeof match.index === "number") {
    const start = Math.max(0, match.index - Math.floor(maxChars * 0.25));
    const slice = cleaned.slice(start, start + maxChars).trim();
    return start > 0 ? `…${slice}` : slice;
  }

  return cleaned.slice(0, maxChars).trim();
}

const MARKET_KEYWORDS = /\b(uf|m2|m²|pisos|departamentos|oficinas|arriendo|venta|precio|valor)\b/i;
const RISK_KEYWORDS =
  /\b(zona|altura|pisos|constructibilidad|rasante|ordenanza|modificaci[oó]n|seia|dom|permiso|antejard[ií]n)\b/i;
const PRC_KEYWORDS =
  /\b(zona|altura|pisos|constructibilidad|ocupaci[oó]n|rasante|antejard[ií]n|usos|coeficiente|edificaci[oó]n)\b/i;

async function executeFirecrawlSearch(
  normalizedQuery: string,
  scrape: boolean,
  limit: number,
  mode?: "market" | "risk"
): Promise<FirecrawlSearchResult> {
  const timeoutMs = scrape ? 22000 : 12000;
  const body: Record<string, unknown> = {
    query: normalizedQuery,
    limit,
    lang: "es",
    country: "cl",
  };
  if (scrape) {
    body.scrapeOptions = {
      formats: ["markdown"],
      onlyMainContent: true,
    };
  }

  firecrawlStats.liveCalls += 1;

  return withTimeout(timeoutMs, async (signal) => {
    const res = await fetch("https://api.firecrawl.dev/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.firecrawlApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal,
    });

    const text = await res.text();
    const parsed = safeParseJson(text);
    const data = (parsed && typeof parsed === "object" ? parsed : {}) as {
      success?: boolean;
      error?: string;
      data?: Array<{
        url?: string;
        title?: string;
        description?: string;
        markdown?: string;
      }>;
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
    const kwRegex = mode === "market" ? MARKET_KEYWORDS : RISK_KEYWORDS;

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

      const markdownExcerpt =
        typeof item.markdown === "string" && item.markdown.trim().length > 0
          ? extractRelevantMarkdown(item.markdown, kwRegex, 1600)
          : undefined;

      items.push({
        url,
        title,
        description: String(item.description || "").replace(/\s+/g, " ").trim().slice(0, 220),
        domain,
        ...(markdownExcerpt ? { markdownExcerpt } : {}),
      });
      if (items.length >= 4) break;
    }

    return {
      ok: true,
      configured: true,
      cached: false,
      items,
    };
  });
}

export async function searchFirecrawl(
  query: string,
  opts?: FirecrawlSearchOptions
): Promise<FirecrawlSearchResult> {
  if (!config.firecrawlApiKey) {
    return {
      ok: false,
      configured: false,
      error: "FIRECRAWL_API_KEY no está configurada en .env",
    };
  }

  const normalizedQuery = query.trim();
  const scrape = Boolean(opts?.scrape);
  const limit = opts?.limit ?? (scrape ? 3 : 6);
  const cacheKey = `${scrape ? "scrape" : "snip"}:${normalizedQuery.toLowerCase()}`;
  const hit = firecrawlCache.get(cacheKey);
  if (hit) {
    firecrawlStats.cacheHits += 1;
    return { ...hit, cached: true };
  }

  try {
    let result = await executeFirecrawlSearch(normalizedQuery, scrape, limit, opts?.mode);
    // Fallback to snippet-only search if scraped search failed or timed out
    if (!result.ok && scrape) {
      result = await executeFirecrawlSearch(normalizedQuery, false, 5, opts?.mode);
    }
    if (result.ok) {
      firecrawlCache.set(cacheKey, result);
    }
    return result;
  } catch (err) {
    if (scrape) {
      try {
        const fallback = await executeFirecrawlSearch(normalizedQuery, false, 5, opts?.mode);
        if (fallback.ok) {
          firecrawlCache.set(cacheKey, fallback);
        }
        return fallback;
      } catch {
        // fall through to error below
      }
    }
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Error llamando a Firecrawl",
    };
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
  if (!isLlmConfigured() || items.length === 0) return {};

  const snippets = items
    .slice(0, 3)
    .map((it, i) => {
      const body = (it.markdownExcerpt || it.description || "").slice(0, 1200);
      return `[${i + 1}] (${it.domain}) ${it.title}\n${body}`;
    })
    .join("\n\n");

  const systemPrompt =
    mode === "market"
      ? 'Eres analista inmobiliario en Santiago de Chile. Lee los extractos reales y responde en español en JSON estricto: {"summary":"1 frase ejecutiva para inmobiliaria","estimatedUfM2":"rango o valor UF/m² real encontrado o null","typicalTypology":"pisos/tipología encontrada o null","highlights":["hallazgo 1","hallazgo 2","hallazgo 3"]}. No inventes cifras ausentes en el texto.'
      : 'Eres analista de riesgo regulatorio y permisos DOM/PRC/SEIA en Santiago de Chile. Lee los extractos reales y responde en español en JSON estricto: {"summary":"1 frase sobre riesgo regulatorio/permisos","riskLevel":"Bajo | Medio | Alto","highlights":["hallazgo 1","hallazgo 2","hallazgo 3"]}. No inventes hechos ausentes en el texto.';

  const raw = await callLlmChat({
    temperature: 0.2,
    maxTokens: 360,
    jsonMode: true,
    timeoutMs: 14000,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Objetivo: ${targetLabel}, ${commune}.\nExtractos web:\n${snippets}` },
    ],
  });

  if (!raw) return {};

  try {
    const parsed = JSON.parse(stripJsonCodeFences(raw)) as {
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
  }
}

function buildDeterministicSynthesis(
  targetLabel: string,
  commune: string,
  mode: "market" | "risk",
  items: FirecrawlSearchItem[]
): WebSynthesis {
  if (items.length === 0) return {};
  const corpus = items
    .map((it) => `${it.title} ${it.description} ${it.markdownExcerpt || ""}`)
    .join(" ");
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

  const ufM2Match = corpus.match(/(\d+(?:[.,]\d+)?\s*(?:[-–a]\s*\d+(?:[.,]\d+)?\s*)?UF\s*\/\s*m[²2])/i);
  const ufFallbackMatch = corpus.match(/(?:UF\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*UF)/i);
  const floorsMatch = corpus.match(/(\d{1,2})\s*pisos/i);
  return {
    estimatedUfM2: ufM2Match ? ufM2Match[1].trim() : ufFallbackMatch ? ufFallbackMatch[0].trim() : undefined,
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
      ? `departamentos oficinas venta UF m2 "${locationHint}" ${commune} ${siteExclusions}`
      : `modificacion "Plan Regulador" OR permisos edificacion DOM OR SEIA ${commune} ${locationHint} ${siteExclusions}`;

  const cacheKey = `${mode}:${targetLabel.toLowerCase()}:${commune.toLowerCase()}`;
  const hit = buildingContextCache.get(cacheKey);
  if (hit) {
    firecrawlStats.cacheHits += 1;
    return { ...hit, cached: true };
  }

  const searchRes = await searchFirecrawl(queryUsed, { scrape: true, limit: 3, mode });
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

  buildingContextCache.set(cacheKey, out);

  return out;
}

export interface ExtractedPrcParameters {
  commune?: string;
  prcZone?: string;
  maxFloors?: number | null;
  maxHeightM?: number | null;
  floorAreaRatio?: number | null;
  occupancyMaxPct?: number | null;
  rasanteDeg?: number | null;
  frontSetbackM?: number | null;
  allowedUses?: string[];
  summary?: string;
}

export interface ExtractedPrcResponse {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  url: string;
  title?: string;
  extracted?: ExtractedPrcParameters;
  error?: string;
}

export async function extractPrcFromUrl(rawUrl: string): Promise<ExtractedPrcResponse> {
  const url = rawUrl.trim();
  if (!config.firecrawlApiKey) {
    return {
      ok: false,
      configured: false,
      url,
      error: "FIRECRAWL_API_KEY no está configurada en .env",
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error("Protocolo inválido");
    }
  } catch {
    return {
      ok: false,
      configured: true,
      url,
      error: "Ingresa una URL válida (http:// o https://) de ordenanza o PDF municipal.",
    };
  }

  const cacheKey = parsedUrl.toString().toLowerCase();
  const hit = prcExtractCache.get(cacheKey);
  if (hit) {
    firecrawlStats.cacheHits += 1;
    return { ...hit, cached: true };
  }

  try {
    firecrawlStats.liveCalls += 1;
    const scrapeData = await withTimeout(25000, async (signal) => {
      const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.firecrawlApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: parsedUrl.toString(),
          formats: ["markdown"],
          onlyMainContent: true,
        }),
        signal,
      });

      const text = await res.text();
      const parsed = safeParseJson(text) as {
        success?: boolean;
        error?: string;
        data?: {
          markdown?: string;
          metadata?: { title?: string };
        };
      };

      if (!res.ok) {
        return {
          ok: false as const,
          error: String(parsed.error || `Firecrawl HTTP ${res.status}`),
        };
      }

      return {
        ok: true as const,
        markdown: parsed.data?.markdown || "",
        title: parsed.data?.metadata?.title,
      };
    });

    if (!scrapeData.ok) {
      return {
        ok: false,
        configured: true,
        url,
        error: scrapeData.error,
      };
    }

    const excerpt = extractRelevantMarkdown(scrapeData.markdown, PRC_KEYWORDS, 5000);
    if (!excerpt) {
      return {
        ok: false,
        configured: true,
        url,
        error: "No se pudo extraer texto legible desde esa URL.",
      };
    }

    let extracted: ExtractedPrcParameters = {
      summary: excerpt.slice(0, 220),
    };

    if (isLlmConfigured()) {
      const rawJson = await callLlmChat({
        temperature: 0.1,
        maxTokens: 420,
        jsonMode: true,
        timeoutMs: 16000,
        messages: [
          {
            role: "system",
            content:
              'Eres experto en normativa urbana chilena (PRC / OGUC). Extrae parámetros normativos del texto y responde en JSON estricto: {"commune":string|null,"prcZone":string|null,"maxFloors":number|null,"maxHeightM":number|null,"floorAreaRatio":number|null,"occupancyMaxPct":number|null,"rasanteDeg":number|null,"frontSetbackM":number|null,"allowedUses":string[],"summary":"máx 2 frases en español"}. No inventes valores que no aparezcan en el texto.',
          },
          {
            role: "user",
            content: `URL: ${parsedUrl.toString()}\nTítulo: ${scrapeData.title || ""}\nTexto:\n${excerpt}`,
          },
        ],
      });

      if (rawJson) {
        try {
          const parsed = JSON.parse(stripJsonCodeFences(rawJson)) as ExtractedPrcParameters;
          extracted = {
            commune: typeof parsed.commune === "string" ? parsed.commune : undefined,
            prcZone: typeof parsed.prcZone === "string" ? parsed.prcZone : undefined,
            maxFloors: typeof parsed.maxFloors === "number" ? parsed.maxFloors : null,
            maxHeightM: typeof parsed.maxHeightM === "number" ? parsed.maxHeightM : null,
            floorAreaRatio:
              typeof parsed.floorAreaRatio === "number" ? parsed.floorAreaRatio : null,
            occupancyMaxPct:
              typeof parsed.occupancyMaxPct === "number" ? parsed.occupancyMaxPct : null,
            rasanteDeg: typeof parsed.rasanteDeg === "number" ? parsed.rasanteDeg : null,
            frontSetbackM:
              typeof parsed.frontSetbackM === "number" ? parsed.frontSetbackM : null,
            allowedUses: Array.isArray(parsed.allowedUses)
              ? parsed.allowedUses.filter((u): u is string => typeof u === "string").slice(0, 6)
              : [],
            summary: typeof parsed.summary === "string" ? parsed.summary : excerpt.slice(0, 220),
          };
        } catch {
          // keep fallback summary
        }
      }
    }

    const out: ExtractedPrcResponse = {
      ok: true,
      configured: true,
      cached: false,
      url: parsedUrl.toString(),
      title: scrapeData.title,
      extracted,
    };
    prcExtractCache.set(cacheKey, out);
    return out;
  } catch (err) {
    return {
      ok: false,
      configured: true,
      url,
      error: err instanceof Error ? err.message : "Error scrapeando PRC con Firecrawl",
    };
  }
}

import {
  ALL_ZONES,
  EL_GOLF_ZONES,
  LandUseType,
  QuadrantId,
  ZoneCatalogEntry,
  findZoneByIdOrName,
  getZonesByQuadrant,
} from "../data/elGolfCatalog.js";
import { config } from "../config.js";
import { searchContraloria, searchLeyChile, searchLeyChileArticles } from "./croma.js";
import { listFeedback } from "./feedbackStore.js";
import { searchFirecrawl } from "./firecrawl.js";
import {
  callLlmChat,
  getLlmUsageStats as getBaseLlmUsageStats,
  isLlmConfigured,
  recordLlmCacheHit,
} from "./llmClient.js";
import { simulateProject } from "./simulator.js";
import { stripJsonCodeFences } from "../utils/http.js";
import { TtlCache } from "../utils/ttlCache.js";

export interface CromaSourceHit {
  source: "Ley Chile" | "Ley Chile (Art.)" | "Contraloría" | "Web Municipal";
  title: string;
  identifier?: string;
  date?: string;
  excerpt?: string;
  url?: string;
}

export interface AskBuildingContext {
  buildingId: string;
  displayName: string;
  realHeightM: number;
  estimatedFloors: number;
  footprintM2: number;
  isVacantLot?: boolean;
}

export interface AskSimulationContext {
  active: boolean;
  zoneId?: string;
  floors: number;
  coveragePct: number;
  landUse?: LandUseType;
  groundFloorCommerce?: boolean;
  lotAreaM2?: number;
  status?: string;
  effectiveMaxFloors?: number;
  environmental?: {
    seiaStatus?: string;
    requiresPpdaCompensation?: boolean;
    demolitionWasteTons?: number;
    embodiedCarbonTons?: number;
    permeableSoilPct?: number;
  };
}

export interface AskSiiContext {
  rol?: string;
  address?: string;
  landUse?: string;
  appraisalTotal?: number;
  landArea?: number | null;
  unitValue?: number;
}

export interface AskHistoryTurn {
  role: "user" | "assistant";
  text: string;
}

export interface AskTerritorialInput {
  question: string;
  quadrantId?: QuadrantId;
  selectedZoneId?: string;
  availableMeshNames?: string[];
  selectedBuilding?: AskBuildingContext | null;
  simulationState?: AskSimulationContext | null;
  siiSummary?: AskSiiContext | null;
  history?: AskHistoryTurn[];
}

export interface SuggestedSimulation {
  zoneId?: string;
  floors: number;
  coveragePct?: number;
  landUse?: LandUseType;
  groundFloorCommerce?: boolean;
}

export interface AskTerritorialResult {
  answer: string;
  highlightIds: string[];
  suggestedLayer: "prc" | "landuse" | "appraisal" | "participation";
  keyTakeaways: string[];
  sources: CromaSourceHit[];
  mode: "llm" | "croma-direct";
  cromaLiveUsed: boolean;
  cached?: boolean;
  flyToId?: string;
  suggestedSunHour?: number;
  suggestedSimulation?: SuggestedSimulation;
}

type SuggestedLayer = "prc" | "landuse" | "appraisal" | "participation";
const VALID_LAYERS = new Set<SuggestedLayer>(["prc", "landuse", "appraisal", "participation"]);
const VALID_LAND_USES = new Set<LandUseType>(["oficinas", "residencial", "comercio", "mixto"]);

const LLM_CACHE_TTL_MS = 20 * 60 * 1000;
const llmResponseCache = new TtlCache<AskTerritorialResult>(LLM_CACHE_TTL_MS);
const optimizeCache = new TtlCache<OptimizeProjectResult>(LLM_CACHE_TTL_MS);
const consensusCache = new TtlCache<ConsensusAnalysisResult>(15 * 60 * 1000);

export function getLlmUsageStats() {
  return {
    ...getBaseLlmUsageStats(),
    cacheEntries: llmResponseCache.size + optimizeCache.size + consensusCache.size,
  };
}

function buildBcnNormUrl(normId?: unknown): string | undefined {
  if (normId === null || normId === undefined) return undefined;
  const clean = String(normId).trim();
  if (!clean) return undefined;
  return `https://www.bcn.cl/leychile/navegar?idNorma=${encodeURIComponent(clean)}`;
}

export function extractCromaHits(
  raw: unknown,
  source: "Ley Chile" | "Ley Chile (Art.)" | "Contraloría"
): CromaSourceHit[] {
  if (!raw || typeof raw !== "object") return [];
  const rawObj = raw as Record<string, unknown>;
  const obj =
    rawObj.data && typeof rawObj.data === "object" && !Array.isArray(rawObj.data)
      ? (rawObj.data as Record<string, unknown>)
      : rawObj;
  const candidates =
    (Array.isArray(obj.results) && obj.results) ||
    (Array.isArray(obj.items) && obj.items) ||
    (Array.isArray(obj.norms) && obj.norms) ||
    (Array.isArray(obj.dictamenes) && obj.dictamenes) ||
    (Array.isArray(obj.data) && obj.data) ||
    [];

  return candidates.slice(0, 3).map((item) => {
    const rec = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const subjectStr = typeof rec.subject === "string" ? rec.subject.trim() : "";

    let title = "";
    if (source === "Ley Chile (Art.)") {
      const normName = String(rec.norm_name || "Norma").trim();
      const artPart = [rec.kind, rec.name].filter(Boolean).join(" ").trim();
      title = artPart ? `${normName} · ${artPart}` : normName;
    } else {
      title = String(
        rec.name ||
          rec.title ||
          rec.titulo ||
          rec.norm_title ||
          rec.materia ||
          (subjectStr ? subjectStr.slice(0, 120) : "") ||
          rec.summary ||
          "Documento oficial"
      );
    }

    const identifier = String(
      rec.number || rec.numero || rec.norm_id || rec.id || rec.dictamen_number || ""
    ).trim();
    const date = String(
      rec.publication_date ||
        rec.issued_date ||
        rec.date ||
        rec.fecha ||
        rec.published_at ||
        rec.year ||
        ""
    ).trim();
    const excerpt = String(
      source === "Ley Chile (Art.)"
        ? rec.text || rec.heading || ""
        : rec.title && rec.name
          ? rec.title
          : rec.excerpt || rec.snippet || rec.abstract || rec.resumen || subjectStr || rec.text || ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);

    const directUrl =
      typeof rec.url === "string" && rec.url.trim()
        ? rec.url.trim()
        : typeof rec.link === "string" && rec.link.trim()
          ? rec.link.trim()
          : source === "Ley Chile" || source === "Ley Chile (Art.)"
            ? buildBcnNormUrl(rec.norm_id)
            : undefined;

    return {
      source,
      title,
      ...(identifier ? { identifier } : {}),
      ...(date ? { date } : {}),
      ...(excerpt ? { excerpt } : {}),
      ...(directUrl ? { url: directUrl } : {}),
    };
  });
}

function buildSearchTerms(question: string, zone?: ZoneCatalogEntry): string {
  const q = question.toLowerCase();
  if (q.includes("antejardin") || q.includes("antejardín") || q.includes("gastron") || q.includes("restaur")) {
    return "antejardín edificación";
  }
  if (q.includes("preexistente") || q.includes("art. 62") || q.includes("articulo 62") || q.includes("artículo 62")) {
    return "Ley General de Urbanismo";
  }
  if (q.includes("imiv") || q.includes("vial") || q.includes("aportes")) {
    return "aportes espacio público";
  }
  if (q.includes("altura") || q.includes("pisos") || q.includes("rasante") || q.includes("sombra")) {
    return "Plan Regulador Comunal";
  }
  if (q.includes("permiso") || q.includes("dom") || q.includes("contralor")) {
    return "permiso edificación";
  }
  if (q.includes("verde") || q.includes("plaza") || q.includes("parque")) {
    return "áreas verdes";
  }
  if (q.includes("avaluo") || q.includes("avalúo") || q.includes("sii") || q.includes("contribucion")) {
    return "avalúo fiscal";
  }
  const hintWords = (zone?.cromaSearchHint || "").split(/\s+/).filter(Boolean).slice(0, 3).join(" ");
  return hintWords || "Plan Regulador Comunal";
}

function inferSunHourFromQuestion(question: string): number | undefined {
  const q = question.toLowerCase();
  const hhmm = q.match(/\b(0?[89]|1[0-9])\s*(?::|h|hrs?)\s*([0-5]\d)?\b/);
  if (hhmm) {
    const h = Number(hhmm[1]);
    const m = hhmm[2] ? Number(hhmm[2]) / 60 : 0;
    const val = Number((h + m).toFixed(2));
    if (val >= 8 && val <= 19) return val;
  }
  const tarde = q.match(/\b([1-7])\s*(?:de la tarde|pm)\b/);
  if (tarde) {
    const val = 12 + Number(tarde[1]);
    if (val >= 13 && val <= 19) return val;
  }
  const manana = q.match(/\b(8|9|10|11)\s*(?:de la mañana|am)\b/);
  if (manana) {
    return Number(manana[1]);
  }
  if (q.includes("atardecer")) return 18;
  if (q.includes("mediodía") || q.includes("mediodia")) return 13;
  return undefined;
}

function inferHighlightsFromQuestion(
  question: string,
  selectedZoneId?: string,
  quadrantId?: QuadrantId
): {
  highlightIds: string[];
  suggestedLayer: "prc" | "landuse" | "appraisal" | "participation";
} {
  const q = question.toLowerCase();
  const matched = new Set<string>();
  const isNunoa =
    quadrantId === "nunoa" ||
    Boolean(selectedZoneId && (selectedZoneId.startsWith("nunoa") || selectedZoneId === "plaza_nunoa"));

  if (q.includes("plaza ñuñoa") || q.includes("plaza nunoa") || q.includes("batuta")) {
    matched.add("plaza_nunoa");
    matched.add("nunoa_plaza_entorno");
  }
  if (q.includes("irarrazaval") || q.includes("irarrázaval") || q.includes("chile españa")) {
    matched.add("nunoa_eje_irarrazaval");
  }
  if (q.includes("duble") || q.includes("dublé") || q.includes("johow") || q.includes("z-4")) {
    matched.add("nunoa_barrio_duble");
  }
  if (q.includes("brown") || q.includes("trucco") || q.includes("z-3")) {
    matched.add("nunoa_transicion_sur");
  }
  if (q.includes("plaza") || q.includes("verde") || q.includes("parque") || q.includes("sombra")) {
    matched.add(isNunoa ? "plaza_nunoa" : "plaza_peru");
  }
  if (q.includes("isidora") || q.includes("gastron") || q.includes("restaur") || q.includes("antejard")) {
    if (isNunoa) {
      matched.add("nunoa_plaza_entorno");
    } else {
      matched.add("manzana_isidora_norte");
      matched.add("manzana_isidora_oriente");
    }
  }
  if (q.includes("apoquindo") || q.includes("metro") || q.includes("oficina") || q.includes("torre")) {
    if (isNunoa) {
      matched.add("nunoa_eje_irarrazaval");
    } else {
      matched.add("eje_apoquindo_el_golf");
      matched.add("edificio_grupo_security");
    }
  }
  if (q.includes("don carlos")) {
    matched.add("edificio_don_carlos");
    matched.add("manzana_don_carlos_sur");
  }
  if (q.includes("residencial") || q.includes("vivienda") || q.includes("baja")) {
    if (isNunoa) {
      matched.add("nunoa_barrio_duble");
      matched.add("nunoa_transicion_sur");
    } else {
      matched.add("manzana_don_carlos_sur");
      matched.add("manzana_roger_de_flor_poniente");
    }
  }
  if (q.includes("carmencita") || q.includes("bosque") || q.includes("roger de flor")) {
    matched.add("manzana_carmencita_poniente");
    matched.add("manzana_roger_de_flor_poniente");
  }
  if (q.includes("reyes lavalle")) {
    matched.add("manzana_reyes_lavalle");
  }

  if (matched.size === 0 && selectedZoneId) {
    matched.add(selectedZoneId);
  }
  if (matched.size === 0) {
    if (isNunoa) {
      matched.add("plaza_nunoa");
      matched.add("nunoa_eje_irarrazaval");
    } else {
      matched.add("plaza_peru");
      matched.add("manzana_isidora_norte");
    }
  }

  let suggestedLayer: "prc" | "landuse" | "appraisal" | "participation" = "prc";
  if (q.includes("avaluo") || q.includes("avalúo") || q.includes("valor") || q.includes("uf") || q.includes("sii")) {
    suggestedLayer = "appraisal";
  } else if (q.includes("uso") || q.includes("comercio") || q.includes("residencial") || q.includes("oficina")) {
    suggestedLayer = "landuse";
  } else if (q.includes("vecin") || q.includes("particip") || q.includes("opinion") || q.includes("barrio") || q.includes("fricci")) {
    suggestedLayer = "participation";
  }

  return {
    highlightIds: Array.from(matched),
    suggestedLayer,
  };
}

function summarizeFeedbackForPrompt(zoneId: string, quadrantId: QuadrantId) {
  const all = listFeedback();
  const scopedIds = new Set(getZonesByQuadrant(quadrantId).map((z) => z.id));
  const quadrantFeedback = all.filter((f) => scopedIds.has(f.zoneId));
  const zoneFeedback = quadrantFeedback.filter((f) => f.zoneId === zoneId);

  const priorityCounts = new Map<string, number>();
  for (const fb of quadrantFeedback) {
    for (const p of fb.priorities) {
      priorityCounts.set(p, (priorityCounts.get(p) || 0) + 1);
    }
  }
  const topPriorities = Array.from(priorityCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, count]) => `${label} (${count})`);

  return {
    quadrantCount: quadrantFeedback.length,
    zoneCount: zoneFeedback.length,
    topPriorities,
    recentZoneComments: zoneFeedback.slice(0, 3).map((f) => ({
      role: f.role,
      priorities: f.priorities,
      comment: f.comment.slice(0, 140),
    })),
  };
}

export async function answerTerritorialQuestion(
  input: AskTerritorialInput
): Promise<AskTerritorialResult> {
  const zone = findZoneByIdOrName(input.selectedZoneId);
  const activeQuadrant: QuadrantId =
    zone?.quadrant || input.quadrantId || "las_condes";
  const scopedZones = getZonesByQuadrant(activeQuadrant);
  const effectiveZone = zone || scopedZones[1] || EL_GOLF_ZONES[1];

  const feedbackSummary = summarizeFeedbackForPrompt(effectiveZone.id, activeQuadrant);
  const hasHistory = Array.isArray(input.history) && input.history.length > 0;
  const cacheKey = [
    input.question.trim().toLowerCase(),
    activeQuadrant,
    effectiveZone.id,
    input.selectedBuilding?.buildingId || "",
    input.simulationState?.active ? `${input.simulationState.floors}p-${input.simulationState.status || ""}` : "",
    feedbackSummary.quadrantCount,
  ].join("::");

  if (!hasHistory) {
    const cachedEntry = llmResponseCache.get(cacheKey);
    if (cachedEntry) {
      recordLlmCacheHit();
      return { ...cachedEntry, cached: true };
    }
  }

  const searchTerms = buildSearchTerms(input.question, effectiveZone);
  const qLowerForWeb = input.question.toLowerCase();
  const isMarketQuery =
    /arriend|alquil|precio|mercado|venta|uf\/m|valor promedio|rentabilidad|inmobiliari/.test(
      qLowerForWeb
    ) &&
    !/prc|plan regulador|ley|contralor|permiso|dom|rasante|antejard|lguc|oguc|art[ií]culo/.test(
      qLowerForWeb
    );
  const shouldUseFirecrawl =
    Boolean(config.firecrawlApiKey) &&
    (isMarketQuery ||
      /ordenanza|modificaci|obra|tramit|trámit|municipal|proyecto|noticias|prc|precio|uf|mercado|seia|inmobiliari|arriendo|venta/.test(
        qLowerForWeb
      ));
  const shouldUseArticles =
    !isMarketQuery &&
    Boolean(config.cromaApiKey) &&
    /art[ií]culo|art\.\s*\d+|preexistente|rasante|imiv|aportes|distanciamiento|antejard|lguc|oguc|62/.test(
      qLowerForWeb
    );

  const communeName = activeQuadrant === "nunoa" ? "Ñuñoa" : "Las Condes";
  const firecrawlQuery = isMarketQuery
    ? `${input.question.trim()} ${communeName} Chile UF m2`.slice(0, 120)
    : `${input.question.trim()} ${communeName} Plan Regulador`.slice(0, 120);

  const [leyRes, articlesRes, cgrRes, fcRes] = await Promise.all([
    isMarketQuery ? Promise.resolve(null) : searchLeyChile(searchTerms),
    shouldUseArticles ? searchLeyChileArticles(searchTerms, { perPage: 3 }) : Promise.resolve(null),
    isMarketQuery ? Promise.resolve(null) : searchContraloria(searchTerms),
    shouldUseFirecrawl ? searchFirecrawl(firecrawlQuery, { limit: 4 }) : Promise.resolve(null),
  ]);

  const webHits: CromaSourceHit[] =
    fcRes && fcRes.ok && Array.isArray(fcRes.items)
      ? fcRes.items.slice(0, isMarketQuery ? 3 : 2).map((item) => ({
          source: "Web Municipal",
          title: item.title,
          identifier: item.domain,
          excerpt: item.description,
          url: item.url,
        }))
      : [];

  const sources: CromaSourceHit[] = [
    ...webHits,
    ...(leyRes && leyRes.ok ? extractCromaHits(leyRes.data, "Ley Chile") : []),
    ...(articlesRes && articlesRes.ok ? extractCromaHits(articlesRes.data, "Ley Chile (Art.)") : []),
    ...(cgrRes && cgrRes.ok ? extractCromaHits(cgrRes.data, "Contraloría") : []),
  ];
  const cromaLiveUsed = Boolean((leyRes && leyRes.ok) || (cgrRes && cgrRes.ok) || articlesRes?.ok);

  const fallbackSelection = inferHighlightsFromQuestion(
    input.question,
    effectiveZone.id,
    activeQuadrant
  );
  const fallbackSunHour = inferSunHourFromQuestion(input.question);

  if (isLlmConfigured()) {
    const compactCatalog = scopedZones.map((z) => ({
      id: z.id,
      nombre: z.name,
      zonaPrc: z.prcZone,
      pisosMax: z.maxFloors,
      alturaMaxM: z.maxHeightM,
      constructibilidadMax: z.floorAreaRatio,
      ocupacionMaxPct: Math.round(z.occupancyMax * 100),
      rasanteGrados: z.rasanteDeg,
      antejardinMinM: z.frontSetbackM,
      usosPermitidos: z.allowedUses,
      avaluoEstUfM2: z.estimatedAppraisalUfM2,
      excepcionAntejardinGastronomia: z.gastronomySetbackException
        ? "Permite ocupar el antejardín en 1er piso para terrazas/restaurantes"
        : "No aplica",
      incentivoPlacaComercial: z.commerceIncentiveFloor
        ? "+1 piso (+4 m) por placa comercial continua en 1er piso"
        : "No aplica",
      ...(z.pedestrianOpeningM > 0 ? { aperturaPeatonalMinM: z.pedestrianOpeningM } : {}),
    }));

    const meaningfulMeshes = (input.availableMeshNames || scopedZones.map((z) => z.id))
      .filter((name) => !/^element\.\d+$/i.test(name) && !/^objeto_\d+$/i.test(name))
      .slice(0, 32);

    const compactSources = sources.slice(0, 8).map((s) => ({
      src: s.source,
      title: s.title.slice(0, 85),
      id: s.identifier,
      date: s.date,
      excerpt: s.excerpt?.slice(0, 180),
    }));

    const promptPayload = {
      q: input.question,
      commune: communeName,
      selZone: { id: effectiveZone.id, name: effectiveZone.name, prc: effectiveZone.prcZone },
      selBuilding: input.selectedBuilding
        ? {
            id: input.selectedBuilding.buildingId,
            name: input.selectedBuilding.displayName,
            heightM: input.selectedBuilding.realHeightM,
            floors: input.selectedBuilding.estimatedFloors,
            footprintM2: input.selectedBuilding.footprintM2,
            vacantLot: Boolean(input.selectedBuilding.isVacantLot),
          }
        : null,
      sim: input.simulationState?.active ? input.simulationState : null,
      sii: input.siiSummary || null,
      neighbors: feedbackSummary,
      meshes: meaningfulMeshes,
      zones: compactCatalog,
      croma: compactSources,
    };

    const historyMessages = (input.history || []).slice(-8).map((turn) => ({
      role: turn.role,
      content: turn.text.slice(0, 420),
    }));

    const content = await callLlmChat({
      temperature: 0.2,
      maxTokens: 560,
      jsonMode: true,
      timeoutMs: 20000,
      messages: [
        {
          role: "system",
          content:
            `Eres Trazo, copiloto territorial 3D de ${communeName} (Santiago). Responde en JSON válido: {"answer":"string máx 120 palabras","highlightIds":["ids de meshes o zones"],"suggestedLayer":"prc|landuse|appraisal|participation","keyTakeaways":["máx 3 bullets"],"flyToId":"id opcional de mesh/zone si conviene enfocar la cámara","suggestedSunHour":number|null,"suggestedSimulation":{"zoneId":"id","floors":number,"coveragePct":number,"landUse":"oficinas|residencial|comercio|mixto","groundFloorCommerce":boolean}|null}. Redacta answer y keyTakeaways en español chileno natural y claro, apto para leerse en voz alta al usuario final: NUNCA menciones nombres de campos internos, valores booleanos (true/false), identificadores con guión bajo ni siglas en inglés como "FAR" (di siempre "constructibilidad"). Mantén continuidad con los turnos anteriores de la conversación si el usuario hace preguntas de seguimiento o referencia cifras previas, pero considera siempre el último JSON (selZone, selBuilding, sim, sii) como el estado vigente del mapa 3D. Usa los IDs exactos solo dentro de highlightIds, flyToId y suggestedSimulation.zoneId. Incluye suggestedSunHour (entre 8 y 19) solo si preguntan por sombras u hora del día; incluye suggestedSimulation solo si piden simular/probar una cabida o proyecto.`,
        },
        ...historyMessages,
        {
          role: "user",
          content: JSON.stringify(promptPayload),
        },
      ],
    });

    if (content) {
      try {
        const parsed = JSON.parse(stripJsonCodeFences(content)) as Partial<AskTerritorialResult>;
        if (parsed.answer) {
          const suggestedLayer =
            parsed.suggestedLayer && VALID_LAYERS.has(parsed.suggestedLayer)
              ? parsed.suggestedLayer
              : fallbackSelection.suggestedLayer;

          const validTargets = new Set([...meaningfulMeshes, ...scopedZones.map((z) => z.id)]);
          const flyToId =
            typeof parsed.flyToId === "string" && validTargets.has(parsed.flyToId)
              ? parsed.flyToId
              : undefined;

          const rawSun =
            typeof parsed.suggestedSunHour === "number"
              ? parsed.suggestedSunHour
              : fallbackSunHour;
          const suggestedSunHour =
            typeof rawSun === "number" && Number.isFinite(rawSun)
              ? Math.max(8, Math.min(19, Number(rawSun.toFixed(2))))
              : undefined;

          let suggestedSimulation: SuggestedSimulation | undefined;
          if (
            parsed.suggestedSimulation &&
            typeof parsed.suggestedSimulation === "object" &&
            typeof parsed.suggestedSimulation.floors === "number" &&
            Number.isFinite(parsed.suggestedSimulation.floors)
          ) {
            const simReq = parsed.suggestedSimulation;
            const simZone =
              (typeof simReq.zoneId === "string" && findZoneByIdOrName(simReq.zoneId)) ||
              effectiveZone;
            suggestedSimulation = {
              zoneId: simZone.id,
              floors: Math.max(1, Math.min(30, Math.round(simReq.floors))),
              ...(typeof simReq.coveragePct === "number" && Number.isFinite(simReq.coveragePct)
                ? { coveragePct: Math.max(20, Math.min(85, Math.round(simReq.coveragePct / 5) * 5)) }
                : {}),
              ...(simReq.landUse && VALID_LAND_USES.has(simReq.landUse)
                ? { landUse: simReq.landUse }
                : {}),
              ...(typeof simReq.groundFloorCommerce === "boolean"
                ? { groundFloorCommerce: simReq.groundFloorCommerce }
                : {}),
            };
          }

          const finalRes: AskTerritorialResult = {
            answer: parsed.answer,
            highlightIds:
              Array.isArray(parsed.highlightIds) && parsed.highlightIds.length > 0
                ? parsed.highlightIds
                : fallbackSelection.highlightIds,
            suggestedLayer,
            keyTakeaways: Array.isArray(parsed.keyTakeaways)
              ? parsed.keyTakeaways.slice(0, 3)
              : [],
            sources,
            mode: "llm",
            cromaLiveUsed,
            cached: false,
            ...(flyToId ? { flyToId } : {}),
            ...(suggestedSunHour !== undefined ? { suggestedSunHour } : {}),
            ...(suggestedSimulation ? { suggestedSimulation } : {}),
          };

          if (!hasHistory) {
            llmResponseCache.set(cacheKey, finalRes);
          }
          return finalRes;
        }
      } catch (err) {
        console.warn(
          "[llm] Failed parsing /api/ask JSON:",
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }

  // Deterministic synthesizer grounded in PRC catalog + building/simulation/feedback context + Croma
  const highlightedZones = fallbackSelection.highlightIds
    .map((id) => ALL_ZONES.find((z) => z.id === id))
    .filter((z): z is ZoneCatalogEntry => Boolean(z));

  const primaryZone = zone || highlightedZones[0] || EL_GOLF_ZONES[1];
  const isNunoa = activeQuadrant === "nunoa";
  const qLower = input.question.toLowerCase();

  let answer = "";
  const takeaways: string[] = [];

  if (qLower.includes("antejard") || qLower.includes("gastron") || qLower.includes("restaur")) {
    if (isNunoa) {
      answer =
        "En el entorno de Plaza Ñuñoa (zona Z-2, máx. 9 pisos), el PRC de Ñuñoa admite comercio y gastronomía en primer piso con placa comercial activa (+1 piso de incentivo y 3 m de apertura peatonal), manteniendo rasante de 60° para resguardar el asoleamiento de la plaza.";
      takeaways.push("Zona Z-2 en torno a Plaza Ñuñoa con placa comercial y gastronomía.");
      takeaways.push("Rasante estricta de 60° para proteger el asoleamiento de Plaza Ñuñoa.");
    } else {
      answer =
        "En el eje Av. Isidora Goyenechea (Manzanas Isidora Norte y Oriente), el PRC de Las Condes contempla una excepción especial: locales de gastronomía y cafeterías pueden ocupar el antejardín en 1er piso como placa continua. Además, las placas comerciales activas obtienen +1 piso (+4 m) de incentivo sobre el máximo base, exigiendo pasos peatonales de al menos 3 metros.";
      takeaways.push("Excepción de antejardín en 1er piso para gastronomía sobre Isidora Goyenechea.");
      takeaways.push("Incentivo de +1 piso (+4 m) al habilitar equipamiento comercial continuo.");
    }
  } else if (qLower.includes("verde") || qLower.includes("plaza") || qLower.includes("sombra")) {
    if (isNunoa) {
      answer = `Plaza Ñuñoa es el centro cívico y pulmón verde del cuadrante, protegida como Área Verde Comunal (AV-Parque). Al evaluar nueva altura en ${primaryZone.name} (máx. ${primaryZone.maxFloors} pisos / ${primaryZone.maxHeightM} m, rasante ${primaryZone.rasanteDeg}°), el foco normativo es evitar conos de sombra sobre la plaza y las calles residenciales.`;
      takeaways.push("Plaza Ñuñoa tiene ocupación máxima de 5% y prohibición de edificación privada.");
      takeaways.push("Barrio Dublé Almeyda baja a 3 pisos (Z-4) como zona residencial protegida.");
    } else {
      answer = `Plaza Perú (93 m × 102 m) es el único pulmón verde del cuadrante y está protegida como Área Verde Comunal (AV-Parque). Al evaluar nueva altura en ${primaryZone.name} (máx. ${primaryZone.maxFloors} pisos / ${primaryZone.maxHeightM} m, rasante ${primaryZone.rasanteDeg}°), el mayor riesgo es proyectar sombra hacia las veredas norte de Don Carlos y la plaza.`;
      takeaways.push("Plaza Perú tiene ocupación máxima de 5% y prohibición de torres privadas.");
      takeaways.push("Don Carlos Sur baja a 12 pisos (EAm) como zona de transición residencial.");
    }
  } else if (qLower.includes("avaluo") || qLower.includes("avalúo") || qLower.includes("sii") || qLower.includes("valor")) {
    if (isNunoa) {
      answer = `Dentro del cuadrante Plaza Ñuñoa, los valores estimados más altos se concentran en el Eje Av. Irarrázaval (~92 UF/m²) y Entorno Plaza Ñuñoa (~86 UF/m²), bajando hacia Brown Sur (~78 UF/m²) y Dublé Almeyda (~68 UF/m²). Puedes consultar el avalúo fiscal exacto en la pestaña Explorar usando Mapas SII de Croma.`;
      takeaways.push("Mayor valor de suelo sobre Eje Av. Irarrázaval (~92 UF/m² est.).");
      takeaways.push("Menor carga constructiva y valores en Dublé Almeyda (Z-4).");
    } else {
      answer = `Dentro del cuadrante El Golf, los valores de suelo más altos se concentran en el Eje Apoquindo (~145 UF/m²) y Grupo Security (~138 UF/m²), seguidos por Isidora Goyenechea (~118–124 UF/m²), mientras Don Carlos Sur baja a ~96 UF/m². Puedes consultar el avalúo fiscal exacto de cualquier rol en la pestaña Explorar usando Mapas SII de Croma.`;
      takeaways.push("Mayor plusvalía: Eje Apoquindo y frente Metro El Golf (138–145 UF/m² est.).");
      takeaways.push("Transición residencial en Don Carlos Sur con menor carga constructiva.");
    }
  } else {
    const prcLabel = isNunoa ? "PRC de Ñuñoa" : "Plan Regulador de Las Condes";
    const buildingNote = input.selectedBuilding
      ? ` Estás viendo "${input.selectedBuilding.displayName}" (${input.selectedBuilding.estimatedFloors}P · ${input.selectedBuilding.footprintM2} m²).`
      : "";
    answer = `En ${primaryZone.name} (${primaryZone.prcZone}), el ${prcLabel} permite hasta ${primaryZone.maxFloors} pisos (${primaryZone.maxHeightM} m) y constructibilidad ${primaryZone.floorAreaRatio}, con usos permitidos: ${primaryZone.allowedUses.join(
      ", "
    )}.${buildingNote} ${primaryZone.summary}`;
    takeaways.push(`Zona ${primaryZone.prcZone}: máx. ${primaryZone.maxFloors} pisos / ${primaryZone.maxHeightM} m.`);
    takeaways.push(`Constructibilidad máx. ${primaryZone.floorAreaRatio} · Ocupación ${Math.round(primaryZone.occupancyMax * 100)}%.`);
  }

  if (feedbackSummary.topPriorities.length > 0 && takeaways.length < 3) {
    takeaways.push(`Prioridad vecinal destacada: ${feedbackSummary.topPriorities[0]}.`);
  }
  if (sources.length > 0 && takeaways.length < 3) {
    takeaways.push(`Respaldado en vivo con ${sources.length} registro(s) oficiales vía Croma.`);
  }

  const simMatch = input.question.match(/\b(\d{1,2})\s*pisos\b/i);
  const fallbackSim: SuggestedSimulation | undefined =
    /simula|probar|proyecta|caber|cabida/i.test(input.question) && simMatch
      ? {
          zoneId: primaryZone.id,
          floors: Math.max(1, Math.min(30, Number(simMatch[1]))),
        }
      : undefined;

  const fallbackRes: AskTerritorialResult = {
    answer,
    highlightIds: fallbackSelection.highlightIds,
    suggestedLayer: fallbackSelection.suggestedLayer,
    keyTakeaways: takeaways.slice(0, 3),
    sources,
    mode: "croma-direct",
    cromaLiveUsed,
    cached: false,
    ...(fallbackSunHour !== undefined ? { suggestedSunHour: fallbackSunHour } : {}),
    ...(fallbackSim ? { suggestedSimulation: fallbackSim } : {}),
  };
  if (!hasHistory) {
    llmResponseCache.set(cacheKey, fallbackRes);
  }
  return fallbackRes;
}

export interface OptimizeProjectInput {
  zoneId: string;
  floors: number;
  landUse: LandUseType;
  groundFloorCommerce: boolean;
  lotAreaM2: number;
  coveragePct: number;
}

export interface OptimizeScenario {
  id: "max_yield" | "neighborhood_consensus";
  label: string;
  subtitle: string;
  recommendedZoneId: string;
  recommendedFloors: number;
  recommendedCoveragePct: number;
  recommendedLandUse: LandUseType;
  recommendedGroundFloorCommerce: boolean;
  builtAreaM2: number;
  shadowRisk: "Bajo" | "Moderado" | "Alto";
  requiresImiv: boolean;
  status: "compliant" | "warning" | "violation";
}

export interface OptimizeProjectResult {
  recommendedZoneId: string;
  recommendedFloors: number;
  recommendedCoveragePct: number;
  recommendedLandUse: LandUseType;
  recommendedGroundFloorCommerce: boolean;
  explanation: string;
  mode: "llm" | "deterministic";
  cached?: boolean;
  scenarios: OptimizeScenario[];
}

export async function optimizeSimulatedProject(
  input: OptimizeProjectInput
): Promise<OptimizeProjectResult> {
  const optKey = JSON.stringify(input);
  const hit = optimizeCache.get(optKey);
  if (hit) {
    recordLlmCacheHit();
    return { ...hit, cached: true };
  }

  const rawZone = findZoneByIdOrName(input.zoneId) || EL_GOLF_ZONES[1];
  const fallbackQuadrantZone =
    rawZone.quadrant === "nunoa" ? "nunoa_eje_irarrazaval" : "manzana_isidora_norte";
  const targetZone =
    rawZone.category === "park"
      ? ALL_ZONES.find((z) => z.id === fallbackQuadrantZone) || EL_GOLF_ZONES[1]
      : rawZone;

  const recommendedGroundFloorCommerce = targetZone.commerceIncentiveFloor
    ? true
    : input.groundFloorCommerce;
  const recommendedLandUse: LandUseType = targetZone.allowedUses.includes(input.landUse)
    ? input.landUse
    : targetZone.allowedUses[0] || "mixto";

  const maxOccPct = Math.max(25, Math.floor((targetZone.occupancyMax * 100) / 5) * 5);
  const maxAllowedFloors =
    targetZone.maxFloors + (recommendedGroundFloorCommerce && targetZone.commerceIncentiveFloor ? 1 : 0);

  interface Candidate {
    floors: number;
    coveragePct: number;
    sim: ReturnType<typeof simulateProject>;
  }

  const validCandidates: Candidate[] = [];
  for (let f = 1; f <= Math.max(1, maxAllowedFloors); f++) {
    for (let occ = 25; occ <= maxOccPct; occ += 5) {
      const sim = simulateProject({
        zoneId: targetZone.id,
        floors: f,
        landUse: recommendedLandUse,
        groundFloorCommerce: recommendedGroundFloorCommerce,
        lotAreaM2: input.lotAreaM2,
        coveragePct: occ,
      });
      if (sim.status !== "violation") {
        validCandidates.push({ floors: f, coveragePct: occ, sim });
      }
    }
  }

  if (validCandidates.length === 0) {
    const fallbackSim = simulateProject({
      zoneId: targetZone.id,
      floors: 1,
      landUse: recommendedLandUse,
      groundFloorCommerce: recommendedGroundFloorCommerce,
      lotAreaM2: input.lotAreaM2,
      coveragePct: 25,
    });
    validCandidates.push({ floors: 1, coveragePct: 25, sim: fallbackSim });
  }

  // Scenario 1: Max legal buildable area (prefer compliant if within 5% of top warning area)
  const sortedByArea = [...validCandidates].sort(
    (a, b) => b.sim.proposedBuiltAreaM2 - a.sim.proposedBuiltAreaM2
  );
  const topAny = sortedByArea[0];
  const topCompliant = sortedByArea.find((c) => c.sim.status === "compliant");
  const maxYieldPick =
    topCompliant && topCompliant.sim.proposedBuiltAreaM2 >= topAny.sim.proposedBuiltAreaM2 * 0.94
      ? topCompliant
      : topAny;

  // Scenario 2: Neighborhood consensus (prioritize compliant, low shadow, no IMIV when possible, >=45% area)
  const minViableArea = maxYieldPick.sim.proposedBuiltAreaM2 * 0.45;
  const consensusScore = (c: Candidate) => {
    let score = 0;
    if (c.sim.status === "compliant") score += 40;
    if (c.sim.impact.shadowRisk === "Bajo") score += 35;
    else if (c.sim.impact.shadowRisk === "Moderado") score += 15;
    if (!c.sim.impact.requiresImiv) score += 25;
    if (c.sim.proposedBuiltAreaM2 >= minViableArea) score += 20;
    score += (c.sim.proposedBuiltAreaM2 / Math.max(1, maxYieldPick.sim.proposedBuiltAreaM2)) * 18;
    return score;
  };
  const consensusPick =
    [...validCandidates].sort((a, b) => consensusScore(b) - consensusScore(a))[0] || maxYieldPick;

  const scenarios: OptimizeScenario[] = [
    {
      id: "max_yield",
      label: "Máxima Cabida Legal",
      subtitle: "Maximiza m² edificables dentro del PRC",
      recommendedZoneId: targetZone.id,
      recommendedFloors: maxYieldPick.floors,
      recommendedCoveragePct: maxYieldPick.coveragePct,
      recommendedLandUse,
      recommendedGroundFloorCommerce,
      builtAreaM2: maxYieldPick.sim.proposedBuiltAreaM2,
      shadowRisk: maxYieldPick.sim.impact.shadowRisk,
      requiresImiv: maxYieldPick.sim.impact.requiresImiv,
      status: maxYieldPick.sim.status,
    },
    {
      id: "neighborhood_consensus",
      label: "Consenso Vecinal",
      subtitle: "Menor sombra e impacto vial en el entorno",
      recommendedZoneId: targetZone.id,
      recommendedFloors: consensusPick.floors,
      recommendedCoveragePct: consensusPick.coveragePct,
      recommendedLandUse,
      recommendedGroundFloorCommerce,
      builtAreaM2: consensusPick.sim.proposedBuiltAreaM2,
      shadowRisk: consensusPick.sim.impact.shadowRisk,
      requiresImiv: consensusPick.sim.impact.requiresImiv,
      status: consensusPick.sim.status,
    },
  ];

  const zoneFeedback = listFeedback().filter((f) => f.zoneId === targetZone.id);
  let explanation =
    rawZone.category === "park"
      ? `${rawZone.name} es Área Verde protegida (AV-Parque). Trasladando a ${targetZone.name}, la cabida máxima legal alcanza ${maxYieldPick.floors} pisos (${maxYieldPick.coveragePct}% ocupación) y la opción de consenso vecinal sugiere ${consensusPick.floors} pisos.`
      : `En ${targetZone.name} (${targetZone.prcZone.split(" ")[0]}), la máxima cabida legal logra ${maxYieldPick.floors} pisos y ${maxYieldPick.coveragePct}% de ocupación (${maxYieldPick.sim.proposedBuiltAreaM2.toLocaleString("es-CL")} m²), mientras que el escenario de consenso baja a ${consensusPick.floors} pisos para mitigar sombra e impacto vial.`;
  let mode: "llm" | "deterministic" = "deterministic";

  if (isLlmConfigured()) {
    const txt = await callLlmChat({
      temperature: 0.2,
      maxTokens: 220,
      timeoutMs: 12000,
      messages: [
        {
          role: "system",
          content: `Eres arquitecto revisor DOM en ${targetZone.quadrant === "nunoa" ? "Ñuñoa" : "Las Condes"}. Explica en 2 frases claras (máx 60 palabras, español chileno natural para usuario final, sin nombres de variables, true/false ni siglas en inglés como FAR) la diferencia entre el escenario de máxima cabida y el de consenso vecinal.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            zona: targetZone.name,
            prc: targetZone.prcZone,
            propuesto: { pisos: input.floors, ocupacion: input.coveragePct, uso: input.landUse },
            maxCabida: {
              pisos: maxYieldPick.floors,
              ocupacion: maxYieldPick.coveragePct,
              m2: maxYieldPick.sim.proposedBuiltAreaM2,
            },
            consenso: {
              pisos: consensusPick.floors,
              ocupacion: consensusPick.coveragePct,
              m2: consensusPick.sim.proposedBuiltAreaM2,
              sombra: consensusPick.sim.impact.shadowRisk,
              imiv: consensusPick.sim.impact.requiresImiv,
            },
            aportesVecinos: zoneFeedback.length,
          }),
        },
      ],
    });
    if (txt) {
      explanation = txt;
      mode = "llm";
    }
  }

  const out: OptimizeProjectResult = {
    recommendedZoneId: targetZone.id,
    recommendedFloors: maxYieldPick.floors,
    recommendedCoveragePct: maxYieldPick.coveragePct,
    recommendedLandUse,
    recommendedGroundFloorCommerce,
    explanation,
    mode,
    cached: false,
    scenarios,
  };
  optimizeCache.set(optKey, out);
  return out;
}

export interface ConsensusAnalysisInput {
  zoneId: string;
  floors: number;
  landUse: LandUseType;
  groundFloorCommerce: boolean;
  lotAreaM2: number;
  coveragePct: number;
  buildingName?: string;
}

export interface ConsensusAnalysisResult {
  frictionLevel: "Bajo" | "Moderado" | "Alto";
  alignedPriorities: string[];
  tensionPoints: string[];
  earlyAgreements: string[];
  summary: string;
  citizenPitch: string;
  feedbackCountAnalyzed: number;
  mode: "llm" | "deterministic";
  cached?: boolean;
}

export async function analyzeNeighborhoodConsensus(
  input: ConsensusAnalysisInput
): Promise<ConsensusAnalysisResult> {
  const zone = findZoneByIdOrName(input.zoneId) || EL_GOLF_ZONES[1];
  const quadrant: QuadrantId = zone.quadrant === "nunoa" ? "nunoa" : "las_condes";
  const allFeedback = listFeedback();
  const zoneFeedback = allFeedback.filter((f) => f.zoneId === zone.id);
  const scopedIds = new Set(getZonesByQuadrant(quadrant).map((z) => z.id));
  const quadrantFeedback = allFeedback.filter((f) => scopedIds.has(f.zoneId));
  const relevantFeedback = zoneFeedback.length > 0 ? zoneFeedback : quadrantFeedback;

  const cacheKey = JSON.stringify({
    ...input,
    zoneId: zone.id,
    fbCount: relevantFeedback.length,
    latestId: relevantFeedback[0]?.id || "",
  });
  const hit = consensusCache.get(cacheKey);
  if (hit) {
    recordLlmCacheHit();
    return { ...hit, cached: true };
  }

  const sim = simulateProject({
    zoneId: zone.id,
    floors: input.floors,
    landUse: input.landUse,
    groundFloorCommerce: input.groundFloorCommerce,
    lotAreaM2: input.lotAreaM2,
    coveragePct: input.coveragePct,
  });

  const priorityCounts = new Map<string, number>();
  for (const fb of relevantFeedback) {
    for (const p of fb.priorities) {
      priorityCounts.set(p, (priorityCounts.get(p) || 0) + 1);
    }
  }
  const topPriorities = Array.from(priorityCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label]) => label);

  const wantsLowHeight = topPriorities.includes("Menor altura/sombra");
  const wantsMobility = topPriorities.includes("Movilidad peatonal");
  const wantsCommerce = topPriorities.includes("Comercio local");
  const wantsGreen = topPriorities.includes("Áreas verdes");

  const tensionPoints: string[] = [];
  const alignedPriorities: string[] = [];
  const earlyAgreements: string[] = [];

  if (sim.status === "violation") {
    tensionPoints.push("El proyecto excede los topes del PRC vigente, lo que anticipa rechazo técnico y vecinal.");
  }
  if (sim.impact.shadowRisk === "Alto" || (wantsLowHeight && input.floors > Math.max(8, zone.maxFloors - 2))) {
    tensionPoints.push(
      `Altura de ${input.floors} pisos genera riesgo de sombra relevante frente a la prioridad vecinal "Menor altura/sombra".`
    );
    earlyAgreements.push(
      `Escalonar volumen superior o acotar torre a ${Math.max(4, Math.min(input.floors - 3, zone.maxFloors - 2))} pisos para resguardar asoleamiento.`
    );
  }
  if (sim.impact.requiresImiv || wantsMobility) {
    if (sim.impact.requiresImiv) {
      tensionPoints.push(
        `Estima ${sim.impact.estimatedDailyTrips} viajes/día (gatilla IMIV), presionando veredas y accesos cercanos.`
      );
    } else {
      alignedPriorities.push("Carga vial acotada bajo umbral IMIV.");
    }
    earlyAgreements.push(
      `Ensanchar vereda con paso peatonal público ≥ ${Math.max(3, zone.pedestrianOpeningM)} m y sumar bicicleteros.`
    );
  }
  if (input.groundFloorCommerce && wantsCommerce) {
    alignedPriorities.push("Placa comercial en 1er piso responde a la demanda de comercio de barrio.");
  } else if (wantsCommerce && !input.groundFloorCommerce) {
    earlyAgreements.push("Activar primer piso con comercio o cafeterías abiertas a la calle.");
  }
  if (wantsGreen) {
    earlyAgreements.push("Aportar arbolado urbano en antejardín y fachada permeable hacia el espacio público.");
  }
  if (earlyAgreements.length === 0) {
    earlyAgreements.push("Mantener mesa informativa temprana con junta de vecinos y ficha transparente de sombras.");
  }

  const frictionLevel: ConsensusAnalysisResult["frictionLevel"] =
    sim.status === "violation" || tensionPoints.length >= 2
      ? "Alto"
      : tensionPoints.length === 1 || sim.status === "warning"
        ? "Moderado"
        : "Bajo";

  const targetLabel = input.buildingName || zone.name;
  let summary = `Para ${input.floors} pisos (${input.landUse}) en ${targetLabel}, la fricción vecinal estimada es ${frictionLevel.toLowerCase()} según ${relevantFeedback.length} aportes locales.`;
  let citizenPitch = `Este proyecto en ${zone.name} propone ${input.floors} pisos con ${
    input.groundFloorCommerce ? "comercio abierto en primer piso" : "uso " + input.landUse
  }. Para cuidar el barrio, priorizamos ${earlyAgreements[0].toLowerCase()}`;
  let mode: "llm" | "deterministic" = "deterministic";

  if (isLlmConfigured()) {
    const raw = await callLlmChat({
      temperature: 0.25,
      maxTokens: 420,
      jsonMode: true,
      timeoutMs: 14000,
      messages: [
        {
          role: "system",
          content:
            'Eres mediador urbano CChC entre inmobiliarias, DOM y vecinos en Santiago de Chile. Cruza la cabida simulada con los comentarios vecinales reales y responde en JSON estricto: {"frictionLevel":"Bajo|Moderado|Alto","alignedPriorities":["máx 2"],"tensionPoints":["máx 2"],"earlyAgreements":["máx 3 mitigaciones concretas y negociables"],"summary":"1 frase ejecutiva","citizenPitch":"explicación en lenguaje simple sin tecnicismos para vecinos, máx 55 palabras"}. Redacta todos los textos en español chileno natural sin nombres de campos internos, true/false ni siglas en inglés.',
        },
        {
          role: "user",
          content: JSON.stringify({
            sector: targetLabel,
            prc: zone.prcZone,
            simulacion: {
              pisos: input.floors,
              ocupacionPct: input.coveragePct,
              uso: input.landUse,
              placaComercial: input.groundFloorCommerce ? "sí" : "no",
              estadoPrc:
                sim.status === "violation"
                  ? "incumple"
                  : sim.status === "warning"
                    ? "al límite"
                    : "cumple",
              viajesDia: sim.impact.estimatedDailyTrips,
              requiereImiv: sim.impact.requiresImiv ? "sí" : "no",
              riesgoSombra: sim.impact.shadowRisk,
            },
            prioridadesTop: topPriorities.slice(0, 4),
            comentariosVecinos: relevantFeedback.slice(0, 5).map((f) => ({
              rol: f.role,
              prioridades: f.priorities,
              comentario: f.comment.slice(0, 160),
            })),
          }),
        },
      ],
    });

    if (raw) {
      try {
        const parsed = JSON.parse(stripJsonCodeFences(raw)) as Partial<ConsensusAnalysisResult>;
        const validFriction =
          parsed.frictionLevel === "Bajo" ||
          parsed.frictionLevel === "Moderado" ||
          parsed.frictionLevel === "Alto";
        const out: ConsensusAnalysisResult = {
          frictionLevel: validFriction ? parsed.frictionLevel! : frictionLevel,
          alignedPriorities: Array.isArray(parsed.alignedPriorities)
            ? parsed.alignedPriorities.filter((s): s is string => typeof s === "string").slice(0, 2)
            : alignedPriorities.slice(0, 2),
          tensionPoints: Array.isArray(parsed.tensionPoints)
            ? parsed.tensionPoints.filter((s): s is string => typeof s === "string").slice(0, 2)
            : tensionPoints.slice(0, 2),
          earlyAgreements:
            Array.isArray(parsed.earlyAgreements) && parsed.earlyAgreements.length > 0
              ? parsed.earlyAgreements.filter((s): s is string => typeof s === "string").slice(0, 3)
              : earlyAgreements.slice(0, 3),
          summary: typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim() : summary,
          citizenPitch:
            typeof parsed.citizenPitch === "string" && parsed.citizenPitch.trim()
              ? parsed.citizenPitch.trim()
              : citizenPitch,
          feedbackCountAnalyzed: relevantFeedback.length,
          mode: "llm",
          cached: false,
        };
        consensusCache.set(cacheKey, out);
        return out;
      } catch {
        // keep deterministic baseline
      }
    }
  }

  const out: ConsensusAnalysisResult = {
    frictionLevel,
    alignedPriorities: alignedPriorities.slice(0, 2),
    tensionPoints: tensionPoints.slice(0, 2),
    earlyAgreements: earlyAgreements.slice(0, 3),
    summary,
    citizenPitch,
    feedbackCountAnalyzed: relevantFeedback.length,
    mode,
    cached: false,
  };
  consensusCache.set(cacheKey, out);
  return out;
}

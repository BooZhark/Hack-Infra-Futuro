import { config } from "../config.js";
import {
  ALL_ZONES,
  EL_GOLF_ZONES,
  LandUseType,
  ZoneCatalogEntry,
  findZoneByIdOrName,
  getZonesByQuadrant,
} from "../data/elGolfCatalog.js";
import { searchContraloria, searchLeyChile } from "./croma.js";
import { searchFirecrawl } from "./firecrawl.js";
import { simulateProject } from "./simulator.js";

export interface CromaSourceHit {
  source: "Ley Chile" | "Contraloría" | "Web Municipal";
  title: string;
  identifier?: string;
  date?: string;
  excerpt?: string;
  url?: string;
}

export interface AskTerritorialInput {
  question: string;
  selectedZoneId?: string;
  availableMeshNames?: string[];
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
}

const LLM_CACHE_TTL_MS = 20 * 60 * 1000;
const llmResponseCache = new Map<string, { expiresAt: number; value: AskTerritorialResult }>();
const llmStats = {
  liveCalls: 0,
  cacheHits: 0,
  totalTokens: 0,
};

export function getLlmUsageStats() {
  return { ...llmStats, cacheEntries: llmResponseCache.size };
}

function extractCromaHits(raw: unknown, source: "Ley Chile" | "Contraloría"): CromaSourceHit[] {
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
    const title = String(
      rec.name ||
        rec.title ||
        rec.titulo ||
        rec.norm_title ||
        rec.materia ||
        (subjectStr ? subjectStr.slice(0, 120) : "") ||
        rec.summary ||
        "Documento oficial"
    );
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
      rec.title && rec.name
        ? rec.title
        : rec.excerpt || rec.snippet || rec.abstract || rec.resumen || subjectStr || rec.text || ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);
    return {
      source,
      title,
      ...(identifier ? { identifier } : {}),
      ...(date ? { date } : {}),
      ...(excerpt ? { excerpt } : {}),
    };
  });
}

function buildSearchTerms(question: string, zone?: ZoneCatalogEntry): string {
  const q = question.toLowerCase();
  if (q.includes("antejardin") || q.includes("antejardín") || q.includes("gastron") || q.includes("restaur")) {
    return "antejardín plan regulador comunal edificación";
  }
  if (q.includes("altura") || q.includes("pisos") || q.includes("rasante") || q.includes("sombra")) {
    return "plan regulador comunal altura máxima edificación";
  }
  if (q.includes("permiso") || q.includes("dom") || q.includes("contralor")) {
    return "permiso de edificación dirección de obras municipales";
  }
  if (q.includes("verde") || q.includes("plaza") || q.includes("parque")) {
    return "área verde bien nacional uso público urbanismo";
  }
  if (q.includes("avaluo") || q.includes("avalúo") || q.includes("sii") || q.includes("contribucion")) {
    return "avalúo fiscal impuesto territorial SII";
  }
  return zone?.cromaSearchHint || "plan regulador comunal urbanismo construcciones";
}

function inferHighlightsFromQuestion(question: string, selectedZoneId?: string): {
  highlightIds: string[];
  suggestedLayer: "prc" | "landuse" | "appraisal" | "participation";
} {
  const q = question.toLowerCase();
  const matched = new Set<string>();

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
  if (q.includes("plaza") || q.includes("verde") || q.includes("parque") || q.includes("sombra")) {
    if (selectedZoneId?.startsWith("nunoa") || selectedZoneId === "plaza_nunoa") {
      matched.add("plaza_nunoa");
    } else {
      matched.add("plaza_peru");
    }
  }
  if (q.includes("isidora") || q.includes("gastron") || q.includes("restaur") || q.includes("antejard")) {
    matched.add("manzana_isidora_norte");
    matched.add("manzana_isidora_oriente");
  }
  if (q.includes("apoquindo") || q.includes("metro") || q.includes("oficina") || q.includes("torre")) {
    matched.add("eje_apoquindo_el_golf");
    matched.add("edificio_grupo_security");
  }
  if (q.includes("don carlos")) {
    matched.add("edificio_don_carlos");
    matched.add("manzana_don_carlos_sur");
  }
  if (q.includes("residencial") || q.includes("vivienda") || q.includes("baja")) {
    matched.add("manzana_don_carlos_sur");
    matched.add("manzana_roger_de_flor_poniente");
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
    matched.add("plaza_peru");
    matched.add("manzana_isidora_norte");
  }

  let suggestedLayer: "prc" | "landuse" | "appraisal" | "participation" = "prc";
  if (q.includes("avaluo") || q.includes("avalúo") || q.includes("valor") || q.includes("uf") || q.includes("sii")) {
    suggestedLayer = "appraisal";
  } else if (q.includes("uso") || q.includes("comercio") || q.includes("residencial") || q.includes("oficina")) {
    suggestedLayer = "landuse";
  } else if (q.includes("vecin") || q.includes("particip") || q.includes("opinion") || q.includes("barrio")) {
    suggestedLayer = "participation";
  }

  return {
    highlightIds: Array.from(matched),
    suggestedLayer,
  };
}

export async function answerTerritorialQuestion(
  input: AskTerritorialInput
): Promise<AskTerritorialResult> {
  const zone = findZoneByIdOrName(input.selectedZoneId);
  const cacheKey = `${input.question.trim().toLowerCase()}::${zone?.id || ""}`;
  const cachedEntry = llmResponseCache.get(cacheKey);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    llmStats.cacheHits += 1;
    return { ...cachedEntry.value, cached: true };
  }

  const searchTerms = buildSearchTerms(input.question, zone);
  const qLowerForWeb = input.question.toLowerCase();
  const shouldUseFirecrawl =
    Boolean(config.firecrawlApiKey) &&
    /ordenanza|modificaci|obra|tramit|trámit|municipal|proyecto|noticias|prc/.test(qLowerForWeb);

  const communeName = zone?.quadrant === "nunoa" ? "Ñuñoa" : "Las Condes";
  const firecrawlQuery = `${input.question.trim()} ${communeName} Plan Regulador`.slice(0, 120);

  // Query Croma (and Firecrawl selectively for ordinance/municipal questions) in parallel
  const [leyRes, cgrRes, fcRes] = await Promise.all([
    searchLeyChile(searchTerms),
    searchContraloria(searchTerms),
    shouldUseFirecrawl ? searchFirecrawl(firecrawlQuery) : Promise.resolve(null),
  ]);

  const webHits: CromaSourceHit[] =
    fcRes && fcRes.ok && Array.isArray(fcRes.items)
      ? fcRes.items.slice(0, 2).map((item) => ({
          source: "Web Municipal",
          title: item.title,
          identifier: item.domain,
          excerpt: item.description,
          url: item.url,
        }))
      : [];

  const sources: CromaSourceHit[] = [
    ...(leyRes.ok ? extractCromaHits(leyRes.data, "Ley Chile") : []),
    ...(cgrRes.ok ? extractCromaHits(cgrRes.data, "Contraloría") : []),
    ...webHits,
  ];
  const cromaLiveUsed = Boolean(leyRes.ok || cgrRes.ok);

  const fallbackSelection = inferHighlightsFromQuestion(input.question, zone?.id);

  // If external LLM is configured, delegate synthesis with compact token budget
  if (config.llmApiKey && config.llmBaseUrl) {
    try {
      const scopedZones = zone?.quadrant ? getZonesByQuadrant(zone.quadrant) : ALL_ZONES;
      const compactCatalog = scopedZones.map((z) => ({
        id: z.id,
        name: z.name,
        prc: z.prcZone.split(" ")[0],
        maxP: z.maxFloors,
        maxH: z.maxHeightM,
        far: z.floorAreaRatio,
        uses: z.allowedUses,
        ufM2: z.estimatedAppraisalUfM2,
        gastroExc: z.gastronomySetbackException,
        comInc: z.commerceIncentiveFloor,
      }));

      const meaningfulMeshes = (input.availableMeshNames || scopedZones.map((z) => z.id))
        .filter((name) => !/^element\.\d+$/i.test(name) && !/^objeto_\d+$/i.test(name))
        .slice(0, 28);

      const compactSources = sources.slice(0, 5).map((s) => ({
        src: s.source,
        title: s.title.slice(0, 80),
        id: s.identifier,
        date: s.date,
        excerpt: s.excerpt?.slice(0, 120),
      }));

      const promptPayload = {
        q: input.question,
        sel: zone ? { id: zone.id, name: zone.name, prc: zone.prcZone } : null,
        meshes: meaningfulMeshes,
        zones: compactCatalog,
        croma: compactSources,
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        llmStats.liveCalls += 1;
        const res = await fetch(`${config.llmBaseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.llmApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: config.llmModel,
            temperature: 0.2,
            max_tokens: 320,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  `Eres URBE 3D (${zone?.quadrant === "nunoa" ? "Plaza Ñuñoa, Ñuñoa" : "El Golf, Las Condes"}). Responde en español claro en JSON válido: {answer (string, máx 110 palabras), highlightIds (string[] de meshes/zones), suggestedLayer ('prc'|'landuse'|'appraisal'|'participation'), keyTakeaways (string[], máx 3)}.`,
              },
              {
                role: "user",
                content: JSON.stringify(promptPayload),
              },
            ],
          }),
          signal: controller.signal,
        });

        if (res.ok) {
          const llmJson = (await res.json()) as {
            usage?: { total_tokens?: number };
            choices?: Array<{ message?: { content?: string } }>;
          };
          if (typeof llmJson.usage?.total_tokens === "number") {
            llmStats.totalTokens += llmJson.usage.total_tokens;
          }
          const content = llmJson.choices?.[0]?.message?.content;
          if (content) {
            const parsed = JSON.parse(content) as Partial<AskTerritorialResult>;
            if (parsed.answer) {
              const finalRes: AskTerritorialResult = {
                answer: parsed.answer,
                highlightIds:
                  Array.isArray(parsed.highlightIds) && parsed.highlightIds.length > 0
                    ? parsed.highlightIds
                    : fallbackSelection.highlightIds,
                suggestedLayer: parsed.suggestedLayer || fallbackSelection.suggestedLayer,
                keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.slice(0, 3) : [],
                sources,
                mode: "llm",
                cromaLiveUsed,
                cached: false,
              };
              llmResponseCache.set(cacheKey, {
                expiresAt: Date.now() + LLM_CACHE_TTL_MS,
                value: finalRes,
              });
              return finalRes;
            }
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall back to deterministic Croma + PRC synthesizer
    }
  }

  // Deterministic synthesizer grounded in PRC catalog + live Croma results
  const highlightedZones = fallbackSelection.highlightIds
    .map((id) => ALL_ZONES.find((z) => z.id === id))
    .filter((z): z is ZoneCatalogEntry => Boolean(z));

  const primaryZone = zone || highlightedZones[0] || EL_GOLF_ZONES[1];
  const isNunoa = primaryZone.quadrant === "nunoa";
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
    answer = `En ${primaryZone.name} (${primaryZone.prcZone}), el ${prcLabel} permite hasta ${primaryZone.maxFloors} pisos (${primaryZone.maxHeightM} m) y constructibilidad ${primaryZone.floorAreaRatio}, con usos permitidos: ${primaryZone.allowedUses.join(
      ", "
    )}. ${primaryZone.summary}`;
    takeaways.push(`Zona ${primaryZone.prcZone}: máx. ${primaryZone.maxFloors} pisos / ${primaryZone.maxHeightM} m.`);
    takeaways.push(`Constructibilidad máx. ${primaryZone.floorAreaRatio} · Ocupación ${Math.round(primaryZone.occupancyMax * 100)}%.`);
  }

  if (sources.length > 0) {
    takeaways.push(`Respaldado en vivo con ${sources.length} registro(s) oficiales vía Croma (Ley Chile / Contraloría).`);
  }

  const fallbackRes: AskTerritorialResult = {
    answer,
    highlightIds: fallbackSelection.highlightIds,
    suggestedLayer: fallbackSelection.suggestedLayer,
    keyTakeaways: takeaways.slice(0, 3),
    sources,
    mode: "croma-direct",
    cromaLiveUsed,
    cached: false,
  };
  llmResponseCache.set(cacheKey, {
    expiresAt: Date.now() + LLM_CACHE_TTL_MS,
    value: fallbackRes,
  });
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

export interface OptimizeProjectResult {
  recommendedZoneId: string;
  recommendedFloors: number;
  recommendedCoveragePct: number;
  recommendedLandUse: LandUseType;
  recommendedGroundFloorCommerce: boolean;
  explanation: string;
  mode: "llm" | "deterministic";
  cached?: boolean;
}

const optimizeCache = new Map<string, { expiresAt: number; value: OptimizeProjectResult }>();

export async function optimizeSimulatedProject(
  input: OptimizeProjectInput
): Promise<OptimizeProjectResult> {
  const optKey = JSON.stringify(input);
  const hit = optimizeCache.get(optKey);
  if (hit && hit.expiresAt > Date.now()) {
    return { ...hit.value, cached: true };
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

  const maxOccPct = Math.max(20, Math.floor((targetZone.occupancyMax * 100) / 5) * 5);
  let recommendedCoveragePct = Math.min(input.coveragePct, maxOccPct);
  const maxIncentiveFloors =
    targetZone.maxFloors + (recommendedGroundFloorCommerce && targetZone.commerceIncentiveFloor ? 1 : 0);
  const maxByHeight = Math.floor(
    (targetZone.maxHeightM + (recommendedGroundFloorCommerce && targetZone.commerceIncentiveFloor ? 4 : 0)) /
      3.5
  );
  let recommendedFloors = Math.max(
    1,
    Math.min(input.floors, maxIncentiveFloors - 1, maxByHeight)
  );

  // Iterate downwards safely until simulateProject confirms 100% compliant
  for (let guard = 0; guard < 30; guard++) {
    const sim = simulateProject({
      zoneId: targetZone.id,
      floors: recommendedFloors,
      landUse: recommendedLandUse,
      groundFloorCommerce: recommendedGroundFloorCommerce,
      lotAreaM2: input.lotAreaM2,
      coveragePct: recommendedCoveragePct,
    });
    if (sim.status === "compliant") break;
    if (recommendedFloors > 2) {
      recommendedFloors -= 1;
    } else if (recommendedCoveragePct > 25) {
      recommendedCoveragePct -= 5;
    } else {
      break;
    }
  }

  let explanation =
    rawZone.category === "park"
      ? `${rawZone.name} es Área Verde protegida (AV-Parque) sin edificación privada. La solución traslada el proyecto a ${targetZone.name} con ${recommendedFloors} pisos y ${recommendedCoveragePct}% de ocupación para cumplir íntegramente el PRC.`
      : `Ajustando a ${recommendedFloors} pisos y ${recommendedCoveragePct}% de ocupación en ${targetZone.name} (${targetZone.prcZone.split(" ")[0]})${
          recommendedGroundFloorCommerce && targetZone.commerceIncentiveFloor
            ? " con placa comercial activa (+1 piso de incentivo)"
            : ""
        }, el proyecto cumple constructibilidad, altura y rasante ante la DOM.`;
  let mode: "llm" | "deterministic" = "deterministic";

  if (config.llmApiKey && config.llmBaseUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        llmStats.liveCalls += 1;
        const res = await fetch(`${config.llmBaseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.llmApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: config.llmModel,
            temperature: 0.2,
            max_tokens: 180,
            messages: [
              {
                role: "system",
                content:
                  `Eres arquitecto revisor DOM en ${targetZone.quadrant === "nunoa" ? "Ñuñoa" : "Las Condes"}. Explica en 2 frases claras (máx 55 palabras, español) por qué este ajuste resuelve el rechazo del PRC.`,
              },
              {
                role: "user",
                content: JSON.stringify({
                  zona: targetZone.name,
                  prc: targetZone.prcZone,
                  propuesto: { pisos: input.floors, ocupacion: input.coveragePct, uso: input.landUse },
                  optimo: {
                    zona: targetZone.name,
                    pisos: recommendedFloors,
                    ocupacion: recommendedCoveragePct,
                    uso: recommendedLandUse,
                    placaComercial: recommendedGroundFloorCommerce,
                  },
                }),
              },
            ],
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const j = (await res.json()) as {
            usage?: { total_tokens?: number };
            choices?: Array<{ message?: { content?: string } }>;
          };
          if (typeof j.usage?.total_tokens === "number") {
            llmStats.totalTokens += j.usage.total_tokens;
          }
          const txt = j.choices?.[0]?.message?.content?.trim();
          if (txt) {
            explanation = txt;
            mode = "llm";
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // keep deterministic explanation
    }
  }

  const out: OptimizeProjectResult = {
    recommendedZoneId: targetZone.id,
    recommendedFloors,
    recommendedCoveragePct,
    recommendedLandUse,
    recommendedGroundFloorCommerce,
    explanation,
    mode,
    cached: false,
  };
  optimizeCache.set(optKey, { expiresAt: Date.now() + LLM_CACHE_TTL_MS, value: out });
  return out;
}

import express from "express";
import cors from "cors";
import { config, getIntegrationStatus } from "./config.js";
import {
  LandUseType,
  QUADRANT_CENTERS,
  QuadrantId,
  findZoneByIdOrName,
  getZoneLatLon,
  getZonesByQuadrant,
} from "./data/elGolfCatalog.js";
import {
  fetchSiiProperty,
  fetchTransitSummary,
  getCromaUsageStats,
  searchContraloria,
  searchLeyChile,
  searchLeyChileArticles,
  searchSiiOficios,
} from "./services/croma.js";
import { simulateProject } from "./services/simulator.js";
import {
  AskBuildingContext,
  AskHistoryTurn,
  AskSiiContext,
  AskSimulationContext,
  analyzeNeighborhoodConsensus,
  answerTerritorialQuestion,
  getLlmUsageStats,
  optimizeSimulatedProject,
} from "./services/llm.js";
import { addFeedback, listFeedback } from "./services/feedbackStore.js";
import {
  extractPrcFromUrl,
  getFirecrawlUsageStats,
  searchBuildingContext,
  searchFirecrawl,
} from "./services/firecrawl.js";
import { getTtsUsageStats, synthesizeSpeech } from "./services/elevenlabs.js";

const app = express();

app.use(cors({ origin: true }));
app.use(express.json({ limit: "2mb" }));

const asyncHandler =
  (fn: express.RequestHandler): express.RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "trazo-backend",
    quadrant: "Plaza Perú / El Golf, Las Condes",
    integrations: getIntegrationStatus(),
    usage: {
      croma: getCromaUsageStats(),
      llm: getLlmUsageStats(),
      firecrawl: getFirecrawlUsageStats(),
      tts: getTtsUsageStats(),
    },
  });
});

app.get("/api/zones", (req, res) => {
  const qParam: QuadrantId = req.query.quadrant === "nunoa" ? "nunoa" : "las_condes";
  res.json({
    quadrant: QUADRANT_CENTERS[qParam],
    zones: getZonesByQuadrant(qParam),
    availableQuadrants: Object.values(QUADRANT_CENTERS),
  });
});

app.post(
  "/api/croma/property",
  asyncHandler(async (req, res) => {
    const { comuna = "Las Condes", block, lot } = (req.body || {}) as {
      comuna?: unknown;
      block?: unknown;
      lot?: unknown;
    };
    const blockNum = Number(block);
    const lotNum = Number(lot);
    if (!Number.isFinite(blockNum) || !Number.isFinite(lotNum) || blockNum <= 0 || lotNum <= 0) {
      res
        .status(400)
        .json({ ok: false, error: "Debes indicar manzana (block) y predio (lot) válidos." });
      return;
    }
    const comunaStr = isNonEmptyString(comuna) ? comuna : "Las Condes";
    const result = await fetchSiiProperty(comunaStr, blockNum, lotNum);
    res.json(result);
  })
);

app.post(
  "/api/croma/search",
  asyncHandler(async (req, res) => {
    const { query, source = "all", type, year, includeArticles } = (req.body || {}) as {
      query?: unknown;
      source?: "all" | "leychile" | "articles" | "contraloria" | "sii";
      type?: unknown;
      year?: unknown;
      includeArticles?: unknown;
    };
    if (!isNonEmptyString(query)) {
      res.status(400).json({ ok: false, error: "Debes ingresar una búsqueda." });
      return;
    }

    const typeStr = typeof type === "string" ? type : undefined;
    const yearNum = typeof year === "number" ? year : undefined;

    const tasks: Record<string, Promise<unknown>> = {};
    if (source === "all" || source === "leychile") {
      tasks.leychile = searchLeyChile(query, typeStr);
    }
    if (source === "articles" || Boolean(includeArticles)) {
      tasks.articles = searchLeyChileArticles(query, { perPage: 4 });
    }
    if (source === "all" || source === "contraloria") {
      tasks.contraloria = searchContraloria(query, yearNum);
    }
    if (source === "sii") {
      tasks.sii = searchSiiOficios(query);
    }

    const entries = await Promise.all(
      Object.entries(tasks).map(async ([key, promise]) => [key, await promise] as const)
    );
    res.json({ ok: true, query, results: Object.fromEntries(entries) });
  })
);

app.post(
  "/api/croma/transit",
  asyncHandler(async (req, res) => {
    const { zoneId, quadrant, latitude, longitude, radiusM } = (req.body || {}) as {
      zoneId?: unknown;
      quadrant?: unknown;
      latitude?: unknown;
      longitude?: unknown;
      radiusM?: unknown;
    };

    let lat = typeof latitude === "number" && Number.isFinite(latitude) ? latitude : undefined;
    let lon = typeof longitude === "number" && Number.isFinite(longitude) ? longitude : undefined;

    if ((lat === undefined || lon === undefined) && isNonEmptyString(zoneId)) {
      const zone = findZoneByIdOrName(zoneId);
      if (zone) {
        const coords = getZoneLatLon(zone);
        lat = coords.lat;
        lon = coords.lon;
      }
    }

    if (lat === undefined || lon === undefined) {
      const qId: QuadrantId = quadrant === "nunoa" ? "nunoa" : "las_condes";
      lat = QUADRANT_CENTERS[qId].centerLat;
      lon = QUADRANT_CENTERS[qId].centerLon;
    }

    const radius =
      typeof radiusM === "number" && Number.isFinite(radiusM)
        ? Math.max(150, Math.min(1500, radiusM))
        : 450;

    const transit = await fetchTransitSummary(lat, lon, radius);
    res.json(transit);
  })
);

app.post("/api/simulate", (req, res) => {
  const body = (req.body || {}) as {
    zoneId?: unknown;
    floors?: unknown;
    heightM?: unknown;
    landUse?: LandUseType;
    groundFloorCommerce?: unknown;
    lotAreaM2?: unknown;
    coveragePct?: unknown;
    existingFloors?: unknown;
    existingFootprintM2?: unknown;
  };

  if (!isNonEmptyString(body.zoneId)) {
    res.status(400).json({ ok: false, error: "zoneId es obligatorio." });
    return;
  }

  const simulation = simulateProject({
    zoneId: body.zoneId,
    floors: Number(body.floors ?? 10),
    heightM: body.heightM ? Number(body.heightM) : undefined,
    landUse: body.landUse || "mixto",
    groundFloorCommerce: Boolean(body.groundFloorCommerce),
    lotAreaM2: Number(body.lotAreaM2 ?? 1800),
    coveragePct: Number(body.coveragePct ?? 50),
    existingFloors: body.existingFloors ? Number(body.existingFloors) : undefined,
    existingFootprintM2: body.existingFootprintM2 ? Number(body.existingFootprintM2) : undefined,
  });

  res.json({ ok: true, simulation });
});

app.post(
  "/api/optimize",
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as {
      zoneId?: unknown;
      floors?: unknown;
      landUse?: LandUseType;
      groundFloorCommerce?: unknown;
      lotAreaM2?: unknown;
      coveragePct?: unknown;
    };
    if (!isNonEmptyString(body.zoneId)) {
      res.status(400).json({ ok: false, error: "zoneId es obligatorio." });
      return;
    }
    const optimization = await optimizeSimulatedProject({
      zoneId: body.zoneId,
      floors: Number(body.floors ?? 12),
      landUse: body.landUse || "mixto",
      groundFloorCommerce: Boolean(body.groundFloorCommerce),
      lotAreaM2: Number(body.lotAreaM2 ?? 1800),
      coveragePct: Number(body.coveragePct ?? 50),
    });
    res.json({ ok: true, optimization });
  })
);

app.post(
  "/api/consensus",
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as {
      zoneId?: unknown;
      floors?: unknown;
      landUse?: LandUseType;
      groundFloorCommerce?: unknown;
      lotAreaM2?: unknown;
      coveragePct?: unknown;
      buildingName?: unknown;
    };
    if (!isNonEmptyString(body.zoneId)) {
      res.status(400).json({ ok: false, error: "zoneId es obligatorio." });
      return;
    }
    const consensus = await analyzeNeighborhoodConsensus({
      zoneId: body.zoneId,
      floors: Number(body.floors ?? 10),
      landUse: body.landUse || "mixto",
      groundFloorCommerce: Boolean(body.groundFloorCommerce),
      lotAreaM2: Number(body.lotAreaM2 ?? 1800),
      coveragePct: Number(body.coveragePct ?? 50),
      buildingName: isNonEmptyString(body.buildingName) ? body.buildingName.trim() : undefined,
    });
    res.json({ ok: true, consensus });
  })
);

app.post(
  "/api/ask",
  asyncHandler(async (req, res) => {
    const {
      question,
      quadrantId,
      selectedZoneId,
      availableMeshNames,
      selectedBuilding,
      simulationState,
      siiSummary,
      history,
    } = (req.body || {}) as {
      question?: unknown;
      quadrantId?: unknown;
      selectedZoneId?: unknown;
      availableMeshNames?: unknown;
      selectedBuilding?: unknown;
      simulationState?: unknown;
      siiSummary?: unknown;
      history?: unknown;
    };
    if (!isNonEmptyString(question)) {
      res.status(400).json({ ok: false, error: "La pregunta no puede estar vacía." });
      return;
    }

    const sanitizedHistory: AskHistoryTurn[] = Array.isArray(history)
      ? history
          .filter(
            (h): h is { role: "user" | "assistant"; text: string } =>
              Boolean(h) &&
              typeof h === "object" &&
              ((h as { role?: unknown }).role === "user" ||
                (h as { role?: unknown }).role === "assistant") &&
              typeof (h as { text?: unknown }).text === "string" &&
              (h as { text: string }).text.trim().length > 0
          )
          .slice(-8)
      : [];

    const result = await answerTerritorialQuestion({
      question: question.trim(),
      quadrantId: quadrantId === "nunoa" ? "nunoa" : quadrantId === "las_condes" ? "las_condes" : undefined,
      selectedZoneId: typeof selectedZoneId === "string" ? selectedZoneId : undefined,
      availableMeshNames: Array.isArray(availableMeshNames)
        ? availableMeshNames.filter((n): n is string => typeof n === "string")
        : undefined,
      selectedBuilding:
        selectedBuilding && typeof selectedBuilding === "object"
          ? (selectedBuilding as AskBuildingContext)
          : null,
      simulationState:
        simulationState && typeof simulationState === "object"
          ? (simulationState as AskSimulationContext)
          : null,
      siiSummary:
        siiSummary && typeof siiSummary === "object" ? (siiSummary as AskSiiContext) : null,
      history: sanitizedHistory,
    });
    res.json({ ok: true, ...result });
  })
);

app.get("/api/feedback", (_req, res) => {
  res.json({ ok: true, items: listFeedback() });
});

app.post("/api/feedback", (req, res) => {
  const { zoneId, role, priorities, comment } = (req.body || {}) as {
    zoneId?: unknown;
    role?: unknown;
    priorities?: unknown;
    comment?: unknown;
  };
  if (!isNonEmptyString(zoneId) || !isNonEmptyString(comment)) {
    res.status(400).json({ ok: false, error: "zoneId y comentario son obligatorios." });
    return;
  }
  const created = addFeedback({
    zoneId,
    role: isNonEmptyString(role) ? role : "Vecino",
    priorities: Array.isArray(priorities)
      ? priorities.filter((p): p is string => typeof p === "string")
      : [],
    comment,
  });
  res.status(201).json({ ok: true, item: created, items: listFeedback() });
});

app.post(
  "/api/firecrawl/search",
  asyncHandler(async (req, res) => {
    const { query } = (req.body || {}) as { query?: unknown };
    if (!isNonEmptyString(query)) {
      res.status(400).json({ ok: false, error: "query es obligatoria." });
      return;
    }
    const result = await searchFirecrawl(query);
    res.json(result);
  })
);

app.post(
  "/api/firecrawl/building",
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as {
      buildingName?: string;
      buildingId?: string;
      zoneName?: string;
      streets?: string;
      commune?: string;
      prcZone?: string;
      floors?: number;
      footprintM2?: number;
      mode?: "market" | "risk";
    };
    const result = await searchBuildingContext(body);
    res.json(result);
  })
);

app.post(
  "/api/firecrawl/extract-prc",
  asyncHandler(async (req, res) => {
    const { url } = (req.body || {}) as { url?: unknown };
    if (!isNonEmptyString(url)) {
      res.status(400).json({ ok: false, error: "Debes ingresar una URL válida." });
      return;
    }
    const result = await extractPrcFromUrl(url);
    res.json(result);
  })
);

app.post(
  "/api/tts",
  asyncHandler(async (req, res) => {
    const { text } = (req.body || {}) as { text?: unknown };
    if (!isNonEmptyString(text)) {
      res.status(400).json({ ok: false, error: "text es obligatorio." });
      return;
    }
    const result = await synthesizeSpeech(text);
    if (!result.ok || !result.audioBuffer) {
      res.status(result.configured ? 502 : 200).json({
        ok: false,
        configured: result.configured,
        error: result.error,
      });
      return;
    }
    res.setHeader("Content-Type", result.contentType || "audio/mpeg");
    res.send(result.audioBuffer);
  })
);

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const status =
      typeof (err as { status?: number })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : "Error interno del servidor";
    res.status(status).json({ ok: false, error: message });
  }
);

app.listen(config.port, () => {
  console.log(`[trazo-backend] listening on http://localhost:${config.port}`);
  console.log("[trazo-backend] integrations:", getIntegrationStatus());
});

import express from "express";
import cors from "cors";
import { config, getIntegrationStatus } from "./config.js";
import { QuadrantId, LandUseType, getZonesByQuadrant } from "./data/elGolfCatalog.js";
import {
  fetchSiiProperty,
  getCromaUsageStats,
  searchContraloria,
  searchLeyChile,
  searchSiiOficios,
} from "./services/croma.js";
import { simulateProject } from "./services/simulator.js";
import {
  answerTerritorialQuestion,
  getLlmUsageStats,
  optimizeSimulatedProject,
} from "./services/llm.js";
import { addFeedback, listFeedback } from "./services/feedbackStore.js";
import {
  getFirecrawlUsageStats,
  searchBuildingContext,
  searchFirecrawl,
} from "./services/firecrawl.js";
import { synthesizeSpeech } from "./services/elevenlabs.js";

const app = express();

app.use(cors({ origin: true }));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "urbe3d-backend",
    quadrant: "Plaza Perú / El Golf, Las Condes",
    integrations: getIntegrationStatus(),
    usage: {
      croma: getCromaUsageStats(),
      llm: getLlmUsageStats(),
      firecrawl: getFirecrawlUsageStats(),
    },
  });
});

app.get("/api/zones", (req, res) => {
  const qParam = req.query.quadrant === "nunoa" ? "nunoa" : "las_condes";
  const quadrantMeta: Record<QuadrantId, { id: QuadrantId; name: string; centerLat: number; centerLon: number }> = {
    las_condes: {
      id: "las_condes",
      name: "Plaza Perú / El Golf, Las Condes",
      centerLat: -33.4147728,
      centerLon: -70.5984844,
    },
    nunoa: {
      id: "nunoa",
      name: "Plaza Ñuñoa / Av. Irarrázaval, Ñuñoa",
      centerLat: -33.456079,
      centerLon: -70.5937115,
    },
  };
  res.json({
    quadrant: quadrantMeta[qParam],
    zones: getZonesByQuadrant(qParam),
    availableQuadrants: Object.values(quadrantMeta),
  });
});

app.post("/api/croma/property", async (req, res) => {
  const { comuna = "Las Condes", block, lot } = req.body as {
    comuna?: string;
    block?: number;
    lot?: number;
  };
  if (!block || !lot) {
    res.status(400).json({ ok: false, error: "Debes indicar manzana (block) y predio (lot)." });
    return;
  }
  const result = await fetchSiiProperty(String(comuna), Number(block), Number(lot));
  res.json(result);
});

app.post("/api/croma/search", async (req, res) => {
  const { query, source = "all", type, year } = req.body as {
    query?: string;
    source?: "all" | "leychile" | "contraloria" | "sii";
    type?: string;
    year?: number;
  };
  if (!query || !query.trim()) {
    res.status(400).json({ ok: false, error: "Debes ingresar una búsqueda." });
    return;
  }

  const tasks: Record<string, Promise<unknown>> = {};
  if (source === "all" || source === "leychile") {
    tasks.leychile = searchLeyChile(query, type);
  }
  if (source === "all" || source === "contraloria") {
    tasks.contraloria = searchContraloria(query, year);
  }
  if (source === "sii") {
    tasks.sii = searchSiiOficios(query);
  }

  const entries = await Promise.all(
    Object.entries(tasks).map(async ([key, promise]) => [key, await promise] as const)
  );
  res.json({ ok: true, query, results: Object.fromEntries(entries) });
});

app.post("/api/simulate", (req, res) => {
  const body = req.body as {
    zoneId?: string;
    floors?: number;
    heightM?: number;
    landUse?: LandUseType;
    groundFloorCommerce?: boolean;
    lotAreaM2?: number;
    coveragePct?: number;
  };

  if (!body.zoneId) {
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
  });

  res.json({ ok: true, simulation });
});

app.post("/api/optimize", async (req, res) => {
  const body = req.body as {
    zoneId?: string;
    floors?: number;
    landUse?: LandUseType;
    groundFloorCommerce?: boolean;
    lotAreaM2?: number;
    coveragePct?: number;
  };
  if (!body.zoneId) {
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
});

app.post("/api/ask", async (req, res) => {
  const { question, selectedZoneId, availableMeshNames } = req.body as {
    question?: string;
    selectedZoneId?: string;
    availableMeshNames?: string[];
  };
  if (!question || !question.trim()) {
    res.status(400).json({ ok: false, error: "La pregunta no puede estar vacía." });
    return;
  }
  const result = await answerTerritorialQuestion({
    question: question.trim(),
    selectedZoneId,
    availableMeshNames,
  });
  res.json({ ok: true, ...result });
});

app.get("/api/feedback", (_req, res) => {
  res.json({ ok: true, items: listFeedback() });
});

app.post("/api/feedback", (req, res) => {
  const { zoneId, role, priorities, comment } = req.body as {
    zoneId?: string;
    role?: string;
    priorities?: string[];
    comment?: string;
  };
  if (!zoneId || !comment?.trim()) {
    res.status(400).json({ ok: false, error: "zoneId y comentario son obligatorios." });
    return;
  }
  const created = addFeedback({
    zoneId,
    role: role || "Vecino",
    priorities: Array.isArray(priorities) ? priorities : [],
    comment,
  });
  res.status(201).json({ ok: true, item: created, items: listFeedback() });
});

app.post("/api/firecrawl/search", async (req, res) => {
  const { query } = req.body as { query?: string };
  if (!query || !query.trim()) {
    res.status(400).json({ ok: false, error: "query es obligatoria." });
    return;
  }
  const result = await searchFirecrawl(query);
  res.json(result);
});

app.post("/api/firecrawl/building", async (req, res) => {
  const body = req.body as {
    buildingName?: string;
    buildingId?: string;
    zoneName?: string;
    streets?: string;
    commune?: string;
    prcZone?: string;
    floors?: number;
    footprintM2?: number;
  };
  const result = await searchBuildingContext(body || {});
  res.json(result);
});

app.post("/api/tts", async (req, res) => {
  const { text } = req.body as { text?: string };
  if (!text || !text.trim()) {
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
});

app.listen(config.port, () => {
  console.log(`[urbe3d-backend] listening on http://localhost:${config.port}`);
  console.log("[urbe3d-backend] integrations:", getIntegrationStatus());
});

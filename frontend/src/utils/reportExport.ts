import {
  FeedbackEntry,
  SelectedBuildingInfo,
  SiiPropertyData,
  SimulationPreviewState,
  TransitSummary,
  ZoneCatalogEntry,
} from "../types";
import { formatClp, getCommuneName } from "./formatters";
import { isParkId } from "./glbProcessor";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ReportLegalHit {
  source: string;
  title: string;
  dateOrNum?: string;
  url?: string | null;
}

export interface ReportWebContext {
  mode?: string;
  summary?: string;
  estimatedUfM2?: string;
  riskLevel?: string;
  highlights?: string[];
}

export function openPreCipReport(params: {
  zone: ZoneCatalogEntry;
  building: SelectedBuildingInfo | null;
  sii?: SiiPropertyData | null;
  feedbackItems: FeedbackEntry[];
  simulation?: SimulationPreviewState | null;
  legalHits?: ReportLegalHit[];
  webContext?: ReportWebContext | null;
  transit?: TransitSummary | null;
  targetWindow?: Window | null;
}) {
  const {
    zone,
    building,
    sii,
    feedbackItems,
    simulation,
    legalHits,
    webContext,
    transit,
    targetWindow,
  } = params;
  const zoneFeedback = feedbackItems.filter((f) => f.zoneId === zone.id);
  const priorityCounts = new Map<string, number>();
  for (const fb of zoneFeedback) {
    for (const p of fb.priorities) {
      priorityCounts.set(p, (priorityCounts.get(p) || 0) + 1);
    }
  }

  const prioritiesHtml =
    priorityCounts.size > 0
      ? Array.from(priorityCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(
            ([label, count]) =>
              `<span class="pill">${escapeHtml(label)} (${count})</span>`
          )
          .join("")
      : `<span class="muted">Sin aportes registrados en este sector aún.</span>`;

  const communeLabel = getCommuneName(zone.quadrant);

  const simulationSection =
    simulation && simulation.active && simulation.zoneId === zone.id
      ? `<h2>Simulación de Cabida Activa</h2>
         <table>
           <tr><td>Altura simulada</td><td>${simulation.floors} pisos · ${(simulation.floors * 3.5).toFixed(1)} m (Tope efectivo: ${simulation.effectiveMaxFloors}P)</td></tr>
           <tr><td>Ocupación primer piso</td><td>${simulation.coveragePct}%</td></tr>
           <tr><td>Estado normativo</td><td><strong>${
             simulation.status === "compliant"
               ? "Cumple PRC"
               : simulation.status === "warning"
                 ? "Al límite normativo"
                 : "Incumple PRC"
           }</strong></td></tr>
           ${
             simulation.approval
               ? `<tr><td>Viabilidad estimada DOM</td><td><strong>${simulation.approval.probabilityPct}% (${escapeHtml(simulation.approval.band)})</strong> · ${escapeHtml(simulation.approval.estimatedMonths)}</td></tr>`
               : ""
           }
           ${
             simulation.environmental
               ? `<tr><td>Evaluación ambiental (SEIA / PPDA)</td><td><strong>${escapeHtml(simulation.environmental.seiaStatus)}</strong>${
                   simulation.environmental.requiresPpdaCompensation
                     ? " · Compensación emisiones PPDA RM"
                     : ""
                 }</td></tr>
                  <tr><td>Huella ambiental estimada</td><td>Suelo permeable ${simulation.environmental.permeableSoilPct}% · RCD ${simulation.environmental.demolitionWasteTons.toLocaleString("es-CL")} t · CO₂e ${simulation.environmental.embodiedCarbonTons.toLocaleString("es-CL")} t</td></tr>`
               : ""
           }
         </table>`
      : "";

  const transitSection =
    transit && transit.ok
      ? `<h2>Conectividad Transporte Público (Red Movilidad · ${transit.radiusM} m)</h2>
         <table>
           <tr><td>Índice de cobertura</td><td><strong>${escapeHtml(transit.transitScore)}</strong> · ${transit.metroStations} Metro / ${transit.busStops} paraderos</td></tr>
           <tr><td>Recorridos activos</td><td>${escapeHtml(transit.uniqueRoutes.join(", ") || "—")}</td></tr>
         </table>`
      : "";

  const legalSection =
    legalHits && legalHits.length > 0
      ? `<h2>Jurisprudencia y Normativa Consultada (Croma)</h2>
         <table>
           ${legalHits
             .slice(0, 5)
             .map(
               (h) =>
                 `<tr><td>${escapeHtml(h.source)}${h.dateOrNum ? ` · ${escapeHtml(h.dateOrNum)}` : ""}</td><td>${escapeHtml(h.title)}</td></tr>`
             )
             .join("")}
         </table>`
      : "";

  const webSection =
    webContext && webContext.summary
      ? `<h2>Inteligencia Web (${webContext.mode === "risk" ? "Riesgo PRC / DOM" : "Mercado Entorno"})</h2>
         <table>
           ${webContext.estimatedUfM2 ? `<tr><td>Precio referencial</td><td>${escapeHtml(webContext.estimatedUfM2)}</td></tr>` : ""}
           ${webContext.riskLevel ? `<tr><td>Nivel de riesgo</td><td>${escapeHtml(webContext.riskLevel)}</td></tr>` : ""}
           <tr><td>Síntesis</td><td>${escapeHtml(webContext.summary)}</td></tr>
         </table>`
      : "";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Pre-CIP · ${escapeHtml(building?.displayName || zone.name)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1C1917; background: #FFFFFF; max-width: 820px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #C2593F; padding-bottom: 14px; margin-bottom: 22px; }
    h1 { font-size: 20px; margin: 0; color: #1C1917; }
    .sub { font-size: 12px; color: #57534E; margin-top: 4px; }
    .badge { background: #FDF8F6; color: #9F412A; border: 1px solid rgba(194, 89, 63, 0.35); font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 999px; font-family: monospace; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 14px 0 20px; }
    .card { border: 1px solid #E7E5E4; border-radius: 10px; padding: 12px; background: #FAF8F5; }
    .k { font-size: 11px; color: #78716C; text-transform: uppercase; letter-spacing: .04em; }
    .v { font-size: 15px; font-weight: 700; margin-top: 3px; font-family: ui-monospace, monospace; color: #1C1917; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: #9F412A; margin: 22px 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 7px 10px; border-bottom: 1px solid #E7E5E4; }
    td:first-child { color: #57534E; width: 42%; }
    .pill { display: inline-block; background: #FAF8F5; border: 1px solid #D6D3D1; border-radius: 999px; padding: 3px 10px; font-size: 12px; margin: 3px 6px 3px 0; }
    .muted { color: #78716C; font-size: 12px; }
    .actions { margin-top: 26px; display: flex; gap: 10px; }
    button { background: #C2593F; color: white; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    @media print { .actions { display: none; } body { margin: 0; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Informe Preliminar Territorial (Pre-CIP)</h1>
      <div class="sub">Trazo · ${escapeHtml(building?.displayName || zone.name)} · ${communeLabel}</div>
    </div>
    <span class="badge">${escapeHtml(zone.prcZone.split(" ")[0])}</span>
  </header>

  <p style="font-size: 13px; color: #44403C;">${escapeHtml(zone.summary)}</p>

  <div class="grid">
    <div class="card">
      <div class="k">Altura Máxima PRC</div>
      <div class="v">${zone.maxFloors === 0 ? "Área Verde" : `${zone.maxFloors} pisos (${zone.maxHeightM} m)`}</div>
    </div>
    <div class="card">
      <div class="k">Constructibilidad</div>
      <div class="v">${zone.floorAreaRatio || "0.0"}</div>
    </div>
    <div class="card">
      <div class="k">Ocupación Suelo</div>
      <div class="v">${Math.round(zone.occupancyMax * 100)}% máx</div>
    </div>
  </div>

  ${
    building && building.realHeightM > 0 && !isParkId(building.buildingId)
      ? `<h2>Medición Geométrica Real 3D (OSM / Blender)</h2>
         <table>
           <tr><td>Edificio analizado</td><td><strong>${escapeHtml(building.displayName)}</strong></td></tr>
           <tr><td>Altura existente estimada</td><td>${building.realHeightM} m (~${building.estimatedFloors} pisos)</td></tr>
           <tr><td>Huella en planta</td><td>${building.footprintM2.toLocaleString("es-CL")} m²</td></tr>
         </table>`
      : ""
  }

  ${simulationSection}

  <h2>Parámetros Normativos PRC ${communeLabel}</h2>
  <table>
    <tr><td>Zona normativa</td><td>${escapeHtml(zone.prcZone)}</td></tr>
    <tr><td>Calles de referencia</td><td>${escapeHtml(zone.streets)}</td></tr>
    <tr><td>Usos permitidos</td><td>${escapeHtml(zone.allowedUses.join(", "))}</td></tr>
    <tr><td>Antejardín / Rasante</td><td>${zone.frontSetbackM} m mínimo · Rasante ${zone.rasanteDeg}°</td></tr>
    <tr><td>Incentivos y excepciones</td><td>${
      zone.commerceIncentiveFloor
        ? "+1 piso (+4 m) por placa comercial continua"
        : "Sin incentivo comercial en altura"
    }${zone.gastronomySetbackException ? " · Excepción antejardín gastronomía 1er piso" : ""}</td></tr>
  </table>

  <h2>Antecedentes Catastrales SII</h2>
  <table>
    <tr><td>Rol consultado</td><td>${escapeHtml(sii?.rol || `${communeLabel} · Manzana ${zone.sampleSiiRol.block} - Predio ${zone.sampleSiiRol.lot}`)}</td></tr>
    <tr><td>Dirección oficial SII</td><td>${escapeHtml(sii?.address || "Consulta en vivo disponible en Explorar")}</td></tr>
    <tr><td>Destino SII / Avalúo Total</td><td>${escapeHtml(sii?.land_use || "—")} · ${formatClp(sii?.appraisal_total, "No consultado")}</td></tr>
    <tr><td>Área Homogénea</td><td>${escapeHtml(sii?.homogeneous_area?.code || "—")} (${formatClp(sii?.homogeneous_area?.unit_value, "No consultado")}/m²)</td></tr>
  </table>

  ${transitSection}
  ${legalSection}
  ${webSection}

  <h2>Prioridades Ciudadanas en este Sector (${zoneFeedback.length})</h2>
  <div>${prioritiesHtml}</div>

  <div class="actions">
    <button onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
</body>
</html>`;

  const win = targetWindow ?? window.open("", "_blank", "width=900,height=780");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

import { FeedbackEntry, SelectedBuildingInfo, ZoneCatalogEntry } from "../types";
import { isParkId } from "./glbProcessor";

interface SiiSummary {
  rol?: string;
  address?: string;
  land_use?: string;
  appraisal_total?: number;
  homogeneous_area?: {
    code?: string;
    unit_value?: number;
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatClp(value?: number): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "No consultado";
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);
}

export function openPreCipReport(params: {
  zone: ZoneCatalogEntry;
  building: SelectedBuildingInfo | null;
  sii?: SiiSummary | null;
  feedbackItems: FeedbackEntry[];
}) {
  const { zone, building, sii, feedbackItems } = params;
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

  const communeLabel = zone.quadrant === "nunoa" ? "Ñuñoa" : "Las Condes";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Pre-CIP · ${escapeHtml(building?.displayName || zone.name)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; max-width: 820px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #7c3aed; padding-bottom: 14px; margin-bottom: 22px; }
    h1 { font-size: 20px; margin: 0; color: #111827; }
    .sub { font-size: 12px; color: #52525b; margin-top: 4px; }
    .badge { background: #ede9fe; color: #5b21b6; font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 999px; font-family: monospace; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 14px 0 20px; }
    .card { border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px; background: #fafafa; }
    .k { font-size: 11px; color: #71717a; text-transform: uppercase; letter-spacing: .04em; }
    .v { font-size: 15px; font-weight: 700; margin-top: 3px; font-family: ui-monospace, monospace; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: .05em; color: #5b21b6; margin: 22px 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 7px 10px; border-bottom: 1px solid #e4e4e7; }
    td:first-child { color: #52525b; width: 42%; }
    .pill { display: inline-block; background: #f4f4f5; border: 1px solid #d4d4d8; border-radius: 999px; padding: 3px 10px; font-size: 12px; margin: 3px 6px 3px 0; }
    .muted { color: #71717a; font-size: 12px; }
    .actions { margin-top: 26px; display: flex; gap: 10px; }
    button { background: #7c3aed; color: white; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    @media print { .actions { display: none; } body { margin: 0; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Informe Preliminar Territorial (Pre-CIP)</h1>
      <div class="sub">URBE 3D · ${escapeHtml(building?.displayName || zone.name)} · ${communeLabel}</div>
    </div>
    <span class="badge">${escapeHtml(zone.prcZone.split(" ")[0])}</span>
  </header>

  <p style="font-size: 13px; color: #3f3f46;">${escapeHtml(zone.summary)}</p>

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

  <h2>Antecedentes SII en Vivo (Croma API)</h2>
  <table>
    <tr><td>Rol consultado</td><td>${escapeHtml(sii?.rol || `${communeLabel} · Manzana ${zone.sampleSiiRol.block} - Predio ${zone.sampleSiiRol.lot}`)}</td></tr>
    <tr><td>Dirección oficial SII</td><td>${escapeHtml(sii?.address || "Consulta en vivo disponible en Explorar")}</td></tr>
    <tr><td>Destino SII / Avalúo Total</td><td>${escapeHtml(sii?.land_use || "—")} · ${formatClp(sii?.appraisal_total)}</td></tr>
    <tr><td>Área Homogénea</td><td>${escapeHtml(sii?.homogeneous_area?.code || "—")} (${formatClp(sii?.homogeneous_area?.unit_value)}/m²)</td></tr>
  </table>

  <h2>Prioridades Ciudadanas en este Sector (${zoneFeedback.length})</h2>
  <div>${prioritiesHtml}</div>

  <div class="actions">
    <button onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
</body>
</html>`;

  const win = window.open("", "_blank", "width=900,height=780");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

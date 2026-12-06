import { EL_GOLF_ZONES, LandUseType, ZoneCatalogEntry, findZoneByIdOrName } from "../data/elGolfCatalog.js";
import { listFeedback } from "./feedbackStore.js";

export interface SimulationInput {
  zoneId: string;
  floors: number;
  heightM?: number;
  landUse: LandUseType;
  groundFloorCommerce: boolean;
  lotAreaM2: number;
  coveragePct: number;
  existingFloors?: number;
  existingFootprintM2?: number;
}

export interface EnvironmentalImpact {
  seiaStatus: "No requiere SEIA" | "Evaluar Pertinencia SEIA" | "Requiere DIA (SEIA)";
  seiaReason: string;
  requiresPpdaCompensation: boolean;
  permeableSoilPct: number;
  imperviousAreaM2: number;
  replacesExistingBuilding: boolean;
  demolitionWasteTons: number;
  embodiedCarbonTons: number;
  dailyWaterM3: number;
  heatIslandRisk: "Bajo" | "Moderado" | "Alto";
  mitigations: string[];
}

export interface SimulationCheck {
  label: string;
  passed: boolean;
  status: "compliant" | "warning" | "violation";
  detail: string;
}

export interface ApprovalFactor {
  label: string;
  impact: "positive" | "negative" | "neutral";
  delta: number;
  detail: string;
}

export interface ApprovalPrediction {
  probabilityPct: number;
  band: "Alta" | "Media" | "Baja";
  verdict: string;
  estimatedMonths: string;
  factors: ApprovalFactor[];
  methodologyNote: string;
}

export interface SimulationOutput {
  zoneId: string;
  zoneName: string;
  prcZone: string;
  status: "compliant" | "warning" | "violation";
  effectiveMaxFloors: number;
  effectiveMaxHeightM: number;
  proposedHeightM: number;
  proposedConstructibilidad: number;
  proposedBuiltAreaM2: number;
  checks: SimulationCheck[];
  impact: {
    estimatedDailyUsers: number;
    estimatedDailyTrips: number;
    shadowRisk: "Bajo" | "Moderado" | "Alto";
    requiresImiv: boolean;
    mitigations: string[];
  };
  environmental: EnvironmentalImpact;
  approval: ApprovalPrediction;
}

function computeApprovalPrediction(params: {
  zone: ZoneCatalogEntry;
  floors: number;
  effectiveMaxFloors: number;
  proposedConstructibilidad: number;
  coveragePct: number;
  groundFloorCommerce: boolean;
  useAllowed: boolean;
  heightOk: boolean;
  farOk: boolean;
  occOk: boolean;
  checks: SimulationCheck[];
  hasViolation: boolean;
  hasWarning: boolean;
  requiresImiv: boolean;
  estimatedDailyTrips: number;
  requiresDia: boolean;
  needsPertinencia: boolean;
  requiresPpdaCompensation: boolean;
  shadowRisk: "Bajo" | "Moderado" | "Alto";
}): ApprovalPrediction {
  const {
    zone,
    floors,
    effectiveMaxFloors,
    proposedConstructibilidad,
    coveragePct,
    groundFloorCommerce,
    useAllowed,
    heightOk,
    farOk,
    occOk,
    checks,
    hasViolation,
    hasWarning,
    requiresImiv,
    estimatedDailyTrips,
    requiresDia,
    needsPertinencia,
    requiresPpdaCompensation,
    shadowRisk,
  } = params;

  let z = 1.9;
  const factors: ApprovalFactor[] = [];

  if (!useAllowed) {
    z -= 2.8;
    factors.push({
      label: "Uso de suelo no permitido",
      impact: "negative",
      delta: -45,
      detail: "No admitido por PRC vigente.",
    });
  }
  if (!heightOk) {
    z -= 2.2;
    factors.push({
      label: "Excede altura/pisos PRC",
      impact: "negative",
      delta: -35,
      detail: `${floors}P supera el tope efectivo de ${effectiveMaxFloors}P.`,
    });
  }
  if (!farOk) {
    z -= 2.0;
    factors.push({
      label: "Excede constructibilidad",
      impact: "negative",
      delta: -32,
      detail: `${proposedConstructibilidad} supera el máximo de ${zone.floorAreaRatio}.`,
    });
  }
  if (!occOk) {
    z -= 1.6;
    factors.push({
      label: "Excede ocupación de suelo",
      impact: "negative",
      delta: -25,
      detail: `${coveragePct}% supera el límite de ${Math.round(zone.occupancyMax * 100)}%.`,
    });
  }

  const warningCount = checks.filter((c) => c.status === "warning").length;
  if (warningCount > 0) {
    z -= warningCount * 0.45;
    factors.push({
      label: "Cabida al límite normativo",
      impact: "negative",
      delta: -warningCount * 8,
      detail: "Mayor probabilidad de acta de observaciones DOM.",
    });
  }

  if (!hasViolation && !hasWarning) {
    z += 0.55;
    factors.push({
      label: "Cumplimiento holgado PRC",
      impact: "positive",
      delta: 10,
      detail: "Uso, altura, constructibilidad y ocupación en norma.",
    });
  }

  if (requiresImiv) {
    z -= 0.55;
    factors.push({
      label: "Exige trámite IMIV",
      impact: "negative",
      delta: -10,
      detail: `${estimatedDailyTrips} viajes/día suman revisión SEREMITT.`,
    });
  }

  if (requiresDia) {
    z -= 0.95;
    factors.push({
      label: "Ingreso obligatorio SEIA (DIA)",
      impact: "negative",
      delta: -18,
      detail: "Evaluación ambiental alarga plazos y suma riesgo de ICSARA.",
    });
  } else if (needsPertinencia) {
    z -= 0.35;
    factors.push({
      label: "Pertinencia SEA recomendada",
      impact: "negative",
      delta: -6,
      detail: "Magnitud intermedia; conviene consulta previa al SEA.",
    });
  }

  if (requiresPpdaCompensation) {
    z -= 0.2;
    factors.push({
      label: "Compensación PPDA RM",
      impact: "negative",
      delta: -4,
      detail: "Exige acreditar compensación de MP2.5/MP10 (120%).",
    });
  }

  if (shadowRisk === "Alto") {
    z -= 0.35;
    factors.push({
      label: "Riesgo alto de sombra",
      impact: "negative",
      delta: -6,
      detail: "Posibles observaciones por asoleamiento al entorno.",
    });
  }

  if (groundFloorCommerce && zone.commerceIncentiveFloor) {
    z += 0.25;
    factors.push({
      label: "Placa comercial activa",
      impact: "positive",
      delta: 5,
      detail: "Alinea el proyecto con incentivos de vitalidad urbana PRC.",
    });
  }

  const zoneFeedback = listFeedback().filter((f) => f.zoneId === zone.id);
  const heightConcerns = zoneFeedback.filter(
    (f) => f.priorities.includes("Menor altura/sombra") || f.priorities.includes("Áreas verdes")
  ).length;

  if (heightConcerns > 0 && (floors >= 12 || shadowRisk !== "Bajo")) {
    z -= Math.min(0.65, heightConcerns * 0.28);
    factors.push({
      label: "Sensibilidad vecinal registrada",
      impact: "negative",
      delta: -Math.min(12, heightConcerns * 5),
      detail: `${heightConcerns} aporte(s) del sector priorizan menor sombra o áreas verdes.`,
    });
  } else if (zoneFeedback.length > 0 && !hasViolation && shadowRisk === "Bajo") {
    z += 0.2;
    factors.push({
      label: "Escala compatible con el barrio",
      impact: "positive",
      delta: 4,
      detail: "Baja fricción frente a las prioridades vecinales del sector.",
    });
  }

  const rawProb = Math.round((1 / (1 + Math.exp(-z))) * 100);
  const cappedProb = hasViolation ? Math.min(rawProb, 32) : rawProb;
  const probabilityPct = Math.max(4, Math.min(96, cappedProb));

  const band: ApprovalPrediction["band"] =
    probabilityPct >= 70 ? "Alta" : probabilityPct >= 40 ? "Media" : "Baja";

  const verdict =
    band === "Alta"
      ? "Alta probabilidad de aprobación DOM"
      : band === "Media"
        ? "Aprobable con observaciones o mitigaciones"
        : "Alto riesgo de rechazo o trabas en DOM";

  const estimatedMonths = hasViolation
    ? "Requiere rediseño previo"
    : requiresDia
      ? "16–24 meses (DOM + SEIA)"
      : requiresImiv || needsPertinencia
        ? "8–14 meses (DOM + IMIV/SEA)"
        : "4–6 meses (trámite DOM)";

  factors.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  return {
    probabilityPct,
    band,
    verdict,
    estimatedMonths,
    factors: factors.slice(0, 4),
    methodologyNote:
      "Modelo ponderado sobre normativa PRC, umbrales IMIV/SEIA y prioridades vecinales del sector.",
  };
}

export function simulateProject(input: SimulationInput): SimulationOutput {
  const zone = findZoneByIdOrName(input.zoneId) || EL_GOLF_ZONES[1];
  const floors = Math.max(1, Math.min(40, Math.round(input.floors || 1)));
  const proposedHeightM =
    input.heightM && input.heightM > 0 ? Number(input.heightM.toFixed(1)) : Number((floors * 3.5).toFixed(1));
  const lotAreaM2 = Math.max(200, Number(input.lotAreaM2 || 1800));
  const coveragePct = Math.max(10, Math.min(100, Number(input.coveragePct || 50)));
  const coverageRatio = coveragePct / 100;

  const incentiveFloors = input.groundFloorCommerce && zone.commerceIncentiveFloor ? 1 : 0;
  const incentiveHeightM = input.groundFloorCommerce && zone.commerceIncentiveFloor ? 4 : 0;
  const effectiveMaxFloors = zone.maxFloors + incentiveFloors;
  const effectiveMaxHeightM = zone.maxHeightM + incentiveHeightM;

  const proposedBuiltAreaM2 = Math.round(floors * lotAreaM2 * coverageRatio);
  const proposedConstructibilidad = Number((proposedBuiltAreaM2 / lotAreaM2).toFixed(2));

  const checks: SimulationCheck[] = [];

  if (zone.category === "park") {
    checks.push({
      label: "Protección Área Verde Comunal",
      passed: false,
      status: "violation",
      detail: `${zone.name} está zonificada como AV-Parque (Bien Nacional de Uso Público). Se prohíbe edificación privada en altura.`,
    });

    return {
      zoneId: zone.id,
      zoneName: zone.name,
      prcZone: zone.prcZone,
      status: "violation",
      effectiveMaxFloors: 0,
      effectiveMaxHeightM: 0,
      proposedHeightM,
      proposedConstructibilidad,
      proposedBuiltAreaM2,
      checks,
      impact: {
        estimatedDailyUsers: 0,
        estimatedDailyTrips: 0,
        shadowRisk: "Alto",
        requiresImiv: true,
        mitigations: [
          zone.quadrant === "nunoa"
            ? "Trasladar el proyecto a una zona edificable colindante (Eje Irarrázaval, Entorno Plaza Ñuñoa o Brown Sur)."
            : "Trasladar el proyecto a una manzana edificable colindante (Isidora Norte, Don Carlos o Carmencita).",
        ],
      },
      environmental: {
        seiaStatus: "Requiere DIA (SEIA)",
        seiaReason: `Intervención sobre Área Verde Comunal protegida (${zone.name}); pérdida directa de suelo absorbente y arbolado urbano.`,
        requiresPpdaCompensation: true,
        permeableSoilPct: 95,
        imperviousAreaM2: Math.round(lotAreaM2 * 0.05),
        replacesExistingBuilding: false,
        demolitionWasteTons: 0,
        embodiedCarbonTons: 0,
        dailyWaterM3: 0,
        heatIslandRisk: "Alto",
        mitigations: [
          "Preservar el pulmón verde libre de edificación privada y mantener superficie vegetal permeable.",
        ],
      },
      approval: {
        probabilityPct: 2,
        band: "Baja",
        verdict: "Rechazo normativo casi seguro en DOM",
        estimatedMonths: "No tramitable en AV-Parque",
        factors: [
          {
            label: "Área Verde Protegida (AV-Parque)",
            impact: "negative",
            delta: -95,
            detail: `${zone.name} es Bien Nacional de Uso Público sin edificación privada.`,
          },
        ],
        methodologyNote:
          "Modelo ponderado sobre normativa PRC, umbrales IMIV/SEIA y prioridades vecinales del sector.",
      },
    };
  }

  // 1. Land use check
  const useAllowed = zone.allowedUses.includes(input.landUse);
  checks.push({
    label: "Uso de Suelo Permitido",
    passed: useAllowed,
    status: useAllowed ? "compliant" : "violation",
    detail: useAllowed
      ? `Uso "${input.landUse}" compatible con ${zone.prcZone}.`
      : `Uso "${input.landUse}" no permitido en ${zone.prcZone}. Permitidos: ${zone.allowedUses.join(", ")}.`,
  });

  // 2. Floors & height check
  const heightOk = floors <= effectiveMaxFloors && proposedHeightM <= effectiveMaxHeightM;
  const nearHeightLimit =
    heightOk && (floors === effectiveMaxFloors || proposedHeightM >= effectiveMaxHeightM * 0.92);

  checks.push({
    label: "Altura y Pisos Máximos",
    passed: heightOk,
    status: !heightOk ? "violation" : nearHeightLimit ? "warning" : "compliant",
    detail: heightOk
      ? `${floors} pisos (${proposedHeightM} m) dentro del tope PRC de ${effectiveMaxFloors} pisos (${effectiveMaxHeightM} m${
          incentiveFloors > 0 ? ", incluye +1 piso incentivo comercio" : ""
        }).`
      : `Excede el tope normativo: propones ${floors} pisos (${proposedHeightM} m) vs máximo ${effectiveMaxFloors} pisos (${effectiveMaxHeightM} m).`,
  });

  // 3. Constructibilidad check
  const farOk = proposedConstructibilidad <= zone.floorAreaRatio;
  const nearFar = farOk && proposedConstructibilidad >= zone.floorAreaRatio * 0.9;
  checks.push({
    label: "Coeficiente de Constructibilidad",
    passed: farOk,
    status: !farOk ? "violation" : nearFar ? "warning" : "compliant",
    detail: farOk
      ? `Constructibilidad ${proposedConstructibilidad} ≤ máximo ${zone.floorAreaRatio} (${proposedBuiltAreaM2.toLocaleString(
          "es-CL"
        )} m² edificados).`
      : `Excede constructibilidad máxima: ${proposedConstructibilidad} > ${zone.floorAreaRatio}. Reduce pisos o ocupación de suelo.`,
  });

  // 4. Soil occupancy check
  const occOk = coverageRatio <= zone.occupancyMax;
  checks.push({
    label: "Ocupación Máxima de Suelo",
    passed: occOk,
    status: occOk ? "compliant" : "violation",
    detail: occOk
      ? `Ocupación ${coveragePct}% dentro del máximo permitido de ${Math.round(zone.occupancyMax * 100)}%.`
      : `Ocupación ${coveragePct}% supera el límite de ${Math.round(zone.occupancyMax * 100)}% en primer piso.`,
  });

  // 5. Antejardín / pedestrian continuity note
  if (zone.gastronomySetbackException && input.groundFloorCommerce) {
    checks.push({
      label: "Excepción Antejardín y Placa Activa",
      passed: true,
      status: "compliant",
      detail: `Aplica incentivo de placa continua en 1er piso sobre eje comercial (${zone.pedestrianOpeningM} m de apertura peatonal requerida).`,
    });
  } else {
    checks.push({
      label: "Antejardín y Rasante OGUC",
      passed: true,
      status: "compliant",
      detail: `Exige antejardín mínimo de ${zone.frontSetbackM} m y rasante de ${zone.rasanteDeg}° desde deslindes.`,
    });
  }

  // Overall verdict
  const hasViolation = checks.some((c) => c.status === "violation");
  const hasWarning = checks.some((c) => c.status === "warning");
  const status: "compliant" | "warning" | "violation" = hasViolation
    ? "violation"
    : hasWarning
      ? "warning"
      : "compliant";

  // Neighborhood impact estimation
  const densityFactor = input.landUse === "oficinas" ? 0.08 : input.landUse === "comercio" ? 0.1 : 0.035;
  const estimatedDailyUsers = Math.round(proposedBuiltAreaM2 * densityFactor);
  const estimatedDailyTrips = Math.round(estimatedDailyUsers * 1.65);
  const shadowRisk: "Bajo" | "Moderado" | "Alto" =
    floors >= 18 ? "Alto" : floors >= 11 ? "Moderado" : "Bajo";
  const requiresImiv = estimatedDailyTrips >= 150 || proposedBuiltAreaM2 >= 8000;

  const mitigations: string[] = [];
  if (requiresImiv) {
    mitigations.push("Requiere Informe de Mitigación de Impacto Vial (IMIV) por volumen de viajes diarios.");
  }
  if (shadowRisk === "Alto") {
    mitigations.push(
      zone.quadrant === "nunoa"
        ? "Simular cono de sombra sobre Plaza Ñuñoa y calles interiores (Humberto Trucco / Dublé Almeyda)."
        : "Simular cono de sombra sobre Plaza Perú y calles interiores (Don Carlos / Carmencita)."
    );
  }
  if (zone.pedestrianOpeningM > 0) {
    mitigations.push(`Asegurar paso peatonal público ≥ ${zone.pedestrianOpeningM} m y estacionamientos de bicicletas.`);
  }
  if (mitigations.length === 0) {
    mitigations.push("Impacto acotado; mantener arborización de antejardín y accesibilidad universal.");
  }

  // Environmental & SEIA (D.S. 40 Art. 3 letra h.1 + PPDA RM) estimation
  const estimatedUnits =
    input.landUse === "residencial"
      ? Math.round(proposedBuiltAreaM2 / 65)
      : input.landUse === "mixto"
        ? Math.round((proposedBuiltAreaM2 * 0.65) / 65)
        : 0;

  const requiresDia =
    estimatedUnits >= 300 ||
    lotAreaM2 >= 70000 ||
    (input.landUse !== "residencial" && proposedBuiltAreaM2 >= 5000 && estimatedDailyUsers >= 1000);

  const needsPertinencia =
    !requiresDia &&
    (estimatedUnits >= 180 || proposedBuiltAreaM2 >= 12000 || estimatedDailyUsers >= 600);

  const seiaStatus: EnvironmentalImpact["seiaStatus"] = requiresDia
    ? "Requiere DIA (SEIA)"
    : needsPertinencia
      ? "Evaluar Pertinencia SEIA"
      : "No requiere SEIA";

  const seiaReason = requiresDia
    ? `Supera umbral D.S. 40 Art. 3 letra h.1 en RM (~${
        estimatedUnits >= 300
          ? `${estimatedUnits} viviendas est.`
          : `${estimatedDailyUsers} usuarios y ${proposedBuiltAreaM2.toLocaleString("es-CL")} m²`
      }); exige Declaración de Impacto Ambiental.`
    : needsPertinencia
      ? `Magnitud intermedia (~${
          estimatedUnits > 0
            ? `${estimatedUnits} viviendas est.`
            : `${proposedBuiltAreaM2.toLocaleString("es-CL")} m²`
        }); se recomienda Consulta de Pertinencia ante el SEA.`
      : "Bajo umbrales de ingreso obligatorio al SEIA (D.S. 40 Art. 3 letra h.1); sujeto a normativa DOM y PPDA.";

  const existingFloors = Number(input.existingFloors || 0);
  const existingFootprintM2 = Number(input.existingFootprintM2 || 0);
  const replacesExistingBuilding = existingFloors > 0 && existingFootprintM2 > 0;
  const existingBuiltM2 = replacesExistingBuilding
    ? Math.round(existingFloors * existingFootprintM2)
    : 0;

  // Demolition (~1.15 t/m² masonry/concrete) + new construction waste (~0.12 t/m²)
  const demolitionWasteTons = Math.round(existingBuiltM2 * 1.15 + proposedBuiltAreaM2 * 0.12);
  // Embodied carbon (~0.42 tCO2e/m² typical mid/high-rise RC structure)
  const embodiedCarbonTons = Math.round(proposedBuiltAreaM2 * 0.42);
  const dailyWaterM3 = Number(
    (
      estimatedDailyUsers *
      (input.landUse === "oficinas" || input.landUse === "comercio" ? 0.06 : 0.15)
    ).toFixed(1)
  );
  const permeableSoilPct = Math.max(0, 100 - coveragePct);
  const imperviousAreaM2 = Math.round(lotAreaM2 * coverageRatio);
  const heatIslandRisk: EnvironmentalImpact["heatIslandRisk"] =
    coveragePct >= 65 || (coveragePct >= 55 && floors >= 15)
      ? "Alto"
      : coveragePct >= 45 || floors >= 10
        ? "Moderado"
        : "Bajo";
  const requiresPpdaCompensation =
    proposedBuiltAreaM2 >= 5000 || (replacesExistingBuilding && proposedBuiltAreaM2 >= 3500);

  const envMitigations: string[] = [];
  if (replacesExistingBuilding) {
    envMitigations.push(
      `Plan de gestión y valorización de residuos de demolición (RCD NCh 3562): ~${demolitionWasteTons.toLocaleString("es-CL")} t est.`
    );
  }
  if (requiresPpdaCompensation) {
    envMitigations.push(
      "Compensación de emisiones MP2.5 / MP10 (120%) exigida por PPDA de la Región Metropolitana."
    );
  }
  if (permeableSoilPct < 30) {
    envMitigations.push(
      `Solo ${permeableSoilPct}% de suelo absorbente: incorporar cubierta vegetal, pavimentos permeables e infiltración de aguas lluvia.`
    );
  }
  if (dailyWaterM3 >= 15) {
    envMitigations.push(
      `Demanda hídrica alta (~${dailyWaterM3} m³/día): proyectar reutilización de aguas grises (Ley 21.075) y paisajismo de bajo consumo.`
    );
  }
  if (requiresDia) {
    envMitigations.push(
      "Preparar línea base de ruido, calidad del aire, sombra y movilidad para tramitar DIA en el SEIA."
    );
  }
  if (envMitigations.length === 0) {
    envMitigations.push(
      "Mantener franja vegetal permeable en antejardín, control de polvo en faena y eficiencia energética."
    );
  }

  const approval = computeApprovalPrediction({
    zone,
    floors,
    effectiveMaxFloors,
    proposedConstructibilidad,
    coveragePct,
    groundFloorCommerce: input.groundFloorCommerce,
    useAllowed,
    heightOk,
    farOk,
    occOk,
    checks,
    hasViolation,
    hasWarning,
    requiresImiv,
    estimatedDailyTrips,
    requiresDia,
    needsPertinencia,
    requiresPpdaCompensation,
    shadowRisk,
  });

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    prcZone: zone.prcZone,
    status,
    effectiveMaxFloors,
    effectiveMaxHeightM,
    proposedHeightM,
    proposedConstructibilidad,
    proposedBuiltAreaM2,
    checks,
    impact: {
      estimatedDailyUsers,
      estimatedDailyTrips,
      shadowRisk,
      requiresImiv,
      mitigations,
    },
    environmental: {
      seiaStatus,
      seiaReason,
      requiresPpdaCompensation,
      permeableSoilPct,
      imperviousAreaM2,
      replacesExistingBuilding,
      demolitionWasteTons,
      embodiedCarbonTons,
      dailyWaterM3,
      heatIslandRisk,
      mitigations: envMitigations,
    },
    approval,
  };
}

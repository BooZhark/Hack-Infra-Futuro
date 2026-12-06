import { EL_GOLF_ZONES, LandUseType, findZoneByIdOrName } from "../data/elGolfCatalog.js";

export interface SimulationInput {
  zoneId: string;
  floors: number;
  heightM?: number;
  landUse: LandUseType;
  groundFloorCommerce: boolean;
  lotAreaM2: number;
  coveragePct: number;
}

export interface SimulationCheck {
  label: string;
  passed: boolean;
  status: "compliant" | "warning" | "violation";
  detail: string;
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
  };
}

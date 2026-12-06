export type ZoneCategory = "park" | "office" | "mixed" | "residential" | "commercial";
export type LandUseType = "oficinas" | "residencial" | "comercio" | "mixto" | "area_verde";
export type QuadrantId = "las_condes" | "nunoa";

export interface ZoneCatalogEntry {
  id: string;
  quadrant?: QuadrantId;
  name: string;
  streets: string;
  prcZone: string;
  allowedUses: LandUseType[];
  maxFloors: number;
  maxHeightM: number;
  floorAreaRatio: number;
  occupancyMax: number;
  rasanteDeg: number;
  frontSetbackM: number;
  commerceIncentiveFloor: boolean;
  gastronomySetbackException: boolean;
  pedestrianOpeningM: number;
  summary: string;
  sampleSiiRol: {
    comuna: string;
    block: number;
    lot: number;
  };
  position3D: [number, number];
  footprint3D: [number, number];
  currentFloors: number;
  estimatedAppraisalUfM2: number;
  category: ZoneCategory;
  cromaSearchHint: string;
}

export interface FeedbackEntry {
  id: string;
  zoneId: string;
  role: string;
  priorities: string[];
  comment: string;
  createdAt: string;
  isSeed?: boolean;
}

/**
 * Spatial coordinates align with the Plaza Perú / El Golf quadrant (Las Condes)
 * centered on Plaza Perú (0, 0) where ~1 scene unit = ~20 meters.
 */
export const EL_GOLF_ZONES: ZoneCatalogEntry[] = [
  {
    id: "plaza_peru",
    name: "Plaza Perú",
    streets: "Isidora Goyenechea · Don Carlos · Carmencita · Augusto Leguía Norte",
    prcZone: "AV-Parque (Área Verde Comunal)",
    allowedUses: ["area_verde"],
    maxFloors: 0,
    maxHeightM: 0,
    floorAreaRatio: 0,
    occupancyMax: 0.05,
    rasanteDeg: 70,
    frontSetbackM: 10,
    commerceIncentiveFloor: false,
    gastronomySetbackException: false,
    pedestrianOpeningM: 0,
    summary:
      "Pulmón verde central de El Golf (93 m × 102 m). Suelo protegido como Área Verde comunal: no admite edificación privada en altura y articula la vida peatonal entre Isidora Goyenechea y Don Carlos.",
    sampleSiiRol: { comuna: "Las Condes", block: 300, lot: 1 },
    position3D: [0, 0],
    footprint3D: [4.6, 5.1],
    currentFloors: 0,
    estimatedAppraisalUfM2: 0,
    category: "park",
    cromaSearchHint: "áreas verdes bienes nacionales uso público municipalidad",
  },
  {
    id: "manzana_isidora_norte",
    name: "Manzana Isidora Norte (2966–3000)",
    streets: "Av. Isidora Goyenechea · Carmencita · Augusto Leguía Norte",
    prcZone: "EAa+cm (Edificación Aislada Alta con Placa Comercial)",
    allowedUses: ["oficinas", "comercio", "mixto", "residencial"],
    maxFloors: 18,
    maxHeightM: 64,
    floorAreaRatio: 4.8,
    occupancyMax: 0.6,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: true,
    pedestrianOpeningM: 3,
    summary:
      "Frente norte de Plaza Perú sobre Isidora Goyenechea. Permite densidad alta con placa comercial/gastronómica continua, incentivo de +1 piso (+4 m) por equipamiento en 1er piso y apertura peatonal mínima de 3 m.",
    sampleSiiRol: { comuna: "Las Condes", block: 299, lot: 326 },
    position3D: [-0.2, -4.6],
    footprint3D: [7.6, 2.7],
    currentFloors: 14,
    estimatedAppraisalUfM2: 118,
    category: "mixed",
    cromaSearchHint: "plan regulador comunal Las Condes antejardín comercio",
  },
  {
    id: "manzana_isidora_oriente",
    name: "Manzana Isidora Oriente (3120–3162)",
    streets: "Av. Isidora Goyenechea · Augusto Leguía Norte · La Pastora",
    prcZone: "EAa+cm (Eje Gastronómico y Corporativo)",
    allowedUses: ["oficinas", "comercio", "mixto"],
    maxFloors: 20,
    maxHeightM: 72,
    floorAreaRatio: 5.2,
    occupancyMax: 0.65,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: true,
    pedestrianOpeningM: 3,
    summary:
      "Eje corporativo y gastronómico hacia La Pastora. Aplica excepción de antejardín en 1er piso para terrazas/restaurantes sobre Isidora Goyenechea e incentivo de altura por placa comercial continua.",
    sampleSiiRol: { comuna: "Las Condes", block: 307, lot: 10 },
    position3D: [5.5, -4.2],
    footprint3D: [3.8, 3.3],
    currentFloors: 16,
    estimatedAppraisalUfM2: 124,
    category: "commercial",
    cromaSearchHint: "Isidora Goyenechea permiso edificación comercial Las Condes",
  },
  {
    id: "manzana_carmencita_poniente",
    name: "Manzana Carmencita Poniente (2725–2985)",
    streets: "Av. Isidora Goyenechea · Carmencita · Don Carlos · El Bosque Norte",
    prcZone: "EAa+ca (Edificación Aislada Alta con Continuidad Armónica)",
    allowedUses: ["oficinas", "comercio", "mixto", "residencial"],
    maxFloors: 16,
    maxHeightM: 56,
    floorAreaRatio: 4.2,
    occupancyMax: 0.55,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: true,
    pedestrianOpeningM: 3,
    summary:
      "Cuadrante poniente de Plaza Perú con mezcla de edificios corporativos de mediana-alta escala, hoteles boutique y comercio de barrio. Requiere distanciamiento mínimo de 8 m en deslindes sin continuidad.",
    sampleSiiRol: { comuna: "Las Condes", block: 297, lot: 1 },
    position3D: [-5.3, -1.0],
    footprint3D: [4.6, 5.4],
    currentFloors: 11,
    estimatedAppraisalUfM2: 109,
    category: "mixed",
    cromaSearchHint: "construcción armónica distanciamiento deslindes OGUC",
  },
  {
    id: "edificio_don_carlos",
    name: "Edificio Don Carlos & Cruz Verde",
    streets: "Don Carlos · Augusto Leguía Norte · Reyes Lavalle · La Pastora",
    prcZone: "EAa+cm (Mixto Corporativo / Servicios)",
    allowedUses: ["oficinas", "comercio", "mixto"],
    maxFloors: 19,
    maxHeightM: 68,
    floorAreaRatio: 4.9,
    occupancyMax: 0.6,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: false,
    pedestrianOpeningM: 3,
    summary:
      "Manzana consolidada inmediatamente al oriente de Plaza Perú. Concentra servicios de primer piso (farmacia, cafés, bancos) y torre corporativa en altura con conexión directa al eje El Golf.",
    sampleSiiRol: { comuna: "Las Condes", block: 211, lot: 1 },
    position3D: [5.5, 0.7],
    footprint3D: [3.9, 4.4],
    currentFloors: 17,
    estimatedAppraisalUfM2: 121,
    category: "office",
    cromaSearchHint: "avalúo fiscal comercio oficinas Las Condes SII",
  },
  {
    id: "manzana_don_carlos_sur",
    name: "Manzana Residencial Don Carlos Sur (44–100)",
    streets: "Don Carlos · Carmencita · Augusto Leguía Norte · Roger de Flor",
    prcZone: "EAm (Edificación Aislada Media / Transición)",
    allowedUses: ["residencial", "mixto"],
    maxFloors: 12,
    maxHeightM: 42,
    floorAreaRatio: 3.1,
    occupancyMax: 0.45,
    rasanteDeg: 70,
    frontSetbackM: 6,
    commerceIncentiveFloor: false,
    gastronomySetbackException: false,
    pedestrianOpeningM: 0,
    summary:
      "Zona de transición residencial al sur de Plaza Perú. Menor coeficiente de constructibilidad y altura controlada para evitar conos de sombra excesivos sobre viviendas y plazas vecinas.",
    sampleSiiRol: { comuna: "Las Condes", block: 205, lot: 1 },
    position3D: [0.2, 4.3],
    footprint3D: [4.6, 3.6],
    currentFloors: 9,
    estimatedAppraisalUfM2: 96,
    category: "residential",
    cromaSearchHint: "vivienda copropiedad altura máxima rasante 70 grados",
  },
  {
    id: "manzana_reyes_lavalle",
    name: "Manzana Reyes Lavalle (101–3194)",
    streets: "Don Carlos · Reyes Lavalle · Augusto Leguía Norte · La Pastora",
    prcZone: "EAa+cm (Mixto Corporativo / Residencial)",
    allowedUses: ["oficinas", "comercio", "mixto", "residencial"],
    maxFloors: 19,
    maxHeightM: 68,
    floorAreaRatio: 4.8,
    occupancyMax: 0.6,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: false,
    pedestrianOpeningM: 3,
    summary:
      "Manzana consolidada al sur de Don Carlos y oriente de Augusto Leguía Norte, entre el eje Don Carlos y Grupo Security. Admite torres corporativas y mixtas con placa de servicios hacia Reyes Lavalle.",
    sampleSiiRol: { comuna: "Las Condes", block: 206, lot: 1 },
    position3D: [7.3, 3.5],
    footprint3D: [4.5, 4.4],
    currentFloors: 13,
    estimatedAppraisalUfM2: 122,
    category: "mixed",
    cromaSearchHint: "cambio destino residencial comercial patente municipal",
  },
  {
    id: "manzana_roger_de_flor_poniente",
    name: "Manzana Roger de Flor Poniente (2839–2996)",
    streets: "Don Carlos · Carmencita · Roger de Flor · El Bosque Norte",
    prcZone: "EAa+ca (Mixto Residencial / Oficinas)",
    allowedUses: ["residencial", "oficinas", "mixto", "comercio"],
    maxFloors: 15,
    maxHeightM: 53,
    floorAreaRatio: 3.8,
    occupancyMax: 0.5,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: true,
    pedestrianOpeningM: 3,
    summary:
      "Sector suroeste hacia El Bosque Norte y Roger de Flor. Mezcla edificios residenciales consolidados, clínicas, oficinas boutique y gastronomía en primer piso.",
    sampleSiiRol: { comuna: "Las Condes", block: 206, lot: 1 },
    position3D: [-5.5, 4.5],
    footprint3D: [5.2, 4.2],
    currentFloors: 10,
    estimatedAppraisalUfM2: 105,
    category: "residential",
    cromaSearchHint: "cambio destino residencial comercial patente municipal",
  },
  {
    id: "edificio_grupo_security",
    name: "Manzana Reyes Lavalle / Grupo Security",
    streets: "Reyes Lavalle · Augusto Leguía Norte · Av. Apoquindo · El Regidor",
    prcZone: "EAa+cm (Alta Densidad Eje Apoquindo)",
    allowedUses: ["oficinas", "comercio", "mixto"],
    maxFloors: 24,
    maxHeightM: 86,
    floorAreaRatio: 6.0,
    occupancyMax: 0.65,
    rasanteDeg: 70,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: false,
    pedestrianOpeningM: 3,
    summary:
      "Frente corporativo de alta intensidad junto a Metro El Golf y Av. Apoquindo. Máxima constructibilidad del cuadrante para torres financieras y placa de servicios.",
    sampleSiiRol: { comuna: "Las Condes", block: 209, lot: 629 },
    position3D: [5.5, 4.9],
    footprint3D: [3.9, 3.2],
    currentFloors: 22,
    estimatedAppraisalUfM2: 138,
    category: "office",
    cromaSearchHint: "mitigación vial IMIV edificio oficinas metro",
  },
  {
    id: "eje_apoquindo_el_golf",
    name: "Eje Av. Apoquindo · Metro El Golf",
    streets: "Av. Apoquindo · Roger de Flor · Augusto Leguía · Carmencita",
    prcZone: "EAa+cm (Corredor Estructurante Transporte)",
    allowedUses: ["oficinas", "comercio", "mixto"],
    maxFloors: 26,
    maxHeightM: 94,
    floorAreaRatio: 6.4,
    occupancyMax: 0.7,
    rasanteDeg: 70,
    frontSetbackM: 4,
    commerceIncentiveFloor: true,
    gastronomySetbackException: false,
    pedestrianOpeningM: 4,
    summary:
      "Corredor metropolitano estructurante sobre Línea 1 del Metro. Admite mayor altura y densidad condicionada a mitigación vial (IMIV), continuidad peatonal y placa activa.",
    sampleSiiRol: { comuna: "Las Condes", block: 203, lot: 192 },
    position3D: [1.0, 8.2],
    footprint3D: [11.5, 2.3],
    currentFloors: 21,
    estimatedAppraisalUfM2: 145,
    category: "office",
    cromaSearchHint: "ley aportes al espacio público IMIV corredor transporte",
  },
];

export const NUNOA_ZONES: ZoneCatalogEntry[] = [
  {
    id: "plaza_nunoa",
    quadrant: "nunoa",
    name: "Plaza Ñuñoa",
    streets: "Av. Irarrázaval · Jorge Washington · Manuel de Salas · Humberto Trucco",
    prcZone: "AV-Parque (Área Verde Comunal)",
    allowedUses: ["area_verde"],
    maxFloors: 0,
    maxHeightM: 0,
    floorAreaRatio: 0,
    occupancyMax: 0.05,
    rasanteDeg: 60,
    frontSetbackM: 10,
    commerceIncentiveFloor: false,
    gastronomySetbackException: false,
    pedestrianOpeningM: 0,
    summary:
      "Centro cívico y pulmón verde de Ñuñoa frente al Teatro UC y la Municipalidad. Suelo protegido como Área Verde comunal sin edificación privada.",
    sampleSiiRol: { comuna: "Ñuñoa", block: 800, lot: 1 },
    position3D: [0, 0],
    footprint3D: [4.2, 4.8],
    currentFloors: 0,
    estimatedAppraisalUfM2: 0,
    category: "park",
    cromaSearchHint: "áreas verdes bienes nacionales uso público Ñuñoa",
  },
  {
    id: "nunoa_eje_irarrazaval",
    quadrant: "nunoa",
    name: "Eje Av. Irarrázaval · Metro Chile España",
    streets: "Av. Irarrázaval · Jorge Washington · Manuel de Salas · Brown Norte",
    prcZone: "Z-1 (Corredor Estructurante Modificación 18)",
    allowedUses: ["oficinas", "comercio", "mixto", "residencial"],
    maxFloors: 15,
    maxHeightM: 53,
    floorAreaRatio: 4.2,
    occupancyMax: 0.6,
    rasanteDeg: 60,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: false,
    pedestrianOpeningM: 3,
    summary:
      "Franja principal sobre Av. Irarrázaval y Línea 3 del Metro. Acotada por la Modificación 18 del PRC de Ñuñoa a un tope máximo de 15 pisos con placa comercial y mitigación vial.",
    sampleSiiRol: { comuna: "Ñuñoa", block: 3000, lot: 1 },
    position3D: [0, -4.5],
    footprint3D: [10.0, 2.8],
    currentFloors: 13,
    estimatedAppraisalUfM2: 92,
    category: "mixed",
    cromaSearchHint: "plan regulador comunal Ñuñoa Irarrázaval altura máxima",
  },
  {
    id: "nunoa_plaza_entorno",
    quadrant: "nunoa",
    name: "Entorno Plaza Ñuñoa (Gastronomía & Cultura)",
    streets: "Jorge Washington · Manuel de Salas · 19 de Abril · Irarrázaval",
    prcZone: "Z-2 (Mixta Cultural y Gastronómica)",
    allowedUses: ["comercio", "mixto", "residencial", "oficinas"],
    maxFloors: 9,
    maxHeightM: 32,
    floorAreaRatio: 2.8,
    occupancyMax: 0.55,
    rasanteDeg: 60,
    frontSetbackM: 5,
    commerceIncentiveFloor: true,
    gastronomySetbackException: true,
    pedestrianOpeningM: 3,
    summary:
      "Borde inmediato de Plaza Ñuñoa (La Batuta, Barbazul, Teatro UC, restaurantes). Escala media controlada con rasante de 60° para proteger el asoleamiento de la plaza.",
    sampleSiiRol: { comuna: "Ñuñoa", block: 800, lot: 1 },
    position3D: [-4.5, 0.5],
    footprint3D: [4.2, 4.8],
    currentFloors: 6,
    estimatedAppraisalUfM2: 86,
    category: "commercial",
    cromaSearchHint: "Ñuñoa permiso edificación comercial gastronomía plaza",
  },
  {
    id: "nunoa_transicion_sur",
    quadrant: "nunoa",
    name: "Transición Brown Sur · Humberto Trucco",
    streets: "Brown Sur · Humberto Trucco · Doctor Johow · Sucre",
    prcZone: "Z-3 (Residencial Mixta Intensidad Media)",
    allowedUses: ["residencial", "mixto", "comercio"],
    maxFloors: 7,
    maxHeightM: 25,
    floorAreaRatio: 2.2,
    occupancyMax: 0.5,
    rasanteDeg: 60,
    frontSetbackM: 8,
    commerceIncentiveFloor: false,
    gastronomySetbackException: false,
    pedestrianOpeningM: 0,
    summary:
      "Zona de amortiguación entre el eje Irarrázaval y los barrios interiores. Exige 8 m de antejardín y 5 m de distanciamiento mínimo para proyectos de 4 o más pisos.",
    sampleSiiRol: { comuna: "Ñuñoa", block: 800, lot: 1 },
    position3D: [4.5, 1.5],
    footprint3D: [4.5, 4.2],
    currentFloors: 5,
    estimatedAppraisalUfM2: 78,
    category: "residential",
    cromaSearchHint: "distanciamiento deslindes antejardín 8 metros Ñuñoa",
  },
  {
    id: "nunoa_barrio_duble",
    quadrant: "nunoa",
    name: "Barrio Residencial Dublé Almeyda / Dr. Johow",
    streets: "Dublé Almeyda · Doctor Johow · Francisco Molina Dahl",
    prcZone: "Z-4 (Barrio Residencial Baja Altura)",
    allowedUses: ["residencial"],
    maxFloors: 3,
    maxHeightM: 11,
    floorAreaRatio: 1.4,
    occupancyMax: 0.45,
    rasanteDeg: 60,
    frontSetbackM: 5,
    commerceIncentiveFloor: false,
    gastronomySetbackException: false,
    pedestrianOpeningM: 0,
    summary:
      "Barrio residencial tradicional interior protegido contra torres en altura. Tope base de 3 pisos (~8–10 m), baja constructibilidad (1.4) y rasante estricta de 60°.",
    sampleSiiRol: { comuna: "Ñuñoa", block: 3000, lot: 1 },
    position3D: [0, 5.0],
    footprint3D: [9.0, 3.2],
    currentFloors: 2,
    estimatedAppraisalUfM2: 68,
    category: "residential",
    cromaSearchHint: "zona Z-4 Ñuñoa barrio residencial baja altura",
  },
];

export const ALL_ZONES: ZoneCatalogEntry[] = [
  ...EL_GOLF_ZONES.map((z) => ({ ...z, quadrant: "las_condes" as QuadrantId })),
  ...NUNOA_ZONES,
];

export const QUADRANT_CENTERS: Record<
  QuadrantId,
  { id: QuadrantId; name: string; centerLat: number; centerLon: number }
> = {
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

export function getZoneLatLon(zone: ZoneCatalogEntry): { lat: number; lon: number } {
  const quadrant: QuadrantId = zone.quadrant === "nunoa" ? "nunoa" : "las_condes";
  const center = QUADRANT_CENTERS[quadrant];
  const [x, z] = zone.position3D;
  const lat = Number((center.centerLat - (z * 20) / 111320).toFixed(7));
  const lon = Number(
    (
      center.centerLon +
      (x * 20) / (111320 * Math.cos((center.centerLat * Math.PI) / 180))
    ).toFixed(7)
  );
  return { lat, lon };
}

export function getZonesByQuadrant(quadrant: QuadrantId = "las_condes"): ZoneCatalogEntry[] {
  return ALL_ZONES.filter((z) => z.quadrant === quadrant);
}

export const SEED_FEEDBACK: FeedbackEntry[] = [
  {
    id: "seed-1",
    zoneId: "plaza_peru",
    role: "Residente",
    priorities: ["Áreas verdes", "Movilidad peatonal", "Seguridad"],
    comment:
      "Ejemplo inicial: Proteger el asoleamiento de Plaza Perú frente a nuevas torres en Don Carlos y sumar mejor iluminación nocturna.",
    createdAt: "2026-12-05T14:00:00.000Z",
    isSeed: true,
  },
  {
    id: "seed-2",
    zoneId: "manzana_isidora_norte",
    role: "Comerciante",
    priorities: ["Comercio local", "Movilidad peatonal"],
    comment:
      "Ejemplo inicial: La excepción de antejardín en Isidora Goyenechea activa mucho la calle de tarde, pero faltan estacionamientos de bicicletas.",
    createdAt: "2026-12-05T15:15:00.000Z",
    isSeed: true,
  },
  {
    id: "seed-3",
    zoneId: "manzana_don_carlos_sur",
    role: "Residente",
    priorities: ["Menor altura/sombra", "Áreas verdes", "Vivienda asequible"],
    comment:
      "Ejemplo inicial: Mantener el tope de 12 pisos en Don Carlos Sur para no perder luz solar ni saturar las calles interiores.",
    createdAt: "2026-12-05T16:10:00.000Z",
    isSeed: true,
  },
  {
    id: "seed-4",
    zoneId: "eje_apoquindo_el_golf",
    role: "Trabajador",
    priorities: ["Movilidad peatonal", "Comercio local"],
    comment:
      "Ejemplo inicial: En hora punta la salida de Metro El Golf colapsa; cualquier proyecto nuevo aquí debiera ampliar veredas y pasos peatonales.",
    createdAt: "2026-12-05T16:45:00.000Z",
    isSeed: true,
  },
  {
    id: "seed-5",
    zoneId: "nunoa_eje_irarrazaval",
    role: "Residente",
    priorities: ["Menor altura/sombra", "Movilidad peatonal", "Áreas verdes"],
    comment:
      "Ejemplo inicial: Respetar el tope de 15 pisos de la Modificación 18 sobre Irarrázaval y exigir mitigación vial en salidas de Metro Chile España.",
    createdAt: "2026-12-05T18:20:00.000Z",
    isSeed: true,
  },
  {
    id: "seed-6",
    zoneId: "nunoa_barrio_duble",
    role: "Residente",
    priorities: ["Menor altura/sombra", "Seguridad", "Áreas verdes"],
    comment:
      "Ejemplo inicial: Cuidar la escala de 3 pisos en Dublé Almeyda y Dr. Johow para mantener las calles arboladas sin torres invasivas.",
    createdAt: "2026-12-05T19:05:00.000Z",
    isSeed: true,
  },
];

export function findZoneByIdOrName(query?: string): ZoneCatalogEntry | undefined {
  if (!query) return undefined;
  const norm = query.trim().toLowerCase();
  return ALL_ZONES.find(
    (z) => z.id.toLowerCase() === norm || z.name.toLowerCase().includes(norm)
  );
}

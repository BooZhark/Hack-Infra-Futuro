export type LayerType = "prc" | "landuse" | "appraisal" | "participation";
export type InspectorTab = "explore" | "simulator" | "copilot" | "participation";
export type LandUseType = "oficinas" | "residencial" | "comercio" | "mixto" | "area_verde";
export type SelectionMode = "building" | "block" | "lot";
export type QuadrantId = "las_condes" | "nunoa";

export interface SelectedBuildingInfo {
  buildingId: string;
  displayName: string;
  parentZoneId: string | null;
  realHeightM: number;
  estimatedFloors: number;
  footprintM2: number;
  isVacantLot?: boolean;
  lotPosition3D?: [number, number];
}

export interface IntegrationStatus {
  croma: boolean;
  llm: boolean;
  firecrawl: boolean;
  elevenlabs: boolean;
}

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
  category: "park" | "office" | "mixed" | "residential" | "commercial";
  cromaSearchHint: string;
}

export interface SiiPropertyData {
  rol?: string;
  comuna?: string;
  comuna_code?: string;
  block?: number;
  lot?: number;
  address?: string;
  zone?: string;
  land_use?: string;
  appraisal_total?: number;
  appraisal_taxable?: number;
  appraisal_exempt?: number;
  land_area?: number | null;
  land_area_unit?: string;
  built_area_m2?: number;
  valuation_period?: string;
  valuation_year?: number;
  homogeneous_area?: {
    code?: string;
    area_range?: string;
    unit_value?: number;
  };
  served_from?: string;
  checked_at?: string;
}

export interface TransitStopItem {
  name: string;
  code?: string;
  kind: "station" | "stop";
  distanceM: number | null;
  routes: string[];
}

export interface TransitSummary {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  radiusM: number;
  totalStops: number;
  metroStations: number;
  busStops: number;
  uniqueRoutes: string[];
  transitScore: "Excelente" | "Alta" | "Media" | "Baja";
  stops: TransitStopItem[];
  error?: string;
}

export interface SimulationCheck {
  label: string;
  passed: boolean;
  status: "compliant" | "warning" | "violation";
  detail: string;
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
  approval?: ApprovalPrediction;
}

export interface SimulationPreviewState {
  active: boolean;
  zoneId: string;
  floors: number;
  coveragePct: number;
  status: "compliant" | "warning" | "violation";
  effectiveMaxFloors: number;
  environmental?: {
    seiaStatus: string;
    requiresPpdaCompensation: boolean;
    demolitionWasteTons: number;
    embodiedCarbonTons: number;
    permeableSoilPct: number;
  };
  approval?: {
    probabilityPct: number;
    band: "Alta" | "Media" | "Baja";
    verdict: string;
    estimatedMonths: string;
  };
}

export interface ExternalSimOverride {
  zoneId?: string;
  floors?: number;
  coveragePct?: number;
  landUse?: LandUseType;
  groundFloorCommerce?: boolean;
  lotAreaM2?: number;
  nonce: number;
}

export interface OptimizationScenario {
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

export interface OptimizationSuggestion {
  recommendedZoneId: string;
  recommendedFloors: number;
  recommendedCoveragePct: number;
  recommendedLandUse: LandUseType;
  recommendedGroundFloorCommerce: boolean;
  explanation: string;
  mode: "llm" | "deterministic";
  cached?: boolean;
  scenarios?: OptimizationScenario[];
}

export interface ConsensusAnalysis {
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

export interface ExtractedPrcResult {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  url: string;
  title?: string;
  extracted?: {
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
  };
  error?: string;
}

export interface CromaSourceHit {
  source: "Ley Chile" | "Ley Chile (Art.)" | "Contraloría" | "Web Municipal";
  title: string;
  identifier?: string;
  date?: string;
  excerpt?: string;
  url?: string;
}

export interface CopilotSuggestedSimulation {
  zoneId?: string;
  floors: number;
  coveragePct?: number;
  landUse?: LandUseType;
  groundFloorCommerce?: boolean;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  highlightIds?: string[];
  keyTakeaways?: string[];
  sources?: CromaSourceHit[];
  mode?: "llm" | "croma-direct";
  cromaLiveUsed?: boolean;
  suggestedSimulation?: CopilotSuggestedSimulation;
  appliedActions?: string[];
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

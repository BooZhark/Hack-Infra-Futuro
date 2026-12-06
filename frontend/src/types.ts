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

export interface SimulationPreviewState {
  active: boolean;
  zoneId: string;
  floors: number;
  coveragePct: number;
  status: "compliant" | "warning" | "violation";
  effectiveMaxFloors: number;
}

export interface CromaSourceHit {
  source: "Ley Chile" | "Contraloría" | "Web Municipal";
  title: string;
  identifier?: string;
  date?: string;
  excerpt?: string;
  url?: string;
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

import { QuadrantId } from "../types";

export function formatClp(value?: number, fallback = "—"): string {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatSunHour(hourVal: number): string {
  const totalMinutes = Math.round(hourVal * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getCommuneName(quadrant?: QuadrantId): string {
  return quadrant === "nunoa" ? "Ñuñoa" : "Las Condes";
}

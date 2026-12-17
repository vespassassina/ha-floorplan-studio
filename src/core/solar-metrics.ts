// S159: Pure solar, grid net-export/import, daily self-consumption, and home battery forecast metrics.
// Zero DOM dependencies. Returns null when a layout/state has no solar, grid, or battery sensors.

import type { Floor, Layout } from "./schema";

export interface SolarStateEntry {
  state: string;
  attributes?: Record<string, unknown>;
}

export interface BatterySummary {
  socPct: number;
  powerW: number | null;
  state: "charging" | "discharging" | "idle";
  etaMin: number | null;
}

export interface SolarSummary {
  /** Live solar generation in watts (>= 0), or null if no solar sensor exists. */
  solarW: number | null;
  /** Live net grid power in watts: negative = exporting to grid, positive = importing from grid. */
  gridW: number | null;
  /** Daily self-consumption percentage (0..100), or null when daily solar/export kWh is unavailable. */
  selfConsumptionPct: number | null;
  /** Home battery state and ETA forecast, or null if no battery device exists. */
  battery: BatterySummary | null;
}

const MAX_ETA_MIN = 24 * 60; // 24 hours cap
const IDLE_W = 50;
const DEFAULT_CAP_KWH = 10;

function readWatts(s: SolarStateEntry | undefined): number | null {
  if (!s) return null;
  const n = Number(s.state);
  if (!Number.isFinite(n)) return null;
  const u = String(s.attributes?.unit_of_measurement ?? "").trim().toLowerCase();
  const dc = String(s.attributes?.device_class ?? "").trim().toLowerCase();
  if (u === "kw") return n * 1000;
  if (u === "w" || dc === "power") return n;
  return null;
}

function readKwh(s: SolarStateEntry | undefined): number | null {
  if (!s) return null;
  const n = Number(s.state);
  if (!Number.isFinite(n) || n < 0) return null;
  const u = String(s.attributes?.unit_of_measurement ?? "").trim().toLowerCase();
  const dc = String(s.attributes?.device_class ?? "").trim().toLowerCase();
  if (u === "wh") return n / 1000;
  if (u === "kwh" || dc === "energy") return n;
  return null;
}

function readPct(s: SolarStateEntry | undefined): number | null {
  if (!s) return null;
  const n = Number(s.state);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  const u = String(s.attributes?.unit_of_measurement ?? "").trim();
  const dc = String(s.attributes?.device_class ?? "").trim().toLowerCase();
  if (u === "%" || dc === "battery") return Math.round(n);
  return null;
}

/** Format minutes into compact duration text ("1h 20m", "45m", "3h"). */
export function formatEta(minutes: number): string {
  const m = Math.max(1, Math.min(MAX_ETA_MIN, Math.round(minutes)));
  const h = Math.floor(m / 60), rem = m % 60;
  if (h === 0) return `${rem}m`;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

/**
 * Compute live solar, net grid, daily self-consumption, and battery forecast metrics
 * from layout devices/furniture and Home Assistant entity states.
 */
export function computeSolarSummary(
  layout: Layout | null | undefined,
  states: Record<string, SolarStateEntry> | undefined,
  floorKey?: string | null,
  allFloors = true,
): SolarSummary | null {
  if (!layout || !states) return null;
  const fls: Floor[] = allFloors
    ? Object.values(layout.floors)
    : floorKey && layout.floors[floorKey]
      ? [layout.floors[floorKey]]
      : Object.values(layout.floors);

  const seenSolar = new Set<string>();
  const seenLoad = new Set<string>();
  let solarW = 0, hasSolar = false;
  let loadW = 0, hasLoad = false;
  let gridW: number | null = null;
  let batSoc: number | null = null;
  let batPowerW: number | null = null;
  let batCapKwh = DEFAULT_CAP_KWH;

  const addSolar = (id?: string) => {
    if (!id || seenSolar.has(id)) return;
    const w = readWatts(states[id]);
    if (w !== null) { seenSolar.add(id); solarW += Math.max(0, w); hasSolar = true; }
  };

  for (const fl of fls) {
    for (const f of fl.furniture ?? []) {
      if (f.symbol === "solar-panel") addSolar(f.entity);
    }
    for (const d of fl.devices ?? []) {
      if (d.type === "inverter") {
        addSolar(d.entity);
        const extras = (d as { attached?: string[] }).attached ?? [];
        for (const a of extras) {
          if (/grid|net|export|import/i.test(a) && gridW === null) {
            const gw = readWatts(states[a]);
            if (gw !== null) gridW = gw;
          } else if (/solar|pv/i.test(a)) {
            addSolar(a);
          }
        }
      } else if (d.type === "battery") {
        const s = d.entity ? states[d.entity] : undefined;
        const pct = readPct(s);
        if (pct !== null && batSoc === null) batSoc = pct;
        const cap = Number(s?.attributes?.capacity_kwh ?? s?.attributes?.battery_capacity);
        if (Number.isFinite(cap) && cap > 0 && cap <= 500) batCapKwh = cap;
        if (batPowerW === null && d.power) batPowerW = readWatts(states[d.power]);
        if (batPowerW === null && d.entity && pct === null) batPowerW = readWatts(s);
        const extras = (d as { attached?: string[] }).attached ?? [];
        for (const a of extras) {
          if (batSoc === null) { const p = readPct(states[a]); if (p !== null) batSoc = p; }
          if (batPowerW === null) { const w = readWatts(states[a]); if (w !== null) batPowerW = w; }
        }
      } else if (d.type === "power_meter") {
        if (d.entity && !seenLoad.has(d.entity)) {
          const w = readWatts(states[d.entity]);
          if (w !== null) {
            if (/grid|net/i.test(d.entity) && gridW === null) gridW = w;
            else { seenLoad.add(d.entity); loadW += w; hasLoad = true; }
          }
        }
      }
    }
  }

  // Opportunistic scan of HA states for solar/grid/daily kWh when not explicitly bound to a device.
  let dailySolarKwh: number | null = null;
  let dailyExportKwh: number | null = null;
  for (const [id, s] of Object.entries(states)) {
    const low = id.toLowerCase();
    if (!hasSolar && /(solar|pv).*(power|prod|gen)/i.test(low)) addSolar(id);
    if (gridW === null && /(grid|net).*(power|import|export)/i.test(low)) {
      const w = readWatts(s);
      if (w !== null) gridW = w;
    }
    if (dailySolarKwh === null && /(solar|pv).*(today|daily|day)/i.test(low)) {
      dailySolarKwh = readKwh(s);
    }
    if (dailyExportKwh === null && /(grid|solar|pv)?.*export.*(today|daily|day)/i.test(low)) {
      dailyExportKwh = readKwh(s);
    }
  }

  // Derive net grid power from house load minus solar when no dedicated grid sensor exists.
  if (gridW === null && hasSolar && hasLoad) {
    gridW = Math.round(loadW - solarW);
  }

  let selfConsumptionPct: number | null = null;
  if (dailySolarKwh !== null && dailySolarKwh > 0.05 && dailyExportKwh !== null) {
    selfConsumptionPct = Math.max(0, Math.min(100, Math.round((1 - dailyExportKwh / dailySolarKwh) * 100)));
  }

  let battery: BatterySummary | null = null;
  if (batSoc !== null) {
    const p = batPowerW;
    const state: BatterySummary["state"] = p === null || Math.abs(p) < IDLE_W ? "idle" : p > 0 ? "charging" : "discharging";
    let etaMin: number | null = null;
    if (state === "charging" && p !== null && batSoc < 100) {
      const remKwh = batCapKwh * ((100 - batSoc) / 100);
      etaMin = Math.min(MAX_ETA_MIN, Math.max(1, Math.round((remKwh / (p / 1000)) * 60)));
    } else if (state === "discharging" && p !== null && batSoc > 0) {
      const remKwh = batCapKwh * (batSoc / 100);
      etaMin = Math.min(MAX_ETA_MIN, Math.max(1, Math.round((remKwh / (Math.abs(p) / 1000)) * 60)));
    }
    battery = { socPct: batSoc, powerW: p !== null ? Math.round(p) : null, state, etaMin };
  }

  if (!hasSolar && gridW === null && selfConsumptionPct === null && battery === null) return null;
  return {
    solarW: hasSolar ? Math.round(solarW) : null,
    gridW: gridW !== null ? Math.round(gridW) : null,
    selfConsumptionPct,
    battery,
  };
}

import type { html as Html, nothing as Nothing } from "lit";

// B56.2/B56.3/B56.4: lazy energy counters chunk. Zero runtime imports from card/core: the card hands over lit and t().
export const ENERGY_CHUNK = "fp-energy-v1";

const STEP_MS = 300_000;
const SPARK_BINS = 24;
const RESERVED = new Set(["__proto__", "constructor", "prototype"]);

export type EnergySourceKind = "electricity" | "solar" | "gas" | "water";
export interface EnergySettings { hide?: readonly EnergySourceKind[]; show?: "use" | "cost" | "both"; spark?: boolean }
export type EnergyAsk = <T = unknown>(msg: Record<string, unknown>) => Promise<T>;
export interface CostRule { statCost?: string; fixedPrice?: number; priceEntity?: string }
export interface EnergyFlow { stat: string; cost: CostRule }
export interface EnergyDevice { stat: string; name?: string; parent?: string }
export interface EnergyPrefs {
  gridFrom: EnergyFlow[];
  gridTo: EnergyFlow[];
  solar: EnergyFlow[];
  gas: EnergyFlow[];
  water: EnergyFlow[];
  devices: EnergyDevice[];
}
export interface StatRow { start: number; end: number; change: number | null; mean: number | null }
export type StatsIndex = Map<string, StatRow[]>;

export type CounterResult =
  | { status: "ok"; use: number; cost: number | null | "nodata"; points: number[] }
  | { status: "nodata" };

export interface EnergyModel {
  prefs: EnergyPrefs;
  stats: StatsIndex;
  startMs: number;
  tMs: number;
  endMs: number;
  currency?: string;
  settings?: EnergySettings;
  hass?: { language?: string; locale?: { language?: string }; states?: Record<string, { attributes?: Record<string, unknown> } | undefined> };
  active?: EnergySourceKind | null;
  onPick?: (kind: EnergySourceKind) => void;
}
export interface EnergyTools { html: typeof Html; nothing: typeof Nothing; t(key: string, vars?: Record<string, string | number>): string }
export interface EnergyBucket { start: number; end: number; value: number }
export interface DeviceNode { stat: string; name: string; use: number | null; children: DeviceNode[] }
export interface DeviceTree { roots: DeviceNode[]; untracked: number | null }
export interface EnergyOverlayModel extends EnergyModel {
  kind: EnergySourceKind;
  closeIcon: string;
  pos?: { x: number; y: number } | null;
  onClose: () => void;
  onDragStart: (e: PointerEvent) => void;
}
/** S113: an extra synced signal lane (Heating, Temp, CO2, Battery) sampled across the replay window. */
export interface DrawerSignal {
  key: string;
  label: string;
  colorVar: string;
  unit: string;
  mode?: "bar" | "line";
  buckets: EnergyBucket[];
}
/** S112 / S113: expandable ultra-slim timeline drawer under the Replay bar (energy, solar, gas, water, heating, temp, CO2, battery, activity synced to playhead). */
export interface EnergyDrawerModel {
  prefs?: EnergyPrefs | null;
  stats?: StatsIndex | null;
  startMs: number;
  tMs: number;
  endMs: number;
  settings?: EnergySettings;
  hass?: EnergyModel["hass"];
  onsets?: readonly { t: number }[];
  extraSignals?: readonly DrawerSignal[];
  hidden?: ReadonlySet<string>;
  onToggleSignal?: (key: string) => void;
  onSeek: (ms: number) => void;
}

/** S113: samples Heating, Indoor Temp, Peak CO2, and Home Battery SoC across 48 bins from a floor's loaded history index. */
export function sampleDrawerSignals(
  f: { devices?: readonly { type?: string; entity?: string; airSensors?: readonly unknown[] }[]; rooms?: readonly { temps?: readonly string[]; airQuality?: readonly string[] }[] } | null | undefined,
  stateAt: (tMs: number) => Record<string, { state?: string; attributes?: Record<string, unknown> } | undefined>,
  startMs: number,
  endMs: number,
  t: (k: string) => string,
): DrawerSignal[] {
  if (!f) return [];
  const heatIds = new Set<string>(), tempIds = new Set<string>(), co2Ids = new Set<string>(), batIds = new Set<string>();
  for (const d of f.devices ?? []) {
    if (!d?.entity) continue;
    if (d.type === "climate" || d.type === "heater" || d.type === "boiler") heatIds.add(d.entity);
    else if (d.type === "temp") tempIds.add(d.entity);
    else if (d.type === "battery") batIds.add(d.entity);
    else if (d.type === "air_quality") {
      if (/co2|carbon_dioxide/i.test(d.entity)) co2Ids.add(d.entity);
      for (const s of Array.isArray(d.airSensors) ? d.airSensors : []) if (typeof s === "string" && /co2|carbon_dioxide/i.test(s)) co2Ids.add(s);
    }
  }
  for (const rm of f.rooms ?? []) {
    for (const id of rm.temps ?? []) tempIds.add(id);
    for (const id of rm.airQuality ?? []) if (/co2|carbon_dioxide/i.test(id)) co2Ids.add(id);
  }
  const bins = 48, span = Math.max(60_000, endMs - startMs), binMs = span / bins;
  const heatB: EnergyBucket[] = [], tempB: EnergyBucket[] = [], co2B: EnergyBucket[] = [], batB: EnergyBucket[] = [];
  let anyHeat = false, anyTemp = false, anyCo2 = false, anyBat = false, tempUnit = "°C";
  for (let i = 0; i < bins; i++) {
    const a = startMs + i * binMs, b = a + binMs, st = stateAt(a + binMs / 2);
    if (heatIds.size) {
      let n = 0;
      for (const id of heatIds) {
        const s = st[id];
        if (!s) continue;
        const act = String(s.attributes?.hvac_action ?? "").toLowerCase(), v = String(s.state ?? "").toLowerCase();
        if (act === "heating" || v === "heat" || v === "heating" || v === "on") n++;
      }
      if (n > 0) anyHeat = true;
      heatB.push({ start: a, end: b, value: n });
    }
    if (tempIds.size) {
      let sum = 0, cnt = 0;
      for (const id of tempIds) {
        const s = st[id], n = Number(s?.state);
        if (Number.isFinite(n)) { sum += n; cnt++; const u = s?.attributes?.unit_of_measurement; if (typeof u === "string" && u) tempUnit = u; }
      }
      if (cnt) anyTemp = true;
      tempB.push({ start: a, end: b, value: cnt ? sum / cnt : NaN });
    }
    if (co2Ids.size) {
      let mx = -Infinity;
      for (const id of co2Ids) { const n = Number(st[id]?.state); if (Number.isFinite(n) && n > mx) mx = n; }
      if (Number.isFinite(mx)) anyCo2 = true;
      co2B.push({ start: a, end: b, value: Number.isFinite(mx) ? mx : NaN });
    }
    if (batIds.size) {
      let sum = 0, cnt = 0;
      for (const id of batIds) { const n = Number(st[id]?.state); if (Number.isFinite(n)) { sum += n; cnt++; } }
      if (cnt) anyBat = true;
      batB.push({ start: a, end: b, value: cnt ? sum / cnt : NaN });
    }
  }
  const list: DrawerSignal[] = [];
  if (anyHeat) list.push({ key: "heating", label: t("Heating"), colorVar: "--fp-dev-ac-heat", unit: "", mode: "bar", buckets: heatB });
  if (anyTemp) list.push({ key: "temp", label: t("Temperature"), colorVar: "--fp-dev-climate", unit: tempUnit, mode: "line", buckets: tempB });
  if (anyCo2) list.push({ key: "co2", label: t("CO₂"), colorVar: "--fp-warn", unit: "ppm", mode: "line", buckets: co2B });
  if (anyBat) list.push({ key: "battery", label: t("Battery"), colorVar: "--fp-car-charge", unit: "%", mode: "line", buckets: batB });
  return list;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const statStr = (v: unknown): string | undefined => (typeof v === "string" && v && !RESERVED.has(v) ? v : undefined);
const fin = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const toMs = (v: unknown): number => (typeof v === "number" ? v : typeof v === "string" ? Date.parse(v) : NaN);

function readCost(s: Record<string, unknown>, exp = false): CostRule {
  const rule: CostRule = {};
  const sc = statStr(exp ? s.stat_compensation : s.stat_cost);
  if (sc) rule.statCost = sc;
  const fp = fin(exp ? (s.number_energy_price_export ?? s.number_energy_price) : s.number_energy_price);
  if (fp !== undefined) rule.fixedPrice = fp;
  const pe = statStr(exp ? (s.entity_energy_price_export ?? s.entity_energy_price) : s.entity_energy_price);
  if (pe) rule.priceEntity = pe;
  return rule;
}

/** Parse HA's `energy/get_prefs` reply (supports both unified grid fields and legacy flow_from/flow_to arrays). */
export function parseEnergyPrefs(raw: unknown): EnergyPrefs | null {
  if (!isObj(raw) || !Array.isArray(raw.energy_sources)) return null;
  const prefs: EnergyPrefs = { gridFrom: [], gridTo: [], solar: [], gas: [], water: [], devices: [] };
  for (const s of raw.energy_sources) {
    if (!isObj(s) || typeof s.type !== "string") continue;
    if (s.type === "grid") {
      if (Array.isArray(s.flow_from)) {
        for (const f of s.flow_from) {
          const st = isObj(f) && statStr(f.stat_energy_from);
          if (st) prefs.gridFrom.push({ stat: st, cost: readCost(f) });
        }
      } else {
        const st = statStr(s.stat_energy_from);
        if (st) prefs.gridFrom.push({ stat: st, cost: readCost(s) });
      }
      if (Array.isArray(s.flow_to)) {
        for (const f of s.flow_to) {
          const st = isObj(f) && statStr(f.stat_energy_to);
          if (st) prefs.gridTo.push({ stat: st, cost: readCost(f, true) });
        }
      } else {
        const st = statStr(s.stat_energy_to);
        if (st) prefs.gridTo.push({ stat: st, cost: readCost(s, true) });
      }
    } else if (s.type === "solar" || s.type === "gas" || s.type === "water") {
      const st = statStr(s.stat_energy_from);
      if (st) prefs[s.type].push({ stat: st, cost: readCost(s) });
    }
  }
  if (Array.isArray(raw.device_consumption)) {
    for (const d of raw.device_consumption) {
      if (!isObj(d)) continue;
      const stat = statStr(d.stat_consumption);
      if (!stat) continue;
      const name = typeof d.name === "string" && d.name.trim() ? d.name.trim() : undefined;
      const parent = statStr(d.included_in_stat);
      prefs.devices.push({ stat, ...(name ? { name } : {}), ...(parent && parent !== stat ? { parent } : {}) });
    }
  }
  return prefs.gridFrom.length || prefs.gridTo.length || prefs.solar.length || prefs.gas.length || prefs.water.length ? prefs : null;
}

/** Deduplicated statistic IDs to request and whether `mean` is needed for any entity-price rule. */
export function statIdsFor(prefs: EnergyPrefs): { ids: string[]; needMean: boolean } {
  const ids = new Set<string>();
  let needMean = false;
  for (const flow of [...prefs.gridFrom, ...prefs.gridTo, ...prefs.solar, ...prefs.gas, ...prefs.water]) {
    ids.add(flow.stat);
    if (flow.cost.statCost) ids.add(flow.cost.statCost);
    else if (flow.cost.fixedPrice === undefined && flow.cost.priceEntity) {
      ids.add(flow.cost.priceEntity);
      needMean = true;
    }
  }
  for (const d of prefs.devices) ids.add(d.stat);
  return { ids: [...ids].sort(), needMean };
}

/** Parse HA's `recorder/statistics_during_period` reply into sorted bucket arrays per stat ID. */
export function parseStats(raw: unknown, asked: readonly string[]): StatsIndex {
  const index: StatsIndex = new Map();
  if (!isObj(raw)) return index;
  for (const id of new Set(asked)) {
    if (RESERVED.has(id) || !Object.prototype.hasOwnProperty.call(raw, id)) continue;
    const list = raw[id];
    if (!Array.isArray(list)) continue;
    const rows: StatRow[] = [];
    for (const r of list) {
      if (!isObj(r)) continue;
      const start = toMs(r.start), end = toMs(r.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      const change = fin(r.change) ?? null;
      const mean = fin(r.mean) ?? null;
      rows.push({ start, end, change, mean });
    }
    rows.sort((a, b) => a.start - b.start);
    if (rows.length) index.set(id, rows);
  }
  return index;
}

interface Slice { start: number; end: number; change: number; frac: number }
interface Integrated { total: number; slices: Slice[] }

function integrateChange(series: StatRow[] | undefined, startMs: number, tMs: number): Integrated | null {
  if (!series || !series.length) return null;
  if (series[0].start - startMs >= STEP_MS) return null;
  if (tMs <= startMs) {
    const first = series[0];
    return first.change === null ? null : { total: 0, slices: [] };
  }
  let total = 0;
  let covered = series[0].start;
  const slices: Slice[] = [];
  for (const b of series) {
    if (b.end <= startMs) { covered = Math.max(covered, b.end); continue; }
    if (b.start >= tMs) break;
    if (b.start > startMs && b.start - covered > 1000) return null;
    if (b.change === null) return null;
    const a = Math.max(startMs, b.start), z = Math.min(tMs, b.end);
    const frac = (z - a) / (b.end - b.start);
    total += b.change * frac;
    slices.push({ start: b.start, end: b.end, change: b.change, frac });
    covered = b.end;
  }
  if (tMs - covered >= STEP_MS) return null;
  return { total, slices };
}

function priceMeanAt(series: StatRow[] | undefined, start: number, end: number): number | null {
  if (!series || !series.length) return null;
  let lo = 0, hi = series.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, b = series[mid];
    if (b.end <= start) lo = mid + 1;
    else if (b.start >= end) hi = mid - 1;
    else return b.mean;
  }
  return null;
}

function flowCost(flow: EnergyFlow, used: Integrated, stats: StatsIndex, startMs: number, tMs: number): number | null | "nodata" {
  const { statCost, fixedPrice, priceEntity } = flow.cost;
  if (statCost) {
    const c = integrateChange(stats.get(statCost), startMs, tMs);
    return c ? c.total : "nodata";
  }
  if (fixedPrice !== undefined) return used.total * fixedPrice;
  if (priceEntity) {
    const pSeries = stats.get(priceEntity);
    if (!pSeries) return "nodata";
    let sum = 0;
    for (const s of used.slices) {
      const m = priceMeanAt(pSeries, s.start, s.end);
      if (m === null) return "nodata";
      sum += s.change * s.frac * m;
    }
    return sum;
  }
  return null;
}

function sumFlows(
  flows: readonly EnergyFlow[],
  stats: StatsIndex,
  startMs: number,
  tMs: number,
): { use: number; cost: number | null | "nodata"; slices: { start: number; val: number }[] } | null {
  let use = 0;
  let hasCostRule = false;
  let costGap = false;
  let costSum = 0;
  const byBucket = new Map<number, number>();
  for (const flow of flows) {
    const intg = integrateChange(stats.get(flow.stat), startMs, tMs);
    if (!intg) return null;
    use += intg.total;
    for (const s of intg.slices) byBucket.set(s.start, (byBucket.get(s.start) ?? 0) + s.change);
    const fc = flowCost(flow, intg, stats, startMs, tMs);
    if (fc === "nodata") { hasCostRule = true; costGap = true; }
    else if (fc !== null) { hasCostRule = true; costSum += fc; }
  }
  const slices = [...byBucket.entries()].sort((a, b) => a[0] - b[0]).map(([start, val]) => ({ start, val }));
  return { use, cost: !hasCostRule ? null : costGap ? "nodata" : costSum, slices };
}

function buildSpark(seriesList: { sign: 1 | -1; slices: { start: number; val: number }[] }[], startMs: number, endMs: number): number[] {
  const span = endMs - startMs;
  if (!(span > 0)) return [];
  const bins = new Array<number>(SPARK_BINS).fill(0);
  let maxBin = -1;
  for (const { sign, slices } of seriesList) {
    for (const s of slices) {
      const idx = Math.min(SPARK_BINS - 1, Math.max(0, Math.floor(((s.start - startMs) / span) * SPARK_BINS)));
      bins[idx] += sign * s.val;
      if (idx > maxBin) maxBin = idx;
    }
  }
  return maxBin < 0 ? [] : bins.slice(0, maxBin + 1);
}

/** Integrate 5-minute energy and cost counters at moment `tMs` over `[startMs, endMs]`. */
export function counterAt(
  prefs: EnergyPrefs,
  stats: StatsIndex,
  kind: EnergySourceKind,
  startMs: number,
  tMs: number,
  endMs: number,
): CounterResult {
  if (kind === "electricity") {
    const imp = sumFlows(prefs.gridFrom, stats, startMs, tMs);
    if (!imp) return { status: "nodata" };
    const sol = prefs.solar.length ? sumFlows(prefs.solar, stats, startMs, tMs) : { use: 0, cost: null, slices: [] };
    if (!sol) return { status: "nodata" };
    const exp = prefs.gridTo.length ? sumFlows(prefs.gridTo, stats, startMs, tMs) : { use: 0, cost: null, slices: [] };
    if (!exp) return { status: "nodata" };
    const points = buildSpark(
      [{ sign: 1, slices: imp.slices }, { sign: 1, slices: sol.slices }, { sign: -1, slices: exp.slices }],
      startMs,
      endMs,
    );
    return { status: "ok", use: imp.use + sol.use - exp.use, cost: imp.cost, points };
  }
  if (kind === "solar") {
    const sol = sumFlows(prefs.solar, stats, startMs, tMs);
    if (!sol) return { status: "nodata" };
    // Solar cost line is grid export compensation when export is present, otherwise solar's own cost if set.
    let cost: number | null | "nodata" = sol.cost;
    if (prefs.gridTo.length) {
      const exp = sumFlows(prefs.gridTo, stats, startMs, tMs);
      if (!exp) return { status: "nodata" };
      if (exp.cost !== null) cost = exp.cost;
    }
    return { status: "ok", use: sol.use, cost, points: buildSpark([{ sign: 1, slices: sol.slices }], startMs, endMs) };
  }
  const flows = kind === "gas" ? prefs.gas : prefs.water;
  const res = sumFlows(flows, stats, startMs, tMs);
  if (!res) return { status: "nodata" };
  return { status: "ok", use: res.use, cost: res.cost, points: buildSpark([{ sign: 1, slices: res.slices }], startMs, endMs) };
}

const ICONS: Record<EnergySourceKind, string> = {
  electricity: "M11,21H10L11,14H7.5C6.8,14 6.5,13.4 6.8,12.8L13,3H14L13,10H16.5C17.2,10 17.5,10.6 17.1,11.2L11,21Z",
  solar: "M12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7M12,2L14,5H10L12,2M12,22L10,19H14L12,22M2,12L5,10V14L2,12M22,12L19,14V10L22,12Z",
  gas: "M12,2C12,2 7,8.5 7,13.5A5,5 0 0,0 12,18.5A5,5 0 0,0 17,13.5C17,8.5 12,2 12,2M12,16.5A3,3 0 0,1 9,13.5C9,11.5 10.7,8.7 12,6.7C13.3,8.7 15,11.5 15,13.5A3,3 0 0,1 12,16.5Z",
  water: "M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z",
};

const ALL_KINDS: EnergySourceKind[] = ["electricity", "solar", "gas", "water"];

function presentKinds(prefs: EnergyPrefs, hide?: readonly EnergySourceKind[]): EnergySourceKind[] {
  const hidden = new Set(hide ?? []);
  return ALL_KINDS.filter((k) => {
    if (hidden.has(k)) return false;
    if (k === "electricity") return prefs.gridFrom.length > 0 || prefs.gridTo.length > 0;
    return prefs[k].length > 0;
  });
}

function fmtNum(v: number, lang: string | undefined): string {
  const rounded = Math.abs(v) < 1e-9 ? 0 : v;
  try { return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(rounded); }
  catch { return String(Number(rounded.toFixed(2))); }
}

function fmtMoney(v: number, currency: string | undefined, lang: string | undefined): string {
  const rounded = Math.abs(v) < 1e-9 ? 0 : v;
  if (currency) {
    try { return new Intl.NumberFormat(lang, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(rounded); }
    catch { /* invalid currency code in config */ }
  }
  return currency ? `${rounded.toFixed(2)} ${currency}` : rounded.toFixed(2);
}

function unitFor(kind: EnergySourceKind, prefs: EnergyPrefs, m: EnergyModel): string {
  if (kind === "electricity" || kind === "solar") return "kWh";
  const stat = prefs[kind][0]?.stat;
  const u = stat ? m.hass?.states?.[stat]?.attributes?.unit_of_measurement : undefined;
  return typeof u === "string" && u ? u : kind === "gas" ? "m³" : "L";
}

function sparkSvg(html: typeof Html, points: number[]): unknown {
  const lo = Math.min(0, ...points), hi = Math.max(lo + 1e-9, ...points), span = hi - lo;
  const stepX = 34 / Math.max(1, SPARK_BINS - 1);
  const pts = points.map((v, i) => `${(1 + i * stepX).toFixed(1)},${(13 - ((v - lo) / span) * 11).toFixed(1)}`).join(" ");
  return html`<svg class="fp-en-spark" viewBox="0 0 36 14" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" points=${pts}/></svg>`;
}

/** Collect 5-minute buckets across `[startMs, endMs]` for one energy source kind (B57.1). */
export function bucketsAt(
  prefs: EnergyPrefs,
  stats: StatsIndex,
  kind: EnergySourceKind,
  startMs: number,
  endMs: number,
): EnergyBucket[] {
  const byStart = new Map<number, number>();
  const addFlows = (flows: readonly EnergyFlow[], sign: 1 | -1) => {
    for (const flow of flows) {
      for (const b of stats.get(flow.stat) ?? []) {
        if (b.end <= startMs || b.start >= endMs || b.change === null) continue;
        byStart.set(b.start, (byStart.get(b.start) ?? 0) + sign * b.change);
      }
    }
  };
  if (kind === "electricity") {
    addFlows(prefs.gridFrom, 1);
    addFlows(prefs.solar, 1);
    addFlows(prefs.gridTo, -1);
  } else {
    addFlows(kind === "solar" ? prefs.solar : kind === "gas" ? prefs.gas : prefs.water, 1);
  }
  return [...byStart.entries()].sort((a, b) => a[0] - b[0]).map(([start, value]) => ({ start, end: start + STEP_MS, value }));
}

/** Build the nested `device_consumption` tree and untracked remainder up to `tMs` (B57.2). */
export function deviceTreeAt(
  prefs: EnergyPrefs,
  stats: StatsIndex,
  startMs: number,
  tMs: number,
  hass?: EnergyModel["hass"],
  totalUse?: number | null,
): DeviceTree {
  const byStat = new Map<string, { raw: EnergyDevice; node: DeviceNode }>();
  const order: string[] = [];
  for (const d of prefs.devices) {
    if (byStat.has(d.stat)) continue;
    const attrName = hass?.states?.[d.stat]?.attributes?.friendly_name;
    const name = d.name ?? (typeof attrName === "string" && attrName.trim() ? attrName.trim() : d.stat);
    const intg = integrateChange(stats.get(d.stat), startMs, tMs);
    byStat.set(d.stat, { raw: d, node: { stat: d.stat, name, use: intg ? intg.total : null, children: [] } });
    order.push(d.stat);
  }
  const hasCycle = (stat: string, parent: string): boolean => {
    let cur: string | undefined = parent;
    const seen = new Set<string>([stat]);
    while (cur) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      cur = byStat.get(cur)?.raw.parent;
    }
    return false;
  };
  const roots: DeviceNode[] = [];
  for (const stat of order) {
    const entry = byStat.get(stat)!;
    const parent = entry.raw.parent;
    if (parent && byStat.has(parent) && !hasCycle(stat, parent)) {
      byStat.get(parent)!.node.children.push(entry.node);
    } else {
      roots.push(entry.node);
    }
  }
  let tracked = 0;
  let anyRoot = false;
  for (const r of roots) {
    if (r.use !== null) { tracked += r.use; anyRoot = true; }
  }
  const untracked = totalUse !== null && totalUse !== undefined && roots.length > 0 && anyRoot
    ? Math.max(0, totalUse - tracked)
    : null;
  return { roots, untracked };
}

/** Colours only through `--fp-*`. One row wrapping to two lines on narrow cards. */
export const ENERGY_CSS = `
.fp-en-chips{grid-area:en;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-bottom:4px;min-width:0}
.fp-en-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border:1px solid var(--fp-idle);border-radius:999px;font-size:12px;line-height:1.25;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--fp-ink);background:var(--fp-room);cursor:pointer}
.fp-en-chip[aria-pressed=true]{background:var(--fp-ink);color:var(--fp-room);border-color:var(--fp-ink)}
.fp-en-chip[aria-pressed=true] .fp-en-cost,.fp-en-chip[aria-pressed=true] .fp-en-spark{color:var(--fp-room)}
.fp-en-chip svg{width:14px;height:14px;flex:none;display:block}
.fp-en-chip .fp-en-spark{width:32px;height:12px;color:var(--fp-text)}
.fp-en-cost{color:var(--fp-text)}
.fp-en-overlay{position:absolute;left:12px;top:12px;z-index:4;width:min(340px,calc(100% - 24px));max-height:calc(100% - 80px);display:flex;flex-direction:column;background:color-mix(in srgb,var(--fp-room) 86%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);border:1px solid var(--fp-idle);border-radius:12px;color:var(--fp-ink);font:12px/1.35 var(--fp-font,system-ui,sans-serif);box-shadow:0 6px 20px rgba(0,0,0,.18);overflow:hidden}
.fp-en-oh{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--fp-idle);cursor:grab;user-select:none;touch-action:none}
.fp-en-oh:active{cursor:grabbing}
.fp-en-oh svg{width:16px;height:16px;flex:none;display:block}
.fp-en-otitle{font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fp-en-oval{font-variant-numeric:tabular-nums;color:var(--fp-text);white-space:nowrap}
.fp-en-oclose{appearance:none;background:none;border:0;color:var(--fp-ink);cursor:pointer;padding:2px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center}
.fp-en-oclose svg{width:16px;height:16px}
.fp-en-obody{padding:8px 10px;overflow:auto;display:flex;flex-direction:column;gap:8px}
.fp-en-chart{width:100%;height:92px;display:block;overflow:visible}
.fp-en-bar{fill:var(--fp-ink)}
.fp-en-bar-after{opacity:.25}
.fp-en-tline{fill:var(--fp-dev-light)}
.fp-en-zero{stroke:var(--fp-idle);stroke-width:1}
.fp-en-tree{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.fp-en-tree ul{list-style:none;margin:3px 0 0;padding-left:14px;border-left:1px solid var(--fp-idle);display:flex;flex-direction:column;gap:3px}
.fp-en-row{display:flex;justify-content:space-between;gap:8px;font-variant-numeric:tabular-nums}
.fp-en-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fp-en-untracked{color:var(--fp-text);padding-top:4px;border-top:1px dashed var(--fp-idle)}
`;

/** Draw the compact counter chips for the replay bar's head row. */
export function energyChipsView({ html, nothing, t }: EnergyTools, m: EnergyModel): unknown {
  const kinds = presentKinds(m.prefs, m.settings?.hide);
  if (!kinds.length) return nothing;
  const show = m.settings?.show ?? "both";
  const spark = m.settings?.spark !== false;
  const lang = m.hass?.language ?? m.hass?.locale?.language;
  return html`<style>${ENERGY_CSS}</style><div class="fp-en-chips">${kinds.map((k) => {
    const label = k === "electricity" ? t("Electricity (battery ignored)") : k === "solar" ? t("Solar") : k === "gas" ? t("Gas") : t("Water");
    const c = counterAt(m.prefs, m.stats, k, m.startMs, m.tMs, m.endMs);
    const pressed = m.active === k ? "true" : "false";
    const click = m.onPick ? () => m.onPick!(k) : undefined;
    if (c.status === "nodata") {
      return html`<button type="button" class="fp-en-chip" data-k=${k} title=${label} aria-pressed=${pressed} aria-expanded=${pressed} @click=${click}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[k]} fill="currentColor"/></svg><span>${t("no data")}</span></button>`;
    }
    const unit = unitFor(k, m.prefs, m);
    const num = fmtNum(c.use, lang);
    const useText = unit === "kWh" ? t("{n} kWh", { n: num }) : `${num} ${unit}`;
    const hasCost = c.cost !== null;
    const costText = c.cost === "nodata" ? t("no data") : typeof c.cost === "number" ? fmtMoney(c.cost, m.currency, lang) : "";
    const showUse = show === "use" || show === "both" || (show === "cost" && !hasCost);
    const showCost = hasCost && (show === "cost" || show === "both");
    return html`<button type="button" class="fp-en-chip" data-k=${k} title=${label} aria-pressed=${pressed} aria-expanded=${pressed} @click=${click}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[k]} fill="currentColor"/></svg>
      ${showUse ? html`<span>${useText}</span>` : nothing}
      ${showCost ? html`<span class="fp-en-cost">${costText}</span>` : nothing}
      ${spark && c.points.length ? sparkSvg(html, c.points) : nothing}
    </button>`;
  })}</div>`;
}

function renderNode(tools: EnergyTools, node: DeviceNode, lang: string | undefined): unknown {
  const { html, nothing, t } = tools;
  const val = node.use === null ? t("no data") : t("{n} kWh", { n: fmtNum(node.use, lang) });
  return html`<li>
    <div class="fp-en-row"><span class="fp-en-name" title=${node.name}>${node.name}</span><span>${val}</span></div>
    ${node.children.length ? html`<ul>${node.children.map((ch) => renderNode(tools, ch, lang))}</ul>` : nothing}
  </li>`;
}

/** Drag the energy overlay chart within its host card bounds. */
export function dragEnergyOverlay(hostEl: HTMLElement, ev: PointerEvent, onPos: (p: { x: number; y: number }) => void, onTouch?: () => void): void {
  if (ev.button !== 0) return;
  const header = ev.currentTarget as HTMLElement | null;
  const ov = header?.closest(".fp-en-overlay") as HTMLElement | null;
  if (!header || !ov) return;
  ev.preventDefault();
  onTouch?.();
  const host = hostEl.getBoundingClientRect(), box = ov.getBoundingClientRect();
  const baseX = box.left - host.left, baseY = box.top - host.top, sx = ev.clientX, sy = ev.clientY;
  const maxX = Math.max(8, host.width - box.width - 8), maxY = Math.max(8, host.height - box.height - 8);
  try { header.setPointerCapture(ev.pointerId); } catch { /* synthetic */ }
  const onMove = (m: PointerEvent) => {
    const p = { x: Math.round(Math.max(8, Math.min(maxX, baseX + m.clientX - sx))), y: Math.round(Math.max(8, Math.min(maxY, baseY + m.clientY - sy))) };
    onPos(p);
    ov.style.left = `${p.x}px`;
    ov.style.top = `${p.y}px`;
  };
  const onEnd = () => {
    header.removeEventListener("pointermove", onMove);
    header.removeEventListener("pointerup", onEnd);
    header.removeEventListener("pointercancel", onEnd);
  };
  header.addEventListener("pointermove", onMove);
  header.addEventListener("pointerup", onEnd);
  header.addEventListener("pointercancel", onEnd);
}

/** Draw the see-through draggable 5-minute bar overlay chart and electricity device tree (B57.1, B57.2). */
export function energyOverlayView(tools: EnergyTools, m: EnergyOverlayModel): unknown {
  const { html, nothing, t } = tools;
  const lang = m.hass?.language ?? m.hass?.locale?.language;
  const k = m.kind;
  const title = k === "electricity" ? t("Electricity (battery ignored)") : k === "solar" ? t("Solar") : k === "gas" ? t("Gas") : t("Water");
  const unit = unitFor(k, m.prefs, m);
  const c = counterAt(m.prefs, m.stats, k, m.startMs, m.tMs, m.endMs);
  const totalText = c.status === "nodata" ? t("no data") : unit === "kWh" ? t("{n} kWh", { n: fmtNum(c.use, lang) }) : `${fmtNum(c.use, lang)} ${unit}`;
  const costText = c.status === "ok" && typeof c.cost === "number" ? fmtMoney(c.cost, m.currency, lang) : "";
  const buckets = bucketsAt(m.prefs, m.stats, k, m.startMs, m.endMs);
  const span = Math.max(STEP_MS, m.endMs - m.startMs);
  const W = 300, H = 84;
  const maxPos = Math.max(1e-6, ...buckets.map((b) => b.value));
  const minNeg = Math.min(0, ...buckets.map((b) => b.value));
  const range = Math.max(1e-6, maxPos - minNeg);
  const zeroY = H - ((-minNeg) / range) * (H - 8) - 4;
  const tX = Math.max(0, Math.min(W, ((m.tMs - m.startMs) / span) * W));
  const barW = Math.max(1.5, (STEP_MS / span) * W - 0.6);
  const tree = k === "electricity" && m.prefs.devices.length
    ? deviceTreeAt(m.prefs, m.stats, m.startMs, m.tMs, m.hass, c.status === "ok" ? c.use : null)
    : null;
  const posStyle = m.pos ? `left:${m.pos.x}px;top:${m.pos.y}px` : "";
  return html`<div class="fp-en-overlay" role="dialog" aria-label=${title} data-k=${k} style=${posStyle}>
    <div class="fp-en-oh" @pointerdown=${m.onDragStart}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[k]} fill="currentColor"/></svg>
      <span class="fp-en-otitle">${title}</span>
      <span class="fp-en-oval">${totalText}${costText ? ` · ${costText}` : ""}</span>
      <button type="button" class="fp-en-oclose" aria-label=${t("Close chart")} title=${t("Close chart")} @pointerdown=${(e: Event) => e.stopPropagation()} @click=${m.onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${m.closeIcon} fill="currentColor"/></svg>
      </button>
    </div>
    <div class="fp-en-obody">
      <svg class="fp-en-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label=${title}>
        <line class="fp-en-zero" x1="0" y1=${zeroY.toFixed(1)} x2=${W} y2=${zeroY.toFixed(1)}/>
        ${buckets.map((b) => {
          const x = ((b.start - m.startMs) / span) * W;
          const h = (Math.abs(b.value) / range) * (H - 8);
          const y = b.value >= 0 ? zeroY - h : zeroY;
          const cls = b.start >= m.tMs ? "fp-en-bar fp-en-bar-after" : "fp-en-bar";
          return html`<rect class=${cls} x=${x.toFixed(2)} y=${y.toFixed(2)} width=${barW.toFixed(2)} height=${Math.max(1, h).toFixed(2)} rx="0.5"/>`;
        })}
        <rect class="fp-en-tline" x=${Math.max(0, tX - 0.75).toFixed(2)} y="0" width="1.5" height=${H}/>
      </svg>
      ${tree ? html`<ul class="fp-en-tree">
        ${tree.roots.map((r) => renderNode(tools, r, lang))}
        ${tree.untracked !== null ? html`<li class="fp-en-row fp-en-untracked"><span class="fp-en-name">${t("Untracked")}</span><span>${t("{n} kWh", { n: fmtNum(tree.untracked, lang) })}</span></li>` : nothing}
      </ul>` : nothing}
    </div>
  </div>`;
}

const EXTRA_ICONS: Record<string, string> = {
  activity: "M3,13H5.79L10.1,4.79L11.28,13.75L14.5,9.66L17.83,13H21V15H17L14.67,12.67L9.92,18.73L8.94,11.31L7,15H3V13Z",
  heating: "M12,2C12,2 7,8.5 7,13.5A5,5 0 0,0 12,18.5A5,5 0 0,0 17,13.5C17,8.5 12,2 12,2Z",
  temp: "M15,13V5A3,3 0 0,0 9,5V13A5,5 0 1,0 15,13M12,4A1,1 0 0,1 13,5V8H11V5A1,1 0 0,1 12,4Z",
  co2: "M19.35,10.04C18.67,6.59 15.64,4 12,4C9.11,4 6.6,5.64 5.35,8.04C2.34,8.36 0,10.91 0,14A6,6 0 0,0 6,20H19A5,5 0 0,0 24,15C24,12.36 21.95,10.22 19.35,10.04Z",
  battery: "M16,20H8V6H16M16.67,4H14V2H10V4H7.33A1.33,1.33 0 0,0 6,5.33V20.67C6,21.4 6.6,22 7.33,22H16.67A1.33,1.33 0 0,0 18,20.67V5.33C18,4.6 17.4,4 16.67,4Z",
};
const DRAWER_CSS = `
.fp-rp-drawer{border-top:1px solid var(--fp-idle);padding:4px 10px 6px;display:flex;flex-direction:column;gap:3px;background:color-mix(in srgb,var(--fp-bg) 55%,var(--fp-room))}
.fp-rpd-picks{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding-bottom:2px;font:600 10px/1.2 var(--fp-font,system-ui,sans-serif);color:var(--fp-text)}
.fp-rpd-chk{display:inline-flex;align-items:center;gap:3px;cursor:pointer;user-select:none}
.fp-rpd-chk input{margin:0;width:12px;height:12px;accent-color:var(--rpd-c);cursor:pointer}
.fp-rpd-dot{width:6px;height:6px;border-radius:50%;background:var(--rpd-c);flex:none}
.fp-rpd-row{display:grid;grid-template-columns:112px minmax(0,1fr);align-items:center;gap:8px;height:22px}
.fp-rpd-meta{display:flex;align-items:center;gap:4px;min-width:0;font:600 10px/1 var(--fp-font,system-ui,sans-serif);color:var(--fp-ink)}
.fp-rpd-meta svg{width:12px;height:12px;flex:0 0 12px;color:var(--rpd-c)}
.fp-rpd-lbl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fp-text);text-transform:uppercase;letter-spacing:.02em}
.fp-rpd-val{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--fp-ink)}
.fp-rpd-track{position:relative;height:20px;cursor:ew-resize;touch-action:none;border-radius:3px;background:color-mix(in srgb,var(--fp-idle) 16%,transparent);overflow:hidden}
.fp-rpd-svg{display:block;width:100%;height:100%}
.fp-rpd-bar{fill:var(--rpd-c);opacity:.9}.fp-rpd-bar-after{opacity:.35}
.fp-rpd-line{fill:none;stroke:var(--rpd-c);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.fp-rpd-area{fill:var(--rpd-c);opacity:.22}
.fp-rpd-tline{fill:var(--fp-ink)}
.fp-rpd-empty{font:11px/1.3 var(--fp-font,system-ui,sans-serif);color:var(--fp-text);text-align:center;padding:4px 0}
`;

/** S112 / S113: ultra-slim vertically compressed timeline lanes with per-signal checkboxes synced 1:1 with the replay playhead. */
export function energyDrawerView({ html, nothing, t }: EnergyTools, m: EnergyDrawerModel) {
  const span = Math.max(STEP_MS, m.endMs - m.startMs);
  const W = 300, H = 20;
  const tX = Math.max(0, Math.min(W, ((m.tMs - m.startMs) / span) * W));
  const lang = m.hass?.locale?.language ?? m.hass?.language;
  const hidden = m.hidden ?? new Set<string>();
  const scrub = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    const seekEv = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0)) return;
      const frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      m.onSeek(m.startMs + frac * span);
    };
    seekEv(e);
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const onMove = (ev: PointerEvent) => { if (ev.buttons & 1) seekEv(ev); };
    const onUp = () => { el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", onUp); el.removeEventListener("pointercancel", onUp); };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  };
  interface LaneSpec { key: string; icon: string; label: string; colorVar: string; valText: string; buckets: readonly EnergyBucket[]; stepMs: number; mode: "bar" | "line" }
  const lanes: LaneSpec[] = [];
  const colors: Record<EnergySourceKind, string> = { electricity: "--fp-on", solar: "--fp-dev-light", gas: "--fp-dev-heater", water: "--fp-plant-thirsty" };
  const labels: Record<EnergySourceKind, string> = { electricity: t("Energy"), solar: t("Solar"), gas: t("Gas"), water: t("Water") };
  if (m.prefs && m.stats) {
    for (const k of presentKinds(m.prefs, m.settings?.hide)) {
      const buckets = bucketsAt(m.prefs, m.stats, k, m.startMs, m.endMs);
      if (!buckets.length) continue;
      const cur = buckets.find((b) => m.tMs >= b.start && m.tMs < b.end);
      const u = unitFor(k, m.prefs, { prefs: m.prefs, stats: m.stats, startMs: m.startMs, tMs: m.tMs, endMs: m.endMs, hass: m.hass });
      lanes.push({ key: k, icon: ICONS[k], label: labels[k], colorVar: colors[k], valText: cur ? `${fmtNum(cur.value, lang)} ${u}` : "—", buckets, stepMs: STEP_MS, mode: "bar" });
    }
  }
  for (const s of m.extraSignals ?? []) {
    if (!s.buckets.length) continue;
    const stepMs = Math.max(60_000, s.buckets[0].end - s.buckets[0].start);
    const cur = s.buckets.find((b) => m.tMs >= b.start && m.tMs < b.end) ?? s.buckets[s.buckets.length - 1];
    const valText = cur && Number.isFinite(cur.value) ? `${fmtNum(cur.value, lang)}${s.unit ? ` ${s.unit}` : ""}` : "—";
    lanes.push({ key: s.key, icon: EXTRA_ICONS[s.key] ?? EXTRA_ICONS.activity, label: s.label, colorVar: s.colorVar, valText, buckets: s.buckets, stepMs, mode: s.mode ?? "bar" });
  }
  if (m.onsets?.length) {
    const bins = 48, binMs = span / bins;
    const counts = new Array<number>(bins).fill(0);
    for (const o of m.onsets) {
      const idx = Math.floor((o.t - m.startMs) / binMs);
      if (idx >= 0 && idx < bins) counts[idx]++;
    }
    const buckets: EnergyBucket[] = counts.map((v, i) => ({ start: m.startMs + i * binMs, end: m.startMs + (i + 1) * binMs, value: v }));
    const curIdx = Math.max(0, Math.min(bins - 1, Math.floor((m.tMs - m.startMs) / binMs)));
    lanes.push({ key: "activity", icon: EXTRA_ICONS.activity, label: t("Events"), colorVar: "--fp-primary", valText: `${counts[curIdx]}`, buckets, stepMs: binMs, mode: "bar" });
  }
  const renderLane = (l: LaneSpec) => {
    let areaPts = "", linePts = "", pastD = "", afterD = "";
    if (l.mode === "line") {
      const vals = l.buckets.map((b) => b.value).filter(Number.isFinite);
      if (vals.length) {
        const lo = Math.min(...vals), hi = Math.max(lo + 1e-6, ...vals), rng = hi - lo;
        const pts = l.buckets.filter((b) => Number.isFinite(b.value)).map((b) => {
          const x = (((b.start + b.end) / 2 - m.startMs) / span) * W;
          const y = H - 2 - ((b.value - lo) / rng) * (H - 4);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        if (pts.length) {
          const firstX = pts[0].split(",")[0], lastX = pts[pts.length - 1].split(",")[0];
          linePts = pts.join(" ");
          areaPts = `${firstX},${H} ${linePts} ${lastX},${H}`;
        }
      }
    } else {
      const maxV = Math.max(1e-6, ...l.buckets.map((b) => Math.abs(b.value)));
      const barW = Math.max(1.5, (l.stepMs / span) * W - 0.5);
      const past: string[] = [], after: string[] = [];
      for (const b of l.buckets) {
        if (!Number.isFinite(b.value) || b.value === 0) continue;
        const x = ((b.start - m.startMs) / span) * W;
        const h = Math.max(1.5, (Math.abs(b.value) / maxV) * (H - 2));
        const y = H - h;
        const seg = `M${x.toFixed(1)},${y.toFixed(1)}h${barW.toFixed(1)}v${h.toFixed(1)}h-${barW.toFixed(1)}Z`;
        (b.start > m.tMs ? after : past).push(seg);
      }
      pastD = past.join("");
      afterD = after.join("");
    }
    const tx = Math.max(0, tX - 0.75).toFixed(2);
    return html`<div class="fp-rpd-row" data-lane=${l.key} style="--rpd-c:var(${l.colorVar})">
      <div class="fp-rpd-meta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${l.icon} fill="currentColor"/></svg><span class="fp-rpd-lbl">${l.label}</span><span class="fp-rpd-val">${l.valText}</span></div>
      <div class="fp-rpd-track" role="slider" aria-label=${l.label} @pointerdown=${scrub}>
        <svg class="fp-rpd-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <polygon class="fp-rpd-area" points=${areaPts}/>
          <polyline class="fp-rpd-line" points=${linePts}/>
          <path class="fp-rpd-bar" d=${pastD}/>
          <path class="fp-rpd-bar fp-rpd-bar-after" d=${afterD}/>
          <rect class="fp-rpd-tline" x=${tx} y="0" width="1.5" height=${H}/>
        </svg>
      </div>
    </div>`;
  };
  const visible = lanes.filter((l) => !hidden.has(l.key));
  return html`<style>${DRAWER_CSS}</style><div class="fp-rp-drawer" role="region" aria-label=${t("Timeline graphs")}>
    ${lanes.length && m.onToggleSignal ? html`<div class="fp-rpd-picks" role="group" aria-label=${t("Signals")}>${lanes.map((l) => html`<label class="fp-rpd-chk" style="--rpd-c:var(${l.colorVar})"><input type="checkbox" .checked=${!hidden.has(l.key)} @change=${() => m.onToggleSignal!(l.key)}><span class="fp-rpd-dot" aria-hidden="true"></span><span>${l.label}</span></label>`)}</div>` : nothing}
    ${visible.length ? visible.map(renderLane) : html`<div class="fp-rpd-empty">${lanes.length ? t("Select a signal above") : t("No timeline data yet")}</div>`}
  </div>`;
}

/** Fetch HA Energy preferences (`energy/get_prefs`). */
export async function fetchEnergyPrefs(ask: EnergyAsk): Promise<EnergyPrefs | null> {
  return parseEnergyPrefs(await ask({ type: "energy/get_prefs" }));
}

/** Fetch 5-minute recorder statistics covering `[startMs, endMs]` for all active energy sources and price entities. */
export async function fetchEnergyStats(ask: EnergyAsk, prefs: EnergyPrefs, startMs: number, endMs: number): Promise<StatsIndex> {
  const { ids, needMean } = statIdsFor(prefs);
  if (!ids.length) return new Map();
  const raw = await ask({
    type: "recorder/statistics_during_period",
    start_time: new Date(startMs).toISOString(),
    end_time: new Date(endMs).toISOString(),
    statistic_ids: ids,
    period: "5minute",
    types: needMean ? ["change", "mean"] : ["change"],
    units: { energy: "kWh" },
  });
  return parseStats(raw, ids);
}

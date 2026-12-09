// S103 + S142: Dreame / Xiaomi vacuum live position, heading, and cleaning trail via 2-point similarity calibration.
import type { StateOverlay } from "./render";
import type { Device, Pt, VacuumMapCal } from "./schema";

export const MAX_VACUUM_TRAIL_PTS = 200;
const MIN_TRAIL_STEP_CM = 15;

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const numOf = (v: unknown): number | null => {
  if (fin(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
};

/** Parses a map coordinate in either `{ x, y }` or `[x, y]` shape. */
export function parseMapPt(v: unknown): Pt | null {
  if (Array.isArray(v) && v.length >= 2) {
    const x = numOf(v[0]), y = numOf(v[1]);
    if (x !== null && y !== null) return [x, y];
  }
  if (typeof v === "object" && v !== null) {
    const o = v as { x?: unknown; y?: unknown };
    const x = numOf(o.x), y = numOf(o.y);
    if (x !== null && y !== null) return [x, y];
  }
  return null;
}

/** Parses a robot heading angle (degrees) from `{ a }`, `{ angle }`, or `{ phi }` (e.g. Dreame `vacuum_position`). */
export function parseMapAngle(v: unknown): number | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as { a?: unknown; angle?: unknown; phi?: unknown };
  const a = numOf(o.a) ?? numOf(o.angle) ?? numOf(o.phi);
  return a !== null ? ((a % 360) + 360) % 360 : null;
}

/** Extracts raw map path points from Dreame / Xiaomi / Valetudo camera attributes (flat, nested object, or multi-segment). */
export function extractPathPoints(attrs: Record<string, unknown>): Pt[] {
  let raw: unknown = attrs.path ?? attrs.path_points;
  if (raw && !Array.isArray(raw) && typeof raw === "object") {
    const o = raw as { path?: unknown; points?: unknown };
    raw = o.path ?? o.points;
  }
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: Pt[] = [];
  const push = (item: unknown) => {
    const pt = parseMapPt(item);
    if (pt) { out.push(pt); return; }
    if (Array.isArray(item)) {
      for (const sub of item) {
        const sp = parseMapPt(sub);
        if (sp) out.push(sp);
      }
    }
  };
  for (const item of raw) push(item);
  return out;
}

/** Projects a vacuum map coordinate `m` into floorplan cm space via 2-point similarity calibration (scale + rotation + translation). */
export function projectVacuumPt(m: Pt, dockPlan: Pt, cal?: VacuumMapCal["cal"], chargerMap?: Pt | null): Pt | null {
  if (cal) {
    const { m1, p1, m2, p2 } = cal;
    const dmx = m2[0] - m1[0], dmy = m2[1] - m1[1], d2 = dmx * dmx + dmy * dmy;
    if (d2 > 1e-6) {
      const dpx = p2[0] - p1[0], dpy = p2[1] - p1[1];
      const a = (dmx * dpx + dmy * dpy) / d2;
      const b = (dmx * dpy - dmy * dpx) / d2;
      const dx = m[0] - m1[0], dy = m[1] - m1[1];
      const x = p1[0] + a * dx - b * dy, y = p1[1] + b * dx + a * dy;
      return fin(x) && fin(y) ? [Math.round(x * 10) / 10, Math.round(y * 10) / 10] : null;
    }
  }
  if (chargerMap) {
    const x = dockPlan[0] + (m[0] - chargerMap[0]) * 0.1;
    const y = dockPlan[1] - (m[1] - chargerMap[1]) * 0.1;
    return fin(x) && fin(y) ? [Math.round(x * 10) / 10, Math.round(y * 10) / 10] : null;
  }
  return null;
}

/** Projects a map heading angle (degrees, CCW from +X in vacuum map space) into floorplan SVG degrees (CW from +X). */
export function projectVacuumAngle(mapDeg: number, cal?: VacuumMapCal["cal"]): number {
  let rotDeg = 0;
  if (cal) {
    const { m1, p1, m2, p2 } = cal;
    const dmx = m2[0] - m1[0], dmy = m2[1] - m1[1], d2 = dmx * dmx + dmy * dmy;
    if (d2 > 1e-6) {
      const dpx = p2[0] - p1[0], dpy = p2[1] - p1[1];
      const a = (dmx * dpx + dmy * dpy) / d2;
      const b = (dmx * dpy - dmy * dpx) / d2;
      rotDeg = (Math.atan2(b, a) * 180) / Math.PI;
    }
  } else {
    // Default charger fallback flips Y, so map +angle (CCW) maps to -angle in SVG CW space.
    return (((-mapDeg) % 360) + 360) % 360;
  }
  return (((mapDeg + rotDeg) % 360) + 360) % 360;
}

/** Records a live vacuum position into an in-memory trail cache when the camera entity exposes no `path` array. */
export function recordVacuumTrail(cache: Map<string, Pt[]>, key: string, pos: Pt | null, vacState: string | undefined): Pt[] {
  if (vacState === "docked") {
    cache.delete(key);
    return [];
  }
  const cur = cache.get(key) ?? [];
  if (pos) {
    const last = cur[cur.length - 1];
    if (!last || Math.hypot(pos[0] - last[0], pos[1] - last[1]) >= MIN_TRAIL_STEP_CM) {
      cur.push(pos);
      if (cur.length > MAX_VACUUM_TRAIL_PTS) cur.splice(0, cur.length - MAX_VACUUM_TRAIL_PTS);
      cache.set(key, cur);
    }
  }
  return cur;
}

function mapMatches(want: string | undefined, attrs: Record<string, unknown>): boolean {
  if (!want) return true;
  const w = want.trim().toLowerCase();
  if (!w) return true;
  for (const key of ["map_id", "map_name", "selected_map"]) {
    const v = attrs[key];
    if (v !== undefined && v !== null && String(v).trim().toLowerCase() === w) return true;
  }
  // Only reject when at least one map identifier is reported and none matches
  return !("map_id" in attrs || "map_name" in attrs || "selected_map" in attrs);
}

/** Reads the active map name or id reported by a Dreame / Xiaomi camera entity. */
export function vacuumMapName(attrs: Record<string, unknown> | null): string | null {
  if (!attrs) return null;
  for (const key of ["map_name", "selected_map", "map_id"]) {
    const v = attrs[key];
    if (v !== undefined && v !== null && String(v).trim()) return String(v).trim();
  }
  return null;
}

export interface VacuumLiveInfo {
  pos: Pt | null;
  angle: number | null;
  trail: Pt[];
  rawPos: Pt | null;
  rawCharger: Pt | null;
  mapName: string | null;
}

/** Computes live vacuum position, heading, and cleaning trail in floorplan cm for a vacuum device with `vacuumMap`. */
export function vacuumLiveAt(d: Device, state: StateOverlay | undefined, trailCache?: Map<string, Pt[]>): VacuumLiveInfo {
  const empty: VacuumLiveInfo = { pos: null, angle: null, trail: [], rawPos: null, rawCharger: null, mapName: null };
  if (d.type !== "vacuum" || !("x" in d) || !d.vacuumMap?.camera || !state) return empty;
  const cam = state[d.vacuumMap.camera];
  const attrs = (cam && typeof cam.attributes === "object" && cam.attributes ? cam.attributes : null) as Record<string, unknown> | null;
  if (!attrs || !mapMatches(d.vacuumMap.mapId, attrs)) return empty;
  const dockPlan: Pt = [d.x, d.y];
  const chargerMap = parseMapPt(attrs.charger_position);
  const rawVacObj = attrs.vacuum_position ?? attrs.robot_position;
  const vacMap = parseMapPt(rawVacObj);
  const rawAngle = parseMapAngle(rawVacObj);
  const vacState = state[d.entity]?.state;
  const pos = vacMap && vacState !== "docked" ? projectVacuumPt(vacMap, dockPlan, d.vacuumMap.cal, chargerMap) : null;
  const angle = pos && rawAngle !== null ? projectVacuumAngle(rawAngle, d.vacuumMap.cal) : null;
  const trail: Pt[] = [];
  if (d.vacuumMap.showTrail !== false) {
    const raw = extractPathPoints(attrs);
    if (raw.length >= 2) {
      const step = raw.length > MAX_VACUUM_TRAIL_PTS ? raw.length / MAX_VACUUM_TRAIL_PTS : 1;
      for (let i = 0; i < raw.length && trail.length < MAX_VACUUM_TRAIL_PTS; i += step) {
        const pp = projectVacuumPt(raw[Math.floor(i)], dockPlan, d.vacuumMap.cal, chargerMap);
        if (pp) trail.push(pp);
      }
      const lastPp = projectVacuumPt(raw[raw.length - 1], dockPlan, d.vacuumMap.cal, chargerMap);
      if (lastPp && (!trail.length || trail[trail.length - 1][0] !== lastPp[0] || trail[trail.length - 1][1] !== lastPp[1])) {
        if (trail.length >= MAX_VACUUM_TRAIL_PTS) trail[trail.length - 1] = lastPp;
        else trail.push(lastPp);
      }
    } else if (trailCache) {
      const cached = recordVacuumTrail(trailCache, d.id || d.entity, pos, vacState);
      if (cached.length >= 2) trail.push(...cached);
    }
  }
  return { pos, angle, trail, rawPos: vacMap, rawCharger: chargerMap, mapName: vacuumMapName(attrs) };
}

// S103: Dreame / Xiaomi vacuum live position and cleaning trail via 2-point similarity calibration.
import type { StateOverlay } from "./render";
import type { Device, Pt, VacuumMapCal } from "./schema";

export const MAX_VACUUM_TRAIL_PTS = 200;

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Parses a map coordinate in either `{ x, y }` or `[x, y]` shape. */
export function parseMapPt(v: unknown): Pt | null {
  if (Array.isArray(v) && v.length >= 2 && fin(v[0]) && fin(v[1])) return [v[0], v[1]];
  if (typeof v === "object" && v !== null) {
    const o = v as { x?: unknown; y?: unknown };
    if (fin(o.x) && fin(o.y)) return [o.x, o.y];
  }
  return null;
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

/** Computes live vacuum position and cleaning trail in floorplan cm for a vacuum device with `vacuumMap`. */
export function vacuumLiveAt(d: Device, state: StateOverlay | undefined): { pos: Pt | null; trail: Pt[] } {
  if (d.type !== "vacuum" || !("x" in d) || !d.vacuumMap?.camera || !state) return { pos: null, trail: [] };
  const cam = state[d.vacuumMap.camera];
  const attrs = (cam && typeof cam.attributes === "object" && cam.attributes ? cam.attributes : null) as Record<string, unknown> | null;
  if (!attrs || !mapMatches(d.vacuumMap.mapId, attrs)) return { pos: null, trail: [] };
  const dockPlan: Pt = [d.x, d.y];
  const chargerMap = parseMapPt(attrs.charger_position);
  const vacMap = parseMapPt(attrs.vacuum_position) ?? parseMapPt(attrs.robot_position);
  const vacState = state[d.entity]?.state;
  const pos = vacMap && vacState !== "docked" ? projectVacuumPt(vacMap, dockPlan, d.vacuumMap.cal, chargerMap) : null;
  const trail: Pt[] = [];
  if (d.vacuumMap.showTrail !== false) {
    const raw = Array.isArray(attrs.path) ? attrs.path : Array.isArray(attrs.path_points) ? attrs.path_points : null;
    if (raw && raw.length >= 2) {
      const step = raw.length > MAX_VACUUM_TRAIL_PTS ? raw.length / MAX_VACUUM_TRAIL_PTS : 1;
      for (let i = 0; i < raw.length && trail.length < MAX_VACUUM_TRAIL_PTS; i += step) {
        const mp = parseMapPt(raw[Math.floor(i)]);
        if (!mp) continue;
        const pp = projectVacuumPt(mp, dockPlan, d.vacuumMap.cal, chargerMap);
        if (pp) trail.push(pp);
      }
      const lastMp = parseMapPt(raw[raw.length - 1]);
      if (lastMp) {
        const lastPp = projectVacuumPt(lastMp, dockPlan, d.vacuumMap.cal, chargerMap);
        if (lastPp && (!trail.length || trail[trail.length - 1][0] !== lastPp[0] || trail[trail.length - 1][1] !== lastPp[1])) {
          if (trail.length >= MAX_VACUUM_TRAIL_PTS) trail[trail.length - 1] = lastPp;
          else trail.push(lastPp);
        }
      }
    }
  }
  return { pos, trail };
}

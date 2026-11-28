// S101: Per-wing editable roof geometry — default ridge generation, coincident handle grouping,
// 2D/3D ridge & hip segments, and roof surface elevation interpolation for seating roof fixtures.
import type { Floor, Pt, RoofShape, RoofSpec, RoomRoof } from "./schema";

export interface RidgeHandle { at: Pt; indices: number[] }
export interface WingRoofGeom {
  shape: RoofShape;
  wallH: number;
  peak: number;
  topPts: Pt[];
  handles: RidgeHandle[];
  ridges: [Pt, Pt][];
  hips: [Pt, Pt][];
}

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const isPt = (p: unknown): p is Pt => Array.isArray(p) && p.length >= 2 && fin(p[0]) && fin(p[1]);

/** Unit direction of the longest edge of `poly` (fallback `[1, 0]`). */
export function longestEdgeAxis(poly: Pt[]): [number, number] {
  let bestL = 0, ax: [number, number] = [1, 0];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l > bestL) { bestL = l; ax = [dx / l, dy / l]; }
  }
  return ax;
}

/** Auto-generates default `topPts` (1:1 parallel to `poly`) for a pitched wing. */
export function defaultRoofTop(poly: Pt[], shape: RoofShape, ridge?: 0 | 90): Pt[] {
  if (poly.length < 3 || shape === "flat") return poly.map((p) => [p[0], p[1]]);
  let [ux, uy] = longestEdgeAxis(poly);
  if (ridge === 90) [ux, uy] = [-uy, ux];
  const nx = -uy, ny = ux;
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  const us = poly.map((p) => (p[0] - cx) * ux + (p[1] - cy) * uy);
  const ts = poly.map((p) => (p[0] - cx) * nx + (p[1] - cy) * ny);
  const uMin = Math.min(...us), uMax = Math.max(...us), tMin = Math.min(...ts), tMax = Math.max(...ts);
  const span = Math.max(40, tMax - tMin), len = Math.max(40, uMax - uMin);
  const tMid = (tMin + tMax) / 2, uMid = (uMin + uMax) / 2;
  const hipInset = Math.min(span * 0.45, len * 0.32);
  const r = (v: number) => Math.round(v * 10) / 10;
  return poly.map((_, k) => {
    let u = us[k], t = ts[k];
    if (shape === "gable") {
      t = tMid;
    } else if (shape === "hip") {
      t = tMid;
      const du = u - uMid;
      const shrink = Math.max(0, Math.abs(du) - hipInset);
      u = uMid + Math.sign(du) * shrink;
    } else {
      // shed: high edge at tMax
      t = tMax;
    }
    return [r(cx + u * ux + t * nx), r(cy + u * uy + t * ny)];
  });
}

/** Groups coincident `topPts` (within 2 cm) into single draggable ridge handles. */
export function ridgeHandlesOf(topPts: Pt[]): RidgeHandle[] {
  const groups: RidgeHandle[] = [];
  topPts.forEach((p, idx) => {
    const g = groups.find((h) => Math.hypot(h.at[0] - p[0], h.at[1] - p[1]) <= 2);
    if (g) g.indices.push(idx);
    else groups.push({ at: [p[0], p[1]], indices: [idx] });
  });
  return groups;
}

/** Computes effective wing roof geometry (wall height, peak height, topPts, handles, ridge & hip segments). */
export function wingRoofGeometry(poly: Pt[], wing?: RoomRoof, floorRoof?: RoofSpec): WingRoofGeom {
  const shape: RoofShape = wing?.shape ?? floorRoof?.shape ?? "hip";
  const wallRaw = wing?.wallHeight ?? floorRoof?.wallHeight;
  const wallH = fin(wallRaw) ? Math.max(0, Math.min(250, wallRaw)) : 0;
  const ridgeDir = wing?.ridge ?? floorRoof?.ridge;
  const pitchRaw = wing?.pitch ?? floorRoof?.pitch;
  const pitch = fin(pitchRaw) ? Math.max(0, Math.min(60, pitchRaw)) : shape === "flat" ? 0 : shape === "shed" ? 18 : 32;

  let peak = 14;
  if (shape !== "flat") {
    if (fin(wing?.height) && wing.height >= 10) {
      peak = Math.min(400, wing.height);
    } else {
      let [ux, uy] = longestEdgeAxis(poly);
      if (ridgeDir === 90) [ux, uy] = [-uy, ux];
      const nx = -uy, ny = ux;
      const ts = poly.map((p) => p[0] * nx + p[1] * ny);
      const span = Math.max(40, Math.max(...ts) - Math.min(...ts));
      peak = Math.min(400, Math.max(30, Math.round((span / (shape === "shed" ? 1 : 2)) * Math.tan((pitch * Math.PI) / 180))));
    }
  }

  const hasCustom = Array.isArray(wing?.topPts) && wing.topPts.length === poly.length && wing.topPts.every(isPt);
  const topPts: Pt[] = shape === "flat"
    ? poly.map((p) => [p[0], p[1]])
    : hasCustom
      ? (wing!.topPts as Pt[]).map((p) => [p[0], p[1]])
      : defaultRoofTop(poly, shape, ridgeDir);

  const handles = shape === "flat" ? [] : ridgeHandlesOf(topPts);
  const ridges: [Pt, Pt][] = [];
  const hips: [Pt, Pt][] = [];
  if (shape !== "flat") {
    const seen = new Set<string>();
    const key = (a: Pt, b: Pt) => {
      const sa = `${Math.round(a[0])},${Math.round(a[1])}`, sb = `${Math.round(b[0])},${Math.round(b[1])}`;
      return sa < sb ? `${sa}|${sb}` : `${sb}|${sa}`;
    };
    for (let i = 0; i < topPts.length; i++) {
      const a = topPts[i], b = topPts[(i + 1) % topPts.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 2) {
        const k = key(a, b);
        if (!seen.has(k)) { seen.add(k); ridges.push([a, b]); }
      }
      const base = poly[i];
      if (Math.hypot(base[0] - a[0], base[1] - a[1]) > 2) hips.push([base, a]);
    }
  }
  return { shape, wallH, peak, topPts, handles, ridges, hips };
}

/** Point-in-polygon test (even-odd). */
function inPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}

/** Interpolates the roof surface elevation `z` (cm) at point `p` on a roof floor, or null if outside. */
export function roofElevationAt(f: Floor, p: Pt): number | null {
  if (!f.roof) return null;
  const rooms = Array.isArray(f.rooms) ? f.rooms : [];
  for (const r of rooms) {
    if (!r || !Array.isArray(r.pts) || r.pts.length < 3 || !inPoly(p, r.pts)) continue;
    if (r.kind === "terrace" && !r.roof) return 2;
    const g = wingRoofGeometry(r.pts, r.roof, f.roof);
    if (g.shape === "flat") return g.wallH + g.peak;
    const dBase = Math.min(...r.pts.map((a, i) => segDist(p, a, r.pts[(i + 1) % r.pts.length])));
    const dTop = g.ridges.length
      ? Math.min(...g.ridges.map(([a, b]) => segDist(p, a, b)))
      : g.handles.length
        ? Math.min(...g.handles.map((h) => Math.hypot(p[0] - h.at[0], p[1] - h.at[1])))
        : 0;
    const frac = dBase + dTop > 1e-3 ? dBase / (dBase + dTop) : 0;
    return Math.round(g.wallH + g.peak * Math.max(0, Math.min(1, frac)));
  }
  if (Array.isArray(f.outline) && f.outline.length >= 3 && inPoly(p, f.outline)) {
    const g = wingRoofGeometry(f.outline, undefined, f.roof);
    if (g.shape === "flat") return g.wallH + g.peak;
    const dBase = Math.min(...f.outline.map((a, i) => segDist(p, a, f.outline[(i + 1) % f.outline.length])));
    const dTop = g.ridges.length ? Math.min(...g.ridges.map(([a, b]) => segDist(p, a, b))) : 0;
    const frac = dBase + dTop > 1e-3 ? dBase / (dBase + dTop) : 0;
    return Math.round(g.wallH + g.peak * Math.max(0, Math.min(1, frac)));
  }
  return null;
}

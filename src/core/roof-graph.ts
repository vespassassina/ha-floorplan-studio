// S104: Planar roof graph face extractor — turns an arbitrary roof perimeter + drawn ridge (spine) lines +
// hip/corner lines into exact 3D sloped polygon faces, excluding flat roof sections.
import type { Pt, RoofRidge, RoofSpec } from "./schema";

export type Pt3 = [number, number, number];
export interface RoofFace3D { pts: Pt3[] }

const SNAP_CM = 12;
const MAX_VERTS = 400;
const MAX_FACES = 256;

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function inPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointOnSeg(p: Pt, a: Pt, b: Pt, tol: number): number | null {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  if (l2 < 1) return null;
  const u = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  if (u <= 0.02 || u >= 0.98) return null;
  const d = Math.hypot(p[0] - (a[0] + u * dx), p[1] - (a[1] + u * dy));
  return d <= tol ? u : null;
}

/**
 * Builds exact 3D sloped roof faces from a perimeter polygon, spine/ridge segments (with heights),
 * and hip/corner segments connecting the spine to perimeter corners.
 */
export function buildRoofFaces(
  outline: Pt[],
  ridges: RoofRidge[],
  hips: { a: Pt; b: Pt }[],
  wallH: number,
  defaultRidgeH: number,
  flatPolys: Pt[][] = [],
  extraRidgePts: Pt[] = [],
): RoofFace3D[] {
  if (outline.length < 3 || (!ridges.length && !hips.length)) return [];
  const verts: { x: number; y: number; z: number; ridge: boolean }[] = [];

  const addVert = (p: Pt, z: number, ridge: boolean): number => {
    for (let i = 0; i < verts.length; i++) {
      if (Math.hypot(verts[i].x - p[0], verts[i].y - p[1]) <= SNAP_CM) {
        if (ridge) {
          verts[i].z = verts[i].ridge ? Math.max(verts[i].z, z) : z;
          verts[i].ridge = true;
        }
        return i;
      }
    }
    if (verts.length >= MAX_VERTS) return -1;
    verts.push({ x: p[0], y: p[1], z, ridge });
    return verts.length - 1;
  };

  const rawEdges: [number, number][] = [];
  const addEdge = (u: number, v: number) => {
    if (u < 0 || v < 0 || u === v) return;
    rawEdges.push([u, v]);
  };

  // 1. Perimeter vertices at eave height wallH
  const outIdx = outline.map((p) => addVert(p, wallH, false));
  for (let i = 0; i < outIdx.length; i++) addEdge(outIdx[i], outIdx[(i + 1) % outIdx.length]);

  // 2. Ridge (spine) vertices at wallH + (r.h ?? defaultRidgeH)
  for (const rp of extraRidgePts) addVert(rp, wallH + defaultRidgeH, true);
  for (const r of ridges) {
    const rh = fin(r.h) ? Math.max(20, Math.min(500, r.h)) : defaultRidgeH;
    const u = addVert(r.a, wallH + rh, true);
    const v = addVert(r.b, wallH + rh, true);
    addEdge(u, v);
  }

  // 3. Hip / valley / corner lines (snap to existing outline/ridge vertices)
  for (const h of hips) {
    const u = addVert(h.a, wallH, false);
    const v = addVert(h.b, wallH, false);
    addEdge(u, v);
  }

  // 4. Split any edge that passes through another vertex (T-junctions)
  const edgeSet = new Set<string>();
  const edges: [number, number][] = [];
  const pushUnique = (u: number, v: number) => {
    if (u === v) return;
    const k = u < v ? `${u}:${v}` : `${v}:${u}`;
    if (!edgeSet.has(k)) { edgeSet.add(k); edges.push([u, v]); }
  };

  for (const [u, v] of rawEdges) {
    const a: Pt = [verts[u].x, verts[u].y], b: Pt = [verts[v].x, verts[v].y];
    const splits: { idx: number; u: number }[] = [];
    for (let i = 0; i < verts.length; i++) {
      if (i === u || i === v) continue;
      const t = pointOnSeg([verts[i].x, verts[i].y], a, b, SNAP_CM * 0.8);
      if (t !== null) splits.push({ idx: i, u: t });
    }
    if (!splits.length) {
      pushUnique(u, v);
    } else {
      splits.sort((p, q) => p.u - q.u);
      let prev = u;
      for (const s of splits) { pushUnique(prev, s.idx); prev = s.idx; }
      pushUnique(prev, v);
    }
  }

  // 5. Build adjacency sorted by outgoing angle
  const adj: number[][] = Array.from({ length: verts.length }, () => []);
  for (const [u, v] of edges) { adj[u].push(v); adj[v].push(u); }
  adj.forEach((nbrs, v) => {
    nbrs.sort((a, b) => Math.atan2(verts[a].y - verts[v].y, verts[a].x - verts[v].x) - Math.atan2(verts[b].y - verts[v].y, verts[b].x - verts[v].x));
  });

  // 6. Half-edge face walking
  const used = new Set<string>();
  const rawFaces: { ids: number[]; area: number }[] = [];

  for (let u0 = 0; u0 < verts.length; u0++) {
    for (const v0 of adj[u0]) {
      const startKey = `${u0}->${v0}`;
      if (used.has(startKey)) continue;
      const cycle: number[] = [u0];
      let prev = u0, cur = v0, guard = 0;
      let closed = false;
      while (guard++ < 64) {
        const hk = `${prev}->${cur}`;
        if (used.has(hk)) break;
        used.add(hk);
        if (cur === u0) { closed = true; break; }
        cycle.push(cur);
        const nbrs = adj[cur];
        const pos = nbrs.indexOf(prev);
        if (pos < 0 || nbrs.length < 2) break;
        const next = nbrs[(pos - 1 + nbrs.length) % nbrs.length];
        prev = cur;
        cur = next;
      }
      if (!closed || cycle.length < 3 || cycle.length > 32) continue;
      // Signed 2D area
      let area2 = 0;
      for (let i = 0; i < cycle.length; i++) {
        const a = verts[cycle[i]], b = verts[cycle[(i + 1) % cycle.length]];
        area2 += a.x * b.y - b.x * a.y;
      }
      if (Math.abs(area2) > 25) rawFaces.push({ ids: cycle, area: area2 / 2 });
    }
  }

  if (!rawFaces.length) return [];
  // Drop the unbounded outer face (the single face with the largest negative signed area, i.e. opposite winding to interior faces)
  const outFaces: RoofFace3D[] = [];
  for (const f of rawFaces) {
    if (f.area <= 0) continue; // Interior faces in Y-down with CW next-edge walk have positive signed area
    const cx = f.ids.reduce((s, i) => s + verts[i].x, 0) / f.ids.length;
    const cy = f.ids.reduce((s, i) => s + verts[i].y, 0) / f.ids.length;
    if (!inPoly([cx, cy], outline)) continue;
    if (flatPolys.some((fp) => fp.length >= 3 && inPoly([cx, cy], fp))) continue;
    outFaces.push({ pts: f.ids.map((i) => [verts[i].x, verts[i].y, verts[i].z] as Pt3) });
    if (outFaces.length >= MAX_FACES) break;
  }
  return outFaces;
}

/** S106: index of the nearest ridge point to `p`, or -1 if none. */
export function nearestRidgeIndex(ridgePts: Pt[], p: Pt): number {
  let best = -1, bestD = Infinity;
  for (let i = 0; i < ridgePts.length; i++) {
    const d = Math.hypot(ridgePts[i][0] - p[0], ridgePts[i][1] - p[1]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** S106: snaps `p` to the nearest outline corner (within `cornerSnap` cm) or projects it onto the nearest outline edge. */
export function snapToOutline(outline: Pt[], p: Pt, cornerSnap = 25): Pt {
  if (!outline.length) return [Math.round(p[0]), Math.round(p[1])];
  let bestCorner: Pt | null = null, bestCd = cornerSnap;
  for (const v of outline) {
    const d = Math.hypot(v[0] - p[0], v[1] - p[1]);
    if (d <= bestCd) { bestCd = d; bestCorner = [v[0], v[1]]; }
  }
  if (bestCorner) return bestCorner;
  let bestPt: Pt = [outline[0][0], outline[0][1]], bestD = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    const q: Pt = [Math.round(a[0] + t * dx), Math.round(a[1] + t * dy)];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bestD) { bestD = d; bestPt = q; }
  }
  return bestPt;
}

/** S106: seeds a default 4-sided hip roof (2 red ridge points + 4 orange hip edge points on the outline corners). */
export function seedDefaultRoofGraph(outline: Pt[]): { ridgePts: Pt[]; ridgeEdges: [number, number][]; hipPts: Pt[] } {
  if (outline.length < 3) return { ridgePts: [], ridgeEdges: [], hipPts: [] };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of outline) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  const w = maxX - minX, h = maxY - minY, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const ridgePts: Pt[] = w >= h
    ? [[Math.round(minX + w * 0.25), Math.round(cy)], [Math.round(maxX - w * 0.25), Math.round(cy)]]
    : [[Math.round(cx), Math.round(minY + h * 0.25)], [Math.round(cx), Math.round(maxY - h * 0.25)]];
  const ridgeEdges: [number, number][] = [[0, 1]];
  // Pick the 4 corners (exact outline corners if rectangular, else the outline vertices nearest the 4 bbox corners).
  const hipPts: Pt[] = [];
  if (outline.length === 4) {
    for (const v of outline) hipPts.push([v[0], v[1]]);
  } else {
    const targets: Pt[] = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
    for (const tgt of targets) {
      let best = outline[0], bd = Infinity;
      for (const v of outline) {
        const d = Math.hypot(v[0] - tgt[0], v[1] - tgt[1]);
        if (d < bd) { bd = d; best = v; }
      }
      if (!hipPts.some((q) => Math.hypot(q[0] - best[0], q[1] - best[1]) < 4)) hipPts.push([best[0], best[1]]);
    }
  }
  return { ridgePts, ridgeEdges, hipPts };
}

/** S106: adds a red ridge point and connects it to the nearest existing ridge point. */
export function addRidgePoint(rf: RoofSpec, p: Pt): number {
  const pts = rf.ridgePts ?? (rf.ridgePts = []);
  const edges = rf.ridgeEdges ?? (rf.ridgeEdges = []);
  const pt: Pt = [Math.round(p[0]), Math.round(p[1])];
  const near = nearestRidgeIndex(pts, pt);
  const idx = pts.length;
  pts.push(pt);
  if (near >= 0) edges.push([near, idx]);
  return idx;
}

/** S106: adds an orange hip edge point snapped onto the roof outline border. */
export function addHipPoint(rf: RoofSpec, outline: Pt[], p: Pt): number {
  const hips = rf.hipPts ?? (rf.hipPts = []);
  const pt = snapToOutline(outline, p);
  hips.push(pt);
  return hips.length - 1;
}

/** S106: removes a red ridge point and any connected ridge edges, re-indexing remaining edges. */
export function removeRidgePoint(rf: RoofSpec, idx: number): void {
  if (!rf.ridgePts || idx < 0 || idx >= rf.ridgePts.length) return;
  rf.ridgePts.splice(idx, 1);
  if (rf.ridgeEdges) {
    rf.ridgeEdges = rf.ridgeEdges
      .filter(([a, b]) => a !== idx && b !== idx)
      .map(([a, b]): [number, number] => [a > idx ? a - 1 : a, b > idx ? b - 1 : b]);
  }
  if (!rf.ridgePts.length) { delete rf.ridgePts; delete rf.ridgeEdges; }
}

/** S106: removes an orange hip edge point. */
export function removeHipPoint(rf: RoofSpec, idx: number): void {
  if (!rf.hipPts || idx < 0 || idx >= rf.hipPts.length) return;
  rf.hipPts.splice(idx, 1);
  if (!rf.hipPts.length) delete rf.hipPts;
}

/** S107: toggles a red ridge line directly between two existing ridge points `a` and `b`. */
export function toggleRidgeEdge(rf: RoofSpec, a: number, b: number): boolean {
  if (!rf.ridgePts || a === b || a < 0 || b < 0 || a >= rf.ridgePts.length || b >= rf.ridgePts.length) return false;
  const edges = rf.ridgeEdges ?? (rf.ridgeEdges = []);
  const i = edges.findIndex(([u, v]) => (u === a && v === b) || (u === b && v === a));
  if (i >= 0) { edges.splice(i, 1); return false; }
  edges.push([a, b]);
  return true;
}

/** S107: offsets a polygon perimeter outward by `overhang` cm along each edge's outward normal (handles L/U/non-convex shapes cleanly). */
export function offsetOutline(pts: Pt[], overhang: number): Pt[] {
  if (pts.length < 3 || !Number.isFinite(overhang) || overhang === 0) return pts.map((p) => [Math.round(p[0]), Math.round(p[1])]);
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const sgn = area2 >= 0 ? 1 : -1;
  const n = pts.length;
  const edgeOf = (i: number) => {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const nx = (sgn * dy) / len, ny = (-sgn * dx) / len;
    return { p: [a[0] + nx * overhang, a[1] + ny * overhang] as Pt, d: [dx / len, dy / len] as Pt, n: [nx, ny] as Pt };
  };
  const out: Pt[] = [];
  const maxMiter = Math.abs(overhang) * 3;
  for (let i = 0; i < n; i++) {
    const e0 = edgeOf((i - 1 + n) % n), e1 = edgeOf(i);
    const det = e0.d[0] * e1.d[1] - e0.d[1] * e1.d[0];
    if (Math.abs(det) < 1e-3) {
      out.push([Math.round(pts[i][0] + e1.n[0] * overhang), Math.round(pts[i][1] + e1.n[1] * overhang)]);
    } else {
      const rx = e1.p[0] - e0.p[0], ry = e1.p[1] - e0.p[1];
      const t = (rx * e1.d[1] - ry * e1.d[0]) / det;
      let ix = e0.p[0] + t * e0.d[0], iy = e0.p[1] + t * e0.d[1];
      const md = Math.hypot(ix - pts[i][0], iy - pts[i][1]);
      if (md > maxMiter) {
        ix = pts[i][0] + ((ix - pts[i][0]) / md) * maxMiter;
        iy = pts[i][1] + ((iy - pts[i][1]) / md) * maxMiter;
      }
      out.push([Math.round(ix), Math.round(iy)]);
    }
  }
  return out;
}

/** S106: resolves `RoofSpec` point graph (`ridgePts`/`ridgeEdges`/`hipPts`) + legacy `ridges`/`hips` into concrete segments. */
export function resolvedRoofLines(rf: RoofSpec): { ridges: RoofRidge[]; hips: { a: Pt; b: Pt }[]; ridgePts: Pt[] } {
  const ridges: RoofRidge[] = [];
  const hips: { a: Pt; b: Pt }[] = [];
  const ridgePts = Array.isArray(rf.ridgePts) ? rf.ridgePts : [];
  if (ridgePts.length && Array.isArray(rf.ridgeEdges)) {
    for (const [i, j] of rf.ridgeEdges) {
      if (ridgePts[i] && ridgePts[j]) ridges.push({ a: ridgePts[i], b: ridgePts[j] });
    }
  }
  if (Array.isArray(rf.ridges)) ridges.push(...rf.ridges);
  if (ridgePts.length && Array.isArray(rf.hipPts)) {
    for (const hp of rf.hipPts) {
      const ni = nearestRidgeIndex(ridgePts, hp);
      if (ni >= 0) hips.push({ a: ridgePts[ni], b: hp });
    }
  }
  if (Array.isArray(rf.hips)) hips.push(...rf.hips);
  return { ridges, hips, ridgePts };
}

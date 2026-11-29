// S104: Planar roof graph face extractor — turns an arbitrary roof perimeter + drawn ridge (spine) lines +
// hip/corner lines into exact 3D sloped polygon faces, excluding flat roof sections.
import type { Pt, RoofRidge } from "./schema";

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
): RoofFace3D[] {
  if (outline.length < 3 || !ridges.length) return [];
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

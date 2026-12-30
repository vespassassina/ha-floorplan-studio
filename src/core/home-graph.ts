// S160: Spatial & Semantic Home Graph derived from the refined floorplan layout.
// Infers room/device nodes, door/opening passages, multi-floor stair links,
// room->device containment, and device control/power links, with JSON/Mermaid/DOT/GraphML export.

import { deviceCentre, roomAreaM2 } from "./room-info";
import type { Floor, Layout, Pt } from "./schema";

function inside(p: Pt, pts: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export type GraphNodeKind = "room" | "device";
export type GraphEdgeKind = "passage" | "stairs" | "contains" | "control" | "power";

export interface HomeGraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  floor: string;
  x: number;
  y: number;
  roomKind?: string;
  area?: string;
  areaM2?: number | null;
  deviceType?: string;
  entity?: string;
  roomId?: string;
}

export interface HomeGraphEdge {
  id: string;
  kind: GraphEdgeKind;
  from: string;
  to: string;
  floor: string;
  toFloor?: string;
  label?: string;
  weightCm?: number;
  via?: Pt;
}

export interface HomeGraph {
  nodes: HomeGraphNode[];
  edges: HomeGraphEdge[];
  stats: {
    floors: number;
    rooms: number;
    devices: number;
    passages: number;
    stairs: number;
    contains: number;
    control: number;
    power: number;
  };
}

function centroidOf(pts: readonly Pt[]): Pt {
  if (!pts.length) return [0, 0];
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  return [Math.round(x / pts.length), Math.round(y / pts.length)];
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function pointNearPoly(p: Pt, pts: readonly Pt[], tol: number): boolean {
  if (pts.length < 3) return false;
  if (inside(p, pts)) return true;
  for (let i = 0; i < pts.length; i++) {
    if (segDist(p, pts[i], pts[(i + 1) % pts.length]) <= tol) return true;
  }
  return false;
}

/** Build the spatial & semantic graph of rooms, areas, devices, passages, stairs, and bindings. */
export function buildHomeGraph(layout: Layout, floorKey?: string | null): HomeGraph {
  const flEntries: [string, Floor][] = floorKey && layout.floors[floorKey]
    ? [[floorKey, layout.floors[floorKey]]]
    : Object.entries(layout.floors);

  const nodes: HomeGraphNode[] = [];
  const edges: HomeGraphEdge[] = [];
  const entityToNodeId = new Map<string, string>();
  const roomMeta: { nodeId: string; floor: string; pts: readonly Pt[]; c: Pt }[] = [];
  let edgeSeq = 0;
  const nextEdgeId = (pfx: string) => `${pfx}-${++edgeSeq}`;

  // 1. Rooms & Devices per floor
  for (const [fk, f] of flEntries) {
    const floorRooms: { nodeId: string; pts: readonly Pt[]; c: Pt }[] = [];
    for (let ri = 0; ri < (f.rooms ?? []).length; ri++) {
      const r = f.rooms[ri];
      if (!r.pts || r.pts.length < 3) continue;
      const c = centroidOf(r.pts);
      const nodeId = `room:${fk}:${r.id || ri}`;
      nodes.push({
        id: nodeId,
        kind: "room",
        label: r.name || r.id || `Room ${ri + 1}`,
        floor: fk,
        x: c[0],
        y: c[1],
        roomKind: r.kind ?? "room",
        area: r.area,
        areaM2: roomAreaM2(r.pts),
      });
      floorRooms.push({ nodeId, pts: r.pts, c });
      roomMeta.push({ nodeId, floor: fk, pts: r.pts, c });
    }

    // Passage edges via doors and openings
    const seenPassages = new Set<string>();
    const addPassage = (a: Pt, b: Pt, label: string) => {
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      // Probe slightly on both sides of the doorway normal
      const nx = (-dy / len) * 28, ny = (dx / len) * 28;
      const sideA: Pt = [mid[0] + nx, mid[1] + ny];
      const sideB: Pt = [mid[0] - nx, mid[1] - ny];
      const hitIds = new Set<string>();
      for (const rm of floorRooms) {
        if (pointNearPoly(sideA, rm.pts, 18) || pointNearPoly(sideB, rm.pts, 18) || pointNearPoly(mid, rm.pts, 22)) {
          hitIds.add(rm.nodeId);
        }
      }
      const list = [...hitIds];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const [u, v] = [list[i], list[j]].sort();
          const key = `${u}|${v}`;
          if (seenPassages.has(key)) continue;
          seenPassages.add(key);
          const ra = floorRooms.find((r) => r.nodeId === u)!, rb = floorRooms.find((r) => r.nodeId === v)!;
          edges.push({
            id: nextEdgeId("pass"),
            kind: "passage",
            from: u,
            to: v,
            floor: fk,
            label,
            weightCm: Math.round(Math.hypot(ra.c[0] - rb.c[0], ra.c[1] - rb.c[1])),
            via: [Math.round(mid[0]), Math.round(mid[1])],
          });
        }
      }
    };

    for (const d of f.doors ?? []) {
      if (d.kind === "window" || d.kind === "slit" || d.kind === "fullwindow") continue;
      addPassage(d.a, d.b, d.name || d.kind || "door");
    }
    for (const o of f.openings ?? []) addPassage(o.a, o.b, "opening");

    // Devices & containment edges
    for (let di = 0; di < (f.devices ?? []).length; di++) {
      const dev = f.devices[di];
      const c = deviceCentre(dev);
      if (!c) continue;
      const nodeId = `dev:${fk}:${dev.id || di}`;
      const owner = floorRooms.find((r) => inside(c, r.pts));
      nodes.push({
        id: nodeId,
        kind: "device",
        label: dev.name || dev.entity || dev.type,
        floor: fk,
        x: Math.round(c[0]),
        y: Math.round(c[1]),
        deviceType: dev.type,
        entity: dev.entity,
        roomId: owner?.nodeId,
      });
      if (dev.entity) entityToNodeId.set(dev.entity, nodeId);
      if (owner) {
        edges.push({
          id: nextEdgeId("in"),
          kind: "contains",
          from: owner.nodeId,
          to: nodeId,
          floor: fk,
          weightCm: Math.round(Math.hypot(owner.c[0] - c[0], owner.c[1] - c[1])),
        });
      }
    }
  }

  // 2. Control & Power edges (bound switches/relays, power sensors, attached devices)
  for (const [fk, f] of flEntries) {
    for (let di = 0; di < (f.devices ?? []).length; di++) {
      const dev = f.devices[di];
      const fromId = `dev:${fk}:${dev.id || di}`;
      if (dev.bound) {
        const targetId = entityToNodeId.get(dev.bound);
        if (targetId && targetId !== fromId) {
          edges.push({ id: nextEdgeId("ctrl"), kind: "control", from: targetId, to: fromId, floor: fk, label: "relay" });
        }
      }
      if (dev.power) {
        const pId = entityToNodeId.get(dev.power);
        if (pId && pId !== fromId) {
          edges.push({ id: nextEdgeId("pwr"), kind: "power", from: pId, to: fromId, floor: fk, label: "power" });
        }
      }
    }
  }

  // 3. Multi-floor stair edges between adjacent floors
  if (flEntries.length >= 2) {
    for (let fi = 0; fi < flEntries.length - 1; fi++) {
      const [fkA, fA] = flEntries[fi], [fkB, fB] = flEntries[fi + 1];
      const stairsA = (fA.stairs ?? []).filter((s) => s.pts.length >= 3);
      const stairsB = (fB.stairs ?? []).filter((s) => s.pts.length >= 3);
      if (!stairsA.length || !stairsB.length) continue;
      for (const sA of stairsA) {
        const cA = centroidOf(sA.pts);
        let bestB: { c: Pt; d: number } | null = null;
        for (const sB of stairsB) {
          const cB = centroidOf(sB.pts);
          const d = Math.hypot(cA[0] - cB[0], cA[1] - cB[1]);
          if (!bestB || d < bestB.d) bestB = { c: cB, d };
        }
        if (!bestB) continue;
        const rA = roomMeta.find((r) => r.floor === fkA && pointNearPoly(cA, r.pts, 80));
        const rB = roomMeta.find((r) => r.floor === fkB && pointNearPoly(bestB.c, r.pts, 80));
        if (rA && rB) {
          edges.push({
            id: nextEdgeId("stair"),
            kind: "stairs",
            from: rA.nodeId,
            to: rB.nodeId,
            floor: fkA,
            toFloor: fkB,
            label: "stairs",
            via: cA,
          });
        }
      }
    }
  }

  const countEdge = (k: GraphEdgeKind) => edges.filter((e) => e.kind === k).length;
  return {
    nodes,
    edges,
    stats: {
      floors: flEntries.length,
      rooms: nodes.filter((n) => n.kind === "room").length,
      devices: nodes.filter((n) => n.kind === "device").length,
      passages: countEdge("passage"),
      stairs: countEdge("stairs"),
      contains: countEdge("contains"),
      control: countEdge("control"),
      power: countEdge("power"),
    },
  };
}

/** Export HomeGraph as pretty JSON. */
export function exportGraphJson(g: HomeGraph): string {
  return JSON.stringify(g, null, 2);
}

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, "_");
const escQuote = (s: string) => s.replace(/"/g, "'").replace(/[\r\n]+/g, " ");
const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Export HomeGraph as a Mermaid flowchart grouped by floor. */
export function exportGraphMermaid(g: HomeGraph): string {
  const lines: string[] = ["flowchart LR"];
  const byFloor = new Map<string, HomeGraphNode[]>();
  for (const n of g.nodes) {
    const arr = byFloor.get(n.floor) ?? [];
    arr.push(n);
    byFloor.set(n.floor, arr);
  }
  for (const [fl, list] of byFloor) {
    lines.push(`  subgraph ${safeId(`fl_${fl}`)}["${escQuote(fl)}"]`);
    for (const n of list) {
      const sid = safeId(n.id), lbl = escQuote(n.label);
      lines.push(n.kind === "room" ? `    ${sid}["${lbl}"]` : `    ${sid}(["${lbl}"])`);
    }
    lines.push("  end");
  }
  for (const e of g.edges) {
    const u = safeId(e.from), v = safeId(e.to), lbl = e.label ? `|${escQuote(e.label)}|` : "";
    if (e.kind === "passage") lines.push(`  ${u} ---${lbl} ${v}`);
    else if (e.kind === "stairs") lines.push(`  ${u} -.-${lbl} ${v}`);
    else if (e.kind === "control" || e.kind === "power") lines.push(`  ${u} ==>${lbl} ${v}`);
    else lines.push(`  ${u} --> ${v}`);
  }
  return `${lines.join("\n")}\n`;
}

/** Export HomeGraph as Graphviz DOT. */
export function exportGraphDot(g: HomeGraph): string {
  const lines: string[] = ["digraph HomeGraph {", '  rankdir=LR;'];
  for (const n of g.nodes) {
    const shape = n.kind === "room" ? "box" : "ellipse";
    lines.push(`  "${escQuote(n.id)}" [label="${escQuote(n.label)}", shape=${shape}];`);
  }
  for (const e of g.edges) {
    const attrs = [`label="${escQuote(e.label ?? e.kind)}"`];
    if (e.kind === "passage") attrs.push("dir=none", 'color="#00bcd4"');
    else if (e.kind === "stairs") attrs.push("dir=none", "style=dashed", 'color="#9c27b0"');
    else if (e.kind === "control") attrs.push('color="#ff9800"');
    else if (e.kind === "power") attrs.push('color="#4caf50"');
    else attrs.push("style=dotted", 'color="#888888"');
    lines.push(`  "${escQuote(e.from)}" -> "${escQuote(e.to)}" [${attrs.join(", ")}];`);
  }
  lines.push("}");
  return `${lines.join("\n")}\n`;
}

/** Export HomeGraph as standard XML GraphML (for Gephi, yEd, Cytoscape). */
export function exportGraphMl(g: HomeGraph): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">',
    '  <key id="kind" for="node" attr.name="kind" attr.type="string"/>',
    '  <key id="label" for="node" attr.name="label" attr.type="string"/>',
    '  <key id="floor" for="node" attr.name="floor" attr.type="string"/>',
    '  <key id="x" for="node" attr.name="x" attr.type="double"/>',
    '  <key id="y" for="node" attr.name="y" attr.type="double"/>',
    '  <key id="ekind" for="edge" attr.name="kind" attr.type="string"/>',
    '  <key id="elabel" for="edge" attr.name="label" attr.type="string"/>',
    '  <graph id="home" edgedefault="directed">',
  ];
  for (const n of g.nodes) {
    lines.push(`    <node id="${escXml(n.id)}"><data key="kind">${n.kind}</data><data key="label">${escXml(n.label)}</data><data key="floor">${escXml(n.floor)}</data><data key="x">${n.x}</data><data key="y">${n.y}</data></node>`);
  }
  for (const e of g.edges) {
    lines.push(`    <edge id="${escXml(e.id)}" source="${escXml(e.from)}" target="${escXml(e.to)}"><data key="ekind">${e.kind}</data><data key="elabel">${escXml(e.label ?? "")}</data></edge>`);
  }
  lines.push("  </graph>", "</graphml>");
  return `${lines.join("\n")}\n`;
}

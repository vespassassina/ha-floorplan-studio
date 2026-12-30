import { dist, floorPivot, type Pt, resolvedRoofLines, type RoofSpec, type Stairs, wallWidthAt, wingRoofGeometry, worktopIndex, worktopPts } from "../core";
import { buildHomeGraph } from "../core/home-graph";
import { num, planZero } from "./editor-kit";
import { polyPts, ptOf } from "./state";
import { type Corner, looseEnds } from "./ops";
import { rulerSvg } from "./ruler";
import { lightDesignerOverlay } from "./light-designer";
import type { FloorplanStudioEditor } from "./editor-app";

// ---- drawing: the measure grid and the handles over the plan ---------------------------------------------

/** The transform attribute that turns a stairs highlight like renderFloor turns the stairs: `rot` about the centre of the box. */
function stairsTurn(t: Stairs): string {
  const xs = t.pts.map((p) => p[0]), ys = t.pts.map((p) => p[1]);
  return `transform="rotate(${num(t.rot)} ${num((Math.min(...xs) + Math.max(...xs)) / 2)} ${num((Math.min(...ys) + Math.max(...ys)) / 2)})"`;
}

/**
 * The measure grid drawn behind the plan: faint lines every 50 cm (more on a huge floor, so no axis ever needs more
 * than 400), over the whole area the editor shows, not just the plan. Zero is the plan's top-left corner, the
 * lowest x and y of the outline, so a metre marker reads the distance from that corner and not from the layout's
 * origin. Numbered at every whole metre along the top and left edges of the shown area. Off, this returns "". A
 * viewer preference, never in the layout, never an undo step.
 */
export function measureGrid(ed: FloorplanStudioEditor, k: number, box: { x: number; y: number; w: number; h: number }): string {
  const st = ed.st;
  if (!st.measure) return "";
  const zero = planZero(st.f);
  const perAxis = (s: number) => Math.max(Math.ceil(box.w / s), Math.ceil(box.h / s));
  let step = 50;
  if (perAxis(step) > 400) step = 100;
  if (perAxis(step) > 400) step = 500;
  const numStep = step === 50 ? 100 : step; // at 50 cm, number only the whole metres; else every line already is one
  const deg = st.turnDeg;
  const upright = (x: number, y: number) => (deg % 360 ? ` transform="rotate(${num(-deg)} ${num(x)} ${num(y)})"` : "");
  const x1 = box.x + box.w, y1 = box.y + box.h;
  const first = (from: number, z: number, s: number) => z + Math.ceil((from - z) / s) * s;
  const o: string[] = [];
  for (let x = first(box.x, zero[0], step); x <= x1; x += step) {
    const m = Math.round(x - zero[0]) % 100 === 0;
    o.push(`<line class="mg${m ? " m" : ""}" stroke-opacity="${m ? "0.22" : "0.12"}" x1="${num(x)}" y1="${num(box.y)}" x2="${num(x)}" y2="${num(y1)}"/>`);
  }
  for (let y = first(box.y, zero[1], step); y <= y1; y += step) {
    const m = Math.round(y - zero[1]) % 100 === 0;
    o.push(`<line class="mg${m ? " m" : ""}" stroke-opacity="${m ? "0.22" : "0.12"}" x1="${num(box.x)}" y1="${num(y)}" x2="${num(x1)}" y2="${num(y)}"/>`);
  }
  // The unit is stated once: only the x-axis origin reads "0 m"; the y-axis one, and every other number, is bare.
  for (let x = first(box.x, zero[0], numStep); x <= x1; x += numStep) {
    const v = Math.round((x - zero[0]) / 100), ly = box.y + 12 * k;
    o.push(`<text class="lbl mg-n" x="${num(x)}" y="${num(ly)}"${upright(x, ly)} text-anchor="middle" font-size="${num(10 * k)}">${v === 0 ? "0 m" : num(v)}</text>`);
  }
  for (let y = first(box.y, zero[1], numStep); y <= y1; y += numStep) {
    const v = Math.round((y - zero[1]) / 100), lx = box.x + 2 * k, ly = y + 3 * k;
    o.push(`<text class="lbl mg-n" x="${num(lx)}" y="${num(ly)}"${upright(lx, ly)} text-anchor="start" font-size="${num(10 * k)}">${num(v)}</text>`);
  }
  return o.join("");
}

export function planOverlay(ed: FloorplanStudioEditor, k: number): string {
  const st = ed.st, f = st.f, s = st.sel, o: string[] = [];
  // S29.9: while Align is open the plan is read-only: no handle, no highlight, only the cross at the pivot the Turn buttons turn about.
  if (ed.asideMode === "align" && ed.alignKey === st.floor) {
    const c = floorPivot(f), r = 9 * k;
    return `<g class="align-pivot"><line x1="${num(c[0] - r)}" y1="${num(c[1])}" x2="${num(c[0] + r)}" y2="${num(c[1])}"/><line x1="${num(c[0])}" y1="${num(c[1] - r)}" x2="${num(c[0])}" y2="${num(c[1] + r)}"/></g>`;
  }
  const line = (a: Pt, b: Pt, cls: string, extra = "") => `<line class="${cls}" x1="${num(a[0])}" y1="${num(a[1])}" x2="${num(b[0])}" y2="${num(b[1])}" ${extra}/>`;
  const deg = st.turnDeg, upright = (x: number, y: number) => (deg % 360 ? ` transform="rotate(${num(-deg)} ${num(x)} ${num(y)})"` : "");
  // S37.7: the length labels are written last among the handles (see below): a short wall puts its two end dots on its own label.
  const lens: string[] = [];
  const len = (a: Pt, b: Pt) => `<text class="len" x="${num((a[0] + b[0]) / 2)}" y="${num((a[1] + b[1]) / 2)}"${upright((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)} text-anchor="middle" font-size="${num(10 * k)}">${(dist(a, b) / 100).toFixed(2)} m</text>`;
  if (s?.t === "edge") { const pts = polyPts(f, s.poly); if (pts) { const a = pts[s.i], b = pts[(s.i + 1) % pts.length]; o.push(line(a, b, "hl", 'stroke-width="4"')); lens.push(len(a, b)); } }
  if (s?.t === "opening" && f.openings[s.i]) o.push(line(f.openings[s.i].a, f.openings[s.i].b, "hl", 'stroke-width="4"'));
  if (s?.t === "wall" && f.walls[s.i]) o.push(line(f.walls[s.i].a, f.walls[s.i].b, "hl", 'stroke-width="4"'));
  if (s?.t === "extra" && f.extras[s.i]) o.push(line(f.extras[s.i].a, f.extras[s.i].b, "hl", 'stroke-width="4"'));
  if (s?.t === "room" && f.rooms[s.i]) o.push(`<polygon class="hl${f.rooms[s.i].kind === "zone" ? " hl-zone" : ""}" points="${f.rooms[s.i].pts.map((p) => `${num(p[0])},${num(p[1])}`).join(" ")}"/>`);
  if (s?.t === "stairs" && f.stairs[s.i]) o.push(`<polygon class="hl" ${stairsTurn(f.stairs[s.i])} points="${f.stairs[s.i].pts.map((p) => `${num(p[0])},${num(p[1])}`).join(" ")}"/>`);
  // The worktop whose handles show: the selected piece, or the one a selected corner belongs to (a corner press selects the corner, and the handles must stay).
  const wi = s?.t === "furn" ? s.i : s?.t === "v" && "poly" in s.ref ? worktopIndex(s.ref.poly) : null;
  const wt = wi !== null && wi !== undefined && f.furniture[wi] ? worktopPts(f.furniture[wi]) : null;
  if (wt && wi !== null && wi !== undefined) {
    const si = wi;
    // B54.3: a worktop is its points. The outline, a wide invisible line per edge (a press adds a corner) and a dot per corner; no scale corners.
    o.push(`<polygon class="hl" points="${wt.map((p) => `${num(p[0])},${num(p[1])}`).join(" ")}"/>`);
    wt.forEach((a, e) => { const b = wt[(e + 1) % wt.length]; o.push(line(a, b, "we", `data-we="${si}:${e}"`)); });
    wt.forEach((p, j) => o.push(`<circle class="h" data-h="w${si}:${j}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(5 * k)}"/>`));
  } else if (s?.t === "furn" && f.furniture[s.i]) {
    const m = f.furniture[s.i];
    o.push(`<rect class="hl" x="-50" y="-50" width="100" height="100" transform="translate(${num(m.x)} ${num(m.y)}) rotate(${num(m.rot)}) scale(${num(m.w / 100)} ${num(m.h / 100)})"/>`);
    // S1.51: a corner handle at each of the box's four corners, turned by the piece's own rot like the highlight rect.
    const hw = m.w / 2, hh = m.h / 2, rad = (m.rot * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    const CORNERS: { c: Corner; lx: number; ly: number }[] = [
      { c: "nw", lx: -hw, ly: -hh }, { c: "ne", lx: hw, ly: -hh }, { c: "se", lx: hw, ly: hh }, { c: "sw", lx: -hw, ly: hh },
    ];
    for (const { c, lx, ly } of CORNERS) {
      const wx = m.x + lx * cos - ly * sin, wy = m.y + lx * sin + ly * cos;
      o.push(`<circle class="h" data-fh="${s.i}:${c}" cx="${num(wx)}" cy="${num(wy)}" r="${num(5 * k)}"/>`);
    }
  }
  if (st.showLen) {
    const P = f.outline;
    P.forEach((a, i) => lens.push(len(a, P[(i + 1) % P.length])));
    f.walls.forEach((w) => lens.push(len(w.a, w.b)));
  }
  f.stairs.forEach((t, i) => { if (t.shape === "straight" && !t.rot) t.pts.forEach((p, j) => o.push(`<circle class="h" data-h="s${i}:${j}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(5 * k)}"/>`)); });
  const open = st.openDoor && f.doors.find((d) => d.id === st.openDoor);
  if (open) o.push(line(open.a, open.b, "door open", `stroke-width="${wallWidthAt(f, open.a, open.b)}" pointer-events="none"`));
  for (const r of looseEnds(f)) { const p = f[r.k][r.i][r.end]; o.push(`<circle class="h" data-hp="${r.k}:${r.i}:${r.end}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(4.5 * k)}"/>`); }
  if (s?.t === "door" && f.doors[s.i]) for (const end of ["a", "b"] as const) { const p = f.doors[s.i][end]; o.push(`<circle class="h" data-dh="${s.i}:${end}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(5 * k)}"/>`); }
  if (s?.t === "room" && f.rooms[s.i] && f.rooms[s.i].roof?.topPts?.length && !(f.rooms[s.i].roof!.ridgePts?.length || f.rooms[s.i].roof!.hipPts?.length)) {
    const r = f.rooms[s.i];
    const wg = wingRoofGeometry(r.pts, r.roof, f.roof);
    if (wg.shape !== "flat") {
      wg.handles.forEach((h, hi) => {
        o.push(`<circle class="h h-ridge" data-rh="${s.i}:${hi}" cx="${num(h.at[0])}" cy="${num(h.at[1])}" r="${num(5.5 * k)}" style="fill:var(--fp-warn)"><title>Drag to move roof ridge point</title></circle>`);
      });
    }
  }
  const drawRoofGraph = (rfObj: { ridgePts?: Pt[]; ridgeEdges?: [number, number][]; hipPts?: Pt[]; ridges?: { a: Pt; b: Pt }[]; hips?: { a: Pt; b: Pt }[] }, ri: number) => {
    const gl = resolvedRoofLines(rfObj as RoofSpec);
    for (const h of gl.hips) {
      o.push(`<line pointer-events="none" x1="${num(h.a[0])}" y1="${num(h.a[1])}" x2="${num(h.b[0])}" y2="${num(h.b[1])}" style="stroke:#f59e0b;stroke-width:${num(2.5 * k)};stroke-linecap:round;stroke-opacity:.95"/>`);
    }
    for (const r of gl.ridges) {
      o.push(`<line pointer-events="none" x1="${num(r.a[0])}" y1="${num(r.a[1])}" x2="${num(r.b[0])}" y2="${num(r.b[1])}" style="stroke:#e05252;stroke-width:${num(4.5 * k)};stroke-linecap:round;stroke-opacity:.98"/>`);
    }
    (rfObj.hipPts ?? []).forEach((p, i) => {
      o.push(`<circle class="h h-rhp" data-rhp="${ri}:${i}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(6 * k)}" style="fill:#f59e0b;stroke:#fff;stroke-width:${num(1.5 * k)}"><title>Hip edge point ${i + 1} (drag along border, right-click to delete)</title></circle>`);
    });
    (rfObj.ridgePts ?? []).forEach((p, i) => {
      const picked = ed.roofLinkFrom?.ri === ri && ed.roofLinkFrom?.i === i;
      o.push(`<circle class="h h-rrp" data-rrp="${ri}:${i}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num((picked ? 8.5 : 7) * k)}" style="fill:#e05252;stroke:${picked ? "#fde047" : "#fff"};stroke-width:${num((picked ? 2.5 : 1.5) * k)}"><title>Ridge point ${i + 1} (drag to move, Shift+click two points to link/unlink ridge, right-click to delete)</title></circle>`);
    });
  };
  if (f.roof) drawRoofGraph(f.roof, -1);
  f.rooms.forEach((r, ri) => { if (r.roof) drawRoofGraph(r.roof, ri); });
  if (s?.t === "dev") {
    const dv = f.devices[s.i];
    if (dv?.type === "vacuum" && dv.vacuumMap?.cal) {
      const { p1, p2 } = dv.vacuumMap.cal;
      for (const [lbl, pt, col] of [["P1", p1, "#06b6d4"], ["P2", p2, "#f59e0b"]] as const) {
        o.push(`<g pointer-events="none"><circle cx="${num(pt[0])}" cy="${num(pt[1])}" r="${num(7 * k)}" style="fill:${col};fill-opacity:.25;stroke:${col};stroke-width:${num(2 * k)}"/><text x="${num(pt[0] + 9 * k)}" y="${num(pt[1] + 4 * k)}"${upright(pt[0], pt[1])} font-size="${num(11 * k)}" style="fill:${col};font-weight:700">${lbl}</text></g>`);
      }
    }
    if (dv?.type === "light" && dv.lamp && "x" in dv) {
      const rot = ((dv.rot ?? 0) * Math.PI) / 180;
      const mode = dv.lamp.kind === "strip" || dv.lamp.kind === "ceiling" || dv.lamp.kind === "flood" ? dv.lamp.kind : null;
      if (mode) {
        const hx = mode === "strip" ? dv.x + ((dv.lamp.length ?? 150) / 2) * Math.cos(rot)
          : mode === "ceiling" ? dv.x + (dv.lamp.diameter ?? 40) / 2
            : dv.x + (dv.lamp.reach ?? 300) * Math.sin(rot);
        const hy = mode === "strip" ? dv.y + ((dv.lamp.length ?? 150) / 2) * Math.sin(rot)
          : mode === "ceiling" ? dv.y
            : dv.y - (dv.lamp.reach ?? 300) * Math.cos(rot);
        o.push(`<circle class="h" data-lh="${s.i}:${mode}" cx="${num(hx)}" cy="${num(hy)}" r="${num(5 * k)}"/>`);
      }
    }
  }
  if (s?.t === "v") { const p = ptOf(f, s.ref); if (p) o.push(`<circle class="h on" pointer-events="none" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(5 * k)}"/>`); }
  o.push(...lens); // over every handle dot; a label takes no pointer, so the dots under it stay grabbable
  // Draw mode: the placed points and a dashed rubber band. Only the editor draws these; the card never sees them.
  const dr = ed.draw;
  if (dr?.points.length) {
    const pt = (p: Pt) => `${num(p[0])},${num(p[1])}`, path = dr.rubber(ed.hover ?? dr.points[dr.points.length - 1]) ?? [];
    o.push(`<polyline class="dr" data-draw="path" points="${path.map(pt).join(" ")}"/>`);
    if (dr.polygon && dr.points.length >= 2 && ed.hover) o.push(`<line class="dr" data-draw="close" x1="${num(ed.hover[0])}" y1="${num(ed.hover[1])}" x2="${num(dr.points[0][0])}" y2="${num(dr.points[0][1])}"/>`);
    if (dr.typed) {
      // S26.12: the typed length, upright at the pointer; "350" reads as cm, "3.5m" as it was typed.
      const at = ed.hover ?? ed.aim ?? dr.points[dr.points.length - 1], shown = dr.typed.endsWith("m") ? dr.typed : `${dr.typed} cm`; // typed holds digits, a dot and an m only
      o.push(`<text class="dr-typed" x="${num(at[0] + 10 * k)}" y="${num(at[1] - 10 * k)}"${upright(at[0], at[1])} font-size="${num(14 * k)}">${shown}</text>`);
    }
    dr.points.forEach((p, i) => o.push(`<circle class="dp${i === 0 ? " first" : ""}" data-dp="${i}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num((i === 0 ? 6 : 4) * k)}"/>`));
  }
  // S26.10: the marquee, as the four plan-space corners of the screen rectangle; the turned plan turns it back upright.
  const mq = ed.drag?.type === "marquee" ? ed.drag.quad : null;
  if (mq) o.push(`<polygon class="marquee" points="${mq.map((q) => `${num(q[0])},${num(q[1])}`).join(" ")}"/>`);
  // S7.11: the points of a trace Scale step, and the line between them.
  const ts = ed.traceScale;
  if (ts?.length === 2) o.push(`<line class="dr" x1="${num(ts[0][0])}" y1="${num(ts[0][1])}" x2="${num(ts[1][0])}" y2="${num(ts[1][1])}"/>`);
  ts?.forEach((p) => o.push(`<circle class="dp first" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(5 * k)}"/>`));
  // S83: interactive measurement ruler overlay.
  if (ed.ruler) o.push(rulerSvg(ed.ruler, k, st.turnDeg));
  const ldOv = lightDesignerOverlay(ed, k);
  if (ldOv) o.push(ldOv);
  if (ed.showGraph) o.push(homeGraphOverlay(ed, k));
  return o.join("");
}

/** S160: render the spatial & semantic Home Graph (rooms, passages, stairs, devices, control/power links) over the 2D plan. */
function homeGraphOverlay(ed: FloorplanStudioEditor, k: number): string {
  const st = ed.st, fl = st.floor, turn = st.turnDeg;
  const g = buildHomeGraph(st.layout);
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const floorNodes = g.nodes.filter((n) => n.floor === fl);
  const deg = new Map<string, number>();
  for (const e of g.edges) {
    deg.set(e.from, (deg.get(e.from) ?? 0) + 1);
    deg.set(e.to, (deg.get(e.to) ?? 0) + 1);
  }

  let selNodeId: string | null = null;
  if (st.sel?.t === "room") {
    const r = st.f.rooms[st.sel.i];
    if (r) selNodeId = `room:${fl}:${r.id || st.sel.i}`;
  } else if (st.sel?.t === "dev") {
    const dv = st.f.devices[st.sel.i];
    if (dv) selNodeId = `dev:${fl}:${dv.id || st.sel.i}`;
  }
  const connected = new Set<string>();
  if (selNodeId) {
    connected.add(selNodeId);
    for (const e of g.edges) {
      if (e.from === selNodeId) connected.add(e.to);
      if (e.to === selNodeId) connected.add(e.from);
    }
  }
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const upright = (x: number, y: number) => (turn ? ` transform="rotate(${-turn} ${num(x)} ${num(y)})"` : "");
  const out: string[] = ['<g class="fp-graph-ov" pointer-events="none">'];

  // Edges on this floor
  for (const e of g.edges) {
    const u = nodes.get(e.from), v = nodes.get(e.to);
    if (!u || !v) continue;
    const isHit = !selNodeId || e.from === selNodeId || e.to === selNodeId;
    const dim = selNodeId && !isHit ? " dim" : "";
    if (e.kind === "stairs" && (u.floor === fl || v.floor === fl)) {
      const anchor = u.floor === fl ? u : v;
      const otherFloor = u.floor === fl ? v.floor : u.floor;
      const vx = e.via?.[0] ?? anchor.x, vy = e.via?.[1] ?? anchor.y;
      out.push(`<line class="g-edge g-stairs${dim}" x1="${num(anchor.x)}" y1="${num(anchor.y)}" x2="${num(vx)}" y2="${num(vy)}" stroke-width="${num(2.2 * k)}" stroke-dasharray="${num(5 * k)} ${num(4 * k)}"/>`);
      out.push(`<circle class="g-via-stairs${dim}" cx="${num(vx)}" cy="${num(vy)}" r="${num(5 * k)}"/>`);
      out.push(`<text class="g-lbl g-lbl-stairs${dim}" x="${num(vx)}" y="${num(vy - 8 * k)}"${upright(vx, vy - 8 * k)} text-anchor="middle" font-size="${num(10 * k)}">↕ ${esc(otherFloor)}</text>`);
      continue;
    }
    if (u.floor !== fl || v.floor !== fl) continue;
    if (e.kind === "passage" && e.via) {
      out.push(`<path class="g-edge g-passage${dim}" d="M${num(u.x)} ${num(u.y)} Q${num(e.via[0])} ${num(e.via[1])} ${num(v.x)} ${num(v.y)}" fill="none" stroke-width="${num(2.5 * k)}"/>`);
      out.push(`<circle class="g-via${dim}" cx="${num(e.via[0])}" cy="${num(e.via[1])}" r="${num(3.5 * k)}"/>`);
    } else {
      const sw = e.kind === "contains" ? 1.1 : 2.2;
      const dash = e.kind === "contains" ? ` stroke-dasharray="${num(3 * k)} ${num(3 * k)}"` : "";
      out.push(`<line class="g-edge g-${e.kind}${dim}" x1="${num(u.x)}" y1="${num(u.y)}" x2="${num(v.x)}" y2="${num(v.y)}" stroke-width="${num(sw * k)}"${dash}/>`);
    }
  }

  // Nodes on this floor
  for (const n of floorNodes) {
    const dim = selNodeId && !connected.has(n.id) ? " dim" : "";
    const focus = selNodeId === n.id ? " focus" : "";
    if (n.kind === "room") {
      const r = 10 * k;
      const d = deg.get(n.id) ?? 0;
      out.push(`<circle class="g-node g-room${focus}${dim}" cx="${num(n.x)}" cy="${num(n.y)}" r="${num(r)}" stroke-width="${num(2 * k)}"/>`);
      out.push(`<text class="g-deg${dim}" x="${num(n.x)}" y="${num(n.y + 3.5 * k)}"${upright(n.x, n.y)} text-anchor="middle" font-size="${num(10 * k)}">${d}</text>`);
      out.push(`<text class="g-lbl${dim}" x="${num(n.x)}" y="${num(n.y - 14 * k)}"${upright(n.x, n.y - 14 * k)} text-anchor="middle" font-size="${num(11 * k)}">${esc(n.label)}</text>`);
    } else {
      out.push(`<circle class="g-node g-dev${focus}${dim}" cx="${num(n.x)}" cy="${num(n.y)}" r="${num(7 * k)}" stroke-width="${num(1.6 * k)}"/>`);
    }
  }

  out.push("</g>");
  return out.join("");
}

// S160: Pure plan exporters for external CAD, vector, GIS, and 3D tools:
// - AutoCAD ASCII DXF (R12 / AC1009, metric cm, Y-up)
// - Standalone Architectural SVG (with CSS, scale bar, and true-north compass)
// - RFC 7946 GeoJSON FeatureCollection
// - Wavefront 3D OBJ mesh (extruded walls, floor slabs, roof faces, furniture boxes)

import { deviceCentre, roomAreaM2 } from "./room-info";
import { FLOORPLAN_CSS, renderFloor, viewBoxFor, type Theme } from "./render";
import { buildRoofFaces } from "./roof-graph";
import type { Floor, Layout, Pt } from "./schema";

const fmt = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(2)) : 0);
const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function centroidOf(pts: readonly Pt[]): Pt {
  if (!pts.length) return [0, 0];
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}

function floorList(layout: Layout, floorKey?: string | null): [string, Floor][] {
  if (floorKey && layout.floors[floorKey]) return [[floorKey, layout.floors[floorKey]]];
  return Object.entries(layout.floors);
}

/** Export a floor (or all floors stacked with X offset) as standard ASCII AutoCAD DXF (AC1009 / R12). */
export function exportDxf(layout: Layout, floorKey?: string | null): string {
  const fls = floorList(layout, floorKey);
  const out: string[] = [
    "0", "SECTION", "2", "HEADER",
    "9", "$ACADVER", "1", "AC1009",
    "9", "$INSUNITS", "70", "5", // 5 = Centimeters
    "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
  ];

  const line = (layer: string, a: Pt, b: Pt, ox: number) => {
    out.push("0", "LINE", "8", layer, "10", String(fmt(a[0] + ox)), "20", String(fmt(-a[1])), "30", "0", "11", String(fmt(b[0] + ox)), "21", String(fmt(-b[1])), "31", "0");
  };
  const poly = (layer: string, pts: readonly Pt[], ox: number, closed = true) => {
    if (pts.length < 2) return;
    out.push("0", "POLYLINE", "8", layer, "66", "1", "70", closed ? "1" : "0");
    for (const p of pts) out.push("0", "VERTEX", "8", layer, "10", String(fmt(p[0] + ox)), "20", String(fmt(-p[1])), "30", "0");
    out.push("0", "SEQEND");
  };
  const circle = (layer: string, c: Pt, r: number, ox: number) => {
    out.push("0", "CIRCLE", "8", layer, "10", String(fmt(c[0] + ox)), "20", String(fmt(-c[1])), "30", "0", "40", String(fmt(r)));
  };
  const text = (layer: string, c: Pt, h: number, label: string, ox: number) => {
    const clean = label.replace(/[\r\n]+/g, " ").trim();
    if (!clean) return;
    out.push("0", "TEXT", "8", layer, "10", String(fmt(c[0] + ox)), "20", String(fmt(-c[1])), "30", "0", "40", String(fmt(h)), "1", clean);
  };

  let ox = 0;
  for (const [fk, f] of fls) {
    const vb = viewBoxFor(f, 0);
    if (f.outline.length >= 3) poly("OUTLINE", f.outline, ox);
    for (const r of f.rooms ?? []) {
      if (r.pts.length >= 3) {
        poly("ROOMS", r.pts, ox);
        const c = centroidOf(r.pts);
        const m2 = roomAreaM2(r.pts);
        text("LABELS", c, 18, `${r.name || r.id}${m2 ? ` (${m2} m2)` : ""}`, ox);
      }
    }
    for (const w of f.walls ?? []) line("WALLS", w.a, w.b, ox);
    for (const d of f.doors ?? []) {
      const lyr = d.kind === "window" || d.kind === "slit" || d.kind === "fullwindow" ? "WINDOWS" : "DOORS";
      line(lyr, d.a, d.b, ox);
    }
    for (const o of f.openings ?? []) line("DOORS", o.a, o.b, ox);
    for (const s of f.stairs ?? []) if (s.pts.length >= 3) poly("STAIRS", s.pts, ox);
    for (const fu of f.furniture ?? []) {
      const rad = ((fu.rot ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad), hw = (fu.w ?? 60) / 2, hh = (fu.h ?? 60) / 2;
      const corners: Pt[] = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([dx, dy]) => [fu.x + dx * cos - dy * sin, fu.y + dx * sin + dy * cos]);
      poly("FURNITURE", corners, ox);
    }
    for (const dev of f.devices ?? []) {
      const c = deviceCentre(dev);
      if (!c) continue;
      circle("DEVICES", c, 12, ox);
      text("DEVICES", [c[0] + 15, c[1]], 12, dev.name || dev.entity || dev.type, ox);
    }
    text("LABELS", [vb.x, vb.y - 30], 26, f.title || fk, ox);
    ox += Math.max(800, vb.w + 200);
  }

  out.push("0", "ENDSEC", "0", "EOF");
  return `${out.join("\n")}\n`;
}

/** Export a single floor as a standalone architectural SVG with embedded CSS, scale bar, and true-north compass. */
export function exportArchitecturalSvg(
  layout: Layout,
  floorKey: string,
  opts: { theme?: Theme; dark?: boolean } = {},
): string {
  const f = layout.floors[floorKey] ?? Object.values(layout.floors)[0];
  if (!f) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>`;
  const theme = opts.theme ?? "light";
  const dark = opts.dark ?? false;
  const vb = viewBoxFor(f, 80);
  const body = renderFloor(f, {
    scale: 1,
    showNames: true,
    theme,
    dark,
    colors: layout.colors,
    wallColors: layout.wallColors,
  });
  const north = Number.isFinite(layout.north) ? layout.north : 0;
  const cx = fmt(vb.x + vb.w - 46), cy = fmt(vb.y + 46);
  const sx = fmt(vb.x + 24), sy = fmt(vb.y + vb.h - 24);
  const title = escXml(f.title || floorKey);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(vb.x)} ${fmt(vb.y)} ${fmt(vb.w)} ${fmt(vb.h)}" width="${Math.round(vb.w)}" height="${Math.round(vb.h)}" data-theme="${theme}" data-mode="${dark ? "dark" : "light"}">
<title>${title}</title>
<style>${FLOORPLAN_CSS}svg{background:var(--fp-bg)}</style>
${body}
<g class="arch-hud" font-family="system-ui,sans-serif" fill="var(--fp-text)">
  <text x="${sx}" y="${fmt(vb.y + 34)}" font-size="22" font-weight="600">${title}</text>
  <g transform="translate(${sx},${sy})">
    <line x1="0" y1="0" x2="100" y2="0" stroke="var(--fp-text)" stroke-width="2"/>
    <line x1="0" y1="-5" x2="0" y2="5" stroke="var(--fp-text)" stroke-width="2"/>
    <line x1="100" y1="-5" x2="100" y2="5" stroke="var(--fp-text)" stroke-width="2"/>
    <text x="50" y="-8" text-anchor="middle" font-size="13">1 m</text>
  </g>
  <g transform="translate(${cx},${cy}) rotate(${fmt(north)})">
    <circle cx="0" cy="0" r="22" fill="var(--fp-bg)" fill-opacity="0.85" stroke="var(--fp-text)" stroke-width="1.5"/>
    <path d="M0 -18 L7 3 L0 -1 L-7 3 Z" fill="var(--fp-danger,#e44848)"/>
    <path d="M0 18 L6 5 L0 8 L-6 5 Z" fill="var(--fp-text)"/>
    <text x="0" y="-25" text-anchor="middle" font-size="11" font-weight="700">N</text>
  </g>
</g>
</svg>
`;
}

/** Export a floor (or full house) as RFC 7946 GeoJSON FeatureCollection (coordinates in metres, Y-up). */
export function exportGeoJson(layout: Layout, floorKey?: string | null): string {
  const fls = floorList(layout, floorKey);
  const toM = (p: Pt): [number, number] => [fmt(p[0] / 100), fmt(-p[1] / 100)];
  const ring = (pts: readonly Pt[]) => {
    const coords = pts.map(toM);
    if (coords.length && (coords[0][0] !== coords[coords.length - 1][0] || coords[0][1] !== coords[coords.length - 1][1])) {
      coords.push(coords[0]);
    }
    return coords;
  };

  const features: Record<string, unknown>[] = [];
  for (const [fk, f] of fls) {
    if (f.outline.length >= 3) {
      features.push({
        type: "Feature",
        properties: { category: "outline", floor: fk, title: f.title || fk },
        geometry: { type: "Polygon", coordinates: [ring(f.outline)] },
      });
    }
    for (const r of f.rooms ?? []) {
      if (r.pts.length < 3) continue;
      features.push({
        type: "Feature",
        properties: {
          category: "room",
          id: r.id,
          name: r.name,
          kind: r.kind ?? "room",
          area: r.area ?? null,
          areaM2: roomAreaM2(r.pts),
          floor: fk,
        },
        geometry: { type: "Polygon", coordinates: [ring(r.pts)] },
      });
    }
    for (const w of f.walls ?? []) {
      features.push({
        type: "Feature",
        properties: { category: "wall", id: w.id, kind: w.kind ?? "wall", floor: fk },
        geometry: { type: "LineString", coordinates: [toM(w.a), toM(w.b)] },
      });
    }
    for (const d of f.doors ?? []) {
      features.push({
        type: "Feature",
        properties: { category: "door", id: d.id, name: d.name ?? "", kind: d.kind ?? "door", floor: fk },
        geometry: { type: "LineString", coordinates: [toM(d.a), toM(d.b)] },
      });
    }
    for (const s of f.stairs ?? []) {
      if (s.pts.length < 3) continue;
      features.push({
        type: "Feature",
        properties: { category: "stairs", id: s.id, floor: fk },
        geometry: { type: "Polygon", coordinates: [ring(s.pts)] },
      });
    }
    for (const dev of f.devices ?? []) {
      const c = deviceCentre(dev);
      if (!c) continue;
      features.push({
        type: "Feature",
        properties: { category: "device", id: dev.id, name: dev.name ?? "", type: dev.type, entity: dev.entity ?? "", floor: fk },
        geometry: { type: "Point", coordinates: toM(c) },
      });
    }
  }

  return JSON.stringify({
    type: "FeatureCollection",
    properties: { generator: "ha-floorplan-studio", unit: "m", north: layout.north ?? 0 },
    features,
  }, null, 2);
}

/** Export the multi-floor house as a clean 3D Wavefront OBJ mesh (metres, Y-up) for Blender, SketchUp, FreeCAD, etc. */
export function exportObj3d(layout: Layout): string {
  const lines: string[] = [
    "# Floorplan Studio 3D OBJ Export (units: metres, Y-up)",
    `# North: ${layout.north ?? 0} deg`,
  ];
  let vIdx = 0;
  const addV = (xCm: number, yCm: number, zCm: number) => {
    // Plan (x, y) -> 3D (x, elevation, y) in metres
    lines.push(`v ${fmt(xCm / 100)} ${fmt(yCm / 100)} ${fmt(zCm / 100)}`);
    return ++vIdx;
  };
  const addWallQuad = (a: Pt, b: Pt, y0: number, y1: number) => {
    const i1 = addV(a[0], y0, a[1]);
    const i2 = addV(b[0], y0, b[1]);
    const i3 = addV(b[0], y1, b[1]);
    const i4 = addV(a[0], y1, a[1]);
    lines.push(`f ${i1} ${i2} ${i3} ${i4}`);
  };
  const addPoly = (pts: readonly Pt[], y: number) => {
    if (pts.length < 3) return;
    const ids = pts.map((p) => addV(p[0], y, p[1]));
    lines.push(`f ${ids.join(" ")}`);
  };

  let curElev = 0;
  for (const [fk, f] of Object.entries(layout.floors)) {
    const wh = f.height ?? 260;
    const elev = curElev;
    lines.push(`o floor_${fk.replace(/[^a-zA-Z0-9_-]/g, "_")}`);

    // Rooms (floor slabs + wall edges)
    for (const r of f.rooms ?? []) {
      if (r.pts.length < 3) continue;
      lines.push(`g room_${(r.id || r.name || "r").replace(/[^a-zA-Z0-9_-]/g, "_")}`);
      addPoly(r.pts, elev);
      const rWh = r.height ?? wh;
      for (let i = 0; i < r.pts.length; i++) {
        const k = r.wk?.[i] ?? "wall";
        if (k === "none" || k === "boundary" || k === "edge") continue;
        const h = k === "parapet" ? Math.min(110, rWh) : k === "fence" || k === "hedge" ? Math.min(150, rWh) : rWh;
        addWallQuad(r.pts[i], r.pts[(i + 1) % r.pts.length], elev, elev + h);
      }
    }

    // Free walls
    if ((f.walls ?? []).length) {
      lines.push(`g walls_${fk}`);
      for (const w of f.walls ?? []) {
        const h = w.height ?? (w.kind === "parapet" ? 110 : w.kind === "fence" || w.kind === "hedge" ? 150 : wh);
        addWallQuad(w.a, w.b, elev, elev + h);
      }
    }

    // Roof faces
    if (f.roof) {
      lines.push(`g roof_${fk}`);
      const addRoofFaces = (pts: readonly Pt[], rf: NonNullable<Floor["roof"]>) => {
        const faces = buildRoofFaces([...pts], rf.ridges ?? [], rf.hips ?? [], elev, elev + (rf.ridgeHeight ?? 180));
        if (faces.length) {
          for (const face of faces) {
            if (face.pts.length < 3) continue;
            const ids = face.pts.map((p) => addV(p[0], p[2], p[1]));
            lines.push(`f ${ids.join(" ")}`);
          }
        } else {
          addPoly(pts, elev + (rf.ridgeHeight ?? 20));
        }
      };
      let hadRoomRoof = false;
      for (const r of f.rooms ?? []) {
        if (r.roof && r.pts.length >= 3) { hadRoomRoof = true; addRoofFaces(r.pts, r.roof); }
      }
      if (!hadRoomRoof && f.outline.length >= 3) addRoofFaces(f.outline, f.roof);
    }

    curElev = elev + wh + (f.slab ?? 25);
  }

  return `${lines.join("\n")}\n`;
}

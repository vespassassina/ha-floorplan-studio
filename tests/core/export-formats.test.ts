import { describe, expect, it } from "vitest";
import { exportArchitecturalSvg, exportDxf, exportGeoJson, exportObj3d } from "../../src/core/export-formats";
import type { Layout } from "../../src/core/schema";

function sampleLayout(): Layout {
  return {
    version: 2,
    unit: "cm",
    north: 135,
    floors: {
      ground: {
        title: "Ground",
        height: 260,
        outline: [[0, 0], [600, 0], [600, 400], [0, 400]],
        rooms: [
          { id: "r-living", name: "Living", area: "living", kind: "room", pts: [[0, 0], [300, 0], [300, 400], [0, 400]], wk: ["wall", "wall", "wall", "wall"] },
          { id: "r-kitchen", name: "Kitchen", area: "kitchen", kind: "room", pts: [[300, 0], [600, 0], [600, 400], [300, 400]], wk: ["wall", "wall", "wall", "wall"] },
        ],
        walls: [{ id: "w-1", a: [100, 100], b: [200, 100], kind: "wall" }],
        stairs: [{ id: "s-1", name: "Main stairs", shape: "straight", steps: 14, rot: 0, pts: [[240, 20], [290, 20], [290, 180], [240, 180]] }],
        doors: [
          { id: "d-1", name: "Hall door", kind: "door", a: [300, 160], b: [300, 250] },
          { id: "d-2", name: "Front window", kind: "window", a: [80, 0], b: [200, 0] },
        ],
        openings: [],
        extras: [],
        devices: [
          { id: "dev-1", type: "light", entity: "light.living", name: "Living Lamp", x: 150, y: 200 },
        ],
        furniture: [
          { id: "f-1", symbol: "sofa", x: 120, y: 300, rot: 0, w: 200, h: 90 },
        ],
        unlinked: [],
      },
      roof: {
        title: "Roof",
        roof: { shape: "flat", pitch: 0 },
        outline: [[0, 0], [600, 0], [600, 400], [0, 400]],
        rooms: [
          {
            id: "r-roof",
            name: "Main roof",
            area: "roof",
            kind: "room",
            pts: [[0, 0], [600, 0], [600, 400], [0, 400]],
            wk: ["wall", "wall", "wall", "wall"],
            roof: { shape: "flat", pitch: 0, ridgeHeight: 200 },
          },
        ],
        walls: [],
        stairs: [],
        doors: [],
        openings: [],
        extras: [],
        devices: [],
        furniture: [],
        unlinked: [],
      },
    },
    catalog: [],
  };
}

describe("S160 plan exporters (DXF, SVG, GeoJSON, OBJ)", () => {
  it("exports valid AutoCAD ASCII DXF with standard architectural layers", () => {
    const dxf = exportDxf(sampleLayout(), "ground");
    expect(dxf).toContain("$ACADVER\n1\nAC1009");
    expect(dxf).toContain("$INSUNITS\n70\n5");
    expect(dxf).toContain("OUTLINE");
    expect(dxf).toContain("ROOMS");
    expect(dxf).toContain("DOORS");
    expect(dxf).toContain("WINDOWS");
    expect(dxf).toContain("DEVICES");
    expect(dxf).toContain("LABELS");
    expect(dxf).toContain("Living");
    expect(dxf.trim().endsWith("EOF")).toBe(true);
  });

  it("exports standalone architectural SVG with CSS, 1 m scale bar, and true-north compass", () => {
    const svg = exportArchitecturalSvg(sampleLayout(), "ground");
    expect(svg.startsWith('<?xml version="1.0"')).toBe(true);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain("<style>");
    expect(svg).toContain("1 m");
    expect(svg).toContain("rotate(135)");
    expect(svg).toContain("Ground");
    expect(svg.trim().endsWith("</svg>")).toBe(true);
  });

  it("exports valid RFC 7946 GeoJSON FeatureCollection with rooms, doors, and devices", () => {
    const raw = exportGeoJson(sampleLayout(), "ground");
    const fc = JSON.parse(raw) as { type: string; features: Array<{ properties: { category: string; name?: string } }> };
    expect(fc.type).toBe("FeatureCollection");
    const cats = new Set(fc.features.map((f) => f.properties.category));
    expect(cats.has("room")).toBe(true);
    expect(cats.has("door")).toBe(true);
    expect(cats.has("device")).toBe(true);
    expect(fc.features.some((f) => f.properties.name === "Living")).toBe(true);
  });

  it("exports Wavefront 3D OBJ with vertices, faces, floor groups, and roof geometry", () => {
    const obj = exportObj3d(sampleLayout());
    expect(obj).toContain("# Floorplan Studio 3D OBJ");
    expect(obj).toContain("o floor_ground");
    expect(obj).toContain("g room_r-living");
    expect(obj).toContain("g roof_roof");
    const vCount = obj.split("\n").filter((l) => l.startsWith("v ")).length;
    const fCount = obj.split("\n").filter((l) => l.startsWith("f ")).length;
    expect(vCount).toBeGreaterThan(20);
    expect(fCount).toBeGreaterThan(10);
  });

  it("handles an empty floor safely across all exporters", () => {
    const empty: Layout = {
      version: 2,
      unit: "cm",
      north: 0,
      floors: {
        empty: { title: "Empty", outline: [], rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [] },
      },
      catalog: [],
    };
    expect(exportDxf(empty, "empty")).toContain("EOF");
    expect(exportArchitecturalSvg(empty, "empty")).toContain("</svg>");
    expect(JSON.parse(exportGeoJson(empty, "empty")).features).toEqual([]);
    expect(exportObj3d(empty)).toContain("# Floorplan Studio 3D OBJ");
  });
});

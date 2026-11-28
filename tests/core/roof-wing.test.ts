import { describe, it, expect } from "vitest";
import { defaultRoofTop, ridgeHandlesOf, wingRoofGeometry, roofElevationAt } from "../../src/core/roof-wing";
import { buildScene } from "../../src/core/scene";
import { renderFloor } from "../../src/core/render";
import { roomRoofProblem, type Floor, type Pt } from "../../src/core/schema";

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

describe("S101: per-wing editable roofs", () => {
  it("generates default ridge topPts and groups coincident hip peaks into 2 draggable handles", () => {
    const poly = rect(0, 0, 800, 300);
    const hipTop = defaultRoofTop(poly, "hip");
    expect(hipTop).toHaveLength(4);
    const handles = ridgeHandlesOf(hipTop);
    expect(handles).toHaveLength(2);
    expect(handles[0].indices).toHaveLength(2);
    expect(handles[1].indices).toHaveLength(2);

    const flat = wingRoofGeometry(poly, { shape: "flat" });
    expect(flat.handles).toHaveLength(0);
    expect(flat.ridges).toHaveLength(0);
  });

  it("validates Room.roof in roomRoofProblem", () => {
    const poly = rect(0, 0, 400, 300);
    expect(roomRoofProblem({ shape: "hip", pitch: 35, height: 140, color: "#9e4b34", wallHeight: 50, topPts: defaultRoofTop(poly, "hip") }, 4)).toBeNull();
    expect(roomRoofProblem({ shape: "hip", topPts: [[0, 0], [1, 1]] }, 4)).not.toBeNull();
    expect(roomRoofProblem({ shape: "cone" as never })).not.toBeNull();
    expect(roomRoofProblem({ shape: "gable", height: 999 })).not.toBeNull();
  });

  it("builds per-wing 3D lofts, ridge caps, auto-seated fixtures, and solar-panel ref.entity", () => {
    const northPts = rect(0, 0, 800, 300);
    const customTop: Pt[] = [[120, 150], [680, 150], [680, 150], [120, 150]];
    const floor: Floor = {
      title: "Roof",
      outline: rect(0, 0, 800, 600),
      owk: ["none", "none", "none", "none"],
      roof: { shape: "hip", pitch: 35, color: "#9e4b34", wallHeight: 0 },
      rooms: [
        { id: "w1", name: "North", area: "", kind: "room", pts: northPts, wk: ["none", "none", "none", "none"], roof: { shape: "hip", height: 150, topPts: customTop } },
        { id: "w2", name: "Flat", area: "", kind: "terrace", pts: rect(0, 300, 800, 300), wk: ["none", "none", "none", "none"], roof: { shape: "flat", color: "#888888" } },
      ],
      walls: [], stairs: [], doors: [], openings: [], extras: [], devices: [], unlinked: [],
      furniture: [
        { id: "sp1", symbol: "solar-panel", x: 400, y: 150, w: 200, h: 100, rot: 0, entity: "sensor.solar_kw" },
      ],
    } as unknown as Floor;

    // Elevation at the ridge centre should equal peak (150 cm)
    expect(roofElevationAt(floor, [400, 150])).toBe(150);
    // Elevation on the flat wing should equal flat slab top (14 cm)
    expect(roofElevationAt(floor, [400, 450])).toBe(14);

    const scene = buildScene(floor);
    const loft = scene.solids.find((s) => s.id === "roof:wing:0:hip");
    expect(loft?.shape.type).toBe("loft");
    if (loft?.shape.type === "loft") {
      expect(loft.shape.z1).toBe(150);
      expect(loft.shape.top).toEqual(customTop);
    }
    expect(scene.solids.some((s) => s.id === "roof:wing:0:ridge:0")).toBe(true);
    expect(scene.solids.some((s) => s.id === "roof:wing:1:flat")).toBe(true);

    // Solar panel auto-seated at ridge elevation and carries ref.entity for 3D kW badge
    const sp = scene.solids.find((s) => s.kind === "furniture" && s.tag === "solar-panel");
    expect(sp?.ref.entity).toBe("sensor.solar_kw");
    if (sp?.shape.type === "prism") expect(sp.shape.z0).toBeGreaterThanOrEqual(140);

    // 2D render draws per-wing roof surface + ridge/hip lines
    const svg = renderFloor(floor, { scale: 1 });
    expect(svg).toContain('data-roof="hip"');
    expect(svg).toContain('data-roof="flat"');
    expect(svg).toContain('class="roof-ridge"');
  });
});

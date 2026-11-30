import { describe, it, expect } from "vitest";
import { addHipPoint, addRidgePoint, buildRoofFaces, offsetOutline, removeHipPoint, removeRidgePoint, resolvedRoofLines, seedDefaultRoofGraph, toggleRidgeEdge } from "../../src/core/roof-graph";
import { buildScene } from "../../src/core/scene";
import { renderFloor } from "../../src/core/render";
import { faceTriangles } from "../../src/card/three/mesh";
import { applyShape } from "../../src/editor/draw";
import { validate, type Floor, type Layout, type Pt } from "../../src/core/schema";
import { migrate } from "../../src/core/migrate";

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

describe("S104: planar roof graph (spine ridges + hips), attic toggle, and 3D face mesh", () => {
  it("extracts exact 3D sloped pyramid & side faces from a perimeter + L-ridge + hip corner lines, skipping flat sections", () => {
    const outline = rect(0, 0, 1000, 800);
    // Simple hip roof: central ridge from (250,400) to (750,400) with 4 hip lines to the 4 corners -> 4 faces (2 triangles, 2 trapezoids)
    const ridges = [{ a: [250, 400] as Pt, b: [750, 400] as Pt }];
    const hips = [
      { a: [250, 400] as Pt, b: [0, 0] as Pt },
      { a: [250, 400] as Pt, b: [0, 800] as Pt },
      { a: [750, 400] as Pt, b: [1000, 0] as Pt },
      { a: [750, 400] as Pt, b: [1000, 800] as Pt },
    ];
    const faces = buildRoofFaces(outline, ridges, hips, 40, 180);
    expect(faces).toHaveLength(4);
    for (const fc of faces) {
      const zs = fc.pts.map((p) => p[2]);
      expect(Math.min(...zs)).toBe(40);
      expect(Math.max(...zs)).toBe(220);
      const tris = { position: [] as number[], normal: [] as number[] };
      expect(faceTriangles(fc.pts, tris)).toBe(true);
      expect(tris.position.length).toBeGreaterThanOrEqual(18); // double-sided
    }

    // Flat section excludes any face whose centroid falls inside it
    const withFlat = buildRoofFaces(outline, ridges, hips, 40, 180, [rect(0, 400, 1000, 400)]);
    expect(withFlat.length).toBeLessThan(4);
  });

  it("builds 3D face solids when roof.ridges is present and hides the shell when showCover is false", () => {
    const floor: Floor = {
      title: "Roof",
      outline: rect(0, 0, 1000, 800),
      owk: ["none", "none", "none", "none"],
      roof: {
        shape: "hip",
        wallHeight: 30,
        ridgeHeight: 200,
        color: "#7a4a38",
        ridges: [{ a: [250, 400], b: [750, 400] }],
        hips: [
          { a: [250, 400], b: [0, 0] },
          { a: [250, 400], b: [0, 800] },
          { a: [750, 400], b: [1000, 0] },
          { a: [750, 400], b: [1000, 800] },
        ],
      },
      rooms: [
        { id: "attic1", name: "Storage", area: "", kind: "room", pts: rect(200, 200, 600, 400), wk: ["wall", "wall", "wall", "wall"] },
      ],
      walls: [], stairs: [], doors: [], openings: [], extras: [], furniture: [],
      devices: [{ id: "l1", type: "light", entity: "light.attic", label: "Attic light", x: 500, y: 400 }],
      unlinked: [],
    } as unknown as Floor;

    // Validate schema
    const layout: Layout = { version: 2, name: "Test", scale: 1, north: 0, floor: "roof", order: ["roof"], floors: { roof: floor } } as unknown as Layout;
    const v = validate(layout);
    expect(v.ok ? [] : v.errors).toEqual([]);

    // Default showCover = true: roof face solids + ridge cap + attic light
    const scOn = buildScene(floor);
    expect(scOn.solids.filter((s) => s.shape.type === "face")).toHaveLength(4);
    expect(scOn.solids.some((s) => s.id === "roof:spine:0")).toBe(true);
    expect(scOn.solids.some((s) => s.kind === "device" && s.ref.entity === "light.attic")).toBe(true);

    // 2D render draws graph surface + spine/hips
    const svgOn = renderFloor(floor, { scale: 1 });
    expect(svgOn).toContain('data-roof="graph"');

    // showCover = false: hides roof shell so attic storage room & light are open in 3D
    const openFloor: Floor = { ...floor, roof: { ...floor.roof!, showCover: false } };
    const scOff = buildScene(openFloor);
    expect(scOff.solids.filter((s) => s.shape.type === "face")).toHaveLength(0);
    expect(scOff.solids.some((s) => s.kind === "wall")).toBe(true);
    expect(scOff.solids.some((s) => s.kind === "device" && s.ref.entity === "light.attic")).toBe(true);
  });

  it("supports drawing spine (ridge) and hip lines via applyShape", () => {
    const base: Floor = {
      title: "Roof", outline: rect(0, 0, 800, 600), owk: ["none", "none", "none", "none"],
      roof: { shape: "hip", ridgeHeight: 180 },
      rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], furniture: [], devices: [], unlinked: [],
    } as unknown as Floor;
    const r1 = applyShape(base, "roof", { kind: "ridge", wall: "wall", pts: [[200, 200], [600, 200], [600, 450]] });
    expect(r1.floor.roof?.ridges).toHaveLength(2);
    const r2 = applyShape(r1.floor, "roof", { kind: "hip", wall: "wall", pts: [[200, 200], [0, 0]] });
    expect(r2.floor.roof?.hips).toHaveLength(1);
  });

  it("drops mismatched owc on migrate so a roof floor whose outline changed still validates", () => {
    const broken = {
      version: 2, name: "Test", scale: 1, north: 0, floor: "roof", order: ["roof"],
      floors: {
        roof: {
          title: "Roof",
          outline: [[0, 0], [500, 0], [500, 300], [800, 300], [800, 600], [0, 600]],
          owc: ["#ffffff", null, null, null], // wrong length (4 vs 6)
          roof: { shape: "hip" },
          rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], furniture: [], devices: [], unlinked: [],
        },
      },
    };
    const migrated = migrate(broken);
    expect(migrated.floors.roof.owc).toBeUndefined();
    const v = validate(migrated);
    expect(v.ok ? [] : v.errors).toEqual([]);
  });

  it("S106: seeds 2 red ridge + 4 orange hip points and builds exact 6-face L-shaped roof via addRidgePoint/addHipPoint", () => {
    // 1. Default 4-sided rectangular hip roof seed
    const box = rect(0, 0, 1000, 600);
    const seed = seedDefaultRoofGraph(box);
    expect(seed.ridgePts).toHaveLength(2);
    expect(seed.ridgeEdges).toEqual([[0, 1]]);
    expect(seed.hipPts).toHaveLength(4);
    const seedLines = resolvedRoofLines({ shape: "hip", ...seed });
    expect(seedLines.ridges).toHaveLength(1);
    expect(seedLines.hips).toHaveLength(4);
    expect(buildRoofFaces(box, seedLines.ridges, seedLines.hips, 0, 180, [], seedLines.ridgePts)).toHaveLength(4);

    // 2. L-shaped roof with L-shaped ridge + 6 corner hip points (including inner valley corner)
    const lOutline: Pt[] = [[0, 0], [1000, 0], [1000, 400], [400, 400], [400, 1000], [0, 1000]];
    const rf: NonNullable<Floor["roof"]> = { shape: "hip", ridgeHeight: 200, wallHeight: 0 };
    addRidgePoint(rf, [200, 200]); // R0 (L corner)
    addRidgePoint(rf, [800, 200]); // R1 (connects to R0)
    addRidgePoint(rf, [200, 800]); // R2 (nearest is R0 -> forms L-shaped ridge!)
    expect(rf.ridgeEdges).toEqual([[0, 1], [0, 2]]);
    for (const c of lOutline) addHipPoint(rf, lOutline, c);
    expect(rf.hipPts).toHaveLength(6);

    const floor: Floor = {
      title: "L-Roof", outline: lOutline, owk: lOutline.map(() => "none"), roof: rf,
      rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], furniture: [], devices: [], unlinked: [],
    } as unknown as Floor;
    const layout: Layout = { version: 2, name: "L-Roof", scale: 1, north: 0, floor: "roof", order: ["roof"], floors: { roof: floor } } as unknown as Layout;
    const vr = validate(layout);
    expect(vr.ok ? [] : vr.errors).toEqual([]);

    const sc = buildScene(floor);
    expect(sc.solids.filter((s) => s.shape.type === "face")).toHaveLength(6);
    const svg = renderFloor(floor, { scale: 1 });
    expect(svg).toContain("#e05252"); // thicker red ridge
    expect(svg).toContain("#f59e0b"); // orange hips

    // 3. Remove points cleanly re-indexes edges
    removeRidgePoint(rf, 1);
    expect(rf.ridgePts).toHaveLength(2);
    expect(rf.ridgeEdges).toEqual([[0, 1]]);
    removeHipPoint(rf, 0);
    expect(rf.hipPts).toHaveLength(5);
  });

  it("S107: offsetOutline expands an L-shaped perimeter outward by exact overhang cm and toggleRidgeEdge links/unlinks ridges", () => {
    const lPoly: Pt[] = [[0, 0], [1000, 0], [1000, 400], [400, 400], [400, 1000], [0, 1000]];
    const expanded = offsetOutline(lPoly, 40);
    expect(expanded).toEqual([
      [-40, -40],
      [1040, -40],
      [1040, 440],
      [440, 440],
      [440, 1040],
      [-40, 1040],
    ]);

    // Empty roof floor (ridgePts: []) produces NO auto-generated roof solids or ridge lines
    const emptyRoof: Floor = {
      title: "Roof", outline: expanded, owk: expanded.map(() => "none"),
      roof: { shape: "hip", overhang: 40, ridgeHeight: 180, ridgePts: [], ridgeEdges: [], hipPts: [] },
      rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], furniture: [], devices: [], unlinked: [],
    } as unknown as Floor;
    expect(buildScene(emptyRoof).solids.filter((s) => s.tag === "roof")).toHaveLength(0);
    expect(renderFloor(emptyRoof, { scale: 1 })).not.toContain('class="roof-ridge"');

    // toggleRidgeEdge links & unlinks two ridge points directly
    const rf: NonNullable<Floor["roof"]> = { shape: "hip", ridgePts: [[200, 200], [800, 200], [200, 800]], ridgeEdges: [[0, 1]] };
    expect(toggleRidgeEdge(rf, 0, 2)).toBe(true);
    expect(rf.ridgeEdges).toEqual([[0, 1], [0, 2]]);
    expect(toggleRidgeEdge(rf, 2, 0)).toBe(false);
    expect(rf.ridgeEdges).toEqual([[0, 1]]);
  });
});

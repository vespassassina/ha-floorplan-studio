import { describe, expect, it } from "vitest";
import { buildHomeGraph, exportGraphDot, exportGraphJson, exportGraphMermaid, exportGraphMl } from "../../src/core/home-graph";
import type { Layout } from "../../src/core/schema";

function multiFloorLayout(): Layout {
  return {
    version: 2,
    unit: "cm",
    north: 0,
    floors: {
      ground: {
        title: "Ground",
        outline: [[0, 0], [600, 0], [600, 400], [0, 400]],
        rooms: [
          { id: "r-living", name: "Living & Lounge", area: "living", kind: "room", pts: [[0, 0], [300, 0], [300, 400], [0, 400]], wk: ["wall", "wall", "wall", "wall"] },
          { id: "r-kitchen", name: "Kitchen", area: "kitchen", kind: "room", pts: [[300, 0], [600, 0], [600, 400], [300, 400]], wk: ["wall", "wall", "wall", "wall"] },
        ],
        walls: [],
        stairs: [{ id: "st-1", name: "Stairs", shape: "straight", steps: 14, rot: 0, pts: [[20, 20], [100, 20], [100, 160], [20, 160]] }],
        doors: [
          { id: "d-1", name: "Kitchen Door", kind: "door", a: [300, 160], b: [300, 250] },
        ],
        openings: [],
        extras: [],
        devices: [
          { id: "dev-l1", type: "light", entity: "light.living", name: "Living Light", x: 150, y: 200, bound: "switch.living", power: "switch.coffee" },
          { id: "dev-sw1", type: "switch", entity: "switch.living", name: "Wall Switch", x: 260, y: 200 },
          { id: "dev-pl1", type: "plug", entity: "switch.coffee", name: "Coffee Plug", x: 450, y: 200 },
        ],
        furniture: [],
        unlinked: [],
      },
      first: {
        title: "First",
        outline: [[0, 0], [600, 0], [600, 400], [0, 400]],
        rooms: [
          { id: "r-bed", name: "Bedroom", area: "bedroom", kind: "room", pts: [[0, 0], [300, 0], [300, 400], [0, 400]], wk: ["wall", "wall", "wall", "wall"] },
        ],
        walls: [],
        stairs: [{ id: "st-2", name: "Stairs", shape: "straight", steps: 14, rot: 0, pts: [[25, 25], [105, 25], [105, 165], [25, 165]] }],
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

describe("S160 Spatial & Semantic Home Graph", () => {
  it("infers room/device nodes, door passages, multi-floor stairs, containment, control, and power edges", () => {
    const g = buildHomeGraph(multiFloorLayout());

    expect(g.stats.floors).toBe(2);
    expect(g.stats.rooms).toBe(3);
    expect(g.stats.devices).toBe(3);
    expect(g.stats.passages).toBe(1);
    expect(g.stats.stairs).toBe(1);
    expect(g.stats.contains).toBe(3);
    expect(g.stats.control).toBe(1);
    expect(g.stats.power).toBe(1);

    const passage = g.edges.find((e) => e.kind === "passage");
    expect(passage).toBeDefined();
    expect(new Set([passage!.from, passage!.to])).toEqual(new Set(["room:ground:r-living", "room:ground:r-kitchen"]));

    const stair = g.edges.find((e) => e.kind === "stairs");
    expect(stair).toBeDefined();
    expect(new Set([stair!.from, stair!.to])).toEqual(new Set(["room:ground:r-living", "room:first:r-bed"]));

    const ctrl = g.edges.find((e) => e.kind === "control");
    expect(ctrl).toBeDefined();
    expect(ctrl!.from).toBe("dev:ground:dev-sw1");
    expect(ctrl!.to).toBe("dev:ground:dev-l1");

    const pwr = g.edges.find((e) => e.kind === "power");
    expect(pwr).toBeDefined();
    expect(pwr!.from).toBe("dev:ground:dev-pl1");
    expect(pwr!.to).toBe("dev:ground:dev-l1");
  });

  it("exports JSON, Mermaid, Graphviz DOT, and XML-escaped GraphML", () => {
    const g = buildHomeGraph(multiFloorLayout());

    const json = JSON.parse(exportGraphJson(g)) as { nodes: unknown[]; edges: unknown[]; stats: { rooms: number } };
    expect(json.stats.rooms).toBe(3);
    expect(json.nodes.length).toBe(6);

    const mmd = exportGraphMermaid(g);
    expect(mmd).toContain("flowchart LR");
    expect(mmd).toContain("subgraph");
    expect(mmd).toContain("Kitchen Door");

    const dot = exportGraphDot(g);
    expect(dot).toContain("digraph HomeGraph");
    expect(dot).toContain("Kitchen Door");

    const gml = exportGraphMl(g);
    expect(gml).toContain("<graphml ");
    expect(gml).toContain("Living &amp; Lounge");
    expect(gml.trim().endsWith("</graphml>")).toBe(true);
  });
});

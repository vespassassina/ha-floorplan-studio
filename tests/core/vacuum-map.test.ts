import { describe, it, expect } from "vitest";
import { MAX_VACUUM_TRAIL_PTS, parseMapPt, projectVacuumPt, vacuumLiveAt } from "../../src/core/vacuum-map";
import { renderFloor, type StateOverlay } from "../../src/core/render";
import { liveOf } from "../../src/core/live";
import { vacuumMapProblem, type Device, type Floor, type Pt } from "../../src/core/schema";

const sq = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes, last_changed: "2026-11-28T12:00:00Z" });

describe("S103: Dreame vacuum live position & cleaning trail", () => {
  it("parses {x,y} and [x,y] coordinates and projects via 2-point similarity transform (scale + 90° rotation + translation)", () => {
    expect(parseMapPt({ x: 100, y: 200 })).toEqual([100, 200]);
    expect(parseMapPt([300, -50])).toEqual([300, -50]);
    expect(parseMapPt({ x: NaN, y: 0 })).toBeNull();

    // Map axis +X (1000 units) maps to plan +Y (200 cm) -> 90 deg rotation, scale 0.2, origin at (100, 100)
    const cal = { m1: [0, 0] as Pt, p1: [100, 100] as Pt, m2: [1000, 0] as Pt, p2: [100, 300] as Pt };
    expect(projectVacuumPt([500, 0], [0, 0], cal)).toEqual([100, 200]);
    expect(projectVacuumPt([0, 500], [0, 0], cal)).toEqual([0, 100]);
  });

  it("falls back to charger_position anchored at dock when 2-point cal is omitted", () => {
    expect(projectVacuumPt([1500, 2000], [200, 300], undefined, [1000, 1000])).toEqual([250, 200]);
  });

  it("validates vacuumMap in vacuumMapProblem", () => {
    expect(vacuumMapProblem({ camera: "camera.dreame_map", mapId: "Ground", showTrail: true, cal: { m1: [0, 0], p1: [10, 10], m2: [100, 0], p2: [50, 10] } })).toBeNull();
    expect(vacuumMapProblem({ camera: "not-an-entity" })).not.toBeNull();
    expect(vacuumMapProblem({ camera: "camera.dreame_map", cal: { m1: [0, 0] } })).not.toBeNull();
  });

  it("computes live position & decimated trail, respects map_id and docked state, and renders in 2D and 3D", () => {
    const vac: Device = {
      id: "v1", type: "vacuum", entity: "vacuum.dreame", name: "Dreame", x: 100, y: 100,
      vacuumMap: {
        camera: "camera.dreame_map",
        mapId: "Ground",
        cal: { m1: [0, 0], p1: [100, 100], m2: [1000, 0], p2: [300, 100] },
      },
    };
    const bigPath = Array.from({ length: 500 }, (_, k) => ({ x: k * 2, y: k }));
    const state: StateOverlay = {
      "vacuum.dreame": st("cleaning"),
      "camera.dreame_map": st("idle", {
        map_name: "Ground",
        charger_position: { x: 0, y: 0 },
        vacuum_position: { x: 1000, y: 500 },
        path: bigPath,
      }),
    };

    const res = vacuumLiveAt(vac, state);
    expect(res.pos).toEqual([300, 200]);
    expect(res.trail.length).toBeLessThanOrEqual(MAX_VACUUM_TRAIL_PTS);
    expect(res.trail.length).toBeGreaterThan(100);

    // Wrong floor map_name -> suppressed
    const wrongFloor: StateOverlay = { ...state, "camera.dreame_map": st("idle", { map_name: "First", vacuum_position: { x: 1000, y: 500 }, path: bigPath }) };
    expect(vacuumLiveAt(vac, wrongFloor)).toEqual({ pos: null, trail: [] });

    // Docked -> stays at dock (pos null)
    const docked: StateOverlay = { ...state, "vacuum.dreame": st("docked") };
    expect(vacuumLiveAt(vac, docked).pos).toBeNull();

    // 2D SVG includes vac-trail polyline and moves icon to (300, 200)
    const floor: Floor = {
      title: "Ground", outline: sq(0, 0, 600, 600), owk: ["wall", "wall", "wall", "wall"],
      rooms: [{ id: "r1", name: "Living", area: "", kind: "room", pts: sq(0, 0, 600, 600), wk: ["wall", "wall", "wall", "wall"] }],
      walls: [], stairs: [], doors: [], openings: [], extras: [], furniture: [], devices: [vac], unlinked: [],
    } as unknown as Floor;
    const svg = renderFloor(floor, { scale: 1, state });
    expect(svg).toContain('class="vac-trail" data-vt="0"');
    expect(svg).toContain("translate(288 188)"); // 300 - 12, 200 - 12

    // 3D LiveDevice carries live `at: [300, 200]`
    const live = liveOf(floor, { scale: 1, state }, Date.now());
    expect(live.devices[0]?.at).toEqual([300, 200]);
  });
});

import { describe, expect, it } from "vitest";
import {
  extractPathPoints,
  MAX_VACUUM_TRAIL_PTS,
  parseMapAngle,
  parseMapPt,
  projectVacuumAngle,
  projectVacuumPt,
  recordVacuumTrail,
  renderFloor,
  vacuumLiveAt,
  vacuumMapName,
  type Device,
  type Floor,
  type Pt,
} from "../../src/core";

const baseVac = (extra: Partial<NonNullable<Device["vacuumMap"]>> = {}): Device => ({
  id: "vac-1",
  type: "vacuum",
  entity: "vacuum.dreame",
  x: 100,
  y: 200,
  vacuumMap: {
    camera: "camera.dreame_map",
    showTrail: true,
    ...extra,
  },
});

describe("S142 Dreame vacuum map parsing, projection & live trail", () => {
  it("parses coordinates and heading angles from Dreame/Valetudo shapes", () => {
    expect(parseMapPt([120, -45])).toEqual([120, -45]);
    expect(parseMapPt({ x: "300", y: 400, a: -90 })).toEqual([300, 400]);
    expect(parseMapPt({ x: NaN, y: 10 })).toBeNull();
    expect(parseMapAngle({ x: 0, y: 0, a: -90 })).toBe(270);
    expect(parseMapAngle({ phi: 45 })).toBe(45);
    expect(parseMapAngle([1, 2])).toBeNull();
  });

  it("extracts flat, nested-object, and multi-segment path points", () => {
    expect(extractPathPoints({ path: [[0, 0], [100, 200]] })).toEqual([[0, 0], [100, 200]]);
    expect(extractPathPoints({ path: { path: [{ x: 10, y: 20 }, { x: 30, y: 40 }] } })).toEqual([[10, 20], [30, 40]]);
    expect(extractPathPoints({ path_points: [[[1, 2], [3, 4]], [[5, 6]]] })).toEqual([[1, 2], [3, 4], [5, 6]]);
  });

  it("projects coordinates and heading via 2-point similarity calibration", () => {
    // 90 deg CW rotation from map (mm) to plan (cm), scale 0.1
    const cal = { m1: [0, 0] as Pt, p1: [100, 200] as Pt, m2: [1000, 0] as Pt, p2: [100, 300] as Pt };
    expect(projectVacuumPt([0, 0], [100, 200], cal)).toEqual([100, 200]);
    expect(projectVacuumPt([1000, 0], [100, 200], cal)).toEqual([100, 300]);
    expect(projectVacuumPt([0, 1000], [100, 200], cal)).toEqual([0, 200]);
    expect(projectVacuumAngle(0, cal)).toBeCloseTo(90, 5);
    expect(projectVacuumAngle(90, cal)).toBeCloseTo(180, 5);
  });

  it("records live trail in memory when camera exposes no path and clears when docked", () => {
    const cache = new Map<string, Pt[]>();
    expect(recordVacuumTrail(cache, "vac-1", [100, 200], "cleaning")).toEqual([[100, 200]]);
    // micro-jitter (< 15 cm) ignored
    expect(recordVacuumTrail(cache, "vac-1", [105, 205], "cleaning")).toEqual([[100, 200]]);
    expect(recordVacuumTrail(cache, "vac-1", [140, 200], "cleaning")).toEqual([[100, 200], [140, 200]]);
    expect(recordVacuumTrail(cache, "vac-1", [100, 200], "docked")).toEqual([]);
    expect(cache.has("vac-1")).toBe(false);
    // caps at MAX_VACUUM_TRAIL_PTS
    for (let i = 0; i < MAX_VACUUM_TRAIL_PTS + 25; i++) recordVacuumTrail(cache, "vac-1", [i * 20, 0], "cleaning");
    expect(cache.get("vac-1")?.length).toBe(MAX_VACUUM_TRAIL_PTS);
  });

  it("computes live position, heading, mapName, and renders 2D dock + heading + trail", () => {
    const d = baseVac({ mapId: "Ground" });
    const state = {
      "vacuum.dreame": { state: "cleaning", attributes: {}, last_changed: "2026-12-09T12:00:00Z" },
      "camera.dreame_map": {
        state: "idle",
        last_changed: "2026-12-09T12:00:00Z",
        attributes: {
          map_name: "Ground",
          charger_position: { x: 0, y: 0, a: 0 },
          vacuum_position: { x: 1000, y: 500, a: 90 },
          path: { path: [{ x: 0, y: 0 }, { x: 500, y: 250 }, { x: 1000, y: 500 }] },
        },
      },
    };
    const info = vacuumLiveAt(d, state);
    expect(info.mapName).toBe("Ground");
    expect(info.pos).toEqual([200, 150]);
    expect(info.angle).toBe(270);
    expect(info.trail).toHaveLength(3);
    expect(vacuumMapName(state["camera.dreame_map"].attributes)).toBe("Ground");

    const floor: Floor = {
      title: "Ground",
      outline: [[0, 0], [400, 0], [400, 400], [0, 400]],
      rooms: [{ id: "r1", name: "Living", area: "living", kind: "room", pts: [[0, 0], [400, 0], [400, 400], [0, 400]], wk: ["wall", "wall", "wall", "wall"] }],
      walls: [],
      stairs: [],
      doors: [],
      openings: [],
      extras: [],
      devices: [d],
      furniture: [],
      unlinked: [],
    };
    const svg = renderFloor(floor, { scale: 1, state });
    expect(svg).toContain('class="vac-trail"');
    expect(svg).toContain('class="vac-dock"');
    expect(svg).toContain('class="vac-dir"');

    // Wrong map_name is ignored
    const wrongMap = vacuumLiveAt(baseVac({ mapId: "Upstairs" }), state);
    expect(wrongMap.pos).toBeNull();
    expect(wrongMap.trail).toEqual([]);
  });
});

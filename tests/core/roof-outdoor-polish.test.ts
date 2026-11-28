import { describe, it, expect } from "vitest";
import { renderFloor, type StateOverlay } from "../../src/core/render";
import { liveOf } from "../../src/core/live";
import type { Floor, Pt } from "../../src/core/schema";

const sq = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

const floorWithSolarAndHazards = (): Floor => ({
  title: "Roof",
  outline: sq(0, 0, 800, 600),
  owk: ["none", "none", "none", "none"],
  rooms: [
    { id: "r1", name: "Master", area: "", kind: "room", pts: sq(0, 0, 400, 600), wk: ["wall", "wall", "wall", "wall"], airQuality: ["sensor.master_co2"], smoke: ["binary_sensor.master_smoke"] },
  ],
  walls: [],
  stairs: [],
  doors: [],
  openings: [],
  extras: [],
  furniture: [
    { id: "sp1", symbol: "solar-panel", x: 550, y: 200, w: 200, h: 120, rot: 0, entity: "sensor.roof_solar_w" },
    { id: "sp2", symbol: "solar-panel", x: 550, y: 400, w: 200, h: 120, rot: 0, entity: "sensor.roof_solar_kw" },
  ],
  devices: [],
  unlinked: [],
}) as unknown as Floor;

const st = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes, last_changed: "2026-11-28T12:00:00Z" });

describe("S100: live solar production overlay and 3D room hazard warnings", () => {
  it("renders live solar W/kW readout and .solar-live class in 2D when generating", () => {
    const f = floorWithSolarAndHazards();
    const state: StateOverlay = {
      "sensor.roof_solar_w": st("450", { unit_of_measurement: "W" }),
      "sensor.roof_solar_kw": st("3.42", { unit_of_measurement: "kW" }),
    };
    const svg = renderFloor(f, { scale: 1, state });
    expect(svg).toContain("solar-live");
    expect(svg).toContain(">450 W</text>");
    expect(svg).toContain(">3.4 kW</text>");

    const zeroSvg = renderFloor(f, { scale: 1, state: { "sensor.roof_solar_w": st("0", { unit_of_measurement: "W" }) } });
    expect(zeroSvg).not.toContain("solar-live");
    expect(zeroSvg).not.toContain("solar-val");
  });

  it("exposes live solarW on Live3D pieces and airBad/smoke on Live3D rooms", () => {
    const f = floorWithSolarAndHazards();
    const state: StateOverlay = {
      "sensor.roof_solar_w": st("620", { unit_of_measurement: "W" }),
      "sensor.roof_solar_kw": st("2.85", { unit_of_measurement: "kW" }),
      "sensor.master_co2": st("1800", { unit_of_measurement: "ppm", device_class: "carbon_dioxide" }),
      "binary_sensor.master_smoke": st("on"),
    };
    const live = liveOf(f, { scale: 1, state }, Date.now());
    expect(live.pieces[0]).toEqual({ on: true, solarW: 620 });
    expect(live.pieces[1]).toEqual({ on: true, solarW: 2850 });
    expect(live.rooms[0]?.airBad).toBe(true);
    expect(live.rooms[0]?.smoke).toBe(true);

    const calm = liveOf(f, { scale: 1, state: { "sensor.master_co2": st("480", { unit_of_measurement: "ppm", device_class: "carbon_dioxide" }), "binary_sensor.master_smoke": st("off") } }, Date.now());
    expect(calm.rooms[0]?.airBad).toBeUndefined();
    expect(calm.rooms[0]?.smoke).toBeUndefined();
    expect(calm.pieces[0]).toEqual({ on: false });
  });
});

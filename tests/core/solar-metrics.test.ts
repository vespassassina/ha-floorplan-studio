import { describe, it, expect } from "vitest";
import { computeSolarSummary, formatEta } from "../../src/core/solar-metrics";
import type { Layout } from "../../src/core/schema";

const baseLayout = (overrides: Partial<Layout["floors"]["ground"]> = {}): Layout => ({
  version: 2,
  unit: "cm",
  north: 0,
  rotate: 0,
  catalog: [],
  floors: {
    ground: {
      title: "Ground",
      outline: [[0, 0], [500, 0], [500, 500], [0, 500]],
      rooms: [],
      walls: [],
      stairs: [],
      doors: [],
      openings: [],
      extras: [],
      devices: [],
      furniture: [],
      unlinked: [],
      ...overrides,
    },
  },
} as unknown as Layout);

describe("S159: computeSolarSummary", () => {
  it("returns null when a house has no solar, grid, or battery sensors", () => {
    expect(computeSolarSummary(baseLayout(), { "light.living": { state: "on" } })).toBeNull();
  });

  it("computes solar generation, net grid export/import, and daily self-consumption", () => {
    const lay = baseLayout({
      furniture: [{ id: "sp1", symbol: "solar-panel", x: 100, y: 100, w: 160, h: 100, rot: 0, entity: "sensor.pv_roof" } as never],
      devices: [{ id: "pm1", type: "power_meter", x: 200, y: 200, entity: "sensor.house_load" } as never],
    });
    const states = {
      "sensor.pv_roof": { state: "3.2", attributes: { unit_of_measurement: "kW", device_class: "power" } },
      "sensor.house_load": { state: "1800", attributes: { unit_of_measurement: "W", device_class: "power" } },
      "sensor.solar_today": { state: "10.0", attributes: { unit_of_measurement: "kWh", device_class: "energy" } },
      "sensor.grid_export_today": { state: "2.2", attributes: { unit_of_measurement: "kWh", device_class: "energy" } },
    };
    const res = computeSolarSummary(lay, states);
    expect(res).toEqual({
      solarW: 3200,
      gridW: -1400, // exporting 1.4 kW
      selfConsumptionPct: 78,
      battery: null,
    });
  });

  it("computes battery charging and discharging ETA with capacity attribute and caps at 24h", () => {
    const lay = baseLayout({
      devices: [{ id: "b1", type: "battery", x: 50, y: 50, entity: "sensor.bat_soc", power: "sensor.bat_power" } as never],
    });
    // Charging: 80% of 10 kWh -> 2 kWh remaining at 1500 W -> 80 min (1h 20m)
    const chg = computeSolarSummary(lay, {
      "sensor.bat_soc": { state: "80", attributes: { unit_of_measurement: "%", device_class: "battery", capacity_kwh: 10 } },
      "sensor.bat_power": { state: "1500", attributes: { unit_of_measurement: "W", device_class: "power" } },
    });
    expect(chg?.battery).toEqual({ socPct: 80, powerW: 1500, state: "charging", etaMin: 80 });
    expect(formatEta(chg!.battery!.etaMin!)).toBe("1h 20m");

    // Discharging: 50% of 10 kWh -> 5 kWh remaining at -1000 W -> 300 min (5h)
    const dis = computeSolarSummary(lay, {
      "sensor.bat_soc": { state: "50", attributes: { unit_of_measurement: "%", capacity_kwh: 10 } },
      "sensor.bat_power": { state: "-1000", attributes: { unit_of_measurement: "W" } },
    });
    expect(dis?.battery).toEqual({ socPct: 50, powerW: -1000, state: "discharging", etaMin: 300 });
    expect(formatEta(dis!.battery!.etaMin!)).toBe("5h");

    // Idle (< 50 W)
    const idle = computeSolarSummary(lay, {
      "sensor.bat_soc": { state: "60", attributes: { unit_of_measurement: "%" } },
      "sensor.bat_power": { state: "12", attributes: { unit_of_measurement: "W" } },
    });
    expect(idle?.battery).toEqual({ socPct: 60, powerW: 12, state: "idle", etaMin: null });
  });

  it("handles hostile/NaN values and export > solar without producing NaN", () => {
    const lay = baseLayout({
      devices: [{ id: "b1", type: "battery", x: 50, y: 50, entity: "sensor.bat_soc", power: "sensor.bat_power" } as never],
    });
    const res = computeSolarSummary(lay, {
      "sensor.bat_soc": { state: "unavailable", attributes: { unit_of_measurement: "%" } },
      "sensor.bat_power": { state: "NaN", attributes: { unit_of_measurement: "W" } },
      "sensor.solar_today": { state: "1.0", attributes: { unit_of_measurement: "kWh" } },
      "sensor.grid_export_today": { state: "3.5", attributes: { unit_of_measurement: "kWh" } },
    });
    expect(res).toEqual({ solarW: null, gridW: null, selfConsumptionPct: 0, battery: null });
  });
});

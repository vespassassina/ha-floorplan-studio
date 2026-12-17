# Spec & Plan: Energy & Solar Dashboard Polish (Sprint 159)

## Goal
Surface live solar, grid net-export/import, daily self-consumption, and home battery state/forecast directly inside the card Overview — zero extra YAML required when the layout already has `solar_panel`, `inverter`, `battery`, or `power_meter` devices (or HA Energy Dashboard prefs).

## Design & Scope

### 1. Pure Energy & Solar Metrics Helper (`src/core/solar-metrics.ts`)
Pure, DOM-free function `computeSolarSummary(layout, states, floorKey, allFloors)`:
- **Solar generation (`solarW`):** Sums live W/kW from `solar_panel` furniture entities (`entity` / `power`), `inverter` devices, and any `device_class: power` sensor matching solar/pv production in the layout.
- **Grid net power (`gridW`):** Reads grid import/export power (`power_meter` or inverter grid sensor); negative = exporting to grid, positive = importing from grid. Also derives `netW = loadW - solarW` when a dedicated grid meter is absent but both load and solar exist.
- **Daily self-consumption (`selfConsumptionPct`):** From daily `kWh` solar production & grid export sensors (or HA Energy prefs stats when available): `clamp(0, 100, round((1 - exportKwh / solarKwh) * 100))`.
- **Home battery (`battery`):** From `battery` device (`socPct` 0–100%, `powerW` charging/discharging, `etaMin` estimated time to full or empty from capacity or nominal 10 kWh fallback when charging/discharging > 50 W, capped at 24 h).
- **Hardening:** Non-finite, negative-capacity, or missing sensors return `null` cleanly (never `NaN` or `Infinity`); zero UI noise when a house has no solar/battery entities.

### 2. Overview Solar & Energy Card / Strip (`src/card/overview/panel.ts` + `css.ts`)
Rendered inside the **Overview** card (above or alongside the glance tiles) only when `solarW !== null || gridW !== null || battery !== null`:
- **Live Net-Export / Import Gauge:** Compact bi-directional bar centered at 0 W — green fill to the left when exporting (`-1.4 kW Export`), amber/red fill to the right when importing (`+0.8 kW Import`), plus live `Solar` pill (`2.6 kW`).
- **Daily Self-Consumption Ratio:** Clean horizontal progress bar + percentage (`Self-consumed · 78%`), shown when daily solar/export kWh is available.
- **Battery State & Forecast Bar:** SoC fill bar (`82%`) with state tint (green charging, amber discharging, neutral idle) + compact forecast text (`Full in 1h 20m` / `Empty in 5h 10m`).
- **Consistent theme tokens & touch safety:** Uses `--fp-dev-garden` (export/charge), `--fp-warn` (import/discharge), `--fp-dev-light` (solar), and `--fp-idle` (idle) — works across all 13 themes in light and dark mode.

### 3. i18n & Bundle Budget
- Add minimal new keys (`Solar`, `Export`, `Import`, `Self-consumed`, `Battery`, `Full in {time}`, `Empty in {time}`) to all 9 card language catalogues (`src/card/i18n/*.ts`).
- Keep `computeSolarSummary` tiny (~60 lines) and UI inside the lazy `overview` chunk so `floorplan-studio-card.js` stays well under budget.

## Sprint 159 Tasks & Done Criteria
1. **S159.1 — Pure solar/grid/battery calculator:** Implement `src/core/solar-metrics.ts` with Vitest unit tests (`tests/core/solar-metrics.test.ts`) covering export, import, fallback net derivation, self-consumption edge cases (0 kWh, export > solar), battery ETA (charging, discharging, idle, missing), and hostile/NaN states.
2. **S159.2 — Overview Solar & Battery strip + CSS:** Render the compact bi-directional net gauge, self-consumption bar, and battery SoC/ETA bar in `src/card/overview/panel.ts` & `css.ts` (hidden when no solar/battery entities exist).
3. **S159.3 — i18n & verification:** Add translations to all 9 `src/card/i18n/*.ts` catalogues, verify `npm run lint`, Vitest (`solar-metrics`, `i18n-catalogue`, `s115-ui`, `s151-window-prefs`, `release-notes`, `surface-freeze`), `npm run build`, and `tests/card/size-budget.spec.ts`.

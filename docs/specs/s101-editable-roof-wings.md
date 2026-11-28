# S101 — Per-Wing Editable Roofs & Auto-Seated Roof Fixtures

## Goal
Let users draw arbitrary roof wing polygons on a roof floor, pick a per-wing roof shape (`flat`, `gable`, `hip`, `shed`) and height/pitch/colour, drag the auto-generated top ridge/edge points in 2D Studio to match complex multi-wing roofs, render crisp 3D sloped planes with ridge/hip crease visibility, and auto-seat roof fixtures (`skylight`, `solar-panel`, `chimney`, `roof-vent`) on the roof slope.

## Schema (`src/core/schema.ts`)
- Add `RoomRoof`:
  - `shape: RoofShape` (`"flat" | "gable" | "hip" | "shed"`)
  - `pitch?: number` (`0..60` degrees)
  - `height?: number` (`10..400` cm explicit ridge height override)
  - `ridge?: 0 | 90`
  - `color?: string` (`#rrggbb`)
  - `wallHeight?: number` (`0..250` cm knee-wall under this wing)
  - `topPts?: Pt[]` (parallel to `room.pts`; defines the top/ridge position of each base corner)
- Add optional `roof?: RoomRoof` on `Room`, validated by `roomRoofProblem()`.

## Geometry (`src/core/roof-wing.ts`)
- `defaultRoofTop(pts, shape, ridge)`: generates default `topPts` for `gable`, `hip`, and `shed`.
- `wingRoofGeometry(pts, rf, fallback)`: resolves effective shape, wall height, peak height, `topPts`, unique ridge handles (grouping coincident `topPts`), ridge segments, and hip segments.
- `roofElevationAt(f, p)`: interpolates the roof surface elevation `z` at point `p` for auto-seating roof fixtures.

## Rendering & Studio
- **2D (`src/core/render.ts`)**: draws per-wing roof surface tint, ridge lines, and hip lines.
- **3D (`src/core/scene-build.ts`, `src/card/three/view3d.ts`)**: builds per-wing sloped `{ type: "loft" }` planes from `pts` at `wallH` to `topPts` at `wallH + peak`, renders crisp ridge/hip crease lines in 3D, auto-seats roof fixtures on the slope when `m.z` is unset, and passes `s.ref.entity` for `solar-panel` solids so 3D solar kW badges render.
- **Studio (`src/editor/panels.ts`, `editor-overlay.ts`, `editor-pointer.ts`)**: adds a **Roof wing** inspector section on roof-floor rooms, renders draggable amber ridge handles (`data-rh`), and supports dragging ridge points with undo and snapping.

## Done when
- `npm run lint`, Vitest (including new S101 unit tests), `npm run build`, and `tests/card/size-budget.spec.ts` all pass.
- Visual 3D + 2D screenshot verification confirms crisp pitched multi-wing roof geometry, flat section, seated fixtures, and 3D solar production badges.

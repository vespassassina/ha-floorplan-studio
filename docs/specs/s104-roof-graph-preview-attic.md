# S104 — Freehand Roof Spine & Hip Graph, Always-On 3D Preview, Clear All, and Attic Room Roof Toggle

## Goal
Support arbitrary/complex roofs (like L-shaped spines with pyramid hip corners and flat sections), an always-on toggleable 3D roof preview in Studio, a one-click Clear All action, and treating the roof level as a real attic/storage room with a Roof Covering toggle in both Studio and Card.

## Schema (`src/core/schema.ts`)
- Extend `RoofSpec` on `Floor.roof`:
  - `ridgeHeight?: number` (`20..500` cm, default `180` — height of the roof spine above eaves)
  - `ridges?: { a: Pt; b: Pt; h?: number }[]` (top spine segments, optional per-segment height `20..500` cm)
  - `hips?: { a: Pt; b: Pt }[]` (hip/valley/corner segments connecting spine points to perimeter corners)
  - `showCover?: boolean` (default `true`; when `false`, hides the roof shell in 3D so attic/storage rooms and devices underneath are exposed)

## Planar Roof Graph (`src/core/roof-graph.ts`)
- `buildRoofFaces(outline, ridges, hips, wallH, defaultRidgeH, flatPolys)`:
  - Snaps vertices (`12 cm` tolerance), splits T-junctions, extracts all minimal enclosed faces via half-edge angle walking, excludes the outer unbounded face and any face inside a flat area, and outputs exact 3D `[x, y, z][]` sloped polygons.

## 3D & 2D Rendering
- `Shape` adds `{ type: "face"; pts: [number, number, number][] }` rendered by `faceTriangles()` in `src/card/three/mesh.ts` and `src/card/three/view3d.ts`.
- When `f.roof.ridges?.length` is present and `showRoof` is true, `scene-build.ts` builds the exact 3D faces from `buildRoofFaces` + dark ridge caps + flat roof slabs for flat rooms, while still building any non-flat interior attic rooms and devices underneath!
- When `showRoof` is toggled off (Card `⋯` menu or Studio Roof panel), the roof shell is hidden so attic/storage rooms, lights, and sensors can be viewed and tapped cleanly in 3D.

## Studio UX
- **Always-on 3D roof preview**: on a roof floor, a live mini-3D roof preview (powered by `createView3D` / canvas or Studio's 3D view toggle) starts enabled by default, with a button in the Roof panel to disable/enable it.
- **Clear all**: one undoable button in the Roof panel clears rooms, walls, doors, openings, extras, furniture, devices, unlinked, and ridge/hip lines on the roof floor.
- **Draw ridge (spine)** and **Draw hip / corner** tools in the Roof panel (`DrawKind` `"ridge"` / `"hip"`), plus explicit **spine height (cm)** input.

## Done when
- `npm run lint`, Vitest (including `tests/core/roof-graph.test.ts`), `npm run build`, and `tests/card/size-budget.spec.ts` all pass.
- Released as **v0.65.0** via tag push (letting `.github/workflows/release.yml` attach `floorplan_studio.zip` for HACS).

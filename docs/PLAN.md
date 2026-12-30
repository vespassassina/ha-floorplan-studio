# Plan

Epics, then sprints, then tasks. A task is one outcome, one test, one branch.
Each task block is the full brief for the Execute role; see `docs/WORKFLOW.md`.
Tick a task only when its "Done when" list is all true.

Repository layout (fixed here, created in S1.1):

```
package.json  vite.config.ts  tsconfig.json  vitest.config.ts  playwright.config.ts  eslint.config.js
hacs.json  requirements_test.txt  pyproject.toml
src/core/    schema.ts  migrate.ts  geometry.ts  render.ts  icons.ts  index.ts
src/editor/  editor-app.ts  state.ts  panels.ts  hass-pickers.ts  standalone.html
src/card/    floorplan-studio-card.ts
custom_components/floorplan_studio/  __init__.py  manifest.json  const.py  config_flow.py  storage.py  websocket.py  panel.py
demo/        layout.json  layout.v1.json
tests/core/  tests/card/  tests/editor/  tests/integration/
prompts/     SKILL.md  SCHEMA.md  README.md  examples/
scripts/     validate-layout.mjs  shots.mjs
docs/
```

## Epics

- E1 Core: schema v2, migration, geometry, renderer, icons.
- E2 Editor: port the current editor onto the core; standalone build.
- E3 Card: live rendering and behaviours.
- E4 Integration and panel: load/save, HA-hosted editor, HACS release.
- E5 Content: furniture symbols, prompt, docs.
- E6 Organise: create and link HA areas, helpers, groups and automations from the plan.

---

## Sprint 0 — in the private HomeFloorplan editor (vanilla JS)

Repo: `~/Documents/Software/HomeFloorplan`, file `editor/editor.src.html`,
build `bash editor/build.sh` (must print `passed`). Tests are browser checks
run with scripted clicks; record the JS used and its output in the report.

### S0.1 MDI icons for devices (done, HomeFloorplan task/S0.1)
- Outcome: each device type draws a Material Design Icon path instead of a polygon.
- Files: `editor/icons.js` (new, inlined by build.sh), `editor/editor.src.html`.
- Interface: `var ICONS = { heater: "<path d>", light: ..., switch: ..., plug: ..., temp: ..., humidity: ..., motion: ..., contact: ..., window: ..., camera: ..., climate: ..., media: ..., cover: ..., other: ... }`. Paths come from the `@mdi/js` npm package, names: radiator, lightbulb, light-switch, power-plug, thermometer, water-percent, motion-sensor, door, window-closed-variant, cctv, thermostat, television, garage, help-circle. Draw as `<g data-x="i" transform="translate(x-12k, y-12k) scale(k)"><path d="..." fill="colour"/></g>`, where `k = 1/scale()` so icons stay 24 px on screen. Heater keeps the bar plus a small icon at its centre.
- Test: in the browser, `document.querySelectorAll('[data-x] path').length === F().devices.length` for a floor where every device is visible; a screenshot at two zoom levels shows icons the same size.
- Done when: all types have an icon; the selected device still has an ink outline; hit testing on the `<g>` selects it; build passes.
- Break it: a device with an unknown `type` draws `other`, not nothing.

### S0.2 Contact sensor on doors and windows (done, task/S0.2)
- Outcome: a door or window can carry a `sensor` entity; the editor shows it and can preview the open state in orange.
- Files: `editor/editor.src.html`, `tools/migrate_catalog.py` (mark `window` catalogue entries as `contact`).
- Interface: `door.sensor` (string entity id or absent). Door panel gets a `<select id="dsens">` listing `catalog` entries of type `contact` that are not used by another door, plus "none". A `Preview open` checkbox (`#dopen`, not persisted) draws the door with `stroke="var(--ed-open)"` where `--ed-open:#f28c28`.
- Test: select a door, choose a sensor, `F().doors[i].sensor` equals the chosen id; the same id is absent from another door's list; tick preview and the door's stroke is the orange variable.
- Done when: the above holds; a contact device already placed on the plan as a point is still allowed (both forms coexist until S1.2 migration).
- Break it: deleting a door with a sensor frees the sensor for the list.

### S0.3 Schema v2 fields written by the editor (done, task/S0.3)
- Outcome: the editor writes `version: 2`, gives every room, wall, door, stairs, opening, extra and device an `id`, rooms an `area` (defaults to the slug of `name`), and loads v1 files.
- Files: `editor/editor.src.html` (`norm()`), `tools/render_layout.py` (ignore new fields).
- Interface: ids are `<kind>-<floor>-<n>` for objects without one; device ids stay as they are. `norm()` is the migration; it is idempotent.
- Test: Open the house layout, Save, and `diff <(python3 -m json.tool old) <(python3 -m json.tool new)` shows only added `version`, `id` and `area` keys. Open the saved file again and Save: byte-identical.
- Done when: the diff test holds; the room panel shows the `area` field; `docs/DECISIONS.md` in HomeFloorplan notes schema v2.
- Break it: a file with `version: 3` shows the status "Unknown layout version 3" and does not load.

---

## Sprint 1 — core and standalone editor (E1, E2)

### S1.1 Scaffold (done)
- Outcome: the repository builds, lints and runs one test.
- Files: everything in the layout above except `src/*` bodies; `src/core/index.ts` exports nothing yet; `demo/layout.json` is a two-floor, six-room house with 12 devices, three doors with sensors, one cover; `demo/layout.v1.json` is the same in v1 shape (no ids, `type: "sensor"` for temp, `type: "window"` for contacts).
- Interface: `package.json` scripts exactly as the table in WORKFLOW.md. Dependencies: `lit`, `@mdi/js`; dev: `typescript`, `vite`, `vite-plugin-singlefile`, `vitest`, `@playwright/test`, `eslint`, `typescript-eslint`, `jsdom`. Node 20. `hacs.json`: `{"name": "Floorplan Studio", "render_readme": true, "homeassistant": "2025.6.0"}`. `manifest.json`: domain `floorplan_studio`, `"version": "0.1.0"`, `"iot_class": "local_push"`, `"dependencies": ["http", "frontend", "panel_custom"]`, `"config_flow": true`.
- Test: `tests/core/smoke.test.ts` imports `demo/layout.json` and asserts `version === 2`.
- Done when: `npm ci && npm run lint && npm test && npm run build` all exit 0 and `dist/` contains the three files; `pytest` collects 0 tests without error.
- Break it: `npm run build` fails loudly if `src/editor/standalone.html` is missing.

### S1.2 Schema and migration (done)
- Outcome: typed layout, validation, v1 to v2 migration.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `tests/core/schema.test.ts`, `tests/core/migrate.test.ts`.
- Interface:
  ```ts
  export type Pt = [number, number];
  export type RoomKind = "room" | "outdoor" | "fill" | "terrace" | "structure";
  export type DoorKind = "door" | "glass" | "window" | "sealed";
  export type DeviceType = "heater" | "light" | "switch" | "plug" | "temp" | "humidity" | "motion" | "contact" | "camera" | "climate" | "media" | "cover" | "other";
  export type FurnitureSymbol = "table" | "sofa" | "bed" | "cabinet" | "chair" | "sink" | "toilet" | "shower" | "bathtub" | "tv" | "computer" | "tree" | "patio-wood" | "patio-concrete" | "car";
  export interface Room { id: string; name: string; area: string; label: string; kind: RoomKind; pts: Pt[]; w: boolean[] }
  export interface Wall { id: string; a: Pt; b: Pt; kind: "wall" | "boundary" }
  export interface Stairs { id: string; name: string; pts: Pt[] }
  export interface Door { id: string; name: string; kind: DoorKind; a: Pt; b: Pt; sensor?: string; cover?: string }
  export interface Opening { id: string; a: Pt; b: Pt }
  export interface Extra { id: string; name: string; a: Pt; b: Pt }
  export type Device = { id: string; type: DeviceType; entity: string; name?: string } & ({ x: number; y: number } | { a: Pt; b: Pt });
  export interface Furniture { id: string; symbol: FurnitureSymbol; x: number; y: number; rot: number; w: number; h: number }
  export interface Floor { title: string; outline: Pt[]; rooms: Room[]; walls: Wall[]; stairs: Stairs[]; doors: Door[]; openings: Opening[]; extras: Extra[]; devices: Device[]; furniture: Furniture[] }
  export interface CatalogEntry { id: string; floor: string; room: string; type: DeviceType; name: string; entity: string }
  export interface Layout { version: 2; unit: "cm"; north: number; floors: Record<string, Floor>; catalog: CatalogEntry[] }
  export function validate(x: unknown): { ok: true; layout: Layout } | { ok: false; errors: string[] };
  export function migrate(x: unknown): Layout;   // accepts v1 or v2; throws Error("Unknown layout version N") otherwise
  ```
  Migration rules: missing `version` or `1` → v2; add ids `<kind>-<floor>-<n>`; `area` = slug of `name`; device `sensor` → `temp`, `window` → `contact`; missing arrays → `[]`; `catalog` missing → built from placed devices. `validate` checks: every polygon ≥ 3 points, `w.length === pts.length`, ids unique per floor, device ids unique across floors, door `sensor`/`cover` are strings containing a dot, `north` in [0, 360).
- Test: `demo/layout.json` validates; `demo/layout.v1.json` migrates and validates and equals `demo/layout.json` deep-equal after ids are stripped; `migrate({version: 3})` throws with that message; each validate rule has one failing fixture.
- Done when: all tests pass; `npm run lint` clean; types exported from `src/core/index.ts`.
- Break it: `migrate(null)` throws, does not return a layout.

### S1.3 Geometry (done)
- Outcome: the editor's snapping and stitching as pure functions.
- Files: `src/core/geometry.ts`, `tests/core/geometry.test.ts`.
- Interface (all pure, return new arrays, never mutate inputs):
  ```ts
  export function dist(a: Pt, b: Pt): number;
  export function polys(f: Floor): { id: string; pts: Pt[]; room?: Room }[];   // outline "o", rooms "r<i>", stairs "s<i>"
  export function nearestEdge(f: Floor, p: Pt, maxd: number): { d: number; q: Pt; u: Pt; poly: string; i: number } | null;
  export interface SnapOpts { threshold: number; grid: number | 0; exclude: Pt[]; neighbours: Pt[] }
  export function snapPoint(f: Floor, p: Pt, o: SnapOpts): Pt;  // corner, then T-onto-edge, then neighbour axis, then grid
  export function stitch(f: Floor, pt: Pt): Floor;              // insert pt into any edge it lies on (t in (0.01,0.99), d ≤ 2), keeping w flags
  export function insertPoint(f: Floor, poly: string, i: number, pt: Pt): Floor;
  export function removePoint(f: Floor, poly: string, j: number): Floor;      // refuses below 3 points
  export function movePoints(f: Floor, from: Pt, to: Pt, detach: boolean): Floor;  // all coincident (≤2 cm) points unless detach
  export function edgeRooms(f: Floor, poly: string, i: number): { room: Room; i: number }[];
  export function toggleWall(f: Floor, poly: string, i: number): Floor;      // sets every matching room edge to the same new value
  export function mergeCorners(f: Floor, tol: number): Floor;                 // simplify.py behaviour, outline wins
  ```
- Test: fixtures for each function with numbers taken from the current editor behaviour: corner snap within threshold wins over edge; T-snap inserts exactly one point; `removePoint` on a triangle returns the same floor; `movePoints` with detach moves one point only; `mergeCorners` on two corners 20 cm apart with tol 25 yields the outline coordinate.
- Done when: tests pass; no function touches `document` or `window`.
- Break it: `snapPoint` with `threshold: 0` returns the grid-rounded input.

### S1.4 Renderer (done)
- Outcome: layout to SVG, with an optional live state overlay, used by editor and card.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/core/__snapshots__/`.
- Interface:
  ```ts
  export interface StateOverlay { [entityId: string]: { state: string; attributes: Record<string, unknown>; last_changed: string } }
  export interface RenderOpts { scale: number; selection?: { t: string; i: number } | null; showNames?: boolean; filter?: DeviceType | ""; state?: StateOverlay; now?: number; fade?: number; roomGlow?: boolean; editor?: boolean }
  export function renderFloor(f: Floor, o: RenderOpts): string;   // inner SVG markup
  export function viewBoxFor(f: Floor, pad?: number): { x: number; y: number; w: number; h: number };
  ```
  Markup contract (the editor and the card hit-test on these): rooms `polygon[data-r]`, edges `line.e[data-e="<poly>:<i>"]`, walls `line[data-w]`, doors `line[data-d]`, devices `g[data-x]` with `class="dev dev-<type> <on|off|unavailable>"`, handles `circle.h[data-h]` only when `editor`. Colours only through CSS variables (`--fp-*`), never literals. State mapping per the SPEC table: `on` class for light/switch/plug on; `open` class on a door whose `sensor` is `on`; motion sets `style="--fp-fade:<0..1>"` from `(now - last_changed)/fade`; temp and humidity add `<text class="val">` with the state and `unit_of_measurement`; unavailable/unknown add `unavailable`.
- Test: snapshot of the demo ground floor with no state; with a state fixture: the door with sensor on has class `open`, a light on has class `on`, motion changed 5 s ago with `fade: 10` has `--fp-fade:0.5`, a temp shows `21.5 °C`.
- Done when: snapshot committed; state tests pass; the string contains no `#rrggbb`.
- Break it: a device whose entity is missing from `state` renders as `off`, not as an error.

### S1.5 Icons (done)
- Outcome: one icon per device type and furniture symbol.
- Files: `src/core/icons.ts`, `tests/core/icons.test.ts`.
- Interface: `export const DEVICE_ICONS: Record<DeviceType, string>` (MDI path data, from `@mdi/js`, names as in S0.1) and `export const FURNITURE: Record<FurnitureSymbol, { w: number; h: number; svg: string }>` where `svg` is a 100×100 viewBox symbol body drawn by hand (simple outlines). Default sizes in cm: table 160×90, sofa 200×90, bed 160×200, cabinet 100×45, chair 45×45, sink 60×45, toilet 40×65, shower 90×90, bathtub 170×75, tv 120×10, computer 60×40, tree 200×200, patio-wood 300×300, patio-concrete 300×300, car 450×180.
- Test: every key of `DeviceType` and `FurnitureSymbol` (enumerated in the test) exists; each path string starts with `M`.
- Done when: test passes; licence note for MDI in README.
- Break it: none; data only.

### S1.6 Editor on the core (done)
- Outcome: the current editor's features as a Lit element using core functions.
- Files: `src/editor/editor-app.ts` (`<floorplan-studio-editor>`), `src/editor/state.ts` (layout, history, selection, view; `persist()` to `localStorage` key `floorplan-studio:layout`), `src/editor/panels.ts` (selection panels), `tests/editor/editor.spec.ts` (Playwright).
- Interface: element properties `layout: Layout`, `floor: string`, events `layout-changed` (detail: Layout) and `save-request`. Same toolbar as SPEC (floor chips, filter, Names, Add / View / File). Same pointer behaviour as the vanilla editor (see HomeFloorplan `editor/editor.src.html` for the reference behaviour, port it; do not redesign). Furniture: Add → Furniture → symbol; drag to move, panel sets w, h, rot. Devices: Add → Device lists `catalog` entries not placed, grouped by type.
- Test (Playwright, against `npm run dev`): load demo; drag a room corner 50 px, the coordinates change and a coincident corner of the neighbour moves too; Add → Device places one and the list shrinks by one; remove it, the list grows; Add → Furniture → bed places a bed; File → Save downloads a file that validates; reload restores from localStorage; File → Reset returns to the demo.
- Done when: the Playwright suite passes headless; `npm run lint` clean.
- Break it: dragging with Shift moves only the grabbed corner.

### S1.7 Standalone build (done)
- Outcome: `dist/editor.html` works from `file://` with no network.
- Files: `tests/editor/standalone.spec.ts`, `tests/setup/build.ts` (Playwright globalSetup, runs the build), `scripts/build.mjs` (builds the three bundles, names `editor.html`, copies them to `www/`). `src/editor/standalone.html` and the singlefile vite config came earlier.
- Test: Playwright opens `file:///.../dist/editor.html`, the demo renders, Open a v1 file migrates it, Save downloads v2. Network requests during the test: zero (assert with `page.on('request')`).
- Done when: test passes; file size under 1 MB.
- Break it: offline (Playwright `context.setOffline(true)`) still loads.

---

## Sprint 1.5 — drawing (E1, E2)

Runs before the card so the renderer settles first. Core plus editor, no HA.
Schema stays version 2: every change is an added enum value or an optional
field, and `migrate` fills defaults.

### S1.8 Zones and water (done)
- Outcome: a room can be a zone (a dotted subdivision inside a room, no walls) or water (pool, pond, lake). A zone can carry its own HA area.
- Files: `src/core/schema.ts`, `src/core/render.ts`, `src/editor/panels.ts`, `src/editor/editor-app.ts`, `tests/core/schema.test.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`, `demo/layout.json`, `demo/layout.v1.json`.
- Interface: `RoomKind` gains `"zone" | "water"`. A zone's `w` flags are all `false` (`validate` reports a zone with a wall edge); `renderFloor` draws its edges dotted (existing class `nw`) with no fill and its name in a smaller label. Water gets class `water` and fills with `--fp-water`. Room panel: the kind select lists both; picking `zone` clears `w`. Add menu gains Zone and Water: a 200 x 200 cm square on the grid, centred in the view, selected. Zones do not take part in `stitch`, `snapPoint` corner snapping or `mergeCorners`: `polys(f)` still lists them (id `r<i>`) so corners drag, but a zone's corners are excluded from the snap targets of other polygons and from `stitch`, so drawing a zone never cuts a wall.
- Test: schema fixtures for both kinds and for a zone with a wall edge; render snapshot for a demo zone (the demo living room gains a "Reading corner" zone with area `reading`) and a demo garden pond; Playwright: Add, Zone places one, its edges are dotted, dragging its corner onto a wall does not insert a point in the wall.
- Done when: tests pass; snapshot updated; the card needs no change to draw both (assert `renderFloor` output contains them without `editor: true`).
- Break it: a zone with fewer than 3 points fails `validate`, like a room.

### S1.9 Wall kinds (done)
- Outcome: free walls come in five kinds: internal wall, dotted boundary, external wall, fence, outdoor edge.
- Files: `src/core/schema.ts`, `src/core/render.ts`, `src/editor/panels.ts`, `tests/core/schema.test.ts`, `tests/core/render.test.ts`.
- Interface: `Wall.kind` is `"wall" | "boundary" | "external" | "fence" | "edge"`. `renderFloor` gives `line[data-w]` the class of its kind (`wall` keeps class `e`, `boundary` keeps `nw`, the new ones get `external`, `fence`, `edge`); stroke and dash per kind through `--fp-wall-*` variables in `FLOORPLAN_CSS`: external thick, fence thin dash-dot, edge thin solid grey. Wall panel: a kind select replaces the wall/boundary toggle button. No migration: existing values keep their meaning.
- Test: `validate` accepts the five and rejects `"garden"`; render test asserts the class per kind; Playwright: change a wall's kind in the panel and the class changes.
- Done when: tests pass; `docs/SPEC.md` lists the five.
- Break it: a v1 file with `kind` missing on a wall migrates to `wall`.

### S1.10 Floors (done)
- Outcome: add, rename, delete and reorder floors in the editor.
- Files: `src/editor/state.ts`, `src/editor/editor-app.ts`, `src/editor/panels.ts`, `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `EditorState.addFloor(title): string` (key = slug of title, `-2` suffix on clash; empty outline, all arrays empty; selects it), `renameFloor(key, title)`, `deleteFloor(key)` (refuses the last floor; returns false), `moveFloor(key, delta)`. Floor order is the object key order of `layout.floors`; `moveFloor` rebuilds the object. Toolbar: a "+" chip after the floor chips opens a title prompt (inline input, Enter adds, Esc cancels). Floor panel (shown when nothing is selected): title field, Move up, Move down, Delete with a confirm ("Delete floor <title> and everything on it?"). Catalog entries whose `floor` is the deleted key keep it: they stay unplaced and still show in Add, Device. All through `commit`, one undo step each.
- Test: state tests for each function including the last-floor refusal and key clash; Playwright: add a floor "Attic", it appears as a chip and is empty, rename it, move it first, delete it, undo brings it back with its content.
- Done when: tests pass.
- Break it: a title that slugs to an existing key gets a `-2` key, not a silent overwrite.

### S1.11 Draw mode (done)
- Outcome: draw a polyline or polygon by clicking points, after choosing what it is.
- Files: `src/editor/editor-app.ts`, `src/editor/state.ts`, `tests/editor/editor.spec.ts`.
- Interface: Add menu gains a "Draw" group: Room, Zone, Water, Outline (replaces the current outline), Wall (each of the five kinds), Opening, Structure line. Choosing one enters draw mode: status shows "Click to add points, double-click or Enter to finish, Esc to cancel"; the cursor is a crosshair; each click adds a point snapped with `snapPoint` (Alt disables); a rubber-band line follows the pointer from the last point; polygons close on the first point or on finish; for line kinds every click after the first commits one wall segment and continues from it (chain), so a fence is many walls. Finish with fewer than 3 points (polygon) or 2 (line) cancels. One undo step for the whole shape, none on cancel. Existing single-shape Add items stay.
- Test: Playwright: Draw, Room, four clicks and Enter give a room with four points at the snapped coordinates; Draw, Wall (fence), three clicks and Enter give two fence walls sharing a point; Esc after two clicks leaves the floor unchanged and the undo stack the same length.
- Done when: tests pass; the Playwright hit-testing uses `page.mouse` on the real canvas.
- Break it: a click on the first point of a 2-point polygon does not close it (needs 3).

### S1.12 Device menu (done)
- Outcome: Device is its own toolbar menu, not an item of Add.
- Files: `src/editor/editor-app.ts`, `tests/editor/editor.spec.ts`.
- Interface: toolbar order: floor chips, filter, Names, Add, Device, View, File. The Device menu lists unplaced catalog entries grouped by type (S3.3 adds area grouping), with a search field at the top that filters by name and entity id. Add loses its Device item.
- Test: Playwright: the Device menu places a device and the list shrinks; typing in the search hides non-matching entries; Add has no Device item.
- Done when: tests pass.
- Break it: a search with no match shows "No device matches", not an empty menu.

### S1.13 Opening tool (done)
- Outcome: Add, Opening places a gap in a wall, the way Add, Door places a door. The wall under it is not drawn.
- Files: `src/editor/editor-app.ts`, `src/editor/panels.ts`, `tests/editor/editor.spec.ts`, `tests/core/render.test.ts`.
- Interface: `addOpening` is renamed `addDoor` (it places doors and windows); a new `addOpeningGap(len = 120)` copies its placement: the edge nearest the view centre, along that edge (`nearestEdge`, `segmentAt`), id from `newId(f, floor, "opening")`, selected. Add menu item "Opening" (`#addGap`). Selected opening: panel "Opening" with length (cm, keeps the midpoint and direction) and Delete; end handles already exist (`data-hp`); Delete and Backspace remove it. When an end is dragged, `snapPoint` applies as for a door end. Core is unchanged: `renderFloor` already draws `.opening` over the wall with the room colour. Paint order stays: openings above walls and edges, below doors, furniture and devices.
- Test: Playwright: Add, Opening adds one entry to `floor.openings`; the wall line under it is covered (the opening line lies on the wall: `elementFromPoint` on the middle of the segment returns the opening in the editor's hit order, and a render test asserts `.opening` is emitted after the wall line it covers); length field 200 changes `dist(a, b)` to 200; Delete removes it; Undo restores it. One undo step per action.
- Done when: tests pass; the room's outline edge and a free wall both work as the host wall.
- Break it: with no wall on the floor, Add, Opening places it at the view centre and does not throw.

---

## Sprint 1.6 — editor rework (E2)

Diego used the editor and wrote a change list. It runs before the card for the
same reason Sprint 1.5 did: every item changes what `renderFloor` draws or
what the layout holds, and the card should meet all of it once. What was
decided, and what was refused, is in the top entry of `docs/DECISIONS.md`.
Schema stays version 2; `migrate` fills every new field and renames `outdoor`
to `garden`, at v1 and at v2.

Diego's list, in his words:

> - zones, stairs, water, terrace, outdoor cannot be dragged.
> - outdoor rename to garden
> - fill make it grey and with diagonal lines showing it's not usable.
> - garden make it darker green, terrace light brown
> - add a pavement style for outdoor make it grey.
> - delete button make it orange
> - when adding a new item put it top right, outside the house.
> - device icon must be on top of everything to be seen, put icons inside a
>   circle, make the circle semitransparent grey (alpha 50%)
> - the draw menu, extract from add and put next to add menu.
> - water is a type of room, so remove from the add menu
> - can stairs be a type of zone? color is good, but can we make it look
>   striped like a stair? also must be possible to make curved and round
>   stairs. so perhaps stairs needs its own type and a submenu for
>   round/straight and allow to rotate them. if round diameter can be changed.
>   and it can be dragged.
> - every placeable item should be rotatable, rooms/zones once connected/
>   snapped to other zones or rooms cannot rotate anymore. if i UNSNAP a room
>   (they must be unsnappable) then i can rotate.
> - when adding stairs they get added in all floors in the same exact position.
> - when building floors every new floor inherits the perimeter and the stair
>   position of the first floor designed. it is possible to delete a floor (red
>   button) so i can start again with a clean floor.
> - and the whole planimetry should be rotatable, the option in the view menu.
>   it rotates all floors. it is made to align to north. just do 45 degrees
>   increment
> - possibility of changing wall type, dotted, internal, external, opening,
>   fence, edge etc. now i can only draw it, i need to be able to change it and
>   as a submenu of add wall selecting the type.
> - allow to change ground color of the rooms and of the various zones. so it
>   can be customized. in the room menu.
> - make the reset button Red.
> - one wall switch can control multiple dumb lights (placed manually)
> - dumb lights when on are yellow and have a round aura (yellow, alpha 50%)
>   not too big, say 2 meter in diameter.
> - smart lights show the same aura and their color with the actual smart light
>   color. it must be attachable to the color of the light in HA
> - when devices are on their icon is lightened with the color that represents
>   them and since all icons are inside a small semi transparent circle, the
>   circle too can change color with the same color of the icon (50% alpha).
> - motion sensors, contact sensors are red.
> - lights are yellow, smart lights have their color or yellow
> - heaters/trv are orange
> - AC/heatpumps are blue if they do cold, orange if they warm, grey if they
>   are just fans/scrubbers/filters.
> - wallswitches are grey.
> - computers grey, tv grey when it's on blue.
> - garden sensors are green
> - cameras are dark grey and show a 120 degree cone of view (dark grey, 33%
>   alpha), that can be rotated to show what they see
> - humidity sensors are grey

Everything on that list that needs an entity state is a card task: S2.8 to
S2.10. Everything drawn from the layout alone is here.

### S1.14 Garden and pavement (done)
- Outcome: the room kind `outdoor` is called `garden`, and `pavement` joins it. Each outdoor kind has its own colour.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/panels.ts`, `tests/core/schema.test.ts`, `tests/core/migrate.test.ts`, `tests/core/render.test.ts`, `demo/layout.json`, `demo/layout.v1.json`, `docs/SPEC.md`.
- Interface: `RoomKind` is `"room" | "garden" | "pavement" | "fill" | "terrace" | "structure" | "zone" | "water"`; `ROOM_KINDS` in that order. `validate` rejects `"outdoor"` with the list of the eight. `migrate` maps `kind: "outdoor"` to `"garden"` on every room at v1 and at v2, before ids and areas are filled, and leaves any other kind alone. `renderFloor` keeps emitting `room room-<kind>`; `FLOORPLAN_CSS` drops `--fp-outdoor` for `--fp-garden` (#9db98a, a darker green than the old #dce6d6), `--fp-terrace` (#cdb094, light brown) and `--fp-pavement` (#c9c6bf, grey), each used by its own class. The room panel's kind select shows the eight through a new `ROOM_LABELS: Record<RoomKind, string>` in `panels.ts` (Room, Garden, Pavement, Fill, Terrace, Structure, Zone, Water) instead of the raw ids. The demo ground floor gains a garden around the pond and a pavement strip in front of the house, both in `layout.json` and `layout.v1.json` (the v1 one written as `outdoor` for the garden, so migration is exercised).
- Test: `migrate` on a fixture with `kind: "outdoor"` at version 1 and at version 2 gives `"garden"` both times and a second `migrate` changes nothing; `validate` refuses `"outdoor"` and accepts `"pavement"`; the render snapshot shows `room-garden` and `room-pavement`; `migrate(demo v1)` still deep-equals `demo/layout.json`.
- Done when: tests pass; the snapshot is updated; `npm run lint` clean; SPEC lists the eight kinds.
- Break it: a room with `kind: "garden"` already set survives `migrate` unchanged, and a room with no `kind` at all is still reported by `validate`, not silently turned into a garden.

### S1.15 Fill is hatched (done)
- Outcome: a `fill` room is grey with diagonal lines, so it reads as floor that is not a usable room.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`.
- Interface: `renderFloor` emits, as its first element and only when the floor has a room of kind `fill`, `<defs><pattern id="fp-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="var(--fp-fill)"/><line x1="0" y1="0" x2="0" y2="12" stroke="var(--fp-fill-line)" stroke-width="2"/></pattern></defs>`. `.room-fill` becomes `fill:url(#fp-hatch)`; new variables `--fp-fill` (#c4c0b8) and `--fp-fill-line` (#9a958b). The markup keeps no colour literal. The id is fixed on purpose (see DECISIONS).
- Test: a render fixture with one `fill` room contains the `<defs>` exactly once and `.room-fill` resolves to the pattern; a floor with no `fill` room emits no `<defs>`; the string still has no `#rrggbb`.
- Done when: tests pass; the demo snapshot is unchanged (the demo has no fill room).
- Break it: two `fill` rooms on one floor still emit one `<defs>`, not two.

### S1.16 A room or zone can have its own colour (done)
- Outcome: the user picks the ground colour of a room, a zone or any other polygon, and can clear it again.
- Files: `src/core/schema.ts`, `src/core/render.ts`, `src/editor/panels.ts`, `tests/core/schema.test.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `Room` gains `color?: string`. `validate` accepts it only when it matches `/^#[0-9a-fA-F]{6}$/` and reports `"<id> color must be a colour like #aabbcc"` otherwise. `migrate` passes it through and never invents one. `renderFloor` adds `fill="<color>"` to that room's `<polygon>` when it is present and the layout passed `validate`; the class stays, so the hatch, water and zone rules still apply to a room without one. The room panel gains `<input type="color" id="rcol">` bound to `color` (`#ffffff` when absent) and a button `#rcolx` "Use the default colour" that deletes the key; both are one undo step and none when unchanged.
- Test: `validate` rejects `"red"`, `"#abc"` and `"#aabbcc; x"` and accepts `"#AABBCC"`; a render fixture with a colour has `fill="#aabbcc"` on that polygon and no other; Playwright: set the colour of the demo living room, the polygon's `fill` attribute changes, press the default button and the attribute is gone.
- Done when: tests pass.
- Break it: a colour on a room whose kind is `fill` still draws the hatch pattern over it, and neither throws.

### S1.17 Every room edge has a kind (done)
- Outcome: a room edge is one of the five wall kinds, not a boolean, so it can be external, a fence or an outdoor edge like a free wall.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/geometry.ts`, `src/core/render.ts`, `src/editor/draw.ts`, `src/editor/editor-app.ts`, `src/editor/panels.ts`, `tests/core/{schema,migrate,geometry,render}.test.ts`, `tests/editor/draw.test.ts`, `demo/layout.json`, `demo/layout.v1.json`, `docs/SPEC.md`.
- Interface: `Room.w: boolean[]` becomes `Room.wk: WallKind[]`, one entry per point, the edge from `pts[i]` to `pts[i+1]` being `wk[i]`. `migrate` writes `wk` from `w` (`true` → `"wall"`, `false` → `"boundary"`), deletes `w`, and fills a missing or short `wk` with `"wall"` up to `pts.length`; a room that already has a valid `wk` is left alone. `validate` requires `wk.length === pts.length` and each entry in `WALL_KINDS`, and requires every entry of a zone to be `"boundary"` (the old "every w false" rule). `geometry.ts`: `insertPoint`, `removePoint`, `stitch` and `mergeCorners` splice `wk` where they spliced `w`; `toggleWall(f, poly, i)` is replaced by `setEdgeKind(f, poly, i, kind: WallKind): Floor`, which writes `kind` into every room that has that edge (`edgeRooms` is unchanged) and returns `f` itself when nothing matches; `edgeRooms` keeps skipping zones. `renderFloor` gives a room edge the class of its kind, exactly as it already does for a free wall (`wall` → `e`, `boundary` → `e nw`, the rest `e <kind>`, escaped); a zone edge stays dotted whatever `wk` says. `draw.ts` `applyShape` writes `wk: pts.map(() => "wall")` for a room and `"boundary"` for a zone, water and outline-less shapes.
- Test: `migrate` on a v1 and a v2 fixture whose `w` is `[true, false, true]` gives `wk` `["wall", "boundary", "wall"]` and no `w`; a second `migrate` changes nothing; `validate` rejects a `wk` of the wrong length, an unknown kind and a zone with a `"wall"` entry; `setEdgeKind` writes `"external"` into both rooms that share an edge and leaves a zone edge alone; the render test asserts the class per kind on a room edge; `migrate(demo v1)` deep-equals `demo/layout.json`.
- Done when: tests pass; the demo layouts and the snapshot are updated; `grep -rn "\.w\b" src/core src/editor` finds no room wall flag left; SPEC describes `wk`.
- Break it: a room whose `w` is `[true, true]` on a three-point polygon migrates to three `wk` entries, the third `"wall"`, and `validate` then accepts it.

### S1.18 Change the kind of an edge or a wall (done)
- Outcome: the panel of a selected room edge sets its kind, the way the free wall panel already does.
- Files: `src/editor/panels.ts`, `tests/editor/editor.spec.ts`.
- Interface: `edgePanel` loses the "Make this edge a wall / a dotted boundary" button and gains `<select id="ek">` with the five `WALL_LABELS`, shown only when `edgeRooms` returns something (an outline edge that no room shares still has no kind to set, as today). Choosing one calls `setEdgeKind` through `commit`: one undo step, none when unchanged. The panel title shows the label of the current kind, as the wall panel does.
- Test: Playwright: select a shared edge of the demo, choose "External wall", both rooms' `wk` entries read `external` and the drawn line has class `external`; choosing the same kind again adds no undo step.
- Done when: tests pass.
- Break it: the select does not appear on a zone edge (`edgeRooms` returns nothing there), and choosing a kind on the outline edge of a room-less floor changes nothing and does not throw.

### S1.19 A free wall becomes an opening, and back (done)
- Outcome: a wall can be turned into a gap and a gap back into a wall, without deleting and redrawing.
- Files: `src/editor/panels.ts`, `src/editor/ops.ts`, `tests/editor/editor.spec.ts`.
- Interface: `ops.ts` gains `wallToOpening(f, i)` and `openingToWall(f, i, kind: WallKind)`, both pure, both keeping `a` and `b` and taking a fresh id from `newId`. The free wall panel's kind select gains a sixth entry "Opening (a gap in the wall)" with the value `opening`; choosing it runs `wallToOpening` and selects the new opening. The opening panel gains the same select, showing "Opening" plus the five wall kinds; choosing a wall kind runs `openingToWall` and selects the new wall. Each is one undo step. A room edge's select (S1.18) does not offer it: a gap in a room edge is an `openings` entry laid over it.
- Test: Playwright: select a free wall, choose Opening, `floor.walls` shrinks by one and `floor.openings` grows by one with the same ends; the opening panel then shows; choose "External wall" and it is a wall again with kind `external`; Undo twice returns to the first wall with its first kind.
- Done when: tests pass.
- Break it: converting a wall of zero length is refused with a status line, not written.

### S1.20 A new item lands outside the house (done)
- Outcome: anything added lands top right of the plan, clear of what is drawn, and the view scrolls to it.
- Files: `src/editor/ops.ts`, `src/editor/editor-app.ts`, `tests/editor/ops.test.ts` (new), `tests/editor/editor.spec.ts`.
- Interface: `ops.ts` gains `spawnPoint(f: Floor, fallback: Pt): Pt` — with an outline of three points or more, `[maxX + 150, minY]` of its bounding box, rounded to the 5 cm grid; otherwise `fallback`. `editor-app.ts` replaces `this.centre()` with `spawnPoint(this.st.f, this.centre())` in `addWall`, `addStructure`, `addArea`, `addStairs` and `addFurniture`, and in `placeDevice` when the catalog entry's room is not on the floor. `addDoor` and `addOpeningGap` keep `centre()` and the nearest-edge rule. After any of these, `ensureVisible(...pts: Pt[])` brings the whole new shape into view with a 100 cm margin: it pans by the least amount and zooms out only when the shape does not fit.
- Test: unit: `spawnPoint` on a fixture outline returns the point right of its bounding box and on the grid, and returns the fallback for an empty outline; Playwright: Add, Structure on the demo ground floor puts every point of the new structure outside the outline's bounding box, and the structure is inside the view box afterwards.
- Done when: tests pass.
- Break it: with the view scrolled far from the house, the added item is still outside the house and still comes into view.

### S1.21 Draw is its own menu (done)
- Outcome: the toolbar has Add and Draw side by side; Add places finished items, Draw takes clicks.
- Files: `src/editor/editor-app.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: toolbar order: floor chips, "+", filter, Names, Add, Draw, Device, View, File. `<details class="menu" id="mDraw">` holds the eleven Draw items that Add held (`#drawRoom`, `#drawZone`, `#drawWater`, `#drawOutline`, `#drawWall-<kind>` for the five, `#drawOpening`, `#drawExtra`), with the same ids and the same handlers; Add keeps Door, Window, Opening, Structure, Zone, Stairs and the furniture select, loses Water (a room kind: draw it or change a room's kind) and replaces the single `#addWall` with one button per kind, `#addWall-<kind>`, each placing a 200 cm wall of that kind at the spawn point. The Draw group heading and separator leave Add.
- Test: Playwright: the Add menu has no `#drawRoom` and no `#addWater`; the Draw menu has all eleven; `#addWall-fence` adds a wall with kind `fence`; opening Draw closes Add.
- Done when: tests pass; SPEC's editor section lists both menus.
- Break it: a Draw item chosen while another Draw is already running starts the new one and writes nothing from the old, as it did in Add.

### S1.22 Everything drags by its body (done)
- Outcome: any room, zone, water, structure or stairs moves when dragged by its middle, not only a structure.
- Files: `src/editor/editor-app.ts`, `tests/editor/editor.spec.ts`.
- Interface: in `onDown`, `case "room"` starts the existing `room` drag for every kind, not only `structure`; `case "stairs"` starts the same drag against `f.stairs[i].pts`. The `Drag` type's `room` case gains `list: "rooms" | "stairs"`. Dragging by the body never drags a neighbour's corner along (it is the whole polygon that moves). On drop, a room (not a zone, not stairs) is translated by the one corner-pair offset (own corner to another polygon's corner) that is smallest within the snap radius, 14 px in cm, then each of its corners is stitched. Alt drops it as it is. A room dragged away and back to within a few cm returns to its exact points and shares its edges again. A press on a body still selects it first, so a drag that does not move leaves the selection and no undo step. Panning by pressing a room body is gone; the hint already names the three ways to pan, and it gains "Drag a room, zone or stairs by the middle to move it."
- Test: Playwright: drag the demo's water pond 60 px, every point moves by the same amount and no wall gains a point; drag the demo's stairs the same way; press a room and release without moving, no undo step is recorded.
- Done when: tests pass.
- Break it: dragging a room whose corner sits on another room's corner moves only the dragged room, and the other room keeps its corner where it was.

### S1.23 Rotate a device, a wall, a door or an opening (done)
- Outcome: the things that are not polygons can be turned from their panel.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/ops.ts`, `src/editor/panels.ts`, `tests/core/{schema,render}.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `Device` gains `rot?: number`; `validate` requires a finite number in `[0, 360)` when present; `migrate` passes it through. `renderFloor` turns a device's group by `rot` about its centre, and then turns the icon back so the glyph stays upright: only the cone of S1.31 and anything else drawn in the group's frame turns. `ops.ts` gains `rotateSegment(a, b, deg): { a, b }`, which turns a segment about its midpoint and rounds to 1 cm. The device panel gains a rotation field (`#vrot`, degrees, stored as `((n % 360) + 360) % 360`, the key deleted at 0); the wall, door and opening panels gain an angle field (`#wrot`, `#drot`, `#orot`) that sets the segment's angle through `rotateSegment`. Furniture already has one and is not touched.
- Test: `validate` rejects `rot: 400` and `rot: "90"`; a render fixture with `rot: 90` has that rotation on the device group and the reverse on the icon; Playwright: set a door's angle to 90 and its ends swap axis around the same midpoint.
- Done when: tests pass.
- Break it: a device with `rot: 0` renders byte-identical to one with no `rot` at all, so the demo snapshot does not change.

### S1.24 Unsnap a room, then rotate it (done)
- Outcome: a room or zone that shares no corner can be rotated; one that does must be unsnapped first.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/geometry.ts`, `src/editor/panels.ts`, `tests/core/{schema,geometry}.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `Room` gains `free?: boolean`; `validate` requires a boolean when present; `migrate` passes it through. `geometry.ts`: `isFree(P)` joins `isZone(P)` everywhere a zone is excluded — `snapPoint` corner and T targets, `stitch`, `mergeCorners` and the `movePoints` grouping — so a free room neither attracts nor follows. New `snapped(f, poly): boolean`: true when any corner of that polygon is within 2 cm of a corner of another polygon that is not itself free. New `rotatePoly(f, poly, deg): Floor`, which turns the polygon about the centre of its own bounding box and rounds to 1 cm. The room panel shows, for a room or zone: a rotation field `#rrot` (degrees, applied as a delta through `rotatePoly`, one undo step) enabled when `free` or when `snapped` is false, and a button `#runsnap` "Unsnap" / "Snap back" that toggles `free`, with the hint "Unsnapped: this room no longer joins its neighbours."
- Test: `snapped` is true for two demo rooms that share a wall and false for the pond; `rotatePoly` by 90 on a square gives the square back with its corners in the new order; a free room is no longer a `snapPoint` corner target; Playwright: the rotation field of a shared room is disabled, Unsnap enables it, rotating by 30 changes the points, Undo restores them.
- Done when: tests pass.
- Break it: unsnapping a room does not move it by one centimetre, and its neighbour's corners stay where they are.

### S1.25 Stairs are straight or round, and striped (done)
- Outcome: stairs look like stairs: treads across a straight flight, spokes in a round one, with a rotation.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/ops.ts`, `src/editor/panels.ts`, `tests/core/{schema,migrate,render}.test.ts`, `tests/editor/editor.spec.ts`, `demo/layout.json`, `demo/layout.v1.json`, `docs/SPEC.md`.
- Interface: `Stairs` gains `shape: "straight" | "round"`, `steps: number` and `rot: number`, plus `dia?: number` (outer diameter) and `inner?: number` (inner diameter, the empty stairwell) for a round one. `STAIR_SHAPES` is exported next to the other enum lists. `validate`: `shape` in the list, `steps` an integer in `[2, 40]`, `rot` a finite number in `[0, 360)`, `dia` a finite number of at least 40 when `shape` is `round` and absent otherwise; `inner` a finite number in `[0, dia - 40]` on a round stair, absent on a straight one. `migrate` fills `shape: "straight"`, `steps: 12`, `rot: 0` on stairs that have none; a round stair without `inner` gets 0. `renderFloor` wraps each stairs polygon and its new treads in `<g data-s="<i>" transform="rotate(<rot> cx cy)">` about the polygon's bounding-box centre, and draws `steps - 1` tread lines with class `tread`: for `straight`, parallel lines across the shorter axis of the bounding box; for `round`, spokes from the inner rim to the outer rim, and the inner circle drawn as a hole (one path, `fill-rule: evenodd`, so the floor shows through the well). New variable `--fp-tread` (#8b8578, 1.5 wide). `ops.ts` `stairsAt` keeps its 100 × 300 cm flight and adds the new fields; a new `roundStairs(c, dia, inner)` returns the 24-gon of the outer circle with `shape: "round"` and `inner` (default 0.3 of `dia`, rounded). The stairs panel gains: shape select `#ss`, steps `#sst`, rotation `#srot`, outer diameter `#sdia` and inner diameter `#sinner`, both shown only for a round one (changing the outer regenerates `pts`; the inner is clamped to `dia - 40`). A round stair, and any stair with `rot` other than 0, draws no corner handles: `renderFloor` skips them and the editor's overlay does too. The demo keeps its straight stairs and gains nothing.
- Test: `validate` rejects `steps: 1`, `steps: 3.5`, a `dia` on a straight stair and a missing `dia` on a round one; `migrate` fills the three defaults and a second run changes nothing; a render fixture of a 12-step straight stair has 11 `line.tread` inside the stairs group and a round one has 11 spokes; a round fixture with `inner: 60` renders the hole (evenodd path) and its spokes start at radius 30; Playwright: Add, Stairs, switch the shape to round, set the diameter to 200 and the inner to 80, `pts` has 24 points on the outer circle, `inner` is 80, and no corner handle is drawn.
- Done when: tests pass; the demo snapshot is updated with the tread lines; SPEC lists the fields.
- Break it: setting the rotation of a straight stair back to 0 brings the corner handles back and they sit on the drawn corners.

### S1.26 Stairs go on every floor (done)
- Outcome: stairs added once stand in the same place on every floor.
- Files: `src/editor/state.ts`, `src/editor/editor-app.ts`, `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `EditorState.addStairsEverywhere(t: { name; pts; shape; steps; rot; dia?; inner? }): void` snapshots the whole layout once, then pushes a copy into every floor with an id from `newId(floor, key, "stairs")` per floor, and selects the one on the current floor. `editor-app.ts` `addStairs` calls it instead of `commit`. Delete stays per floor: removing stairs removes them from the current floor only, and the stairs panel says so ("Stairs are added to every floor and deleted from one.").
- Test: state test: three floors, `addStairsEverywhere` leaves one stairs on each with the same `pts` and different ids, one undo step, and Undo removes all three; Playwright: Add, Stairs on the demo, switch to the first floor, the stairs are there at the same coordinates; delete them there and the ground floor still has its own.
- Done when: tests pass.
- Break it: a floor that already has stairs gets the new ones too, rather than being skipped: two flights are legitimate.

### S1.27 A new floor inherits the outline and the stairs (done)
- Outcome: adding a floor does not mean tracing the perimeter again.
- Files: `src/editor/state.ts`, `src/editor/panels.ts`, `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `EditorState.addFloor(title)` copies `outline` and `stairs` (deep copies, ids from `newId` against the new floor) from the *first* floor in the key order, which is the lowest; every other array stays empty. When the first floor has no outline, the new floor has none. The floor panel's hint says where the outline came from, and Delete floor is how the user starts a clean one.
- Test: state test: a layout whose ground floor has an outline of four points and one stairs; `addFloor("Attic")` gives the attic the same four points and one stairs with a different id and no rooms; adding a second floor still copies from the ground floor, not from the attic; one undo step.
- Done when: tests pass.
- Break it: a floor added when the only floor is empty is empty too, and nothing throws.

### S1.28 Red and orange buttons (done)
- Outcome: what a button destroys is visible before it is pressed.
- Files: `src/editor/editor-app.ts`, `src/editor/panels.ts`, `tests/editor/editor.spec.ts`.
- Interface: two classes in the editor's own styles: `.btn.danger` (background `--fp-motion`, text `--fp-bg`) and `.btn.warn` (background `--fp-open`, text `--fp-bg`). `danger` goes on `#reset`, `#fdel` and `#fdelyes` only. `warn` goes on every other delete: `#delv`, `#wdel`, `#deld`, `#odel`, `#rdel`, `#vdel`, `#fdel` of the furniture panel (renamed `#fudel`, because the floor panel already owns `#fdel`) and `#sdel`. No colour literal: both classes use the existing variables.
- Test: Playwright: `#reset` and `#fdel` carry class `danger`, the selection panels' delete buttons carry `warn`, and the furniture delete button answers to `#fudel`.
- Done when: tests pass; no other test still selects `#fdel` for furniture.
- Break it: the two `#fdel` ids no longer collide: the floor panel and the furniture panel can be open in turn without either button changing meaning.

### S1.29 The device icon sits on top, in a grey circle (done)
- Outcome: no name, wall or furniture hides a device icon, and every icon has the same backing circle.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`.
- Interface: the paint order of `renderFloor` ends with room names and *then* devices, so a device group is the last element of the plan. The circle behind each icon becomes `<circle class="halo" cx="12" cy="12" r="13"/>` with `.dev .halo{fill:var(--fp-halo);fill-opacity:var(--fp-alpha)}` (`--fp-alpha` is .25, one value shared by the halo, the camera cone and the S2.8 aura; it was .5, see DECISIONS) and `--fp-halo` (#8b8578, grey) in `FLOORPLAN_CSS`; the `fill` and `fill-opacity` attributes leave the markup, so Sprint 2 can colour the halo from state with one CSS rule. Nothing else about the group changes: the class list, the title and the hit target `g[data-x]` stay.
- Test: the render snapshot shows every `g[data-x]` after the last `text.lbl` of a room; a fixture with a device inside a named room asserts the order by index; the markup has no `fill-opacity` literal on the halo.
- Done when: tests pass; the demo snapshot is updated; the editor's hit testing is unchanged (`tests/editor/editor.spec.ts` still green).
- Break it: a device whose centre is exactly the centre of a room label is still the top element at that point (`elementFromPoint` returns the device group).

### S1.30 A colour for every device type (done)
- Outcome: the palette every device colour comes from, and the types `tv`, `computer` and `ac`.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/icons.ts`, `src/core/render.ts`, `src/editor/panels.ts`, `tests/core/{schema,icons,render}.test.ts`, `docs/SPEC.md`.
- Interface: `DeviceType` gains `"ac" | "tv" | "computer"`, in `DEVICE_TYPES` after `climate`. `DEVICE_ICONS` gains their MDI paths (`air-conditioner`, `television-classic`, `desktop-tower-monitor`) and `TYPE_LABELS` their labels (Air conditioning / heat pump, TV, Computers). `FLOORPLAN_CSS` gains one variable per type that has a colour of its own: `--fp-dev-light` (#e0a800), `--fp-dev-motion` and `--fp-dev-contact` (#d64545), `--fp-dev-heater` and `--fp-dev-climate` (#e8801a), `--fp-dev-ac-cool` (#2c7fb8), `--fp-dev-ac-heat` (#e8801a), `--fp-dev-tv`, `--fp-dev-plug` and `--fp-dev-computer` (#2c7fb8), `--fp-dev-camera` (#4a4a48), `--fp-dev-garden` (#3f8f4f); switch, humidity and anything else keep `--fp-idle`; plug and computer are grey when off, blue when on. Sprint 1.6 uses only the ones that do not need a state: `.dev-camera path{fill:var(--fp-dev-camera)}` and a sensor inside a room of kind `garden` gets the class `outdoor` from `renderFloor` (point in polygon of its centre, the rooms it already walks) with `.dev.outdoor path{fill:var(--fp-dev-garden)}`. The card applies the rest in S2.9. `migrate` needs no rule: the three types are new names, and an unknown type is already left alone for `validate` to report.
- Test: `validate` accepts the three and still rejects `"fridge"`; `DEVICE_ICONS` has a path starting with `M` for every member of `DEVICE_TYPES` (the existing icons test enumerates them, so it must be extended); a render fixture with a temp sensor inside a garden room has class `outdoor` on it and one inside a normal room does not.
- Done when: tests pass; SPEC's device type list and behaviours table match.
- Break it: a device standing in a garden room *and* a zone on top of it is still `outdoor`, and a device in no room at all gets no class and does not throw.

### S1.31 A camera shows what it sees (done)
- Outcome: a camera draws a 120 degree cone in dark grey at 25 % alpha, turned by its `rot`.
- Files: `src/core/render.ts`, `src/editor/panels.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: for a device of type `camera`, `renderFloor` draws, before the icon and inside the device's group so it turns with `rot`, `<path class="cone" d="M0 0 L… A…"/>`: a 120 degree sector of radius 100 cm (was 300, see DECISIONS), centred on the device, pointing along `rot` (0 is up, degrees clockwise, as everywhere else). `.cone{fill:var(--fp-dev-camera);fill-opacity:var(--fp-alpha);pointer-events:none}` (`--fp-alpha` .25, shared with the halo; it was .33, see DECISIONS). The cone is drawn in plan units, not in the icon's screen-size frame, so it keeps its size in centimetres as the user zooms. The device panel shows the rotation field of S1.23 for every device and adds, for a camera, the hint "The cone shows a 120 degree field of view, 1 m deep."
- Test: a render fixture with a camera at `rot: 90` has one `path.cone` whose first point is the camera's centre and whose sector spans 120 degrees about the +x axis; a camera with no `rot` points up; no other device type emits a cone.
- Done when: tests pass; the demo snapshot gains the cone of the demo hall camera.
- Break it: the cone does not catch the pointer: a click in the middle of a cone that lies over a room selects the room, not the camera.

### S1.32 One wall switch, several lamps (done)
- Outcome: two or more lights can name the same wall switch, and that switch can still be an icon of its own.
- Files: `src/core/schema.ts`, `src/core/bind.ts`, `src/editor/state.ts`, `tests/core/{schema,bind}.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `validate` drops two rules — "bound is used by more than one device" and "bound is also the entity of another device" — and keeps the rest: `bound` is an entity id, only on a light, different from that light's `entity`. `bind.ts` `placedEntities` no longer adds `bound`, so a switch that some light names is still offered in the Device menu and can be placed as its own grey icon; `unplacedCatalog` follows. `EditorState.bindChoices` offers every switch and plug in the catalog except the light's own entity, whether or not it is placed or already bound elsewhere; the current one always shows. `renderFloor` is unchanged: a light is on when its own entity or its `bound` is on, and the switch's own icon reads its own state.
- Test: `validate` accepts a fixture where two lights share `switch.hall` and that switch is also a placed device; `unplacedCatalog` lists a bound switch that is not placed; Playwright: bind two demo lights to the hall switch, then place the hall switch from the Device menu and both lights and the switch are on the plan.
- Done when: tests pass; the SPEC bullet on `bound` matches; the CLAUDE.md domain note on `bound` is updated in the same commit.
- Break it: a light bound to its own entity is still refused by `validate`.

### S1.33 Rotate the whole plan (done)
- Outcome: View, Rotate turns every floor in 45 degree steps so the plan lines up with north, and the card shows the same.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/editor-app.ts`, `src/editor/state.ts`, `tests/core/{schema,migrate,render}.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `Layout` gains `rotate?: number`; `validate` requires a multiple of 45 in `[0, 360)`; `migrate` fills 0. New `planPivot(l: Layout): Pt` in `render.ts`: the centre of the bounding box of every floor's outline together, so all floors turn about one point; with no outline anywhere, `[0, 0]`. `RenderOpts` gains `rotate?: { deg: number; pivot: Pt }`; when `deg` is not 0, `renderFloor` wraps its whole output in `<g transform="rotate(<deg> <px> <py>)">` and gives every `text` and every device group an extra `rotate(<-deg> <x> <y>)` about its own anchor, so names, values and icons stay upright while the drawing turns. `viewBoxFor(f, pad, rotate?)` fits the rotated outline. The editor: `View` gains "Rotate the plan" with two buttons, `#rotl` and `#rotr`, stepping `layout.rotate` by ∓45 as one undo step, and a reading of the current angle; `toSvg` un-rotates the pointer about the pivot, which is the one place plan coordinates are made, so hit testing, snapping and drag need no other change. The card passes the same `rotate` in S2.1 and needs nothing else.
- Test: `validate` rejects 30 and 360 and accepts 0 and 315; a render fixture at 90 has the group transform and the counter-rotation on a room name; `viewBoxFor` at 90 on a wide outline returns a tall box; Playwright: rotate the demo right twice, a corner that was top left is dragged by its handle and lands where the pointer is (the un-rotation is exercised), and the stored coordinates are unchanged after a rotate right and a rotate left.
- Done when: tests pass; the demo snapshot at rotate 0 is unchanged.
- Break it: rotating twice and back leaves `layout.rotate` at 0 and every coordinate byte-identical, so the rotation is never written into the data.

---

### S1.34 The grid is a setting (done)
- Outcome: the snap grid is none, 5, 10 or 50 cm, default 10, chosen in the View menu.
- Files: `src/editor/state.ts`, `src/editor/editor-app.ts`, `src/editor/ops.ts`, `tests/editor/editor.spec.ts`, `tests/editor/state.test.ts`.
- Interface: `EditorState.snapGrid: 0 | 5 | 10 | 50` replaces the boolean (0 = none), default 10. Every place that reads the boolean or the literal 5 (`snapCorner`, the drag rounding `g5` and the device, door and room drags, the `ops.ts` helpers that place new items on the grid) reads the one number. The chip "Snap 5 cm" becomes a View menu group "Grid" with four items, the current one pressed. The choice is kept in `localStorage` under its own key, wrapped in try/catch, and is not part of the layout. Alt still disables the grid for one gesture.
- Test: state test that each of the four values rounds a drag to its multiple and 0 leaves the point free; Playwright: with 10 selected a corner dragged by a few pixels lands on a multiple of 10, with 50 on a multiple of 50, with none anywhere; reload keeps the choice. Existing tests that assumed 5 are updated and say why.
- Done when: tests pass; SPEC editor section names the four values and the default.
- Break it: a stored value of 7 or "x" falls back to 10 without throwing; storage blocked still works.

### S1.35 Floor colours for rooms (done)
- Outcome: the room panel offers twelve floor colours as swatches.
- Files: `src/core/schema.ts`, `src/editor/panels.ts`, `tests/editor/editor.spec.ts`.
- Interface: `FLOOR_COLOURS: { name: string; hex: string }[]` exported from `src/core/schema.ts`, in this order: White ceramic #f4f4f0, Marble #e2dfda, Sand #e6d5b8, Terracotta #c98a63, Light oak #d8bd94, Warm wood #b98b5c, Dark oak #86643f, Walnut #5b4130, Light grey #b4b6b8, Grey floor #8b8e91, Belgian stone #4d4e50, Lava #38393b. The room panel shows them as twelve buttons `.sw` (title and aria-label are the name, the pressed one is marked) next to the free colour input `#rcol` from S1.16 (the input stays). There is no `dark` class and no light label colour: a dark floor keeps its label readable through the white text outline of S1.46, and its walls through the white edge outline of S1.35b (see DECISIONS, 2026-09-20 "S1.35: swatches only").
- Test: Playwright: click the Belgian stone swatch, the polygon's computed fill is `rgb(77, 78, 80)` and the swatch is marked pressed; click the default button and the fill is back.
- Done when: tests pass; the twelve are in SPEC.
- Break it: a colour that is not in the list (typed in the free input) still works and no swatch is pressed.

### S1.35b Walls and edges keep a white outline (done)
- Outcome: a dark wall or edge line stays visible on a dark floor (Lava, Belgian stone).
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: `--fp-outline` (#ffffff) in `FLOORPLAN_CSS`. `renderFloor` writes, before every room edge and free wall, a twin `<line class="eh <kind classes>">` with the same ends and no `data-e`; all twins come first, then the edges, so a twin never covers a neighbour's edge. `.eh{stroke:var(--fp-outline);stroke-linecap:round;pointer-events:none}` is 2 user units wider than the edge it backs (each kind has its own rule). It is the line version of the text outline: same colour, drawn behind. The stairs edges have none.
- Test: render fixture: one `line.eh` per room edge and free wall, each before every `line.e`; Chromium: on a Lava room the twin's computed stroke is `rgb(255, 255, 255)` and its stroke-width is greater than that of its edge, and a click on the edge still selects the edge, not the twin.
- Done when: tests pass; the demo snapshot is updated.
- Break it: the twin never catches the pointer (a click on the wall selects the wall).

### S1.36 Device colours by type (done)
- Outcome: one colour per device type, changeable for the whole group at once, stored with the layout so the editor and the card agree.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/editor-app.ts`, `src/editor/panels.ts`, `tests/core/{schema,render}.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `Layout` gains `colors?: Partial<Record<DeviceType, string>>`. `validate`: keys must be device types, values `#rrggbb`. `migrate` passes it through, never invents it. `renderFloor` sets `--fp-dev-<type>` on the root svg style from `layout.colors` (else the defaults of S1.30), so the palette CSS and the card's on-colour of S2.9 both follow it. View menu, "Device colours": a panel with one row per type (label, `<input type="color">`, reset) and "Reset all". One undo step per change, in the layout so it is saved.
- Test: `validate` rejects `{ light: "red" }` and `{ fridge: "#aabbcc" }`; a render fixture with `colors.light` puts that value in the svg style; Playwright: change the light colour, every light icon's computed fill changes, undo restores, Save then Open keeps it.
- Done when: tests pass; SPEC schema and editor sections list `colors`.
- Break it: a layout with no `colors` renders exactly as before (snapshot unchanged).

---

Diego, on names:

> also for the floor name, room name, zone name, pick from a dropdown populated
> with the values from HA. we are mapping not inventing. then for custom stuff
> we can add the plan name which matches the planimetry.
>
> yes. no custom names for things that are connected to HA. HA is
> authoritative. custom things can be deployed and named and also have a
> dropdown to attach them to an HA entity.

A floor links to an HA floor and takes its title from HA. A room or a zone
links to an HA area through the `area` id it already has, and takes its name
from HA. A custom thing — a pond, a pavement, a structure, a piece of
furniture, a zone with no area — keeps a plan name and may name one HA entity,
so the card can show that entity's state on it. Standalone, with no HA data,
every field is free text, as today. Old files keep working and nothing is
renamed behind the user's back. Schema stays version 2; every new field is
optional and `migrate` never invents one. S1.37 to S1.39 do this; S1.40 to
S1.42 are three defects the verifiers found.

### S1.37 A floor, a room and a zone can point at Home Assistant (done)
- Outcome: the layout can say which HA floor a floor is, which HA area a room or zone is, and which HA entity a custom shape shows; the stored name is the last name HA gave, so a plan never renders blank.
- Files: `src/core/schema.ts`, `src/core/ha.ts`, `src/core/index.ts`, `src/core/migrate.ts`, `tests/core/{schema,migrate,ha}.test.ts`, `docs/SPEC.md`.
- Interface: `Floor` gains `ha?: string`, the HA floor id (`room.area` already holds the HA area id, so no new field there). `Room` gains `entity?: string` and `Furniture` gains `name?: string` and `entity?: string`. `validate`: `ha` must be a non-empty string; `entity` must be an entity id like `sensor.pond`; `furniture.name` must be text. No rule looks anything up: `validate` stays offline and knows nothing of HA. `migrate` passes all four through unchanged and adds none of them; a v1 or older v2 file has none and stays valid. New file `src/core/ha.ts`, exported from `src/core/index.ts`, holds the data the host hands the editor and the card, and one pure function:
  ```ts
  export interface HaData { floors: { id: string; name: string }[]; areas: { id: string; name: string; floor_id?: string }[]; entities: { id: string; name: string; domain: string }[] }
  /** Copies the layout with every linked name refreshed from HA. Unlinked and unknown links are untouched. */
  export function applyHaNames(l: Layout, ha: HaData): { layout: Layout; changed: number };
  ```
  `applyHaNames` sets `floor.title` to the name of `ha.floors` entry `floor.ha`, and `room.name` to the name of the `ha.areas` entry `room.area`, when the id is there and the name differs; `changed` counts those. A floor with no `ha`, a room with an empty or unknown `area`, and every other field are left exactly as they were. The input is never mutated. `renderFloor` is not touched: it draws `floor.title` and `room.name`, which is why the name is stored and not looked up at draw time. That is what makes the card correct before `hass` has loaded and offline.
- Test: `validate` accepts a floor with `ha: "downstairs"`, a room with `entity: "sensor.pond"` and furniture with a name, and rejects `ha: ""`, `entity: "pond"` and a numeric furniture name; `migrate` on a v1 file gives no `ha` and no `entity`, and on a v2 file with all four keeps every one byte for byte; `applyHaNames` renames a linked floor and a linked room, counts 2, leaves an unknown area id and its name alone, returns `changed: 0` for a layout with no links, and does not change the object passed in (deep-equal check against a clone).
- Done when: tests pass; `npm run lint` clean; SPEC's schema block lists `ha`, `room.entity`, `furniture.name` and `furniture.entity`.
- Break it: `applyHaNames` on a layout whose room names are already the HA names reports `changed: 0` and returns a layout deep-equal to the input, so opening a plan twice writes nothing.

### S1.38 The editor picks names from Home Assistant (done)
- Outcome: with HA data present the floor title, the room name and the zone name are dropdowns of what HA has; a shape with no area keeps a free plan name and may point at one entity.
- Files: `src/editor/editor-app.ts`, `src/editor/panels.ts`, `src/editor/state.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `<floorplan-studio-editor>` gains the property `ha: HaData | undefined` (from `src/core/ha.ts`), set by the host — the HA panel in S3.3, nothing standalone — and passed on through `EditorState.ha` and so to every panel. With `ha` undefined every field stays the text input it is today. With `ha` set:
  - Floor panel: the title input is replaced by `#fha`, a select of "(not linked)" plus every `ha.floors` name, sorted by name. Choosing a floor sets `f.ha` and `f.title` to that name in one undo step. "(not linked)" deletes `f.ha` and leaves the title as it stands, and the `#ft` text input comes back under it, so a floor HA does not know can still be named.
  - Room panel, every kind: the `name` and `area id` inputs are replaced by `#ra`, a select of "(no area — custom)" plus every `ha.areas` name, sorted by name, with the areas already used by another room on any floor gathered in an `<optgroup label="Already on the plan">` and still selectable. Choosing an area sets `room.area` to its id, `room.name` to its name, and deletes `room.entity`, in one undo step; if that area is used by another room the status line says "<Name> is already on the plan". "(no area — custom)" deletes `room.area` content (sets it to `""`) and brings back `#rn`, the free "plan name", together with `#rent`.
  - `#rent`, "shows the state of": shown only for a room with no area. A select of "(none)" plus every `ha.entities` entry, grouped by domain with `<optgroup>`, sorted by name inside each. It writes `room.entity`, deleting the key for "(none)".
  - The furniture panel gains the same pair: `#fun` (plan name, free text, always) and `#fuent` (the entity select, the same list).
  - An id stored in the layout that HA does not have keeps its own option at the end of the select, selected, labelled `<id> (not in Home Assistant)`, with the hint "Home Assistant does not have this one. Pick another, or leave it." Nothing is cleared and nothing is renamed.
  - `plan label` is unchanged for every room: it is the planimetry's own mark, not a name.
- Test: Playwright, injecting `el.ha = { floors: [...], areas: [...], entities: [...] }` with `page.evaluate` next to the existing `el.layout` injection, one fixture with two floors, four areas and three entities: with `ha` unset `#rn` is a text input and `#ra` is a text input; with `ha` set `#ra` is a `select`, choosing "Kitchen" writes the id into `room.area` and "Kitchen" into `room.name`, one undo restores both; choosing an area another room already has puts it under the optgroup and writes the status line; "(no area — custom)" brings back `#rn`, typing in it writes `room.name` and leaves `area` empty, and `#rent` then appears and writes `room.entity`; picking an area again removes `entity`; a room whose stored `area` is `bogus` shows the extra option and keeps `bogus` after a render.
- Done when: tests pass; `npm run lint` clean; SPEC's editor section describes the three dropdowns and the free-text fallback.
- Break it: with `ha` set to `{ floors: [], areas: [], entities: [] }` the selects show only their "(none)" entries, nothing throws, and no name in the layout changes.

### S1.39 An old plan meets Home Assistant without being renamed (done)
- Outcome: opening an old plan in HA offers the obvious links and refreshes the names of the ones that exist, and says so; it never renames on its own.
- Files: `src/editor/editor-app.ts`, `src/editor/panels.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: when `ha` is set (and again whenever it is set anew), the editor runs `applyHaNames` (S1.37) on the layout. The result replaces the layout without an undo step — it is part of loading, not an edit — and the status line says "<n> names updated from Home Assistant" when `changed` is not 0, and nothing when it is 0. Only a linked floor or room is touched: a room whose `area` is empty or unknown to HA keeps its name whatever it says. For such a room, the room panel shows, above the area select, `#rmatch`: "Link to the Home Assistant area <Name>", when exactly one `ha.areas` name equals `room.name` ignoring case and outer spaces. One click does what choosing that area in the select does, as one undo step. No match, or more than one, shows no button.
- Test: Playwright: load a plan whose room `area` is `kitchen` and whose name is "Old kitchen", set `ha` with an area `kitchen` named "Kitchen"; the name becomes "Kitchen", the status line says "1 names updated from Home Assistant", and File, Undo does not bring "Old kitchen" back (it is not an undo step); a room with `area: ""` named "living" and an HA area "Living" shows `#rmatch`, keeps its name until the button is clicked, and after the click has the id, the HA name and one undo step; two HA areas both named "Living" show no button.
- Done when: tests pass; `npm run lint` clean; SPEC's editor section says the refresh happens on load, is announced, and is not undoable.
- Break it: with no HA data the same plan opens with every name exactly as stored and no status message.

### S1.40 Every coloured button is readable (done)
- Outcome: the text on the red, orange and blue buttons passes WCAG AA (4.5:1) in the editor.
- Files: `src/core/render.ts` (the variables in `FLOORPLAN_CSS`), `src/editor/editor-app.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: the verifier measured 2.16:1 on `.btn.warn` (light text on `--fp-open` #f28c28), 3.85:1 on `.btn.danger` (light text on `--fp-motion` #d64545) and 3.82:1 on `.btn.primary` (light text on `--fp-window` #2c7fb8). The button colours stop borrowing the plan's colours and get three of their own in `FLOORPLAN_CSS`: `--fp-warn:#f28c28`, `--fp-danger:#b02a2a`, `--fp-primary:#1f6699`. `.btn.warn` takes dark text (`--fp-ink`, 5.9:1 on that orange), `.btn.danger` and `.btn.primary` keep light text (`--fp-bg`, 6.6:1 and 5.4:1). Background and border use the new variable, so S4.8's theme map covers them and the door and motion colours on the plan stay free to change.
- Test: Playwright: for `#reset` (danger), `#rdel` (warn) and `#save` (primary), read the computed `background-color` and `color` in Chromium, compute the WCAG contrast ratio in the test, and assert it is at least 4.5; the helper that computes the ratio is checked against two known pairs (black on white 21, #767676 on white 4.54).
- Done when: tests pass; `npm run lint` clean; SPEC's editor line on coloured buttons says they meet AA.
- Break it: putting the old `--fp-open` value back as the danger background makes the test fail, not pass by rounding.

### S1.41 A rejected number goes back to what the state holds (done)
- Outcome: a numeric field that the editor refuses or clamps shows the value the layout actually has, not what was typed.
- Files: `src/editor/panels.ts`, `tests/editor/editor.spec.ts`.
- Interface: the verifier typed 1 and then 3.5 into the stairs `#sst` while the state held 12; the field kept the refused text. `number()` in `panels.ts` takes the panel context as its first argument, binds its value with lit's `live()` directive, and calls `c.refresh()` after every change, so the field is re-rendered from the state whether the handler committed or not. Every caller is updated; the fields that already use `live` by hand (`#rrot`) are left as they are.
- Test: Playwright: with stairs of 12 steps, type 3.5 into `#sst` and blur — the field reads 12 and `stairs.steps` is 12; type 60 — the field reads 12; type 20 — the field and the state read 20; type 1 into the furniture width `#fw`, which clamps at 5 — the field reads 5.
- Done when: tests pass; `npm run lint` clean.
- Break it: a value the editor accepts is not reverted: typing 20 into `#sst` leaves 20 on screen after the re-render, so the fix cannot be a blanket reset.

### S1.42 A device never hides a room name (done)
- Outcome: a room name pushed under a device icon moves out from under it, so the demo no longer reads "Li·ng" and "Kit·hen".
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: devices stay on top (S1.29); the name moves instead. In `renderFloor`, before a room's name is written, its box is `width = 0.6 * size * name.length`, `height = 1.2 * size`, its centre 0.35 * size above the text baseline (the SVG y is the baseline), where `size` is the font size already used (14 k for a room, 10 k for a zone). A device collides when its centre is within `13 * k + height / 2` vertically and `13 * k + width / 2` horizontally of the box centre; only devices the filter draws count. The name is then tried at `cy + 28 * k`, and if that collides too at `cy - 28 * k`, and if both collide it stays at `cy`: three candidates, no search. The `label` line keeps its 16 k gap below whichever the name took. Zone names follow the same rule with their own size.
- Test: render fixtures: a room with a device on its centroid draws the name at `cy + 28k`; devices on the centroid and 24 cm below it draw it at `cy - 28k`; devices on all three spots leave it at `cy`; a room with no device near the centre is byte-identical to today; a zone follows the same three steps. Playwright on the demo: the "Living" text box and every device halo circle on that floor do not overlap (bounding boxes read from the DOM).
- Done when: tests pass; `npm run lint` clean; the demo snapshot is updated and the diff shows only the moved names.
- Break it: a device that the type filter hides does not move a name; the name sits at the centroid again once it is filtered out.

### S1.49 A Re-center button (done)
- Outcome: one click in the View menu brings the whole floor back into view after zooming and panning: every room, device, stairs, wall and piece of furniture of the current floor, not only the outline that "Fit to window" uses.
- Files: `src/core/render.ts`, `src/editor/state.ts`, `src/editor/editor-app.ts`, `tests/core/render.test.ts`, `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `contentPoints(f: Floor): Pt[]` exported from `render.ts`: every point of the outline, rooms, stairs, walls, openings, extras, furniture and devices (a heater's two ends, other devices their centre). `EditorState.recenter()` sets the view of the current floor to the box round `contentPoints` with an 80 cm margin, in the turned frame when the plan is rotated, like `fit()`; it writes nothing to the layout and is no undo step. View menu button `#recenter` "Re-center", next to "Fit to window" (the editor has no zoom buttons, so no toolbar). Zoom and pan are lost by design.
- Test: unit: `contentPoints` includes a device and a room outside the outline, and the stairs corners; `recenter` gives a view that contains all of them, also at rotate 45; Playwright: wheel-zoom in, drag the background so the plan is off screen, click Re-center: the union of the rooms', devices' and stairs' screen boxes lies inside the svg's box, at rotate 0 and at 45; the layout is byte-identical and Undo stays disabled.
- Done when: tests pass; SPEC's View entry names it.
- Break it: a floor with nothing but an empty outline, or no outline at all, does not throw and shows a sensible box.

### S1.43 Rotation is buttons: 30, 45, 60, 90, reset (done)
- Outcome: no rotation textbox is left. Four buttons turn the selected thing by 30, 45, 60 or 90 degrees, in a direction the user picks, and Reset puts it back to 0.
- Files: `src/editor/panels.ts`, `src/editor/state.ts`, `src/editor/editor-app.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: one helper `rotateButtons(c, id, current, apply)` in `panels.ts`, used by stairs (`srot`), furniture (`fr`), devices and cameras (`vrot`) and rooms (`rrot`). It draws a row: a cw/ccw toggle (`#rdir`, `aria-pressed`, default cw, kept in `EditorState.turnDir` for the session) and the buttons `#rot30`, `#rot45`, `#rot60`, `#rot90` with an id prefix per panel (`srot30`, `frot30`, `vrot30`, `rrot30`). Pressing N sets `rot = (rot + dir * N) mod 360`, one commit. A `Reset` button (`<prefix>reset`) sets `rot` to 0 and, for a device, deletes the field. A room has no stored angle (`rotatePoly` moves its corners), so it gets the four buttons and the toggle but no Reset. Rooms stay rotatable only when unsnapped; the buttons are disabled and the hint stays as it is today. Walls, doors and openings keep their `angle (deg)` field: it is an absolute angle of a line, not a turn.
- Test: Playwright, real clicks: with stairs at rot 0 click 30 then 45: rot is 75; switch to ccw and click 90: rot is 345; Reset gives 0. Same for a furniture piece and a device (Reset deletes `rot`). A snapped room has the buttons disabled; after Unsnap, 90 turns its corners a quarter turn about the centre. No `input#srot`, `#fr`, `#vrot` or `#rrot` exists. One undo reverts one press.
- Done when: tests pass; `npm run lint` clean; SPEC's rotation lines describe the buttons.
- Break it: 360 wraps to a value below 360, and a press on a locked room changes nothing and adds no undo step.

### S1.44 Stair steps are computed from the length (done)
- Outcome: the step count is never typed. It is the run length divided by a 40 cm tread, rounded.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/ops.ts`, `src/editor/panels.ts`, `tests/core/*.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `stairSteps(t: Stairs): number` in `src/core/geometry.ts` or `ops.ts`, exported from core: for a straight run `max(2, round(length / 40))`, where length is the long side of the box (the direction the treads run along); for a round stair `max(2, round(pi * (outer + inner) / 2 / 40))` on the mean circumference. `steps` stays in the schema, so old files load, but it is derived: `migrate` recomputes it and ignores a stored value that disagrees, and every edit that changes the shape recomputes it. `renderFloor` draws `stairSteps(t)` treads. The editable `#sst` field goes; the panel shows `steps: N` as read only text (`#sstn`). `validate` still requires an integer from 2 to 40 and clamps nothing.
- Test: unit: a 300 cm run gives 8 (7.5 rounds up), 100 cm gives 3 (2.5 up), 60 cm gives 2 (floor of 2 holds); a round stair of outer 200 and inner 80 gives round(pi * 140 / 40) = 11; `migrate` on a file with `steps: 30` and a 300 cm run returns 8. Playwright: no `#sst` exists; stretching the run by a corner drag changes `#sstn` and the treads drawn.
- Done when: tests pass; SPEC states the 40 cm tread.
- Break it: a run of 10 cm gives 2, not 0 or 1; a stored `steps: 99` never reaches the renderer.

### S1.45 The icon circle is white and readable (done)
- Outcome: a device icon sits on a white disc, so a coloured glyph is readable on any floor colour.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: the `.halo` circle is white at 75 % alpha with a 1 px grey border (`--fp-halo`), radius 3 px larger than the icon (r=13 in the 24-unit icon box today, so the circle grows to r=16 in that box and the 1 px border is drawn in screen pixels with `vector-effect:non-scaling-stroke`). The camera cone and the active-colour tint keep `--fp-alpha` at .25; only the disc uses the new `--fp-disc-alpha:.75` and `--fp-disc:#fff`. Both are variables in `FLOORPLAN_CSS`. The S1.42 collision uses the new radius.
- Test: render: the CSS holds the three variables and `.halo` uses them; Playwright: computed `fill` of a halo is white, `fill-opacity` .75, `stroke` grey, `stroke-width` 1px; the camera cone `fill-opacity` is still .25; the disc radius on screen equals the icon size plus 3 px.
- Done when: tests pass; the S1.42 test still passes with the new radius.
- Break it: a device on a dark room colour still shows a white disc; setting `--fp-alpha` does not change the disc.

### S1.46 All text has a white outline (done)
- Outcome: every label is readable on any background: dark grey text with a white outline, never black, never a dark-background-only rule.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: one rule for `.lbl` and `.val` and every other SVG text: `fill:var(--fp-text)` with `--fp-text:#3a3a3a`, `paint-order:stroke`, `stroke:var(--fp-outline)`, `stroke-width:3`, `stroke-linejoin:round`. `--fp-outline` is the S1.35b variable, white. Any rule that adds the outline only on a dark floor, and any `fill` that is black or `--fp-ink` on a text element, is removed. Extras and stairs names use the same class.
- Test: Playwright: for each of a room name, a zone name, a device label, a temperature value and an extra's name, the computed `fill` is rgb(58, 58, 58), `stroke` is white, `paint-order` starts with `stroke`; unit: no `fill="var(--fp-idle)"` or dark-only outline rule is left in the CSS or the markup of text.
- Done when: tests pass; SPEC's text line says white outline, dark grey text.
- Break it: a room on the darkest room colour still has the white outline on its name.

### S1.47 A room edge can be deleted (done)
- Outcome: one side of a room can be taken away. The room stays closed for area and snapping; only the line is not drawn.
- Files: `src/core/schema.ts`, `src/core/render.ts`, `src/editor/ops.ts`, `src/editor/panels.ts`, `tests/core/*.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `WALL_KINDS` gains `"none"`. `renderFloor` skips a "none" edge and its white twin (S1.35b), and its hit line; the corner handles and the selection line stay so it can be picked again. The edge panel gets an orange `Delete` button (`#edel`, class `warn`) that calls `setEdgeKind(f, ref, "none")` for the edge and for the same edge in the neighbour room when they share it (`edgeRooms`). If a door or window lies on the edge, `#edel` asks first (`#edelyes`, `#edelno`, as the floor delete does). A "none" edge is listed in the kind select as `not drawn`, so it can be brought back. Area, centroid, snapping and `inside` ignore `wk`. A zone edge is `boundary` only (existing rule) and keeps it.
- Test: unit: `validate` accepts `none`; `renderFloor` output has one fewer edge line and one fewer twin; area unchanged. Playwright: click an edge, Delete: the line is gone, the neighbour's shared edge too, undo brings both back in one step; with a door on the edge the confirm shows and Cancel changes nothing.
- Done when: tests pass; SPEC lists `none`.
- Break it: deleting all four edges of a room leaves it selectable by its fill; a stored `none` in a zone is an error.

### S1.48 A closed loop of walls becomes a room (done)
- Outcome: drawing walls until the last point meets the first makes a room, zone or garden out of them, so the user does not draw the same shape twice.
- Files: `src/editor/ops.ts`, `src/editor/state.ts`, `src/editor/editor-app.ts`, `tests/editor/ops.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `closedLoop(f, wall): Pt[] | null` in `ops.ts` walks the drawn walls from the one just added and returns the ring of points when the last end is within the snap distance of the first start and the ring has three or more corners. The ring must pass through the first point of the chain just drawn (`closedLoop(f, wall, tol, through)`): a chain that comes back to an intermediate corner stays walls. The perimeter Outline is never part of a loop. On close, the editor removes those walls and adds one room in the same commit (undo removes the whole room in one step): kind `room` for wall or external walls, `zone` for dotted, `garden` for fence or edge; `wk` per edge takes the walls' kind (`boundary` for a zone). The new room has an empty `area`, is selected, and its name field is focused; it can be renamed and linked to an HA area like any room. The status line says `Room created from 4 walls`. The ring is at most 12 walls (`MAX_RING`). A chain that closes on its first corner with more walls stays walls, and the status says `13 walls, too many to make a room (max 12)`.
- Test: unit: four walls in a ring give one room with four points and matching `wk`; three walls that do not close give null; a ring through the outline does not convert. Playwright: draw four walls with real clicks, the last onto the first point: one room exists, no walls, it is selected, one undo removes the room, and no walls come back (the walls are only drawn on commit); dotted gives a zone, fence a garden.
- Done when: tests pass; SPEC's drawing section describes it.
- Break it: closing at 30 cm from the first point (outside the snap) does not convert; two rings sharing a wall make two rooms, not one.

### Sprint 1.6 closed, 2026-09-20

S1.14 to S1.49, 60 commits, merged into `main` and pushed. On `main` after the
merge: lint clean, 457 unit tests, 284 Playwright tests, build green.

Verify (Sonnet) and review (Opus) found seven defects the suites had missed:
the hatch lost to a `:not([fill])` rule, a rotation test flaked because
`onFocusOut` cleared a newer selection, a partly shared edge survived Delete,
a wall chain closing on an intermediate corner made a broken room, a ring of
more than twelve walls failed silently, a motion sensor that was on never
faded, and a drawn ring that swallowed a wall of another kind produced a
layout `validate` refuses. Each is now a test. The lessons are in
`docs/WORKFLOW.md` and `CLAUDE.md`.

Carried into Sprint 2: `layout.colors.ac` is stored but drives no state colour
yet (S2.10 decides), the S2.8 aura reads `--fp-alpha`, and S2.9 must add the
light-fill check that S1.36 could not make yet. Left open on purpose: the demo
"Garden" and "Garden pond" names overlap, furniture width has no upper bound,
and the turn-direction toggle states its direction in both its name and its
pressed state.

## Sprint 1.7 — measuring (E2)

### S1.50 A measure grid with metre markers (done)
- Outcome: the editor shows how big things are without measuring them one by one: a faint 50 cm grid behind the plan, with the metres numbered along the X and Y axes.
- Files: `src/editor/editor-app.ts`, `src/editor/state.ts`, `src/core/render.ts` (CSS only), `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: a private `measure(k: number): string` in `editor-app.ts` returns the grid as SVG and is placed **before** the `renderFloor` output, so the plan draws over it; when the plan is turned it goes inside the same `plan-turn` group, so the grid stays square with the walls and with the snap grid. Lines are at multiples of 50 cm of the layout's own coordinates (…, -50, 0, 50, …), covering `viewBoxFor(f)` plus its padding. Two classes in `FLOORPLAN_CSS`: `.mg{stroke:var(--fp-measure);stroke-width:.5;vector-effect:non-scaling-stroke}` and `.mg.m{stroke-width:1}` for the whole-metre lines, with `--fp-measure:#3a3a3a` at `stroke-opacity:.12` for 50 cm and `.22` for a metre. Numbers are drawn at every whole metre along the top edge and the left edge of that area, as `<text class="lbl mg-n" font-size="${10 * k}">`, the value in metres with no decimals (`-2`, `0`, `3`), kept upright under plan rotation with the same `upright()` helper the length labels use, and the origin label reads `0 m` so the unit is stated once. Step up when the plan is huge: if either axis would need more than 400 lines, use 100 cm, then 500 cm; the numbers follow the step. A `measure` boolean on `EditorState`, default true, is kept in `localStorage` under `floorplan-studio:measure` next to `GRID_KEY` (a viewer preference, never in the layout, never an undo step, and a blocked storage must not throw). The View menu gets a chip `#mgrid` with `aria-pressed`, next to the Grid group.
- Test: unit: the stored preference reads back, a missing or junk value gives true, and a throwing `localStorage` is survived. Playwright: with the demo, `.mg` lines are 50 cm apart in plan units and sit before the first room in DOM order; computed `stroke-opacity` is .12 for a 50 cm line and .22 for a metre line, and `stroke-width` is the non-scaling half pixel; the number at x = 0 reads `0 m`, the one a metre right reads `1`; toggling `#mgrid` off removes every `.mg` and the choice survives a reload; at plan rotation 45 the grid lines turn with the walls while the numbers stay upright (computed screen angle 0); a floor 600 m wide draws the 5 m step and no more than 400 lines per axis.
- Done when: the tests pass, the toggle is in the View menu, and SPEC's editor section describes the measure grid. The card is untouched: `renderFloor` never emits `.mg`.
- Break it: with the grid off, Undo is still disabled by it; an empty floor (no rooms) still draws a grid around the origin and does not divide by zero; a layout whose coordinates are all negative numbers its axes with negative metres.

### S1.51 Scale furniture by its corners (done)
- Outcome: a table, a bed, a tree or a patio is sized by dragging a corner, not by typing two numbers. Devices, doors, windows and stairs are not touched.
- Files: `src/editor/editor-app.ts`, `src/editor/ops.ts`, `src/core/schema.ts` (bounds only), `src/core/render.ts` (CSS only), `tests/editor/ops.test.ts`, `tests/core/schema.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: when a furniture piece is selected, the overlay draws four `<circle class="h" data-fh="<i>:<c>">` handles at the corners of its box, `c` being `nw|ne|se|sw`, turned by the piece's `rot` like the highlight rect already is, radius `5 * k` as the other handles. A new `Drag` case `{ type: "fscale"; base: Floor; i: number; corner: "nw"|"ne"|"se"|"sw"; moved: boolean }`: the opposite corner stays where it is, the dragged corner follows the pointer in the piece's own frame (turn the pointer by `-rot` about the centre first), and `w`, `h`, `x` and `y` are recomputed from the two corners. `Shift` keeps the proportions the piece had when the drag started; the snap grid applies to the moving corner and `Alt` disables it, as everywhere else. `scaleFurniture(m, corner, to, opts)` in `ops.ts` holds the arithmetic and is unit tested on its own. One undo step per drag, named `Scaled the sofa` (its name, else its symbol), and no step when nothing moved. The width and depth fields follow the drag live. Bounds: `w` and `h` are clamped to 5 cm and 2000 cm in the drag and in the panel, and `validate` rejects a stored `w` or `h` outside that range (it has no upper bound today).
- Test: unit: `scaleFurniture` from each of the four corners moves the centre by half the change and leaves the opposite corner within 0.01 cm, at `rot` 0, 30 and 90; Shift keeps `w/h` within 0.01; the clamps hold at both ends; `validate` refuses `w` of 0, of 5000 and of `NaN`. Playwright: select the demo's sofa, drag its `se` handle with real pointer events, and its width and depth grow to the dragged size while the `nw` corner stays within 1 cm of where it was (measured from the DOM, at plan rotation 0 and at 45); Shift keeps the ratio; the panel fields show the new numbers; one Undo restores the old size exactly; a drag that ends where it started adds no undo step.
- Done when: the tests pass; SPEC's editor section says furniture scales by its corners and lists the 5 to 2000 cm bounds.
- Break it: dragging a corner past its opposite one clamps at 5 cm and never flips the piece or makes it negative; a tree at `rot` 45 scales along its own axes, not the screen's; the handles do not appear for a device or a door.
- Note: an extra (the dashed named shape) already resizes by dragging either end, so it needs no handles; say so in SPEC where extras are described. Confirm that is true before you write it.

### S1.52 The outline has wall kinds, and its edges can be deleted (done)
- Outcome: the house perimeter is external by default, its kind can be changed like any other edge, and a perimeter wall can be deleted. The demo shows external walls where the house meets outside.
- Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/render.ts`, `src/editor/ops.ts`, `src/editor/panels.ts`, `demo/layout.json`, `tests/core/*.test.ts`, `tests/editor/*.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: `Floor` gains `owk?: EdgeKind[]`, one entry per outline edge, same meaning as `Room.wk`. `validate` accepts it only when its length equals `outline.length` and every entry is an `EdgeKind`. `migrate` fills a missing `owk` with `external` for every edge, at v1 and at v2, so an old plan gains a proper perimeter. `renderFloor` passes it: the `o` poly becomes `{ id: "o", pts: f.outline, wk: f.owk }`, so `none` skips the line and leaves the editor's faint guide exactly as it does for a room. `insertPoint`, `removePoint` and anything else that changes `outline` keep `owk` the same length (a new point splits an edge into two of that edge's kind; a removed point leaves the kind of the edge that survives). `edgePanel` shows the kind select and the orange Delete for an outline edge too: `setEdgeKind(f, "outline", i, k)` writes `owk`, and Delete asks first when a door or window lies on that edge, as it already does. A room edge that shares the same segment is set with it, as today. The outline keeps bounding the house whatever the kinds are: `viewBoxFor`, `contentPoints`, area and snapping ignore `owk`.
- Demo: `demo/layout.json` gets `owk` of `external` on every outline edge, and every room edge that lies on the outline is `external` too, so the starter template teaches the distinction: external where the house meets outside, `wall` inside.
- Test: unit: `migrate` on the v1 file and on a v2 file without `owk` gives `external` everywhere and is idempotent; `validate` refuses a wrong length, a bad entry and a non-array; `insertPoint` and `removePoint` on the outline keep `owk` in step; `renderFloor` draws an outline edge of kind `none` as a guide only, and the demo has no `wall` edge on the perimeter. Playwright: click a perimeter edge, the panel says External wall, change it to Internal and the computed stroke-width changes from 8 to the internal width, Delete removes the line and one Undo brings it back with its kind; with a door on it the confirm shows and Cancel changes nothing; the outline still fits the view after a perimeter edge is deleted.
- Done when: tests pass; SPEC's schema block lists `owk` and the editor section says the perimeter is external by default and deletable.
- Break it: deleting every outline edge leaves the house still selectable and still framed by Fit to window; a stored `owk` one entry short is refused with a clear message; a plan turned 45 degrees still shows the external thickness.

### S1.53 A light and a dark theme (done)
- Outcome: the plan and the editor read well on a light background and on a dark night-blue one, and the dark theme matches a Home Assistant dark dashboard.
- Files: `src/core/render.ts`, `src/editor/editor-app.ts`, `src/editor/state.ts`, `src/editor/panels.ts`, `tests/core/render.test.ts`, `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts`, `docs/SPEC.md`.
- Interface: every colour is already a `--fp-*` token, so a theme is a second set of values, not a second stylesheet. `FLOORPLAN_CSS` keeps today's values as the light theme on `:root`, and adds `[data-theme="dark"]` (set on the `<svg>` root, so one plan can be dark while the page is not) with the dark values, plus `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){...same...}}` so "auto" needs no script. Dark values: page `--fp-bg:#111c2b`, room fill `#1c2a3a` (a room is slightly lighter than the page), ink and walls near-white `--fp-ink:#e8e6e0`, `--fp-text:#e8e6e0` with `--fp-outline:#111c2b` (the white text outline of S1.46 inverts: light text, dark outline, the same trick the other way), `--fp-disc:#1c2a3a` with `--fp-disc-alpha:.75` and a light grey border, `--fp-measure:#e8e6e0` at the same faint opacities, `--fp-halo` and `--fp-tread` lightened. Device colours, the motion red, the heater orange and the light yellow keep their hue: they carry meaning and they read on both grounds; where one falls below 4.5:1 on the dark ground, lighten that token in the dark block rather than changing its hue. `renderFloor` gains `theme?: "light" | "dark"` in `RenderOpts`, which writes the attribute; nothing else in core reads it. The editor gets a three-way chip group in the View menu, `#th` with Auto, Light, Dark, default Auto, kept in `localStorage` under `floorplan-studio:theme` next to the grid and measure keys (never in the layout, never an undo step, a throwing storage must not break the editor). The editor's own chrome (panels, menus, chips, buttons, fields) follows the same theme: its CSS uses the same tokens, and every button keeps at least 4.5:1 contrast in both themes, the rule S1.40 set.
- Test: unit: `renderFloor` with `theme: "dark"` writes the attribute and without it writes nothing; the dark block defines every token the light block defines (compare the two key sets, so a new token cannot be forgotten). Playwright, all by computed style: in dark, the page background, a room fill, a wall stroke, a room name fill and its stroke, the device disc and the measure grid all take the dark values; a room name on a dark room has a dark outline and light fill; every `.btn` in the editor is at least 4.5:1 against its own background in both themes (compute it, as the S1.40 test does); the chip switches Light, Dark and Auto, the choice survives a reload, and Auto follows the emulated `prefers-color-scheme` both ways.
- Done when: tests pass; SPEC has a theme section listing the tokens and saying the card will follow Home Assistant's theme in Sprint 2.
- Break it: a layout with a per-room colour keeps that colour in both themes (it is the user's choice) and its name stays readable; switching theme mid-drag does not lose the drag; a blocked `localStorage` falls back to Auto.

## Sprint 2 — card (E3)

### S2.1 Card element (done)
- Outcome: `custom:floorplan-studio-card` renders a floor from config or the integration.
- Files: `src/card/floorplan-studio-card.ts`, `tests/card/card.test.ts` (vitest + jsdom).
- Interface: `class FloorplanStudioCard extends LitElement` with `setConfig(c: { floor?: string | "all"; fade?: number; room_glow?: boolean; layout?: Layout; layout_url?: string })`, `set hass(h)`, `getCardSize()`, `static getStubConfig()`. Layout source order: `config.layout`, then `config.layout_url` (fetched once), then websocket `floorplan_studio/load`. Registers itself on `window.customCards`. Renders `renderFloor(..., { state: hass.states, now: Date.now(), fade, roomGlow })` inside an `<svg>` with `viewBoxFor`. The card must draw openings (erase line) and extras (dashed line plus name): `renderFloor` already does, shared with the editor since the S1.7 review fixes, so the card only has to call it and not redraw them. A 1 s timer re-renders only while any motion device is within its fade window. The card sets `theme` (S1.53) from Home Assistant, dark when the dashboard is dark, and never hard-codes it.
- Test: with a stub `hass` and `config.layout = demo`, the shadow DOM contains one `polygon[data-r]` per room; changing a light state in the stub and setting `hass` again toggles the `on` class.
- Done when: tests pass; `npm run build` emits `dist/floorplan-studio-card.js` under 300 kB.
- Break it: `setConfig({})` with no layout shows the text "No layout: install the Floorplan Studio integration or set layout_url".

### S2.2 Lights, switches, plugs (done)
- Outcome: tap toggles, hold opens more-info, light colour and brightness shown.
- Files: card, `src/card/actions.ts`, `tests/card/actions.test.ts`, `src/core/render.ts`, `tests/core/render.test.ts` (review: colour/opacity moved into `renderFloor`, see DECISIONS).
- Interface: `tap` → `hass.callService(domain, "toggle", { entity_id })`; hold (≥ 500 ms) → `fireEvent(this, "hass-more-info", { entityId })`. Light on: icon `fill` from `attributes.rgb_color` if present else `--fp-on`, opacity `brightness/255` floor 0.35.
- Test: pointerdown+up within 500 ms calls `callService` once with `light.toggle`; 600 ms fires `hass-more-info`; rgb `[255,0,0]` gives `fill="rgb(255,0,0)"`.
- Note: the aura around a lit lamp is S2.8, the halo colour is S2.9. This task is the tap, the hold and the icon colour.
- Done when: tests pass.
- Break it: two taps within 300 ms toggle twice, not once (no debounce that eats input).

### S2.3 Contact sensors on doors (done)
- Outcome: a door or window with `sensor` on draws orange.
- Test: covered by render tests; card test: state on → `line[data-d].open` exists; tap on the door fires more-info for the sensor.
- Done when: the demo's three sensor doors respond in the jsdom test.
- Break it: a door whose `sensor` entity is missing from `hass.states` draws normally.

### S2.4 Motion fade (done)
- Outcome: motion goes red on `on` and fades to grey over `fade` seconds from `last_changed`, even after the sensor returns to `off`.
- Interface: fade uses `last_changed` of the most recent `on`; the card keeps `lastOn: Record<entity, number>` updated on each `hass` set; render passes it as `now`/`last_changed` so a sensor that already went `off` keeps fading from its last `on`.
- Test: fake timers; state on at t0 → `--fp-fade:1`; at t0+5 s with `fade: 10` → `0.5`; sensor off at t0+2 s does not reset the fade; at t0+10 s → `0` and the timer stops.
- Done when: tests pass; no timer runs when nothing is fading (assert `setInterval` count).
- Break it: `fade: 0` shows red only while `on`.

### S2.5 Sensors, climate, camera, media (done)
- Outcome: temp and humidity labels; heater bar orange when `hvac_action === "heating"`; camera and media open more-info on tap; media accent when `playing`.
- Test: stub states → label text `21.5 °C`, `48 %`; climate heating → `line.heater.on`; tap camera fires more-info with its entity.
- Done when: tests pass.
- Break it: a sensor with state `unknown` shows `–`, not `unknown`.

### S2.6 Room glow, floor switcher, unavailable (done)
- Outcome: room fill tints when any light in it is on (`room_glow`); `floor: "all"` shows chips to switch floors; unavailable entities are struck through.
- Interface: a device is "in" a room by point-in-polygon of its `x,y` (heaters: midpoint). Chips are inside the card, top-left, class `fp-floors`.
- Test: light on in room A → `polygon[data-r].glow` for A only; chips count equals floors; unavailable → class `unavailable`.
- Done when: tests pass.
- Break it: a device outside every room glows nothing and throws nothing.
- Note: unavailable was already built by S2.2/S2.3/S2.5's `classOf` (the `unavailable` class on `.dev`); this task added coverage but no new code for it. `renderFloor` still uses `opacity:.45`, not a literal strike-through, for that class — an undocumented choice already in place before this task, out of scope to change here.

### S2.7 Covers on doors (done)
- Outcome: a door with `cover` acts after a confirm dialog whose text matches the action it takes.
- Interface: tap on such a door → in-card dialog and Cancel / action button, both derived from the same live read of `hass.states[cover].state`: not `"open"` (closed, opening, unknown, unavailable, or missing) → "Open <name>?" with an Open button that calls `cover.open_cover`; `"open"` → "Close <name>?" with a Close button that calls `cover.close_cover`. The read happens again at press time, so a cover that changes state while the dialog is open re-renders the label and the eventual press acts on the state shown then, never against its own label. Door line class `cover-open` when the cover is open. The dialog carries `role="dialog"`, `aria-modal="true"`, and `aria-labelledby` pointing at the question text.
- Test: tap on a closed cover → "Open …" dialog, Open → `callService("cover", "open_cover", { entity_id })`; tap on an open cover → "Close …" dialog, Close → `callService("cover", "close_cover", { entity_id })`; a state change while the dialog is open flips the label and the eventual call matches it; Cancel → no call; the dialog's `role`/`aria-modal`/`aria-labelledby` read back correctly.
- Done when: tests pass.
- Break it: a second tap while the dialog is open does not open a second dialog.

### S2.8 A lit lamp casts an aura (done)
- Outcome: a light that is on draws a soft round aura, 2 m across, in its own colour.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/card/card.test.ts`.
- Interface: for a device of type `light` that is on, `renderFloor` draws `<circle class="aura" r="100"/>` at the device's centre, in plan units, before every device group and after the rooms, so one lamp's aura never hides another's icon. `.aura{fill:var(--fp-aura);fill-opacity:var(--fp-alpha);pointer-events:none}` (`--fp-alpha` is .25, the value of the halo and the cone; it was .5) with `--fp-aura` (#f0c419). A light whose state carries `rgb_color` sets `--fp-aura` on its own circle through the inline `style` that the device group already uses, so the aura is the colour the lamp actually shows; a lamp bound to a switch takes the switch's state and the default colour. Off, unavailable and unknown draw no aura.
- Test: a card test with one light on has one `circle.aura` of radius 100 at the lamp's coordinates and none when it is off; a light with `rgb_color: [255,0,0]` has `--fp-aura:rgb(255,0,0)` in its style; the aura does not catch the pointer (a tap at the aura's edge over a room selects nothing).
- Done when: tests pass; the markup still has no `#rrggbb` literal outside `FLOORPLAN_CSS`.
- Break it: twenty lights on at once still render in one pass and the icons stay readable (the auras are behind every icon, not behind only the next one).

### S2.9 A device wears its colour when it is on (done)
- Outcome: an active icon and its halo take the colour of the device, so the plan reads at a glance.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/card/card.test.ts`, `docs/SPEC.md`.
- Interface: `renderFloor` already puts `on` on a device group that is active. One CSS rule per type sets `--fp-dev` on `.dev-<type>.on`, and two shared rules use it: `.dev.on path{fill:var(--fp-dev)}` and `.dev.on .halo{fill:var(--fp-dev)}` (the halo keeps its `--fp-alpha` opacity, 25 %, from S1.29, so the circle lightens in the device's colour). The palette of S1.30 supplies the values: light yellow, motion and contact red, heater and climate orange, tv, plug and computer blue when on (grey when off), switch and humidity grey — grey being `--fp-idle`, so those two look the same on and off, which is what Diego's list says. A contact device draws red whether it is a device icon or a door sensor. No new state reading: `on` is the class the card already computes. Amended by S1.37: a room or a piece of furniture with an `entity` gets the same `on` class when that entity's state is `on`, `open` or `playing`, and the CSS gives the shape a light tint (`.room.on`, `.furn.on`), so a pond pump or a gate reads on the plan. A room with an `area` has no `entity` and is never tinted this way.
- Test: render fixtures with the state stub: a motion device that is on has `--fp-dev` resolving to the red variable and its halo the same; a wall switch that is on draws no brighter than off; a tv, a plug and a computer that are on are blue and off are grey; a water room with `entity` on carries `on` and the same room without the entity does not.
- Done when: tests pass; the behaviours table lists one row per type with its colour.
- Break it: a light that is on *and* unavailable keeps the unavailable styling; the colour rule does not override it.

### S2.10 An air conditioner shows what it is doing (done, 2026-09-21)
- Outcome: an `ac` device is blue when it cools, orange when it heats and grey otherwise.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/card/card.test.ts`.
- Interface: the mode is read at render time from the entity, never stored. A `state` of `off`, `unavailable` or `unknown` is grey and nothing else is looked at. Otherwise `hvac_action` decides (`cooling` → blue, `heating` → orange, anything else grey), falling back to `state` when the attribute is missing (`cool` → blue, `heat` → orange, `off`, `fan_only`, `dry` and the rest grey). `renderFloor` adds the class `cool` or `heat` to the device group, and `.dev-ac.cool` and `.dev-ac.heat` set `--fp-dev` to `--fp-dev-ac-cool` and `--fp-dev-ac-heat`; with neither class the device stays `--fp-idle`, so a fan or a filter is grey with no extra rule. The same two classes work for a heat pump, which is the same entity domain.
- Test: state stubs for `hvac_action: "cooling"`, `"heating"`, `"idle"`, a missing attribute with `state: "cool"`, and `state: "fan_only"` give blue, orange, grey, blue, grey; an `ac` entity missing from `hass.states` draws grey and throws nothing.
- Done when: tests pass.
- Break it: an entity that reports `hvac_action: "cooling"` while its state is `off` draws grey, because the state wins when it says the unit is off.
- Checked: 7 unit tests for the mode table, and a Chromium computed-fill pair (blue, orange, idle, off-beats-stale-cooling). `layout.colors.ac` stays inert by decision: one colour cannot name two states.

---

### S2.11 Screenshot harness (done, 2026-09-21)
- Outcome: `npm run shots` renders the demo plan through the built card (ground and first floor, off, on and unavailable states, light and dark) and the standalone editor to `shots/current/*.png` with a contact sheet `index.html`, and reports which images differ from a local baseline in `shots/baseline/`.
- Why: CLAUDE.md finding 16. Three S2.9 defects were green on every test and wrong on screen.
- Files: `scripts/shots.mjs`, `package.json` (`shots`), `.gitignore` (`shots/`), `docs/WORKFLOW.md`.
- Checked: two consecutive runs with no change report `identical to baseline`, so any difference is real. The baseline is gitignored: PNGs differ between machines.
- Not covered: it looks at the demo layout only, in the states listed. It says nothing about a state it does not draw.

### S2.12 Themes: blueprint by default, or inherit Home Assistant (done, 2026-09-21)
- Outcome: the card has `theme: blueprint | light | ha` (default blueprint). The editor's View menu has the same three chips. `ha` draws the plan in the dashboard's own colours.
- Why: Diego wanted the blueprint look as the default and a way to just follow HA. This replaces S1.53's Auto/Light/Dark and S2.1's darkMode-only choice.
- Files: `src/core/render.ts` (`THEMES`, `haTokens`, theme CSS blocks), `src/card/floorplan-studio-card.ts`, `src/editor/state.ts`, `src/editor/editor-app.ts` (`haDark`), `src/editor/standalone.html`, `scripts/shots.mjs` (blueprint, light, ha-light, ha-dark).
- Checked: computed-style tests for each theme in Chromium, with and without HA variables; unit tests for the token blocks; `npm run shots` looked at (27 images).
- Not covered: a real HA dashboard. The stand-in HA variables in the shots are typical values, not read from a running instance. The editor's picker default for a device colour is the light palette, so on blueprint a camera swatch (#4a4a48) differs from what the plan draws (#8a8a86).

### S2.13 Battery, inverter, server, access point (done, 2026-09-21)
- Outcome: four new device types. Each draws an icon (MDI: battery, current-ac, server, access-point) in idle grey on the round disc; a tap opens Home Assistant's more-info popup for its entity at once, never a toggle. They map to entities like any other device and appear in the editor's Add menu, filter and colour rows.
- Why: Diego's request, mid-Sprint 2. These are things you watch, not switch.
- Files: `src/core/schema.ts`, `icons.ts`, `render.ts` (`DEVICE_COLOURS`), `src/card/actions.ts` (`NO_TOGGLE`), `src/editor/panels.ts`, `scripts/shots.mjs`, `docs/SPEC.md`.
- Checked: unit test per type for tap to more-info with no service call; a Chromium pair for icon, disc and idle-grey fill; shots looked at.
- Decided: grey always, no active colour (a battery's state is a percentage, not on/off); `layout.colors` can still name one. The type id is `access_point`. Not covered: a low-battery warning colour, which needs a threshold nobody has asked for yet.

### Sprint 2 close (2026-09-21)
Verified at sprint close, not per task (WORKFLOW). One pass over the whole sprint on `main` at `6dcf88e`: `npm run lint` exit 0, unit 671 passed, Playwright 340 passed, `npm run shots` looked at (27 images).

| Task | Tests naming it | Result |
|---|---|---|
| S2.1 card element | 3 | PASS |
| S2.2 lights, switches, plugs | 11 | PASS |
| S2.3 contact sensors on doors | 4 | PASS |
| S2.4 motion fade | 3 | PASS |
| S2.5 sensors, climate, camera, media | 8 | PASS |
| S2.6 room glow, floor switcher, unavailable | 11 | PASS |
| S2.7 covers on doors | 10 | PASS |
| S2.8 lamp aura | 3 | PASS |
| S2.9 device colour when on | 17 | PASS |
| S2.10 air conditioner | 3 | PASS |
| S2.11 screenshot harness | none, a script | PASS: two runs identical to baseline |
| S2.12 themes | 18 | PASS |
| S2.13 monitored devices | 4 | PASS |

Honest limits: the builder ran this pass, not a separate session; the table shows every suite is green, not that every claim was re-derived. S2.9's media, cover and other fix was never independently re-verified. Nothing has run against a real Home Assistant or a real dashboard's colours. The card is untested as a Lovelace resource. The Python side has never executed. Lessons: CLAUDE.md findings 19 and 20.

## Sprint 3 — integration, panel, release (E4)

### S3.0 Dev environment: a real Home Assistant to test against (done 2026-09-21: pytest here, Diego's own HA for live checks)
- Decision: Diego uses his own HA. Steps were in `docs/LIVE-TEST.md` (removed 2026-09-25: it described the pre-integration resource install; HACS in the README replaced it). The dev container stays unused unless a Linux box appears.
- Status: `pytest` half done and green. `.venv` on Python 3.13 via uv, `requirements_test.txt` installed (Home Assistant 2026.2.3), `tests/integration/test_smoke.py` passes, and it passes from another directory too. The real-HA half is NOT done: `hass` run from that venv on this Mac dies with exit 137 (SIGKILL) right after Core Bluetooth fails to start, with a minimal config too; Docker is not installed. `.devcontainer/devcontainer.json` is written but has never been started. The way forward is Diego's own HA (the note below), or a Linux container.
- Outcome: `pytest` runs green on an empty test, and a Home Assistant instance exists that the panel can be loaded into.
- Why it is a task: nothing Python in this repo has ever executed. The six files in `custom_components/floorplan_studio/` are one-line stubs, `pytest-homeassistant-custom-component` is named in `requirements_test.txt` but is not installed, and there is no `tests/integration/`. Every later Sprint 3 task's "Done when" assumes a running HA; without this they cannot close.
- Files: `.devcontainer/devcontainer.json` (HA custom component template), `tests/integration/conftest.py`, `tests/integration/test_smoke.py`, `docs/WORKFLOW.md` command table gains the Python setup line.
- Test: `pip install -r requirements_test.txt` then `pytest` → one passing test that sets up nothing but imports `custom_components.floorplan_studio.const`.
- Done when: `pytest` exits 0 with the output pasted; the dev container starts HA and its URL is recorded.
- Break it: `pytest` run from a directory other than the repo root still finds `custom_components/` (or the failure names the fix).
- Note: Diego's own HA is an alternative to the dev container for the manual checks. His instance URL, token and layout never enter the repo — they live in a gitignored local file read by name.

### S3.1 Integration: storage and websocket (done 2026-09-21: 8 pytest green; hassfest not yet run, it needs the CI action of S3.5)
- Outcome: load and save the layout inside HA.
- Files: `custom_components/floorplan_studio/{__init__.py, const.py, config_flow.py, storage.py, websocket.py, manifest.json, strings.json, translations/en.json}`, `tests/integration/test_websocket.py`, `tests/integration/conftest.py`.
- Interface: `Store(hass, 1, "floorplan_studio.layout")`; websocket commands `{"type": "floorplan_studio/load"}` → `{"layout": {...} | null}` and `{"type": "floorplan_studio/save", "layout": {...}}` → `{"ok": true}`; save validates `version == 2` and rejects anything else with `invalid_format`. Config flow: single instance, no fields. Admin only for save.
- Test: `pytest-homeassistant-custom-component`: set up entry; save demo; load returns it; save `{"version": 1}` returns `invalid_format`; non-admin save is rejected.
- Done when: `pytest` green; `hassfest` action passes.
- Break it: load before any save returns `null`, not an error.

### S3.2 Panel (built 2026-09-21; the live check on Diego's HA is still open)
- Built: `src/editor/panel.ts`, `panel.py`, static path and sidebar entry, `tests/editor/panel.test.ts` (6), `tests/integration/test_panel.py` (3), `tests/integration/panel-live.spec.ts` (skips without `HA_URL` and `HA_TOKEN`, never run against a real HA). The built panel was also driven in Chromium against a stub `hass`: it loads, saves, shows the status. Bug found on the way: the vite `panel` build pointed at `panels.ts` (selection helpers), not the panel element.
- Open: install on Diego's HA (copy `custom_components/floorplan_studio` into `config/`, restart, add the integration), then File, Save, reload, check the sidebar entry is hidden for a non-admin. Screenshot goes in the PR.
- Outcome: the editor served at `/floorplan-studio` in the sidebar, saving through the websocket.
- Files: `panel.py`, `src/editor/panel.ts` (`<floorplan-studio-panel>` receives `hass`, wraps the editor, Load/Save buttons call the websocket), `__init__.py` registers static path `/floorplan_studio_static` → the integration's `www/` folder, and the panel with `panel_custom.async_register_panel(frontend_url_path="floorplan-studio", webcomponent_name="floorplan-studio-panel", module_url=..., sidebar_title="Floorplan Studio", sidebar_icon="mdi:floor-plan", require_admin=True)`. `npm run build` copies `dist/*.js` and `dist/editor.html` into `custom_components/floorplan_studio/www/`.
- Test: dev container (`.devcontainer` from the HA custom component template): open the panel, File → Load gets the demo saved in S3.1's test fixture, move a light, Save, reload the page, the light stays. Record as a Playwright test against the dev container URL when `HA_URL` and `HA_TOKEN` env vars are set; skipped otherwise.
- Done when: the manual check is recorded with a screenshot in the PR; Playwright test present and skipping cleanly without env.
- Break it: a non-admin user does not see the sidebar entry.

### S3.2b Load demo and blank Reset (done 2026-09-21, from Diego's first look at the panel)
- File, Load demo (blank plan only) and File, Reset to blank; fresh-install error fixed. See DECISIONS. Live check on Diego's HA is the next proof.

### S3.2c Update banner and brand icon (done 2026-09-21, Diego's requests)
- Panel banner from HACS's update entity, with Update; icon and logo in `brand/`. Not yet seen on a real HA.

### S3.2d Fixes and paint from Diego's own use (done 2026-09-21: v0.5.1 and v0.5.2 on his HA)
- v0.5.1: the panel reset the editor on every HA state update (zoom, selection, undo, edits snapping back); fixed with `guard`, with a test that fails without it. The measure grid covers the whole view with zero at the plan's top-left corner. Zoom buttons +, -, 0 top right of the canvas.
- v0.5.2: a custom room colour becomes a swatch (`layout.palette`); seven textures (three wood, four stone) for rooms and zones; stairs take colour and texture. See DECISIONS.
- Open: Diego saw rooms in light gray "until customized" when drawing or importing. Not reproduced: rooms are navy under blueprint. Likely the `ha` theme in light mode (`--secondary-background-color`). Waiting for which theme; if it is `ha`, give default rooms a tint of their own.

### S3.3 Pickers from hass (built 2026-09-21: `haData`, device entity picker, unbound marker and list; tests green; run over the live registries of Diego's HA (3 floors, 24 areas, 3185 entities); already placed entities are hidden in the picker. Not built, dropped: rebuild the catalog on Save, see DECISIONS)
- Outcome: rooms pick an area, devices pick an entity, from HA data, grouped.
- Files: `src/editor/hass-pickers.ts`, `src/editor/panel.ts`, `tests/editor/pickers.test.ts`.
- Interface: amended by S1.38: the dropdowns themselves are already in the editor and read the `ha: HaData` property; this task only fills that property from `hass`. `haData(hass): HaData` (the type is `src/core/ha.ts`) reads `config/floor_registry/list` for `floors`, `config/area_registry/list` for `areas` with their `floor_id`, and the entity registry plus `hass.states` for `entities` (`id`, friendly name, domain); the panel sets `editor.ha = haData(hass)` after every registry change and on first load, and sets nothing when a registry call fails, so the editor falls back to free text instead of showing an empty list. Also: `areas(hass)` → `{id, name}[]`; `entitiesByType(hass)` → `Record<DeviceType, { entity: string; name: string; area: string | null }[]>` using domain and `device_class` (light→light; switch with device_class outlet→plug else switch; sensor temperature→temp, humidity→humidity; binary_sensor motion/occupancy→motion, door/window/garage_door/opening→contact; camera; climate; media_player; cover). Fetches `config/area_registry/list`, `config/device_registry/list`, `config/entity_registry/list` once. In the editor, Add → Device shows type → area → entity, hiding entities already placed; door panel's sensor list uses `contact` entities; the `catalog` is rebuilt from this list on Save when running in HA.
- Test: registry fixtures → grouping as above; a placed entity is absent from the list; a `hass` stub whose registries answer gives a `HaData` with the floors, the areas with their `floor_id` and the entities with their domain, and the editor's room panel then shows the area select of S1.38.
- Done when: tests pass; the panel in the dev container shows real areas and real floors.
- Break it: an entity with no area lands under "No area"; a `hass` with no floor registry (older HA) gives `floors: []` and the floor title stays free text.
- Added 2026-09-21 (Diego's own home is loaded with some devices unbound, entity `""`): the picker must also reconnect and change. A device's Home Assistant entity field becomes a picker (today it is free text, `panels.ts` "Home Assistant entity"), offering entities of the device's type, the room's area first. Devices with an empty entity show a marker on the plan and in a "needs an entity" list, so they are easy to find. Test: an unbound device gets an entity from the picker; a bound device is switched to another; clearing it returns it to unbound. Done when the four unbound lights in the own-home layout can be attached without typing an id.

### S3.4 Card as a resource (built 2026-09-21; the script is served by the running HA, 200 and 91 KB, checked 2026-09-21; a dashboard with the card still to be seen by eye)
- Built: `panel.py` calls `frontend.add_extra_js_url` and removes it on unload. Two pytest tests, both fail with the call removed.
- Outcome: the card JS is available to Lovelace without manual resource setup.
- Interface: `__init__.py` calls `frontend.add_extra_js_url(hass, "/floorplan_studio_static/floorplan-studio-card.js")`.
- Test: dev container: add the card by YAML, it renders the saved layout with no `layout` in config.
- Done when: screenshot in the PR; acceptance criterion 4 checked and recorded.
- Break it: with no saved layout the card shows the S2.1 message.

### S3.5 Release (workflows and packaging built 2026-09-21; the tag waits for Diego's yes and a live check)
- Diego does not copy files by hand: install and updates go through HACS. `hacs.json` sets `zip_release`; `.github/workflows/release.yml` builds on a `v*` tag, checks the tag against `manifest.json`, zips the integration with `www/` and creates the release. `ci.yml` runs lint, vitest, Playwright and pytest. `validate.yml` runs hassfest and the HACS action. None of the three has run on GitHub yet.
- Outcome: installable through HACS as a custom repository.
- Files: `hacs.json`, `.github/workflows/{validate.yml (hassfest + hacs action), ci.yml (lint, test, build, pytest)}`, `README.md` install steps, `CHANGELOG.md`, tag `v0.1.0`.
- Test: CI green on main; fresh HA in the dev container installs from the tag and runs acceptance criteria 3 and 4.
- Done when: tag exists, README matches reality, CI badge green.
- Break it: HACS validation fails if `www/` is missing from the tag (build must run in the release workflow).

---

## Sprint 4 — organise the home from the plan (E6)

**Slice 4a (agreed with Diego 2026-09-21): S4.1, then S4.4, then S4.3.** S4.2, S4.5, S4.6, S4.7 and S4.8 wait for later slices.
Rules from the interview: tests use a stub `hass` that records every call; one live write on Diego's HA runs only after he says yes to
that exact write, and it carries the `floorplan-studio` label; every write asks in the dialog, except the device-to-area move (S4.3), which
offers "Don't ask again this session"; the light-from-switch button shows on a placed switch or plug only. S4.1 builds only the functions the
slice uses (`ensureLabel`, `setDeviceArea`, `setEntityArea`, `createHelper`, `confirm`); `createArea` and `createAutomation` are added by the
task that needs them. The editor gets the writer as a property set by the panel, never an import, so the standalone build cannot reach it.

Panel only: every task needs `hass`. The standalone editor hides these
controls. Rules for the whole sprint: every write to HA is confirmed in a
dialog that names what will be created; everything the tool creates carries
the HA label `floorplan-studio` (created once, S4.1) so the user can find and
remove it; HA registries have no undo, and the dialog says so. Writes go
through `hass.callWS` (registries, config flows) and `hass.callApi` (automation
config). No write ever runs on load or on save.

### S4.1 Writes to HA
- **Status: partly done in slice 4a (2026-09-21). Built: `ensureLabel`, `setDeviceArea`, `setEntityArea`, `createHelper` (finds the new entity by its config entry and labels it), `makeWriter`, `confirm` (Cancel has focus, Esc and outside click cancel, optional "remember" checkbox). Still to do: `createArea`, `createAutomation`, `openAutomation`, with the tasks that need them. Tests: `tests/editor/hass-write.test.ts`, and `grep` finds no write code in `dist/editor.html`.**
- Outcome: one module that does every HA write, with the label and the confirm dialog.
- Files: `src/editor/hass-write.ts`, `src/editor/confirm.ts`, `tests/editor/hass-write.test.ts`.
- Interface:
  ```ts
  export async function ensureLabel(hass): Promise<string>;                          // label id of "floorplan-studio", created via config/label_registry/create if missing
  export async function createArea(hass, name: string): Promise<string>;             // config/area_registry/create → area_id
  export async function setDeviceArea(hass, deviceId: string, areaId: string): Promise<void>;   // config/device_registry/update
  export async function setEntityArea(hass, entityId: string, areaId: string | null): Promise<void>;  // config/entity_registry/update
  export async function createHelper(hass, handler: "switch_as_x" | "group", steps: Record<string, unknown>[]): Promise<{ entity_id: string }>;  // config_entries/flow, one POST per step, throws with the flow's error text
  export async function createAutomation(hass, cfg: AutomationConfig): Promise<string>;  // POST config/automation/config/<id>, id = "fp_" + random; returns the entity id after the registry reports it (poll up to 5 s)
  export function openAutomation(id: string): void;                                   // history.pushState + "location-changed" event to /config/automation/edit/<id>
  export function confirm(el, title: string, lines: string[]): Promise<boolean>;      // dialog; the last line is always "Home Assistant cannot undo this."
  ```
  Every create sets `labels: [labelId]` on the resulting entity (entity registry update) or device.
- Test: stub `hass` with recorded `callWS` and `callApi`: each function sends the documented message; `ensureLabel` creates once and reuses; a flow step that returns `errors` throws with the text; `confirm` resolves false on Cancel and Esc.
- Done when: tests pass; no function is reachable from the standalone build (`grep hass-write dist/editor.html` finds nothing).
- Break it: `createAutomation` when the registry never reports the entity rejects after 5 s, not forever.

### S4.2 Areas from the plan
- Outcome: a custom room, or one whose stored `area` HA does not know, gets a button "Create area `<plan name>` in Home Assistant" in the room panel; confirming creates the area (labelled `floorplan-studio`) and links the room to it, setting `room.area`/`room.name` from what HA returns, one undo step (the area stays in HA if the edit is undone). A room already linked to a known area shows no button. The floor panel (nothing selected) gets a new "Areas not on the plan" box listing every HA area no room or zone on any floor uses; clicking one starts Draw, Room with that area preset, so the finished room takes the area's id and name instead of "New room". No room or area is ever created on load or on save — always an explicit click, then a confirm dialog.
- Deviation from PLAN: the area field stays a plain `<select>` (S1.38), not `ha-area-picker` — that adapter belongs to S4.8 (native look), not started, and nothing here needs it.
- Files: `src/editor/hass-write.ts` (`createArea`, `HaWriter.createArea`, `makeWriter`), `src/editor/draw.ts` (`AreaPreset`, `Draw`'s third constructor argument, `applyShape` naming a new room/zone from the preset), `src/editor/panels.ts` (`unplacedAreas`, the `#rcreate` button, `PanelCtx.createArea`/`drawArea`), `src/editor/editor-app.ts` (`createArea`, `startDraw` taking a preset), `tests/editor/hass-write.test.ts` (3 new), `tests/editor/draw.test.ts` (1 new), `tests/editor/editor.spec.ts` (4 new).
- Test: TDD — `createArea` and the `Draw`/`applyShape` preset both written and run first, watched fail (`createArea is not a function`; the new room keeping the plain "New room" name). The 4 Playwright tests (create + link, Cancel/failure/no-writer, the unplaced-areas box draws a preset room and then empties, no box without Home Assistant) written first too, `--repeat-each=10` clean (40/40).
- Done, 2026-09-23. `grep hass-write dist/editor.html` finds nothing — the write path stays out of the standalone build. Rendered on `/standalone.html` and looked at: the floor panel's "Areas not on the plan (2)" box lists Garage and Shed; selecting a room linked to a known area shows no create button. Full suite: lint/tsc clean, 814 vitest (7 new), 396 Playwright passed / 1 skipped (4 new), build clean.
- Break it: Cancel in the dialog writes nothing, the room stays custom and keeps its plan name; a failing `createArea` leaves the plan untouched and says so in the status line.

### S4.3 Devices into areas
- **Status: done in slice 4a for a device dropped by dragging. Deviations: the move writes the device only when the entity is its only one (`areaMove` in `core/ha.ts`), else the entity; placing from the Device menu asks nothing; the mismatch mark is a note and a "Move it to <room> in Home Assistant" button in the device panel, not a dot in the menu. Tests: `tests/core/area-move.test.ts`, `editor.spec.ts` (S4.3).**
- Outcome: placing or moving a device into a room assigns its HA area.
- Files: `src/editor/editor-app.ts`, `src/editor/panel.ts`, `tests/editor/organise.spec.ts`.
- Interface: after a device drop (place or drag end) inside a room or zone with an HA area, if the entity's device (or the entity, when it has no device) is in another area or none, ask "Move <name> to area <room>?" (one dialog per drop, with "Don't ask again this session"). Yes → `setDeviceArea` or `setEntityArea`. The Device menu (S1.12, grouped by area since S3.3) marks entities whose HA area differs from the room they sit in with a small dot and a tooltip "HA says: <area>".
- Test: Playwright: drop a device into a room with an area; dialog; Yes → `config/device_registry/update` recorded with that area; No → nothing; the dot shows for a mismatched device.
- Done when: tests pass.
- Break it: a device dropped outside every room asks nothing.

### S4.4 Light from a switch
- **Status: done in slice 4a. `EditorState.lightFromSwitch` and `canMakeLight` (`tests/editor/light-from-switch.test.ts`), button `#vmklight`, Playwright tests in `editor.spec.ts` (S4.4). Not yet run against the live HA: needs Diego's yes for one write.**
- Outcome: a placed switch can become a light helper; the plan gets the light, bound to the switch.
- Files: `src/editor/panels.ts`, `tests/editor/organise.spec.ts`.
- Interface: switch or plug device panel gains "Create light from this switch". Confirm → `createHelper(hass, "switch_as_x", [{ entity_id, target_domain: "light" }])`; the new `light.*` entity is added to the catalog and placed 30 cm to the right of the switch, type `light`, `bound` = the switch entity; the switch device is removed from the plan (the light icon now stands for both, per SPEC). One undo step for the plan change; the helper stays in HA on undo, and the status line says so.
- Test: Playwright: button on a switch; confirm; the flow messages are recorded; a bound light appears and the switch icon is gone; undo restores the switch icon, status says the helper still exists.
- Done when: tests pass.
- Break it: a switch that is already some light's `bound` has no button.

### S4.5 Groups
- Outcome: create light and motion groups from the plan, and filter the plan by group.
- Deviation from PLAN: tests landed in `tests/editor/editor.spec.ts` under a `// ---- S4.5: groups ----` marker, not a separate `organise.spec.ts` (that file was never created for any Sprint 4 task — S4.2/S4.3/S4.4 all used the same convention).
- Files: `src/core/bind.ts` (`groupKind`), `src/core/index.ts`, `src/core/ha.ts` (`HaData.entities[].members`), `src/editor/hass-pickers.ts` (`haData` populates `members` for `domain === "group"`), `src/editor/state.ts` (`Sel`'s `devs` variant, `activeGroup`, `groupDraft`), `src/editor/panels.ts` (`PanelCtx.createGroup`, `devsPanel`), `src/editor/editor-app.ts` (Shift+click accumulation, `createGroup`, the Group toolbar menu, `dimmed` passed to `renderFloor`), `src/core/render.ts` (`RenderOpts.dimmed`, the `dim` class, `.dev.dim{opacity:.3}`), `tests/core/bind.test.ts` (3 new), `tests/editor/editor.spec.ts` (6 new, plus 1 CSS pair).
- Interface: Shift+click selects several devices of one type (lights, or motion sensors); the panel shows "Create group" with a name field. Confirm → `createHelper(hass, "group", [{ next_step_id: "light" | "binary_sensor" }, { name, entities, hide_members: false, all: false }])`. The Group menu (new toolbar menu, after Device) lists HA group entities whose members are on the current floor; choosing one dims every device not in it (class `dim`); "All" clears. Group membership comes from `attributes.entity_id` of the group entity in `hass.states`.
- Test: Playwright: Shift+click two lights, Create group "Hall", the flow messages are recorded; the Group menu lists a stub group and choosing it dims the others. TDD was not followed here — the tests were written after the implementation, not before; they were run and confirmed to pass, but not first watched fail against the pre-implementation code.
- Done, 2026-09-23. `npx tsc --noEmit`/`eslint .` clean, 817 vitest passed (3 new), 376 Playwright passed (6 new + 1 CSS pair), `--repeat-each=5` on the new Playwright tests clean (30/30), build clean. `npm run shots` identical to baseline (the standalone demo carries no HA data, so it never exercises the Group menu or `dim` — that path is covered instead by the Playwright tests and a `getComputedStyle` pair for `.dev.dim`, not by looking at a render).
- Break it: a mixed selection (light and motion) shows no Create group button — `groupKind` refuses any selection that is not every-light or every-motion (unit-tested), and the UI's own Shift+click accumulation never lets a different kind join a selection in the first place (Playwright-tested); a forced mixed `{t:"devs"}` selection is also Playwright-tested directly against the panel to confirm it renders no button even if that guard were bypassed elsewhere.

### S4.6 Links and automations
- Outcome: a switch turns on several things; a motion group turns on a light group; a device gets a time schedule. Each becomes an HA automation the user finishes in HA's editor.
- Files: `src/editor/panels.ts`, `src/editor/automations.ts`, `tests/editor/automations.test.ts`, `tests/editor/organise.spec.ts`.
- Interface: `automations.ts` builds configs (pure): `switchControls(switchEntity, targets: string[])` (trigger: state of the switch, action: `homeassistant.turn_on` / `turn_off` targets, two automations or one with choose), `motionLights(motionGroup, lightGroup, offAfter: number)` (on when the group turns on; off after `offAfter` s with no motion), `schedule(entity, on: "HH:MM", off: "HH:MM")`. Panels: switch panel "Controls..." picks lights, switches, plugs or groups (many); motion group in the Group menu gets "Turns on..." picking a light group and a minutes field; light, switch, plug and media panels get "Schedule" with two time fields. Each: confirm, `createAutomation`, then `openAutomation`, so the user lands in HA's editor with the automation already saved. A single switch to a single light suggests "Create light from this switch" (S4.4) instead of an automation. The plan stores nothing about automations: HA is the source, and the room box (S4.7) shows them.
- Test: unit: each builder returns the documented config, `schedule` rejects a malformed time; Playwright: switch panel, pick two lights, confirm, `callApi` POST recorded with the built config, then `location-changed` fires with the edit URL.
- Done when: tests pass.
- Break it: picking the switch itself as a target is refused with the text "A switch cannot control itself".
- Done, 2026-09-23. Files: `src/editor/automations.ts` (`switchControls`, `motionLights`, `schedule`, `openAutomation`), `src/editor/hass-write.ts` (`createAutomation`; imports `AutomationConfig` as a type from `automations.ts` instead of redeclaring it), `src/editor/state.ts` (`controlsDraft`, `scheduleOn`/`scheduleOff`, `motionLightGroup`, `motionMinutes` session drafts; `controlsChoices`), `src/editor/panels.ts` (`controlsField`, `scheduleField`, `SCHEDULABLE`), `src/editor/editor-app.ts` (`controlsAutomation`, `scheduleAutomation`, `motionAutomation`; the Group menu's inline "Turns on..." section for a selected motion group), `tests/editor/automations.test.ts` (6 tests, pre-existing), `tests/editor/hass-write.test.ts` (20 tests, pre-existing), `tests/editor/editor.spec.ts` (4 new tests, `--repeat-each=5` clean).
  Deviations: one automation per builder with a `choose` action keyed by trigger id ("on"/"off"), not two automations, settled before this task. `openAutomation` lives in `automations.ts`, not `hass-write.ts` as the sketch implied — it touches no `hass`, and the editor's own build-safety rule ("the editor never imports `hass-write.ts`") would otherwise pull that file into the standalone bundle; `hass-write.ts` re-exports it for the existing test file. Tests landed in `editor.spec.ts`, not the never-created `organise.spec.ts` (same deviation as S4.2/S4.4/S4.5). TDD followed for the pure builders (`automations.ts`, written and tested first); not followed for the UI/Playwright layer, same disclosed deviation as S4.5. The "suggests S4.4's makeLight instead" rule is a non-blocking hint shown for a single-target light selection — the automation button stays clickable, matching the spec's word "suggests". Full suite green: 827 vitest (26 files), 406 Playwright (1 skipped), lint/tsc clean, build clean, `grep hass-write dist/editor.html` finds nothing.

### S4.7 Room box
- Outcome: selecting a room or zone shows everything HA has in its area, not only what is drawn.
- Files: `src/editor/panels.ts`, `src/editor/panel.ts`, `tests/editor/organise.spec.ts`.
- Interface: below the room panel, a box "In Home Assistant" lists the area's entities grouped by domain: devices (placed ones marked), helpers (`input_*`, `group`, `switch_as_x` lights), automations, scripts, scenes. A scene row has "Run" (`scene.turn_on`). Each row opens more-info on click. "Add to area..." opens `ha-entity-picker` limited to entities with no area; picking one runs `setEntityArea`. Automations and scripts get "Edit in HA" (navigate to their HA editor).
  Amended by S1.37: a custom room, which has no area and may have an `entity`, shows that one entity's row instead of an area list, with the same more-info click, and the S4.2 button to create an area.
- Test: Playwright with stub registries: the box lists the fixture's entities under the right headings; Run calls `scene.turn_on`; Add to area records the registry update; a custom room with `entity: "sensor.pond"` shows that row and no headings.
- Done when: tests pass.
- Break it: a custom room with no area and no entity shows "No area: set one above" and no list.
- Done, 2026-09-23. Files: `src/core/ha.ts` (`HaBoxRow`/`HaBox`, `roomHaBox`, `HaData.entities[].platform`/`.uid`), `src/core/index.ts`, `src/editor/hass-pickers.ts` (captures `platform`/`unique_id` from the entity registry), `src/editor/hass-write.ts` (`runScene`), `src/editor/panels.ts` (`haBox`/`haRow`), `src/editor/editor-app.ts` (`moreInfo`/`runScene`/`addToArea`), `tests/core/ha.test.ts`, `tests/editor/hass-write.test.ts`, `tests/editor/editor.spec.ts`.
  Deviations: "Add to area..." is a plain `<select>`, not `ha-entity-picker` (deferred to S4.8, same precedent as S4.2's area field). Tests landed in `editor.spec.ts`, not the never-created `organise.spec.ts` (same deviation as S4.2/S4.4/S4.5/S4.6). "Run" does not go through `askHa`, unlike every other HA write here — reasoned as equivalent to an ordinary card tap, not a registry change. TDD followed for the pure `roomHaBox` and `runScene` (written and tested first); not followed for the UI/Playwright layer, same disclosed deviation as S4.5/S4.6. `npm run shots` not run: this task adds only layout CSS (`.habox-h`, `.harow2`), no colour/specificity rules, and touches no `render.ts`. Full suite green: 833 vitest (26 files), 410 Playwright (1 skipped, no `--repeat-each=10` flakes on the 4 new tests), lint/tsc clean, build clean, `grep hass-write dist/editor.html` finds nothing.

### S4.8 Native look
- Outcome: the panel looks like the rest of HA, light and dark.
- Files: `src/editor/panel.ts`, `src/editor/theme.ts`, `tests/editor/theme.test.ts`.
- Interface: `theme.ts` maps every `--fp-*` variable to an HA theme variable (`--primary-color`, `--card-background-color`, `--primary-text-color`, `--divider-color`, `--state-icon-color`, `--error-color`, `--warning-color`, `--success-color`, `--info-color`); the panel sets them on its host and re-applies on `hass.themes` change. Form controls in the panel are HA's own elements when running in HA: `ha-textfield`, `ha-select`, `ha-switch`, `ha-area-picker`, `ha-entity-picker`, `mwc-button`; the standalone build keeps plain HTML controls behind the same panel code (a `pickers` adapter chosen at construction). Panel chrome uses `ha-top-app-bar-fixed` with the sidebar toggle, like HA's own panels.
- Test: unit: the map covers every `--fp-*` in `FLOORPLAN_CSS` (parsed from the string); Playwright in the dev container: screenshots in the default theme and in a dark theme, attached to the PR, no `#rrggbb` in panel CSS except the theme file.
- Done when: tests pass; screenshots reviewed.
- Break it: with `hass.themes` missing (older HA) the map falls back to the `FLOORPLAN_CSS` defaults and the panel still renders.
- Done, 2026-09-23, rescoped. This sketch predates the 2026-09-21 decision ("Themes: blueprint default... Auto is gone", `docs/DECISIONS.md`) that killed automatic HA-following on purpose: blueprint is always the default, `ha` is one opt-in theme among several, and `primary`/`danger`/`warn`/device colours deliberately never follow the dashboard (contrast risk). That decision already built everything the original "Outcome" wanted for the editor's own inner chrome — the `ha` theme, plain HTML controls throughout, `--fp-*` variables everywhere. Confirmed with Diego before building further: no automatic follow, no `ha-top-app-bar-fixed`, no native-widget (`ha-textfield`/`ha-select`/`ha-area-picker`/`ha-entity-picker`/`mwc-button`) swap — that remains a separate, much larger refactor if ever wanted, not attempted here. What was actually missing: `panel.ts`'s own outer wrapper (background/text/accent) followed three Home Assistant CSS variables, hardcoded inline with no test, so nothing stopped it drifting from what it claimed to follow. Files: `src/editor/theme.ts` (`PANEL_VARS`, `panelVar`), `src/editor/panel.ts` (its stylesheet now built from `panelVar`, values unchanged), `tests/editor/theme.test.ts`. `npm run shots` not run: the CSS values are byte-identical to before (asserted exactly, string for string, by the new unit tests), not a fresh colour decision. Full suite green: 836 vitest (26 files, 3 new), 410 Playwright (1 skipped), lint/tsc clean, build clean, `grep hass-write dist/editor.html` finds nothing.

### S4.9 Lock a wall's length (raised by Diego, 2026-09-22)
- Outcome: a wall, door or opening can have its length locked: dragging either endpoint pivots it on an arc of fixed radius around the *other* (unmoved) endpoint, so the length never changes, only the angle. Typing a length while locked still works and changes the length. Typing a length on an unlocked segment locks it, by default. A locked segment must be unlocked to be dragged freely (shorter or longer); the length can always be typed regardless of lock state.
- Files: `src/core/schema.ts` (`locked?: boolean` on `Wall`, `Door`, `Opening`), `src/editor/ops.ts` (`pivotOnArc`: projects the dragged point onto the circle centred on the fixed endpoint, radius = the segment's length when locked), `src/editor/editor-app.ts` (`onMove`'s `"corner"` case for walls and openings, `"dend"` case for doors), `src/editor/panels.ts` (`lockField` checkbox next to each length field in `wallPanel`, `doorPanel`, `openingPanel`), `tests/core/schema.test.ts`, `tests/editor/ops.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: a "length locked" checkbox in the wall, door and opening panels, next to the length field. Ticking it locks at the current length. Typing a number sets the length and ticks the box. Unticking frees it for an ordinary length-changing drag.
- Decided, 2026-09-22: dragging a locked endpoint moves it on an arc of fixed radius (the far end is the pivot, length is the radius) — Diego's own words.
- Out of scope, decided while building: room/zone polygon edges (`edgePanel`), `Extra` (no panel or selection exists for it), and the `{a,b}` `Device` variant (a heater run drags as a rigid whole body only; its length is already preserved). See `docs/DECISIONS.md`, 2026-09-22.
- Test: TDD, failing test first — done. `pivotOnArc` unit tests, schema `locked` validation tests, and four Playwright tests: a locked wall's drag stays on the arc (far end fixed, length fixed within rounding); typing a wall's length locks it and unticking frees a normal drag; a locked door's drag arcs; a locked opening's drag arcs.
- Done. Full suite green: 736 vitest, 361 Playwright, 24 pytest, tsc and eslint clean.

### S4.10 Track what the app created in HA, for cleanup (raised by Diego, 2026-09-22)
- Outcome: every area, helper, or automation floorplan-studio creates in HA is discoverable and can be found again from the editor, so deleting it locally does not orphan it in HA. Deleting something locally never deletes it in HA — it only disconnects the plan from it. A separate, explicit action removes the HA side. Scoped to the whole HA instance, not just the current plan: an item orphaned by a plan edit (its device removed from the floor, its room deleted) still shows up, which is the point — that is exactly the cleanup case.
- Design settled, 2026-09-22 (was open, now resolved): the area registry supports `labels` the same way entities and devices do (`config/area_registry/create`/`update` both take an optional `labels` list — confirmed against Home Assistant's own docs, developers.home-assistant.io/docs/area_registry_index and home-assistant.io/docs/organizing/labels). So every kind S4.10 needs to track — helper, area, automation — carries the same `floorplan-studio` label, no separate naming convention or local record needed. `createArea` (S4.2, not yet built) and `createAutomation` (S4.6, not yet built) must call `ensureLabel` and set `labels: [labelId]` on the row they create, exactly as `createHelper` already does (S4.1's stated rule, now made concrete for these two).
- Files: `src/editor/hass-write.ts` (`listLabelled`, `removeLabelled`; `createArea`/`createAutomation` gain the label-setting call when they are built in S4.2/S4.6), a new "Home Assistant" toolbar menu item in `src/editor/panels.ts` or `editor-app.ts`, `tests/editor/hass-write.test.ts`, `tests/editor/editor.spec.ts`.
- Interface:
  ```ts
  export type Labelled = { kind: "helper" | "automation" | "area"; id: string; name: string; entityId?: string };
  export async function listLabelled(hass): Promise<Labelled[]>;   // ensureLabel, then filters config/entity_registry/list, config/device_registry/list and config/area_registry/list rows whose labels include that id
  export async function removeLabelled(hass, item: Labelled): Promise<void>;  // helper: config_entries/delete(entry_id); automation: DELETE config/config/automation/config/<id>; area: config/area_registry/delete
  ```
  A `kind: "helper"` row is one whose entity or device carries a `config_entry_id` (every helper `createHelper` makes is config-entry backed: `switch_as_x`, `group`); its `id` is that entry id. `kind: "automation"` rows come from the automation domain's own entities (still label-filtered from `entity_registry/list`, `entityId` set, `id` is the automation's own id used in the delete URL). `kind: "area"` rows come straight from `area_registry/list`. The "Home Assistant" menu shows the list grouped by kind, each row a name, an "Open in HA" link (more-info for an entity, `/config/areas/area/<id>` for an area), and "Remove from Home Assistant" (the shared `confirm` dialog, ends "Home Assistant cannot undo this."). Removing a *plan* item (room, device) is unchanged: it only ever edits the plan; this menu is the one place that touches HA's own registries for cleanup.
- Test: TDD, failing test first: stub `hass` with `config_entry_id` on a helper's registry row — `listLabelled` returns it as `kind: "helper"`; a stub area row with the label returns as `kind: "area"`; `removeLabelled` on each kind sends the documented call; after S4.4 creates a helper in a Playwright test, the Home Assistant menu lists it, Remove asks then the delete call is recorded and the row is gone on reopen; a plan device removed from the floor (S1's Remove from plan) leaves the HA entity alone and it is still listed until explicitly removed here too.
- Done, 2026-09-22. `tests/editor/hass-write.test.ts` (13 new assertions across 3 `it`s), `tests/editor/editor.spec.ts` (2 new tests). Deviation from the sketch above: `listLabelled` reads `config/entity_registry/list` and `config/area_registry/list` only, not `device_registry` — `createHelper` (S4.1) labels the helper's *entity*, never its device, so a device scan would never find anything; adding it back is a one-line change if `createArea`/`createAutomation` (S4.2/S4.6, still unbuilt) ever label a device instead. The "Open in Home Assistant" link for an entity dispatches a bubbling, composed `hass-more-info` event (HA's own event for opening more-info, reaches the real frontend because panel_custom elements render directly in its DOM, not an iframe) rather than a URL, since more-info is a dialog, not a page. The Home Assistant menu only appears when `writer` is set (same rule as every other write-capable control), matching the confirm-dialog "Home Assistant cannot undo this" convention. Full suite green: 739 vitest, 363 Playwright, 24 pytest, lint/tsc clean.

### S4.11 Menus: a few root items, submenus for detail (raised by Diego, 2026-09-22)
- Outcome: the toolbar reads as a few root menus, each opening a submenu for its detail, instead of one flat list per root menu. Diego's example: Add > Zone > Room/Area/... Pure reorganisation of what already exists (Add, Draw, Device, View, File); no new capability here — S4.12/S4.13's "Add area" tool and S4.17's right-click menu are what actually add new items, and should land in the structure this task settles.
- Files: `src/editor/editor-app.ts` (the `render()` toolbar, `<details class="menu">` blocks), `tests/editor/editor.spec.ts` (every existing `#addWall-wall`, `#drawZone`, etc. locator moves under a submenu — a mechanical but wide test update, same shape as the S4.9 demo-floor fixture pass).
- Interface: to settle before building — nested `<details>` (a submenu inside Add's box) is the natural HTML fit and keeps every existing element id, so `page.locator("#addWall-wall")` keeps working; needs a click-outside/Escape check so a submenu does not trap focus. Proposed grouping, for review: Add > Door/Window/Opening (openings), Add > Wall (kind submenu, as today), Add > Zone/Structure/Stairs (areas), Add > Furniture (unchanged). Draw and Device stay flat (they are already one coherent group each). View and File stay flat.
- Test: Playwright: every existing Add-menu locator still finds its button (now one submenu-open click deeper); keyboard reaches every item in DOM order; closing the root menu closes any open submenu.
- Done, 2026-09-22. Built as proposed, confirmed by Diego before starting: Add > Openings (Door/Window/Opening), Add > Wall (kind submenu, unchanged), Add > Areas (Zone/Structure/Stairs), Add > Furniture (unchanged, flat). Draw/Device/View/File left flat, as planned. Implementation reused the existing `#devcols` inline-accordion pattern (nested `<details class="sub">` flowing under its summary) rather than an absolutely-positioned overlay, which sidesteps the focus-trap risk the interface note flagged — there is no floating layer to trap. Added `closeSubs()`, called from both `onWindowClick` branches and `closeMenus()`, so closing a root menu always collapses any submenu inside it (verified load-bearing: removing the two call sites made the new "closing Add by an outside click" test fail with the exact expected assertion, then restored). Every existing element id kept (`#addDoor`, `#addWall-<kind>`, `#addZone`, `#addStairs`, etc.), so no locator broke by id, only by nesting depth — ~30 Playwright call sites updated via two new helpers (`addSubFor`, `addItem`) plus four thin wrapper redefinitions. Three new Playwright tests: grouping + every id still reachable one level deeper; outside-click collapses an open submenu so reopening starts collapsed; Tab/DOM order reaches every item across all three submenus plus Furniture. Full suite green: lint clean, 739 vitest (unaffected), 366 Playwright passed / 1 skipped (up from 363/1). Visually verified in a live dev-server render: Add menu shows the three collapsed submenu rows plus Furniture; opening Openings expands inline; closing via outside click and reopening starts collapsed, matching the automated test.

### S4.12 An "area" drawing tool, separate from a zone (raised by Diego, 2026-09-22)
- Outcome: a new Add item draws a dotted-boundary area (draggable, resizable like a room), with a name field and an optional link to an existing HA area — the same linking S4.2 gives a room. Diego's wording keeps "area" and "zone" as separate words; needs one clarifying question before this is written up as its own interface: is this a new `RoomKind` alongside `"zone"`, or is it that `"zone"` already *is* this and the ask is really "make zone drag/resize/link work" (see S4.13, which is exactly that report). No schema or interface written yet — do not build from this bullet alone.
- Not started. Blocked on the question above.

### S4.13 A structure line ("boiler + tank", "tech area") could never be selected, on any floor (found investigating Diego's report, 2026-09-22)
- Bug report was "the ones in basement I cannot do anything with them" and read at first like a zone-selection bug (zones already work: `roomPanel`, the `"room"` hit case, `.room{pointer-events:all}` all do the right thing). The real defect was in `Extra` — the free-standing annotation kind used for things like a boiler or a tech area — which had zero entry in the `Hit`/`Sel` type system: no selection, no panel, no delete, ever, on any floor. Root cause in `render.ts`: the `.extra` CSS rule had `pointer-events:none` and the shapes carried no `data-ex` attribute, so an extra's own body could never receive a click, regardless of paint order or what was under it. Separately, the specific "wall I can't delete" report turned out to be a data/UX ambiguity (a loose `Wall` sitting almost exactly on a room's own boundary edge), not a code defect — no fix needed there.
- Fix: `.extra{pointer-events:all}` (matches `.room`'s own rationale), `data-ex` on both extra shapes, `"extra"` added to `Hit`/`Sel`, a panel (name, length, Delete), whole-body drag reusing the existing loose-entity (`LooseRef`) pattern already used for walls, and auto-select on finish (matching Opening's behaviour, which extras previously did not have). Verified load-bearing: reverting the CSS/attribute change makes the new Playwright test fail again.
- Done. Landed on `task/S4.13`.

### S4.14 A palette of existing HA entities to place onto the plan (raised by Diego, 2026-09-22)
- Design interview, 2026-09-22: click-to-place, not real drag-and-drop — every existing placement path (the Device menu, S4.18's add-from-area) is click, spawn, then drag into position, and there was no pointer-drag precedent anywhere in the editor worth inventing new gesture code to break. The palette lives as a new "Entities" item in the Add menu's existing submenu row (Openings/Wall/Areas), not a new root toolbar menu — Add is already "things that create something new", which this is. Keep S4.18's right-click "Add device from `<area>`" as it is, alongside the new palette: it's the fast, room-scoped shortcut for the common case; the palette is the general one (any entity, any area, no room needs to be drawn or right-clicked first).
- Outcome: Add > Entities lists every HA entity that is neither a device on any floor nor already in `layout.catalog` — grouped by guessed `DeviceType` (`typeForEntity`), searchable by name or entity id, each row showing its HA area name when it has one. Clicking an entity places it: at the centre of a room on the current floor whose linked area matches the entity's, when one exists (same as S4.18's add-from-area), else at a spawn point clear of everything already on the floor (the same fallback `placeDevice`/`addFurniture` use) — one undo step, via the new `EditorState.addEntity`.
- Files: `src/core/ha.ts` (`unplacedHaEntities`), `src/editor/state.ts` (`addEntity`, and `addFromArea`/S4.18 refactored onto a shared private `addHaEntity` so both build the same catalog-entry-plus-device mutation), `src/editor/editor-app.ts` (the `addEntSub` submenu markup, `onAddEntToggle`/`onAddEntSearchKey` mirroring the Device menu's own search-field pattern, `addHaEntity` click handler), `tests/core/ha.test.ts`, `tests/editor/add-entity.test.ts` (new), `tests/editor/editor.spec.ts` (3 new).
- Test: TDD throughout — `unplacedHaEntities` (3 vitest cases) and `EditorState.addEntity` (3 vitest cases) were written and run first, watched fail (`is not a function`) before being implemented; the refactor that let `addFromArea` share `addEntity`'s mutation code was verified against its own pre-existing 2 tests, unchanged, both still green. The 3 Playwright tests (palette absent with no Home Assistant / grouped and filtered by search / places at a room's centre or falls back, one undo step) were written and run first too, run `--repeat-each=10` clean (30/30) once green.
- Done, 2026-09-22. Visually verified: a throwaway Playwright script (not committed) screenshotted the open palette against the demo layout, confirmed the same grouped/searchable shape as the Device menu, then was deleted — the project's own `npm run shots` only captures the editor's default closed-menu state, so it never touches this markup and correctly reported "identical to baseline". (Checking this by hand on `npm run dev` first hit the maintainer's real house layout, restored from that origin's own `localStorage`/on-disk `layout.json` — not the demo — so that route was abandoned without further interaction, in favour of the isolated `/standalone.html` Playwright harness that forces the demo layout explicitly.) Full suite green: lint/tsc clean, 770 vitest (8 new), 384 Playwright passed / 1 skipped (3 new), production build clean.

### S4.15 Auto-place entities HA already has configured in an area (raised by Diego, 2026-09-22)
- Outcome: a button that looks at a room's linked HA area (S4.2) and places every entity HA already has in that area onto the room automatically, instead of dragging each one from S4.14's palette by hand. Depends on S4.14 existing first (same underlying "HA entity → plan device" placement code), and on S4.2 (a room's `area` link) to know which entities belong where.
- Outcome: the room panel shows "Place N Home Assistant devices of this area" when the room has a linked area and Home Assistant has entities in it that are neither drawn nor catalogued. One click places them all, one undo step, via `EditorState.placeArea` (the list is `areaToPlace`, built on S4.14's `unplacedHaEntities`). They take the free cells of a 60 cm grid about the room's centre, nearest first: inside the room, never the centre itself (the room label sits there), never within 42 cm of a device already on the floor. A room too small shrinks the grid to 10 cm; past that the rest stack on the centre. Nothing is written to Home Assistant.
- Files: `src/editor/state.ts` (`areaToPlace`, `placeArea`), `src/editor/panels.ts` (`placeAreaButton`, `PanelCtx.placeArea`), `src/editor/editor-app.ts` (the callback), `tests/editor/place-area.test.ts` (new, 4), `tests/editor/editor.spec.ts` (2 new).
- Test: written first and watched fail (`placeArea is not a function`; the Playwright test found no `#rplace`). The "keep clear" case was added after rendering showed the first version, a plain grid about the centre, sitting on the room label and the existing ceiling light; it failed (31.6 cm < 40) before the fix. Playwright S4.15 tests `--repeat-each=10`: 20/20.
- Done, 2026-09-23. Rendered on `/standalone.html` with five Living entities and looked: a ring round the existing light, no overlaps. Full suite: lint clean, 810 vitest, 391 Playwright passed / 1 skipped, build clean.

### S4.16 Filter the entity picker by floor/room/area (raised by Diego, 2026-09-22)
- Outcome: wherever an HA entity is picked (S4.14's palette; existing entity fields like a custom room's `entity`, a door's sensor/cover), a filter narrows the list by floor, room or area, prefilled to the current floor (removable). Touches `entitiesForType`/`placedEntities` in `core/` and the picker components in `panels.ts`.
- Not started. Needs a design pass once S4.14 exists to pick one filter UI reused everywhere, rather than inventing it per picker.

### S4.17 Confirm and write when a device's area changes, on a general move (raised by Diego, 2026-09-22)
- Checked, 2026-09-22: dragging an already-placed device from one room to another **on the same floor** already asks "Move <name> to area <room>?" and writes on Yes — done in slice 4a (`tests/core/area-move.test.ts`, the three S4.3 tests in `editor.spec.ts`, e.g. dragging the kitchen light into Living asks and moves its device). That half of Diego's ask is already built.
- What is not built, and is a real gap: moving a device **to a different floor**. There is no such gesture at all today — floors are separate views (one `devices` array per floor) and the only "move floor" feature that exists reorders the floor chips themselves, not a device between them. Needs Diego's answer on the interface before this is scoped: cut on one floor / paste on another, a "Move to floor…" panel action with a floor picker, or drag onto a floor chip.
- Not started. The same-floor case needs no new code. The cross-floor case needs a design question answered first.

### S4.18 Right-click menu on a room, zone or structure (raised by Diego, 2026-09-22)
- Design interview, 2026-09-22: one shared menu list across room/zone/structure (irrelevant items just don't show, not a per-kind menu); Change colour opens the existing room side panel and reuses its own swatches, rather than a new inline popover; a minimal slice of S4.14 ("add an entity from the room's HA area") ships now instead of waiting on the full palette; and — a risk raised mid-design, since several HA domains (`climate`, `switch`, `media_player`) are genuinely ambiguous and nothing could fix a wrong guess once placed — the device panel gets a permanent type selector, so any device's type can be corrected after the fact, whatever set it wrong.
- Outcome: right-clicking a room, zone or structure selects it (opening its side panel) and opens a small popup at the pointer with Change colour, Delete, and — when the room has a linked HA area — an "Add device from `<area>`" section listing that area's entities not yet on the plan; picking one calls the new `EditorState.addFromArea`, which places it as a new device at the room's centroid and a new `layout.catalog` entry, one undo step, type guessed by the existing `typeForEntity`. Separately, `devicePanel` gains a permanent type `<select>` (`deviceTypeField`) that changes a device's type and drops the fields the old type used that the new one doesn't (`bound` for light; `trvs`/`tempSensors` for heater; `linked` for ac), one undo step.
- Files: `src/editor/state.ts` (`addFromArea`), `src/editor/panels.ts` (`deviceTypeField`), `src/editor/editor-app.ts` (`ctxMenu` state, `openCtxMenuAt`/`closeCtxMenu`/`ctxDelete`/`addFromArea`/`ctxMenuView`, `.ctxmenu` CSS, the `"pan"` drag variant gaining `button`/`moved`), `tests/editor/add-from-area.test.ts` (new), `tests/editor/editor.spec.ts` (6 new: type selector + 5 context-menu tests).
- Two platform bugs found and fixed, not worked around: (1) `onDown` already calls `preventDefault()` on every right-button `pointerdown` (so a right-drag pans), which also suppresses the browser's own subsequent `contextmenu` DOM event — so the menu can't hook `@contextmenu` at all; it's opened instead from `onUp` on a stationary right-button press-release (mirroring how a left-click "room" drag already tells a click from a drag via `moved`). (2) `svg.setPointerCapture` on `pointerdown` makes every later pointer event's `ev.target` report the captured `<svg>`, not the element under the cursor — hit-testing at `pointerup` uses `(this.renderRoot as DocumentOrShadowRoot).elementFromPoint(clientX, clientY)` instead. A third, smaller bug: the right-click path never focused the host element, so Escape (which the editor's `keydown` listener only receives when the host has focus) silently did nothing until `openCtxMenuAt` added an explicit `this.focus()`.
- Test: TDD throughout — `addFromArea`'s 2 vitest cases and `deviceTypeField`'s Playwright test were written and run first, watched fail for the right reason, then implemented. The 5 context-menu Playwright tests followed the same order once the menu's shape was fixed by the design decisions above. The gesture-detection test (stationary right-click opens the menu) was run `--repeat-each=10`, 60/60 clean.
- Done, 2026-09-22. `npm run shots` run and looked at: reported `editor-blueprint`/`editor-light`/`editor-ha` differing from the local baseline, traced with a pixel-diff crop to the toolbar's Undo/Redo buttons (S4.23, already landed before this task) — the local baseline just predated that commit and had never been refreshed; not a regression, confirmed by eye, baseline re-accepted. Full suite green: lint/tsc clean, vitest and Playwright (incl. the 6 new tests) both pass with no regressions.

### S4.19 More floor textures, and let a room scale its own (raised by Diego, 2026-09-22)
- Design interview, 2026-09-22: a slider next to S4.22's rotation slider (25–200%), not a numeric board-width field — one input pattern for both, no new unit conversion. Four new textures: herringbone wood, parquet wood, terracotta tiles, a classic checkerboard — the spread already sketched below.
- Outcome: `TEXTURES` grows from 7 to 11 (5 wood, 5 stone/tile, 1 checkerboard); a room or staircase's texture reference grows `textureScale?: number` (0.25–2, 1 or omitted never stored, mirroring `textureRot`), set by a second slider in the paint panel right under rotation. `Texture` itself grows explicit `w`/`h` (each factory's tile's own natural size), replacing the old `id.startsWith("wood")` guess `texturePatterns` used to pick a tile size — a real fix, not just plumbing for scale. A scaled pattern gets its own `<pattern>` (id suffix `-s<percent>`, e.g. `-r90-s150` when rotated too) sized `w*scale`/`h*scale` with a `viewBox="0 0 w h"` mapping the tile's own content onto the new size, exactly as `-r<rot>` already works for rotation. `EditorState.paint()`'s `{ texture, rot, scale }` and a new `scaleTexture(on, i, scale, phase)` live/commit gesture (mirroring `rotateTexture` exactly) drive it.
- Files: `src/core/textures.ts` (`Texture.w`/`h`, `herringbone`/`parquet`/`checker` tile factories, 4 new entries, `normTextureScale`, `texturePatternId`/`texturePatterns` taking scale), `src/core/schema.ts` (`Room`/`Stairs.textureScale?`, validated to [0.25, 2]), `src/core/render.ts` (`paintAttr`, the `textured` map), `src/editor/state.ts` (`paint()`'s `scale` option), `src/editor/editor-app.ts` (`textureScaleGesture`, `scaleTexture`), `src/editor/panels.ts` (`PanelCtx.scaleTexture`, the scale slider), `tests/core/paint.test.ts` (8 new), `tests/editor/editor.spec.ts` (5 new S4.19 tests, plus the S1.35 swatch-count test repointed from 7 to 11 textures — Finding #19).
- Test: written after the implementation, not before — a process shortcut, said plainly rather than claimed as TDD; confirmed load-bearing immediately after by stashing the six source files and re-running the 5 new Playwright tests, all 5 failing (4 on a missing `#rscale`, 1 on the missing new swatches), then restored. The gesture test (`dragging the scale slider…`) run `--repeat-each=10`, 10/10 clean.
- Done, 2026-09-22. Visually verified: a throwaway Playwright script (not committed) against `/standalone.html` painted a room with each of the four new textures and the checkerboard at 200% scale, screenshotted, looked at, then deleted along with the screenshots — checkerboard scaling is obviously correct (visibly larger squares), terracotta reads clearly, herringbone and parquet are schematic (matching the project's existing minimalist grain/grout-line style) but legible as a textured, non-flat floor. Full suite green: lint/tsc clean, 776 vitest (8 new), 389 Playwright passed / 1 skipped (5 new, plus the S1.35 fix), production build clean.

### S4.20 File, Export: download the layout JSON directly, from any host (raised by Diego, 2026-09-22)
- Outcome: a File, Export… button downloads the current layout as JSON straight from the browser, independent of `save-request`. Closes a real gap: in the HA panel, Save writes to `.storage` and never downloads, so there was no way to get the JSON out of the panel at all; in the standalone host, Save already downloads (this duplicates it there, harmlessly — the button means the same thing everywhere).
- Files: `src/editor/editor-app.ts` (`exportJson()`, a `Blob`/`URL.createObjectURL`/anchor-click, no host or event involved), `tests/editor/editor.spec.ts`.
- Done, 2026-09-22. Filename `floorplan-studio-<ISO date>.json`. Test proves the download's content matches the live layout and that no `save-request` fires (verified load-bearing: removing the button made the test fail on the `waitForEvent("download")` timeout, then restored). Full suite green: lint/tsc clean, 739 vitest, 367 Playwright passed / 1 skipped. Visually verified live: Export… sits between Open… and Load demo in the File menu.

### S4.21 A colour-role system for themes, and new presets (raised by Diego, 2026-09-22)
- Outcome: a new module, `src/core/theme-roles.ts`, generates a theme's full `--fp-*` token set from four roles — a `base` hue shaded across every structural surface, a `fg` colour for text/icons/detail, a `line` colour for the measurement grid, and a saturated `accent` for anything "on" or "live" — instead of ~50 independent hexes per theme. A device's colour defaults to the accent (Diego: "collapse to one accent"); a theme's role definition may override specific device/entity types via an optional `devices` map when it wants them to stay distinct (Diego: "in the theme config allow for each device and entity type to have his colour"). Three new role-generated themes: `blueprint` (Diego's brief — dark blue base, white foreground, terminal-green grid, orange accent; replaces the old default), `slate` (light grey) and `terminal` (near-black, terminal green). A fourth new theme, `solarized`, is bespoke, not role-generated — the real Solarized dark palette, each device type kept in its own hue as the worked example of the `devices` override. The project's first dark theme is renamed `midnight`, keeping its old hex values exactly, so nothing already built on it moves. `ha` is untouched by this system (Diego confirmed): its fallback is still midnight's fixed hexes, not blueprint's new palette. Warn, danger, primary and their on-dark/on-light text stay one fixed pair across every theme, generated or not — folding them into the accent was tried and reverted (see below).
- Files: `src/core/theme-roles.ts` (new — `ThemeRoles`, `rolesToTokens`, a dependency-free hex↔HSL shader), `src/core/render.ts` (`THEMES`/`Theme` grows to seven; `MIDNIGHT_TOKENS` (ex-`DARK_TOKENS`), `BLUEPRINT_TOKENS`/`SLATE_TOKENS`/`TERMINAL_TOKENS` via `rolesToTokens`, `SOLARIZED_TOKENS` bespoke; `FLOORPLAN_CSS` gains a `[data-theme]` block per new theme), `src/editor/editor-app.ts` (`THEME_LABELS`), `src/card/floorplan-studio-card.ts` (doc comment), `tests/core/theme-roles.test.ts` (new, 7 tests), `tests/core/render.test.ts`, `tests/card/card.spec.ts`, `tests/editor/editor.spec.ts`, `tests/editor/theme-css.spec.ts` (repointed to the renamed `midnight` id or the new `blueprint` hexes, whichever the test was actually pinning).
- Test: TDD for the generator (`tests/core/theme-roles.test.ts`, written and run first). Load-bearing verification: reverting the device-colour collapse (`devFor` falling back to a fixed colour instead of `roles.accent`) failed the "collapse to accent" test, then was restored. `npm run shots` run and looked at: the blueprint card and editor render as a legible dark-blue plan with a white foreground, a faint green measurement grid and orange "on" icons — matches Diego's description.
- Opus review, mid-task: the first pass folded `warn`/`danger`/`primary`/`on-dark`/`on-light` into the accent role too, on the reasoning that they were "live" UI. That broke the Delete/warn button's contrast (2.1:1 white-on-orange, caught by the existing `every .btn keeps at least 4.5:1` test) and repainted every themed warn/danger button project-wide, which was never asked for — Diego's brief was about the plan's own colours (walls, doors, devices), not UI chrome. Fixed by keeping those five tokens a fixed literal pair in `rolesToTokens`, exactly as `MIDNIGHT_TOKENS`/`LIGHT_TOKENS` already had them.
- Done, 2026-09-22. Full suite green: lint/tsc clean, 747 vitest (7 new), 368 Playwright passed / 1 skipped.
- Follow-up, same day (Diego, after seeing the built editor): seven flat chips crowded the View menu, the same problem Openings/Wall/Areas solved for Add in S4.11. The theme picker moved into its own `Theme` submenu (`<details class="sub" id="thSub">`), summary text showing the current theme. Fixed a real bug this surfaced: a "keep" theme button never auto-closes its menu, and closing `View` by clicking its own summary again (the one route `onWindowClick` does not cover) left the Theme submenu open underneath — the next `setTheme` in a test then clicked it shut instead of open. Fixed with an `onOptToggle` handler on `#mOpt` that closes its subs whenever the menu itself closes, mirroring the existing `onDevToggle` pattern. Files: `src/editor/editor-app.ts` (`onOptToggle`, `#thSub`), `tests/editor/editor.spec.ts` (`setTheme()` opens `#thSub` first; the S2.12 direct-assertion test does the same). Full suite green after the fix: lint/tsc clean, 747 vitest, 368 Playwright passed / 1 skipped, the fixed test also run `--repeat-each=10` clean.

### S4.22 A texture's own rotation, with a slider in the paint panel (raised by Diego, 2026-09-22)
- Outcome: a room, zone or staircase painted with a texture (S0.5.2) can rotate that texture independently of the shape itself, 0–360° in 1° steps (Diego's explicit choice, over a recommended 0–90°/15°). Furniture is untouched — it has no fill/texture concept, only tinted line-art icons, and Diego confirmed the scope is rooms/stairs only. `Room`/`Stairs` gain `textureRot?: number`, `[0, 360)`, present only alongside a `texture` and never stored at 0 (matches the project's "don't write the default" convention). The paint panel shows a range slider once a texture is chosen; dragging it live-previews the rotation (`EditorState.replaceFloor`, no undo step per tick, the same pattern a mouse-dragged corner uses) and releasing it commits the whole drag as one step, via a new `EditorState.commitLiveEdit(before)` — none if it ended back where it started.
- Files: `src/core/schema.ts` (`textureRot` on `Room`/`Stairs`, `validate()`), `src/core/textures.ts` (`normTextureRot`, `texturePatternId`, `texturePatterns()` now takes `{id, rot}` pairs and only declares the rotations in use — the plain, unrotated pattern id is unchanged, so nothing already pinned to it breaks), `src/core/render.ts` (`paintAttr` builds the rotated fill url), `src/editor/state.ts` (`paint()` takes an optional `rot`, `commitLiveEdit`), `src/editor/editor-app.ts` (`rotateTexture`, the slider's live/commit gesture), `src/editor/panels.ts` (the `#<id>rot` slider, shown only when a texture is set), `tests/core/paint.test.ts` (5 new tests, written and run first, confirmed failing), `tests/editor/editor.spec.ts` (4 new Playwright tests: appears/disappears with the texture, live preview + one undo step, no step when a drag ends where it started, survives a save/reload).
- Test: TDD — the 5 vitest cases were written and run against no implementation first; 4 failed for the expected reasons (`commitLiveEdit` missing, `rot` silently dropped, no rotated `<pattern>`), 1 passed incidentally (pure schema validation, correct on first write). The "ends where it started" Playwright test was run `--repeat-each=10` clean.
- Done, 2026-09-22. `npm run shots` run and looked at (the demo paints no texture by default, so the shots show no visual change; a manual room painted "Light wood" and dragged to 35° in a live preview showed the board grain turn correctly). Full suite green: lint/tsc clean, 752 vitest (5 new), 372 Playwright passed / 1 skipped (4 new, incl. `--repeat-each=10` on the no-op-drag case).

### S4.23 Undo/Redo move to the toolbar (raised by Diego, 2026-09-22)
- Outcome: Undo and Redo, previously two buttons inside the File dropdown (open File, then click), now sit as standalone buttons in the top toolbar, right after the Home Assistant menu (or after File when there is no Home Assistant menu — standalone builds have no `writer`), separated by a new vertical rule (`.vsep`). Styled `.btn.light`: same computed colour and background as every other `.btn` (so the pinned S1.53 contrast-pair test still passes — Finding #10's lesson, a class that changes `background`/`color` needs a `getComputedStyle` pair, so this one deliberately leaves them alone), lighter only via `opacity:.6` (`1` on hover/focus), which does not change the computed style values the contrast test reads.
- Files: `src/editor/editor-app.ts` (moved `#undo`/`#redo` out of `#mFile`'s box, `.vsep`/`.btn.light` CSS), `tests/editor/editor.spec.ts` (one new test: not inside `#mFile .box`, visible with no menu open, `.light` class, still undo/redoes an edit).
- Test: TDD — the test was written and run first, failed on the "not inside `#mFile .box`" assertion (the buttons hadn't moved yet). The ~15 existing tests that called `menu(page, "File")` before clicking `#undo`/`#redo` needed no changes: opening File is now just an unrelated no-op before a click on an always-visible button elsewhere, and the ids stayed the same.
- Adversarial: the first version used `background:transparent;color:var(--fp-idle)`, which read as "lighter" but broke the S1.53 contrast test (2.88:1, transparent resolves to black for the ratio check) — caught by running the full suite, not just the new test, before calling it done. Fixed with `opacity` instead.
- Done, 2026-09-22. Full suite green: lint/tsc clean, 752 vitest (unchanged), 374 Playwright passed / 1 skipped (1 new, `--repeat-each=10` clean). Visually confirmed in the running editor: `#undo` computed `opacity:0.6` against `#mFile summary`'s `1`, same `background-color`/`color` on both.

### S4.24 Multi-entity attach: door/window sensors, locks, curtains; heater and AC bindings (raised by Diego, 2026-09-22)
- Outcome: a door or window attaches more than one contact sensor, more than one vibration sensor, and more than one smart lock (`Door.sensor: string` became `Door.sensors: string[]`, plus new `vibration`/`locks: string[]`; `migrate()` wraps an old single value and always drops the old key). A door's `cover` (curtain/blind) went from free text to a proper `<select>` filtered to `cover`-type catalog entries — offered on every door kind, not restricted to glass/window as first drafted, because the demo's own "Garage door" (`kind: "door"`) already uses `cover` for a garage opener; the field just carries the label "electric curtain" on a glass door or window and "cover" everywhere else. A heater attaches several TRV/climate entities and several temperature sensors (design interview, 2026-09-22: TRV + temp sensor only, no open-window cutoff — considered and declined). An AC attaches several AC-or-TRV entities to one `linked` list. Every one of these is multi-attach, not the single-entity `bound` pattern the light uses (Diego, 2026-09-22), so all five are one reusable "attach several entities, filtered by type" panel component (`multiAttachField` in `panels.ts`) — an add-select of not-yet-attached catalog entries plus one removable row per attached entity, each add and each remove its own undo step.
- New `DeviceType`s: `lock` (smart door latch) and `vibration` (distinct from `motion` — a door/window vibration sensor is a different HA `device_class`, not room presence), each with an icon, a `TYPE_LABELS` entry, and a default colour, following Finding #17 (every enum member is a decision, not a fallthrough) — including the CSS `.dev-lock.on`/`.dev-vibration.on` pair and the `DEVICE_COLOURS`/`DEVICE_ICONS` `Record` entries TypeScript forced.
- Files: `src/core/schema.ts` (`Door.sensors`/`vibration`/`locks: string[]`, `Device.trvs`/`tempSensors`/`linked: string[]`, `DEVICE_TYPES` gains `lock`/`vibration`, the `entityList` validator, `migrate()`'s `sensor` → `sensors` step), `src/core/icons.ts`, `src/core/render.ts` (`DEVICE_COLOURS`, the shared `.dev.on` CSS block, the door-open check now checks `sensors.some(...)`), `src/card/actions.ts` (door tap reads `door.sensors[0]`), `src/editor/state.ts` (`doorAttachChoices`, `coverChoices`, `deviceAttachChoices`, replacing the old single-entity `sensorChoices`), `src/editor/panels.ts` (`multiAttachField`, `doorPanel` rewritten, new `heaterFields`/`acField`), `demo/layout.json` (three doors' `sensor` → `sensors`), `tests/core/schema.test.ts`, `tests/core/icons.test.ts`, `tests/card/actions.test.ts`, `tests/editor/state.test.ts`, `tests/editor/editor.spec.ts` (the old single-sensor-picker test rewritten for multi-attach; two new tests for door vibration/locks and heater temp sensors).
- Test: TDD from `schema.ts` outward — `validate()`/`migrate()` cases written and run first, then `EditorState` choice helpers, then the panel UI, then the downstream `render.ts`/`actions.ts` consumers. Load-bearing checks: the door-sensor Playwright test was fully rewritten (not patched) because the interaction model changed from a persistent `<select>.value` to an always-reset add-select plus remove rows; the heater test presses Control+z twice to confirm one undo step per attach/remove, not one for the pair.
- Adversarial, self-caught: the first `cover` validator restricted it to `kind === "glass" | "window"`, matching the request's literal wording — this broke the demo's pre-existing "Garage door" (`kind: "door"`, has a legitimate `cover` for its opener). Caught by inspecting the fixture before running tests, not by a failure. Reverted: `cover` stays valid on every door kind, as it always was; only the UI label is kind-dependent. Recorded in `docs/DECISIONS.md`.
- Done, 2026-09-22. Full suite green: lint/tsc clean, 759 vitest (17 new: schema entity-list/gating cases, icon/colour enum coverage), 375 Playwright passed / 1 skipped (3 new/rewritten, each run `--repeat-each=10` clean). `npm run shots` run; the door and heater panels were visually confirmed live in the running editor (front door shows the attached contact sensor with a Remove button and empty vibration/locks add-selects; the garage door shows `cover` labelled "cover", not "electric curtain", with `cover.demo_garage_door` selected; the heater shows empty TRV/temperature-sensor add-selects).

### S4.25 Unlinked (but linkable) devices — heater, ac, boiler, battery, lamp, computer, tv, car, server, UPS, inverter, speaker, 3D printer (raised by Diego, 2026-09-23)
- Outcome: a new "Add > Unlinked device" select places an appliance icon that is not tied to a single entity's on/off state — a heater, ac, boiler, battery, lamp (reuses the `light` icon), computer, tv, car, server, UPS, inverter, speaker or 3D printer. It lives in its own `Floor.unlinked: Unlinked[]` array, not `furniture` (a swappable shape) or `devices` (state-driven): the point is "this is a heater", with a fixed icon from the existing `DEVICE_ICONS` set, not a furniture symbol. It can be scaled (0.25-4x), rotated, given an optional colour override (default idle grey), and named. Zero or more HA entities can be attached for reference — the same `multiAttachField` pattern S4.24 built for door sensors/locks and heater/AC bindings — but `attached` never drives the icon's colour or the card's tap behaviour, unlike a `Device`; there is no on/off state to show because nothing here is one single entity.
- Design calls carried over unchanged from the brief: own schema array (not a furniture symbol, not a `Device` variant); no live-drag gesture machinery — scale/rotation/position are committed fields edited in the panel, same as `furniturePanel`, not a drag handle; selection/highlight draws inside `renderFloor` itself via the existing `.sel` class, parallel to devices, so the editor and the card can never draw it differently (Finding #8, one draw path) — the editor's separate `overlay()` needs no new branch, matching the precedent that devices ("dev") have none either.
- 5 new `DeviceType`s: `boiler`, `car`, `ups`, `printer`, `speaker` (heatpump reuses `ac`; lamp reuses `light`). Icons are real MDI paths fetched from the upstream `Templarian/MaterialDesign` SVGs (`water-boiler`, `car`, `printer-3d`, `speaker`, `power-plug-battery`), not invented, matching how every existing `DEVICE_ICONS` entry was sourced.
- A real defect caught only by rendering and looking (Finding #16), not by the unit test written alongside the feature: the first version copied the device icon's "the group turns by `rot`, but the icon inside turns back so the glyph stays upright" pattern verbatim — correct for a device (a camera's cone should point where `rot` says while its icon face stays legible), wrong here, where nothing else sits in the group to justify the counter-turn. The result was a `rot` field that validated, saved and round-tripped through undo, but never visibly rotated anything. The unit test I wrote alongside the implementation asserted the copied (wrong) behaviour and passed — it took an actual render (a throwaway synthetic-floor script feeding `renderFloor` into a static HTML page, screenshotted, since the shared `demo/layout.json` can't carry sample unlinked items without breaking the `migrate() v1→v2` golden-equivalence test) to see a rotated TV icon sitting perfectly upright. Fixed: an unlinked appliance is a placed object like furniture, not a live-state device — `rot` now turns the glyph itself, with no counter-rotation, matching how `furniture.rot` already behaves. The test was rewritten to assert the glyph rotates (`not.toContain` the counter-turn), and the render snapshot was regenerated.
- Files: `src/core/schema.ts` (`Unlinked` interface, `Floor.unlinked`, `UNLINKED_TYPES`, the 5 new `DeviceType`s, the `each("unlinked", ...)` validate block), `src/core/migrate.ts` (`unlinked` in `KINDS`, `rot`/`scale` defaults), `src/core/icons.ts` (5 `DEVICE_ICONS` entries), `src/core/render.ts` (5 `DEVICE_COLOURS` entries, `.dev.unl path{fill:var(--fp-dev-fill,var(--fp-idle))}`, the unlinked render pass), `src/editor/state.ts` (`"unl"` selection kind, `emptyLayout`/`addFloor` fixtures, `unlinkedAttachChoices`, `newId` collision check), `src/editor/panels.ts` (`unlinkedPanel`: name, colour override + reset, scale, rotate buttons, `multiAttachField`, delete), `src/editor/editor-app.ts` (hit-testing on `g[data-u]`, drag-to-move mirroring furniture, delete on Backspace/Delete, `addUnlinked`, the Add-menu `#addUnlDev` select). `bind.ts`, `card/actions.ts` and `card/floorplan-studio-card.ts` needed no changes — confirmed by reading them, not assumed: `bind.ts` only ever reads `Device.entity`, the card's tap selector (`g[data-x], line[data-d]`) already excludes `g[data-u]`, and the card's render call is generic.
- Test: not strict TDD throughout — tests were written alongside or just after each unit, not before, except where noted. The `schema.ts` validate block was checked with the remove-and-restore technique (8 of 9 new hostile-input tests correctly fail with the block removed); the `render.ts` rotation test used an asymmetric value (33°, not `[1,0]`) and was caught and rewritten once already (see the defect above) after a real render showed it was asserting the wrong thing. No new Playwright drag/select coverage was added for the unlinked item's own interactions (place, drag, select, delete, panel fields) — an acknowledged gap, left for a follow-up task rather than rushed in.
- Three pre-existing Playwright tests pinned counts/DOM order that the new feature legitimately changes and needed updating, not the feature: the Add menu's "only the furniture select is left" assertion (now 2 selects), the Tab-order list of Add items (now ends `..., addFurn, addUnlDev`), and the Device colours row count (22 → 27, Finding #19 style — a new enum member needs its count updated wherever one was pinned).
- Adversarial: fed the `each("unlinked", ...)` validator each of the untrusted-input classes Finding #1 calls out — non-array `attached`, out-of-range `scale`/`rot`, non-`#rrggbb` `color`, an unknown `type` — each rejected without throwing.
- Done, 2026-09-23. Full suite green: lint (`eslint . && tsc --noEmit`) clean, 806 vitest (up from ~780; new: 9 schema, 4 migrate, 10 render, plus the icons/validate-cli fixture fixes), 389 Playwright passed / 1 skipped, no regressions. `npm run shots` run against the real (untouched) demo: identical to baseline — the feature adds no visible change until a layout actually places an unlinked item, confirmed separately via the throwaway render script described above (boiler/speaker/3D-printer idle grey at their set scales, a car rotated 135° and a TV rotated 90° with a blue colour override, all clearly visible and correctly oriented).

---

## Sprint 5 — content and docs (E5)

### S5.1 Furniture in editor and card
- Outcome: every symbol in `FURNITURE` can be placed, sized, rotated; the card draws them under devices.
- Test: Playwright places each symbol; render snapshot with all symbols.
- Done when: tests pass.
- Break it: rotation 450 is stored as 90.
- Done, 2026-09-23. Placing, sizing and rotating furniture, and drawing it under devices, was already built in
  Sprint 4 — this task closed the two acceptance criteria named in its own Test/Break-it lines, which had no
  dedicated coverage yet.
  - Break it (rotation 450 → 90): the editor's rotate buttons (`src/editor/panels.ts`, `furniturePanel`) already
    wrap every commit into `[0, 360)`, so 450 can only reach a layout through a hand-edited file — untrusted
    input per finding #1. Normalised in `migrate.ts` right after the existing furniture `w`/`h` clamp, same
    repair-path pattern: `m.rot = ((m.rot % 360) + 360) % 360`. TDD: `tests/core/migrate.test.ts` got a new
    `describe` (450→90, -30→330, 180 untouched, 360→0), written first and confirmed failing (3 of 4) before the
    fix, then passing (53/53 migrate tests). `validate()`'s own finite-number check on `rot` is unchanged — this
    is a repair path, not a loosened gate.
  - Playwright "places each symbol": `tests/editor/editor.spec.ts` gained "every FURNITURE_SYMBOLS entry can be
    placed from the Add menu, and the layout still validates" (iterates `FURNITURE_SYMBOLS`, asserts the tail of
    `furniture` matches the symbols in order, `validate()` passes) and "a furniture piece rotated past 360 by
    repeated button clicks stays wrapped into [0, 360)" (5 × the 90° button = 450, asserts 90 — the UI-side half
    of the break-it scenario, placement already selects the new item so no extra click is needed before `#fr90`).
    `--repeat-each=10`: 20/20 clean.
  - Render snapshot with all symbols: `tests/core/render.test.ts` got "matches the snapshot for a floor carrying
    every FURNITURE_SYMBOLS symbol" — one piece per symbol, laid out left to right, `toMatchSnapshot()`.
  - Full suite green: 845 vitest (up from 840; +4 migrate, +1 render), lint (`eslint . && tsc --noEmit`) clean,
    build clean, 412 Playwright passed / 1 skipped (up from 410; +2). `npm run shots` not run: nothing here
    touches `render.ts` or a stylesheet, only `migrate.ts` (a data-repair path, not a drawing change) and new
    test coverage.

### S5.2 Prompt (superseded by S5.8, done)
- Outcome: `prompts/trace-from-photos.md` that any of Claude, ChatGPT, Gemini, Grok can follow.
- Content: role; ask two questions first (one known dimension with the wall it belongs to; where north is on the photo); then per floor list rooms, outline, doors, windows in cm, north up, y down, as a v2 layout with `catalog: []`; output JSON only, no prose; a 20-line example; a checklist the model must satisfy before answering (closed polygons, doors on walls, no room outside the outline); stairs: only `straight` and `round` exist, so a curved or angled flight is written as several straight sections placed end to end, each with its own `rot`, and a spiral as `round` with an outer and an inner diameter.
- Test: the maintainer runs it on the private photos with Claude; the JSON passes `validate()` and opens in the editor. Record model, date and pass/fail in `prompts/RESULTS.md` (no photos, no layout).
- Done when: one recorded pass; README section matches the prompt.
- Break it: the prompt tells the model what to do when it cannot read a dimension: write `null` and list it under `"unknown"`, not guess.

### S5.3 Docs
- Outcome: `docs/schema.md` (generated from `schema.ts` comments), `docs/card.md`, `docs/editor.md` with screenshots, `CONTRIBUTING.md`.
- Test: `npx markdown-link-check docs/*.md README.md` clean.
- Done when: link check passes; screenshots are of the demo, not a real house.
- Done, 2026-09-23.
  - `docs/schema.md` is generated, not hand-written: `scripts/gen-schema-docs.mjs` walks
    `src/core/schema.ts`, pairs every exported interface/type/const with the `/** ... */` comment directly
    above it, and emits one section per pair — comment as prose, the real declaration as a `ts` code block.
    `npm run docs:schema` regenerates it; it is a no-op when nothing changed (checked). TDD: `tests/core/gen-schema-docs.test.ts`
    was written first, including a "break it" case that caught a real bug in the first version — a
    multi-line interface (`Floor`) whose "end of declaration" check required a trailing `;` kept reading
    past its own closing `}` into the next declaration's comment and body (`CatalogEntry`, then the `isObj`
    helper leaked into `Floor`'s code block). Fixed by ending a brace/bracket block the moment it balances
    to zero, semicolon or not; a brace-free declaration (a bare union) still ends at its first `;`.
  - `docs/card.md`: config keys table, the seven themes, a condensed on/off behaviour summary linking to
    `SPEC.md`'s full table rather than duplicating it, a troubleshooting section.
  - `docs/editor.md`: toolbar walkthrough, side panel, a numbered "drawing a house" sequence, snapping and
    rotation rules, a pointer to the photo-tracing skill, and the untrusted-file handling from finding #1 and
    S5.1. Three screenshots (`scripts/doc-shots.mjs`, `npm run build && node scripts/doc-shots.mjs`, only
    `demo/layout.json` ever drawn): the full editor, the Add menu open, a device selected with its panel.
  - `CONTRIBUTING.md`: setup, the command list, branch/commit/PR conventions, what never goes in a commit
    (a token, a private HA URL, a real house — only `demo/` ships), pointing at `docs/WORKFLOW.md` for the
    AI-assisted process as background, not a requirement.
  - `markdown-link-check` added as a devDependency (`npm run docs:check`); confirmed it adds no new
    vulnerability (`npm ls markdown-link-check`, `npm audit --omit=dev` stays at 0 — the 5 pre-existing
    moderate/high findings are all in the vitest/esbuild dev chain, unrelated). Every link in `docs/*.md`,
    `README.md` and `CONTRIBUTING.md` checked clean; two relative-path mistakes in the first draft of
    `CONTRIBUTING.md` (root-relative links written as if the file were inside `docs/`) were caught this way,
    not by eye.
  - README's status table and Develop section link to the new docs.
  - Full suite green: 849 vitest (up from 845; +4 gen-schema-docs), lint clean, build clean, 412 Playwright
    passed / 1 skipped (untouched by this task — no editor or card behaviour changed). `npm run shots` not
    run: nothing here touches `render.ts` or a stylesheet.

### S5.4 Demo and HACS default
- Outcome: a GIF in the README; submission PR to the HACS default repository.
- Done when: GIF under 3 MB; submission opened.
- Done, 2026-09-23, GIF half only: `scripts/demo-gif.mjs` records a short Playwright screencast of
  `demo/layout.json` — the card live (a light on, motion active, a camera streaming), then the
  standalone editor (Add menu, a device panel) — and converts it with `ffmpeg` (palette generation,
  8 fps, 640 px wide) to `docs/img/demo.gif`, 1.14 MB, under the 3 MB budget. `npm run demo-gif`
  rebuilds `dist/` first. Embedded in `README.md` under the status table. Checked by eye: extracted
  four frames with `ffmpeg -vf select=...` and read them back — the card and the editor panel both
  render correctly, not just "a GIF exists".
  The HACS default-repository submission is **not done** and needs Diego's go-ahead before any of it
  proceeds, per CLAUDE.md ("ask before push, PR or merge") — it is a PR to someone else's repository
  (`hacs/default`), not this one. Checked the requirements against this repo
  (https://www.hacs.xyz/docs/publish/include/): public ✓, `hacs.json` ✓, HACS Action + Hassfest green
  on `main` ✓, a release with the `hacs.json`-named zip attached (v0.9.0) ✓, issues enabled ✓,
  description ✓ — but `gh repo view` shows no GitHub topics set, and the docs require topics for this
  specific submission (the repo's own `.github/workflows/validate.yml` ignores that check, which is
  right for being *addable as a custom repository* but not for the *default-list submission*).
  2026-09-23: topics proposed to Diego, approved, set with `gh repo edit --add-topic` — home-assistant,
  hacs, hacs-integration, home-assistant-integration, custom-component, lovelace, lovelace-card,
  floorplan, floor-plan, dashboard. Every checked requirement now passes; only the submission PR itself
  remains, still waiting on Diego's separate go-ahead before forking `hacs/default` and opening it.

### S5.5 Help guide in the editor
- Outcome: a Help button opens a step-by-step guide in a side panel, written so a twelve-year-old can follow it without asking anyone.
- Files: `src/editor/guide.ts` (the steps, as data), `src/editor/panels.ts`, `src/core/render.ts` only if the panel needs a token, `tests/editor/guide.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: a `#help` button in the editor's toolbar toggles a side panel, not a dialog, so the reader can follow a step and do it with the guide still open. The steps are one array of `{ title: string; body: string }`, rendered as a list, each entry a short title and one or two sentences. The panel is card chrome: the editor's own DOM, never drawn by `renderFloor`. It ships inside `dist/editor.html`, so it works offline and from `file://`, and the panel is the same one the HA sidebar version shows. Open or closed is remembered in `localStorage` under `floorplan-studio:help`, next to the grid, measure and theme preferences — never in the layout, never an undo step. Escape closes it; the button says whether it is open through `aria-expanded` and nothing else (a Sprint 1.6 finding: do not state the same thing twice to a screen reader).
- Content: the first draft covers drawing the outside wall, closing it, inside walls, doors and windows, placing a device, attaching an entity, floors, saving and opening. Plain words. No "canvas", no "polygon", no "viewport". A step names what the reader clicks and what they will see happen.
- Test: the panel opens from the button and closes with Escape; the step count matches the array; every step has a non-empty title and body; the panel is reachable by keyboard from the toolbar and returns focus to the button when it closes; `getComputedStyle` in Chromium confirms it is readable in both themes.
- Done when: tests pass; someone who has never seen the tool follows the steps unaided and ends with a saved floor, and what they got stuck on is written down.
- Break it: the guide is open when the plan is rotated, when a floor is added and when a layout is loaded, and none of them closes it or loses the reader's place; the steps do not scroll away under the toolbar on a narrow window.
- Done, 2026-09-23, tests only — the second half of "Done when" (a real first-time user follows the steps unaided)
  needs an actual person, not an agent, and has not happened. Flagging it here rather than marking the task closed.
  - `src/editor/guide.ts`: `GUIDE_STEPS`, a plain `{ title, body }[]` covering outline, closing it, inside walls,
    doors/windows, stairs/zones, furniture, a device, attaching an entity, adding a floor, saving. TDD:
    `tests/editor/guide.test.ts` written first (non-empty, no leading/trailing whitespace, no "canvas"/"polygon"/
    "viewport") — confirmed failing (module didn't exist) before the file was written.
  - `src/editor/state.ts`: `HELP_KEY = "floorplan-studio:help"`, `readHelp()`, `EditorState.helpOpen` and
    `setHelp()`, the exact `GRID_KEY`/`MEASURE_KEY`/`THEME_KEY` pattern (try/catch read and write, "private mode:
    the choice lasts until reload"). `setLayout` doesn't touch it, so Open/Reset/a host `hass` update can't close
    it — that's what the "break it" line relies on, not new code written for this task.
  - `src/editor/panels.ts`: `helpPanel(close)` — a `<strong>Help</strong>`, a Close button, an `<ol class="guide">`
    of the steps. It replaces `selectionPanel` in `#panel` while open (`editor-app.ts`'s `render()`), rather than
    living in a second column, so it never fights the existing `.ed{grid-template-columns:1fr 300px}` layout.
  - `src/editor/editor-app.ts`: a plain `#help` button (`aria-expanded`, nothing else — Sprint 1.6 finding) between
    File and the Undo/Redo separator; `toggleHelp()` calls `st.setHelp()` and, when it closed the panel, focuses
    `#help` itself; `onKey` closes it on Escape the same way it closes a context menu, ahead of every other key
    handler. Found and fixed one real bug via Playwright, not by reading the code: the existing `onButtonClick`
    bubble listener (every button click hands focus back to the editor host, for Ctrl+Z/Delete) fired *after*
    `toggleHelp`'s own focus call and stole it back to the host — the same class of race the `#addFloor` exception
    already existed for. Fixed by adding `#helpClose` to that exception, not by fighting the generic handler.
  - Playwright, `tests/editor/editor.spec.ts`: opens/closes with Escape and matches `GUIDE_STEPS` exactly; keyboard
    open + Close button, both returning focus to `#help`; "break it" across a plan rotation, a floor add and a
    layout load (`#panel .guide` still there after each); a CSS pair-style check (`#panel`'s computed `color` vs.
    the host's computed `background-color`, all seven themes — no new CSS rule was added, so this isn't a Finding
    10 pair, just a plain readability check); a 480px-wide window with the last step scrolled into view. Reverted
    the fix (`git stash` on `editor-app.ts` alone) once: all 5 new tests failed as expected, restored, rebuilt,
    green again. `--repeat-each=10` on `-g "S5.5"`: 50/50, no flakes.
  - `npm run shots`: run and looked at (finding #16 applies — a new toolbar button is a render change).
    `editor-blueprint`/`editor-light`/`editor-ha` differ only by the new "Help" button sitting between File and
    Undo; the Help panel itself (`/tmp/help-panel.png`, not committed) reads cleanly in the dark theme. New
    baselines accepted.
  - Full suite green: 852 vitest (up from 849; +3 guide), lint clean, build clean, 417 Playwright passed / 1
    skipped (up from 412; +5).
  - `docs/editor.md`'s toolbar list gained a Help bullet.

### S5.6 Unavailable entities are struck through
- Outcome: the plan matches `docs/SPEC.md`, which says an unavailable entity is struck through; the CSS only dims it with `opacity:.45`.
- Note: found while building S2.6. The `unavailable` class is applied correctly everywhere; only the styling falls short. Decide whether the spec or the CSS is wrong before writing code — dimming may be the better answer, in which case the spec changes and this task is a one-line edit plus a `docs/DECISIONS.md` entry.
- Test: `getComputedStyle` in Chromium on an unavailable device in both themes.
- Done when: the spec and the pixel agree, whichever way it is settled.
- Done, 2026-09-23. Decided the pixel was right: `docs/SPEC.md`'s two "struck through" lines were the stale ones (see `docs/DECISIONS.md`). No CSS change — `.dev.unavailable{opacity:.45}` already matches, and `tests/editor/editor.spec.ts`'s existing "Opus review CSS pair" S2.9 test already covers it in Chromium, so no new test was needed. Files: `docs/SPEC.md`, `docs/DECISIONS.md`.

### S5.7 The viewBox leaves room for what a device paints around itself
- Outcome: a lamp or a camera near an outer wall shows all of what it draws, not a circle cut off by the edge of the plan.
- Note: found by the S2.8 verifier. `viewBoxFor` pads the walls' bounding box by a fixed 60 cm, but a lit lamp's aura reaches 100 cm from its centre and a camera's cone the same, so a wall-mounted sconce 20 cm inside the wall has its aura clipped (right edge at x=880 against a viewBox edge at x=860). Not new to S2.8 — the camera cone has carried the same exposure since Sprint 1 — and neither task's done-when covers it.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`.
- Interface: the padding is the greater of 60 cm and the reach of anything a device paints around its own centre. Decide one way: a constant next to the aura and cone radii that all three read, so the three cannot drift apart again.
- Test: a fixture with a light 20 cm inside the right wall gives a viewBox whose right edge is at or beyond the aura's right edge; the same for a camera at the top wall; a plan with no devices keeps the 60 cm padding exactly, so no existing snapshot moves.
- Break it: a light exactly on a wall, and a plan whose only device is a light, still give a finite viewBox with the whole circle inside it.
- Done, 2026-09-23. `DEVICE_REACH` (100 cm) is now the one constant the aura circle's `r`, the camera cone's `R` and `viewBoxFor`'s padding all read. `viewBoxFor` pads by `Math.max(pad, DEVICE_REACH)` whenever the floor has a light or a camera device, `pad` unchanged otherwise — a plan with neither keeps the caller's own padding exactly (the card and the export SVG pass 60, the editor's `fit()`/`recenter()` pass 80). The demo ground floor has both, so its default card and editor views are now a little wider; `npm run shots` confirmed the camera cone and the Living light's aura, both clipped before, sit fully inside the frame now, with nothing else changed. One knock-on: the editor's default zoom got a little wider for this floor, which shifted the snap threshold (`14 / scale`, in cm) enough that `tests/editor/editor.spec.ts`'s pond-drag test's old 20,60 px offset landed inside it; the test now drags 90,150 px, checked directly to stay clear.
- Files: `src/core/render.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts` (pond-drag offset only).
- Counts: 840 vitest/27 files (5 new for S5.7), 410 Playwright/1 skipped, `--repeat-each=10` clean on the changed pond-drag test, lint/tsc/build clean, `npm run shots` looked at and accepted as the new baseline (card and editor shots for every theme/state on the ground and first floors moved, expectedly — see above).

### S5.8 A skill any assistant can follow to draw a plan into this repo's format (built 2026-09-21, pulled forward; not yet run by a model)
- Outcome: an agent, given architect drawings, photos or a hand sketch, produces a `layout.json` that opens in the editor first time, and can check its own work before handing it over.
- Why, on top of S5.2: S5.2 is a prompt — one shot, photos in, JSON out, no way for the model to know whether it got it right. The plan is the one artefact a person cannot type by hand, so the agent path is not a convenience, it is how most people will ever get a layout. It needs a specification the model can hold in its head, worked examples, and a check it can run.
- Files: `prompts/SKILL.md` (the skill, portable prose with no tool calls, so Claude, ChatGPT, Gemini, Grok and Copilot can all follow it), `prompts/SCHEMA.md` (v2 written for a reader, not a type checker: every field, units, the sign of y, what is required), `prompts/examples/` (two small layouts, one flat, one with two floors and stairs), `scripts/validate-layout.mjs`, `tests/core/validate-cli.test.ts`.
- Interface: `node scripts/validate-layout.mjs <file>` prints either `ok` or one line per error and exits non-zero, wrapping the existing `validate()` from `src/core/schema.ts` — nothing new to keep in step, just a door into it from a shell. The skill's last step is to run it, and to fix and re-run until it prints `ok`. The skill also states the two questions to ask first (one known dimension and its wall; where north is), because scale and orientation cannot be recovered afterwards.
- Test: run the skill end to end on the demo plan's own source drawing with one model; the JSON it returns passes the CLI and opens in the editor. Record model, date and pass/fail in `prompts/RESULTS.md` — no photos, no personal layout.
- Done when: one recorded pass with a model that is not Claude, so the prose is proven portable; README's assistant buttons point at files that exist.
- Break it: a sketch with no dimension at all — the skill must make the model ask rather than invent a scale; a room drawn outside the outline must be caught by the CLI, not by the person.
- Built: `prompts/{SKILL,SCHEMA,README}.md`, `prompts/examples/{flat,two-floors}.json`, `scripts/validate-layout.mjs`, `tests/core/validate-cli.test.ts` (11 tests). The README buttons that pointed at a missing file are gone; the section links to `prompts/README.md`, which explains loading the skill into each assistant.
- **Still open, and it is the point of the task:** the "Done when" run. No model has yet traced a drawing with this skill. Until one has, and one that is not Claude, the skill is untested prose. Record it in `prompts/RESULTS.md`.

## Sprint 6 — assistant workflow (E5, E6)

Recorded in `docs/DECISIONS.md` and `CHANGELOG.md` only: S6.5 card `floors`
config and the File, Install code panel (0.10.2); S6.7 File, Export carries an
entity snapshot (0.10.3).

## Sprint 7 — decent before publishing (E3, E2, E5)

Source: `docs/REVIEW-2026-09-24.md`. Diego, 2026-09-24: "it needs to be decent
before I publish. No bugs." Every task below is a full brief; assumptions are
written into the task and stand until he overrides them. Order matters: S7.1 to
S7.3 are bugs, then card features, then presence, then the trace image, then
docs. Release 0.11.0 closes the sprint.

Shared rules for the sprint, on top of `CLAUDE.md`:

- A task that touches `render.ts` or a stylesheet runs `npm run shots` and the
  Execute role looks at the PNGs before reporting.
- A new config key is added in five places in the same commit: the card's
  config interface, `docs/SPEC.md`'s yaml block, `docs/card.md`'s table, the
  config form (S7.7, once it exists) and a card test.
- A new `DeviceType` is added in eight places in the same commit: `schema.ts`
  (`DEVICE_TYPES`, the comment), `icons.ts`, `ha.ts` (`TYPE_RULES`,
  `typeForEntity`), `render.ts` (a decided look for every state), `actions.ts`
  (`NO_TOGGLE` or a decided tap), the editor's device panel, `docs/SPEC.md`'s
  type list, `prompts/SCHEMA.md`. The union-iterating tests catch the misses.

### S7.1 Labels never overprint each other
- Outcome: no room name, zone label, room `label` or sensor value overlaps another label, a device icon or a sensor value on any floor of the demo, and the rule holds in general.
- Files: `src/core/render.ts` (`nameAt`, `hit`, the `spots` list), `tests/core/render.test.ts`.
- Interface: no schema change. A label box is `[x, y, w, h]` estimated from `len × 0.6 × size` by `size`. One `placed: Box[]` list per floor; every text drawn checks it and pushes itself. Candidates, in order: centroid; 32k below; 32k above; 64k below; 64k above; then the centroid regardless, so nothing is ever dropped. Room names go first (they are what a person reads), then room `label`s, then zone labels, then sensor values. Sensor values try below the icon, then above, then right.
- Test (write first, watch it fail): `render.test.ts` parses every `<text>` in the demo's ground and first floor, builds the same boxes, and asserts no two intersect and none intersects a device disc. A second test builds two tiny neighbouring zones whose labels would collide at the centroid and asserts they end up on different rows. Revert the fix once and see both fail.
- Done when: both tests pass; `npm run shots` shows "Garden" and "Garden pond" apart and "23.5" clear of "Reading corner"; the snapshot tests are updated and read by eye.
- Break it: a label longer than its room (a 20-character name in a 100 cm store room) still draws, at the centroid, and the test tolerates the overlap only for that documented case.
- Done, 2026-09-24. `renderFloor` builds one `placed: Box[]` list per floor, in the screen frame, so a turned plan is checked as it is seen. Device discs (and unlinked appliances) go in first, then room names, room labels, zone labels, extras' names, and sensor values last. Names, labels and extras try centroid, 32k below, 32k above, 64k below, 64k above, then keep the centroid. Values try below, above, right. `spots`, `hit` and the old three-row `nameAt` are gone; `place` and `rows` replace them. Three details went past the brief, recorded in `docs/DECISIONS.md`: the value's first spot moved from 24k to about 26k below the icon (the old one touched the disc under the brief's own box), extras and unlinked icons joined the list, device names are not placed.
  - TDD: `tests/core/render.test.ts` got a new `describe` "S7.1: labels never overprint each other" (13 tests) and the S1.42 block traded one test ("stays when all three spots are taken") for three (64k down, 64k up, all five taken). Written first and run: 13 failed, 212 passed. The demo check failed on "Garden" on "Garden pond", "Bathroom" on "54 %" and "19 °C" on its own icon; the two-zones test failed with both names on one row. After the change: 225/225. The demo check parses every `<text>` of both floors at scale 1 (the card) and 0.5 (the editor zoomed out), flat and turned 90, with every sensor value drawn, and rebuilds the boxes itself.
  - Break it: a 20-character name in a 100 cm store room draws whole at the centroid; with all five rows blocked the name keeps the centroid, and the test accepts exactly that one overlap.
  - Snapshots: two changed, one line each: "Garden pond" drops one row (y 464 to 528 at scale 0.5). Read by eye, updated.
  - Counts: 881 vitest/29 files (866 before), 448 Playwright passed / 1 skipped (`PW_PORT=5301`), lint and build clean, every command exit 0.
  - `npm run shots` looked at: `card-ground-on-blueprint`, `card-first-on-blueprint`, `card-first-off-light`, `editor-blueprint`, the Garden, Reading corner and Bathroom corners at 4x. "Garden" and "Garden pond" are two rows apart; "23.5" is clear of "Reading corner"; the bathroom's humidity value moved above its icon, off the name. Baseline not accepted here (S7.3 does that).
  - Left out: walls, doors and zone edges are not obstacles. "Garden pond" still crosses the garden's wall and the door beside it, and "23.5" sits on the Reading corner's dashed edge. The editor's corner handles can still cover a name.

### S7.2 Trim the side panel, move the status line
- Outcome: the six-line snapping paragraph is gone from every panel; it lives in Help as a step. The status line (`#status`) sits in the toolbar row, right of Undo/Redo, so feedback appears next to what caused it. Panels keep one short hint each at most.
- Files: `src/editor/editor-app.ts` (aside, toolbar, `.status` style), `src/editor/guide.ts` (new step "Moving things and snapping"), `src/editor/panels.ts` (drop the repeated `hint(...)` lines that restate Alt/Shift/Ctrl), `tests/editor/editor.spec.ts`.
- Interface: `#status` keeps its id and `role="status"`, so every existing `#status` assertion still passes. The floor panel gets one line, "Need help? Open Help.", with a button that opens the Help panel.
- Test (first): Playwright asserts the aside contains no text "Hold Alt"; the Help panel contains it; `#status` is a descendant of the toolbar (`header`/`.toolbar`) and visible; Save still writes "Saved" there.
- Done when: the tests pass; the 15 panel screenshots in `npm run shots` look right at 1280 wide; nothing in `editor.spec.ts` regresses.
- Break it: the status text is 200 characters (an error message). It ellipsises with `text-overflow`, the full text in `title`, and the toolbar does not wrap.
- Done, 2026-09-24. The side panel lost its snapping paragraph; the status line sits in the toolbar.
  - `src/editor/guide.ts`: new step "Moving things and snapping", fourth, after the walls step. It carries the
    old paragraph in plain words, plus Ctrl/Cmd+Shift+Z for redo.
  - `src/editor/editor-app.ts`: the `<p class="hint">Snapping…` and the `#status` span left `<aside>`. `#status`
    (same id, `role="status"`, now with `title` = the full text) sits after `#redo` in `.bar`. `.status` is
    `flex:1 1 12em; min-width:6em; max-width:36em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis`:
    a fixed basis, not the text, sets its width, so a long message never wraps the toolbar. Menu `.box` z-index
    20 → 40, see DECISIONS.
  - `src/editor/panels.ts`: `PanelCtx.help()`; the floor panel gains "Need help? Open Help." with `#floorHelp`.
    "Alt disables the grid" dropped from the device, furniture and unlinked panels.
  - TDD: five Playwright tests written first and seen failing, all five for the right reason (aside had "Hold
    Alt"; no guide step; no "Need help"; no `.bar #status`; no status to ellipsise). The full suite then caught a
    real regression (S1.36: File, Save covered by the Device colours panel once the menus moved left); a sixth
    test pins it. Both fixes reverted once to see their tests fail: `flex:0 1 auto` grew the toolbar from 41.6
    to 64.3 px; z-index 20 put the panel over Save.
  - Gate: lint 0; `npm test` 866/866; build 0; Playwright 454 passed, 1 skipped (was 448 + 1); the six new tests
    `--repeat-each=10` 60/60; `npm run shots` 0. Looked at `editor-blueprint.png`, `editor-light.png`,
    `editor-ha.png`, plus a scratch render at 1280 with a 200-character status and the new Help step open, and
    one at 700 wide.
  - Not done: `npm run shots` renders 3 editor PNGs, not 15 panels. `docs/img/editor-*.png` (from
    `scripts/doc-shots.mjs`) still show the status under the panel; S7.3 can regenerate them.

### S7.3 Docs are true; shots baseline accepted
- Outcome: the README status table says what shipped (Organise shipped in 0.10.0; the card is in daily use; Sprint 5 docs exist); `shots/baseline` is re-accepted after S7.1; `docs/REVIEW-2026-09-24.md` is committed.
- Files: `README.md` (rows 19 and 21), `shots/baseline/` (gitignored, `npm run shots -- --accept`), `docs/REVIEW-2026-09-24.md`.
- Test: `npm run docs:check` clean.
- Done when: the table has no row that names a sprint as future when it is done.
- Done, 2026-09-25 (commit `652554c`). The shots baseline was re-accepted and `docs/img/card-overview.png`,
  `docs/img/editor-add-menu.png`, `docs/img/editor-device-panel.png` and `docs/img/editor-overview.png` were
  regenerated with `node scripts/doc-shots.mjs`, since the editor had gained zoom buttons, night preview
  and trace image, and the card had gained zoom buttons and the new device types by that point in the sprint; the
  old images no longer matched what a user sees. See the commit message for the exact reason.

### S7.4 Zoom and pan in the card
- Outcome: a phone user can pinch, drag and double-tap the plan; a desktop user can Ctrl+wheel and drag. The plan never zooms out past fit and never in past 8×. Three small buttons (+, −, fit) sit in the card's top-right corner. Taps and long presses on devices keep working after a pan; a drag that moves more than 6 px is a pan, not a tap.
- Files: `src/card/floorplan-studio-card.ts` (`viewBox` state, pointer handlers), new `src/card/viewport.ts` (pure: `zoomAt(view, k, px, py)`, `panBy(view, dx, dy)`, `clamp(view, fit)`, `pinch(view, p1, p2, q1, q2)`), `tests/card/viewport.test.ts`, `tests/card/card.spec.ts`.
- Interface: config `zoom: true | false | "wheel"` (default `true`; `"wheel"` zooms on a plain wheel too, otherwise the wheel needs Ctrl/Cmd so the dashboard still scrolls). The viewBox is the card's own state, reset on `setConfig` and on floor change, kept across `hass` updates. Pointer Events, `touch-action: none` on the svg only when `zoom` is on. No core change: `renderFloor` output is untouched; the card writes the `viewBox` attribute.
- Test (first): `viewport.test.ts` covers zoom about a point (the point stays put), clamp at fit and 8×, pan bounds (at least one third of the plan stays visible), pinch scale. `card.spec.ts` drives `page.mouse` (wheel with Ctrl, drag 40 px) and `page.touchscreen` for a double-tap, asserts the `viewBox` attribute; asserts a 40 px drag over a light does not toggle it (`callService` not called) and a plain click still does; `zoom: false` leaves the `viewBox` fixed.
- Done when: tests pass, `--repeat-each=10` clean; the buttons are visible in all seven themes (they use `--fp-*` only); `getCardSize` is unchanged.
- Break it: a wheel event while the pointer is over a floor chip scrolls the page, not the plan. A pinch that starts with one finger outside the svg is ignored.
- Done, 2026-09-24. Departures and readings of the brief are in `docs/DECISIONS.md` (S7.4 entry).
  - `src/card/viewport.ts`: `zoomAt`, `panBy`, `clamp`, `pinch`, `MAX_ZOOM = 8`, pure. TDD:
    `tests/card/viewport.test.ts` (16 tests) written first and seen failing (module missing), then green.
  - `src/card/actions.ts`: it did not cancel the hold timer on movement, and a drag ended in a toggle. Now
    `TAP_SLOP_PX = 6`: a press that moves further drops its tap and its hold timer; a second pointer drops it
    too; a primary pointer clears any pointer whose up went missing. 7 new tests in `actions.test.ts`, seen
    failing first (6 at once, then the stale-pointer one with its guard disabled).
  - The card: `zoom` config (`true` default, `"wheel"`, `false`), `_view` state reset by `setConfig` and a
    floor change, kept across `hass`; pointer and wheel handlers bound once per `<svg>` beside
    `bindDeviceActions`; `touch-action: none` via `svg.fp-zoomable` only with zoom on; +, −, fit buttons in
    `.fp-zoom`, `--fp-*` colours only, disabled at their bound. `getCardSize` unchanged.
  - `card.spec.ts`: 15 Playwright tests (Ctrl+wheel about the pointer, plain wheel ignored, `"wheel"`,
    fit/8× bounds, the buttons, a 40 px drag from a light pans and does not toggle and a click still does, a
    drag at fit does not toggle, `zoom: false`, `touch-action`, wheel over a floor chip, reset/survive, 3:1
    contrast in all seven themes and ha dark, touch double-tap, double-tap on a light, CDP two-finger pinch,
    pinch whose first finger is outside the svg). 12 seen failing before the card was wired; the 3 that passed
    are guards. Disabling the slop check and the `isPrimary` check once failed the drag tests and the
    half-pinch test. `--repeat-each=10`: 150/150.
  - Docs: `docs/SPEC.md` yaml block and a paragraph, `docs/card.md` table and example, CHANGELOG 0.11.0.
  - Suites: 889 vitest (up from 866; +16 viewport, +7 actions), lint clean, build clean, 463 Playwright
    passed / 1 skipped (up from 448 / 1). `npm run shots`: looked at card-ground-on-blueprint,
    card-ground-off-light, card-ground-off-ha-light, card-first-on-ha-dark; terminal, slate, solarized,
    midnight and ha dark zoomed in from a scratch render (shots has no terminal). Buttons read in all.

### S7.5 Kiosk mode
- Outcome: `kiosk: true` shows only the plan: no floor chips, no zoom buttons, no version, no cover dialog chrome beyond the dialog itself; long press does nothing; taps still act. Meant for a wall tablet.
- Files: `src/card/floorplan-studio-card.ts`, `src/card/actions.ts` (`bindDeviceActions` takes `{ longPress: boolean }`), `tests/card/card.spec.ts`.
- Interface: config `kiosk: boolean` (default `false`). With `floors` or `floor: all` and `kiosk: true`, the card shows the first floor and no switcher; the docs say to use one card per floor in kiosk mode.
- Test (first): a `hold` of `HOLD_MS + 100` on a light fires no `hass-more-info` under kiosk and does otherwise; `.fp-floors` and the zoom buttons are absent under kiosk.
- Done when: tests pass; `docs/card.md` has a Kiosk section with a one-card-per-floor example.
- Break it: `kiosk: "yes"` (a string) is refused by `setConfig` with a message naming the key.
- Done, 2026-09-24. Departures and readings of the brief are in `docs/DECISIONS.md` (S7.5 entry).
  - `src/card/actions.ts`: `bindDeviceActions` takes `opts?: { longPress?: boolean }`, default `true` (unset and
    `true` behave the same). `false` never starts the hold timer, so a hold never fires `hass-more-info`; the
    pointerup path is unchanged, so releasing still toggles like a plain tap. 3 new tests in `actions.test.ts`.
  - `src/card/floorplan-studio-card.ts`: `kiosk` config key (default `false`), `_kiosk()` reads it. `_floorChips()`
    returns `null` under kiosk; the zoom buttons are gated by a new `showZoomButtons` alongside the existing
    `zoom` check; `bindDeviceActions` is called with `{ longPress: !this._kiosk() }`. New `_validateConfig`,
    called from `setConfig`, refuses `kiosk` unless it is exactly `true`/`false`/`undefined`, and — S7.4 leftover
    — refuses `zoom` unless it is `true`/`false`/`"wheel"`/`undefined`, both naming the key.
  - "No version": already nothing to hide (see `docs/DECISIONS.md`); no code change needed for it.
  - Tests written first and seen failing (module/behaviour missing), then green: 3 in `actions.test.ts`, 6 in
    `card.test.ts` (kiosk hides chrome, first-floor-no-switcher, the hold, a plain tap, both bad-value refusals,
    `zoom`'s three good values still accepted), 6 in `card.spec.ts` (Playwright: chrome absence, the real
    `HOLD_MS + 100` hold with two fresh cards, a plain tap, floors + kiosk, both refusals).
  - Revert-check: hard-coded `longPress = true` in `bindDeviceActions`, ignoring `opts`. Exactly the two kiosk
    hold tests failed (`actions.test.ts` and `card.test.ts`), nothing else; restored, vitest green again.
  - Docs: `docs/SPEC.md` yaml block and a paragraph, `docs/card.md` table plus a new Kiosk mode section with a
    one-card-per-floor example, CHANGELOG 0.11.0, `docs/DECISIONS.md`.
  - Suites: 914 vitest (up from 889; +3 actions, +6 card — the pre-existing 59 failures in
    `tests/editor/state.test.ts`, `localStorage.clear()` throwing `undefined`, are unrelated to this task: they
    fail the same way on `sprint/7` with this branch's changes stashed out, so nothing here caused or fixed them.
    Filed, not fixed — out of scope for S7.5), lint clean, build clean, 475 Playwright passed / 1 skipped, exit
    0. `--repeat-each=10` on the 6 new Playwright tests: 60/60.
  - Note on the Playwright count: a first full run's log was contaminated by a concurrent agent's session writing
    to the same shared `/tmp/pw_full.log` (its output named a different worktree, `agent-a481e831...`, and showed
    7 unrelated failures that were never this branch's). Re-run to a session-private scratchpad path came back
    clean. Lesson: never share a bare `/tmp/<name>.log` path across parallel worktrees; always redirect into the
    session's own scratchpad.

### S7.6 Night fill from the sun
- Outcome: after sunset the plan darkens: every room and the ground outside get a night overlay; a room with a light on stays bright (the same detection as `room_glow`). Cheap version of realistic light. The editor can preview it.
- Files: `src/core/render.ts` (a `night` option; a `<rect class="night">` per room drawn after the room fill and before devices; root class `night`), the theme stylesheet (`--fp-night` per theme, default `rgba(4, 10, 30, .45)`; `.night .room-night { fill: var(--fp-night) }`; `.night .room-night.lit { fill: none }`), `src/card/floorplan-studio-card.ts` (reads `sun.sun`), `src/editor/editor-app.ts` (View, "Preview night", a browser pref), `src/editor/state.ts` (`NIGHT_KEY`), tests in `render.test.ts`, `card.spec.ts`, `editor.spec.ts`.
- Interface: config `night: "auto" | "on" | "off"` (default `"auto"`: night when `sun.sun` is `below_horizon`; no `sun.sun` means day) and `sun: <entity>` (default `sun.sun`). `renderFloor` option `night?: boolean`. A room is lit when any light device inside it is on. Zones, stairs and structures are not overlaid (they sit on a room). Outdoor kinds (garden, water, pavement) are overlaid like rooms.
- Test (first): `render.test.ts` asserts the root gets class `night`, one `rect.room-night` per room, `lit` on exactly the rooms with an on light; `editor.spec.ts` "Opus review CSS pair" for both rules via `getComputedStyle`; `card.spec.ts` flips `sun.sun` and asserts the class toggles, and `night: "off"` never sets it.
- Done when: tests pass; `npm run shots` gains a `night` state (ground floor, blueprint and light) and the PNGs read as night with the lit rooms bright.
- Break it: the `sun` entity is `unavailable`: day, no error. A light whose `x,y` is outside every room lights nothing.
- Done, 2026-09-24. The overlay is a `<polygon class="room-night" data-night="<room index>">` with the room's own
  points, not the brief's `<rect>` (a rect is the bounding box; on an L-shaped room it would darken the neighbour's
  corner and clear ground that is not the lit room's own), drawn after the room fills and stairs, before walls, names
  and devices. `renderFloor` reuses the `room_glow` lit-room set for `night` too. The root `<g>` carries class `night`
  whether or not a plan theme is set. The card's `night()` reads config `night` (`auto`/`on`/`off`) and `sun` (default
  `sun.sun`), treating `below_horizon` and `on` as night, anything else (including `unavailable` and a missing entity)
  as day; it re-reads on every `hass` update, so a live sunset flips the card with no new config. The editor keeps the
  choice in `localStorage` (`NIGHT_KEY`), never in the layout, never an undo step, under View, "Preview night".
  `--fp-night: rgba(4,10,30,.45)` is one value for every theme for now, added to `rolesToTokens` and both hand-written
  token strings. Four departures from the brief went to `docs/DECISIONS.md`: the polygon over a rect, the overlay
  order (after stairs too), `.room-night{pointer-events:none}` in the stylesheet, not just the attribute (finding 18,
  proven by a Playwright test with the rule removed), and `sun: <entity>` counting `on` as night as well as
  `below_horizon`.
  - TDD: written first and watched fail before the code (the previous agent's report, matched by the diff's shape).
    `render.test.ts` gained a `describe` "S7.6 night" (8 tests: root class with and without a theme, no overlay
    without `night`, one overlay per room with outdoor kinds included and none for the zone or stairs, `lit` exactly
    on rooms with an on light including one lit through its bound switch, draw order between fills/stairs and
    walls/devices, every `RoomKind` a decision via `ROOM_KINDS`, a light outside every room or at a non-finite point
    lighting nothing, and the CSS pair via `FLOORPLAN_CSS.toContain`). `card.spec.ts` gained 3 (`sun`/`night` config
    matrix over 12 cases including override and unavailable, a live `hass` update toggling the class with no new
    config, and a CSS pair in the card's own shadow root). `editor.spec.ts` gained 3 (Preview night toggling the
    overlay and surviving a reload without touching the saved layout, a click still selecting the room under the
    overlay, and the "Opus review CSS pair" per finding 10).
  - Revert-check (finding 4): removed `.night .room-night.lit{fill:none}` from `render.ts`; the `render.test.ts` CSS
    pair test failed, and both Playwright CSS pair tests (`card.spec.ts`, `editor.spec.ts`) failed with the unlit and
    lit colours equal. Restored; the diff came back byte-identical (24 insertions / 7 deletions in `render.ts`, as
    before).
  - Counts: `npm test` 889 tests / 29 files, 830 passed. 59 failures in `state.test.ts`, `add-from-area.test.ts`,
    `place-area.test.ts` and `light-from-switch.test.ts` are a pre-existing `localStorage` crash under this machine's
    Node (v26.10.0) in jsdom — reproduced identically with the S7.6 diff stashed out, so it predates this task and is
    out of scope here. The 8 new S7.6 unit tests all pass; run alone: `8 passed`. Playwright: `PW_PORT=5306`, one full
    run hit 7 unrelated failures (menu/draw-mode timing under load, none in S7.6); a second full run on a fresh port
    came back `454 passed / 1 skipped`, and the 7 also passed in isolation against both the S7.6 diff and the
    unmodified branch, so they were flaky under contention, not a regression. The 6 new S7.6 Playwright tests:
    `--repeat-each=10` came back `60 passed`. Lint (`eslint` + `tsc --noEmit`) and `npm run build` both clean.
    `npm run docs:check` clean.
  - `npm run shots` looked at: `card-ground-night-blueprint` and `card-ground-night-light` (new), against
    `card-ground-off-light` for contrast. Blueprint's grey rooms go slate, light's beige rooms, green garden, blue
    pond and white pavement all mute to the same dark blue-grey veil; the kitchen (its light on) stays the room's own
    warm fill under the on-light glow in both. Reads as night with the lit room bright, in both themes.
  - Left out: a room's own texture or fill colour is covered exactly like a plain fill — the brief does not say
    otherwise, and no shot showed it wrong. The config-form entry (S7.7) is not touched; S7.7 covers it when it lands.

### S7.7 Card config form
- Outcome: the Edit-card dialog shows a form: theme (select), floors (checkbox per floor, in order), fade (number), room_glow, zoom, kiosk, night. No YAML needed.
- Files: new `src/card/config-editor.ts` (`floorplan-studio-card-editor`), `src/card/floorplan-studio-card.ts` (`static getConfigElement()`), `tests/card/config-editor.spec.ts`.
- Interface: plain Lit element, no `ha-form` dependency (it would need HA's own elements at test time). `setConfig(config)` and `hass` setters; the floor list comes from the layout the card already loaded (`layout` or `layout_url` or the stored plan). Every change fires `config-changed` with `{ config }` in `detail`, `bubbles: true, composed: true`. A key left at its default is removed from the emitted config, so the YAML stays short.
- Test (first): Playwright creates the element, sets a config, ticks a floor and changes the theme, asserts the two events and their payloads; asserts a default value is absent from the payload.
- Done when: tests pass; `docs/card.md` says the form exists and which keys it covers.
- Break it: `setConfig` with an unknown theme shows the select on "blueprint" and does not fire.
- Done, 2026-09-24. `src/card/config-editor.ts` defines `floorplan-studio-card-editor`, a plain Lit element with no
  `ha-form`; `floorplan-studio-card.ts` imports it for its side effect and adds `static getConfigElement()`.
  Reading of the layout mirrors the card's own three sources and order (`layout`, then `layout_url` fetched once,
  then the stored plan over the websocket), through the same `migrate`/`validate` pair, never throwing on bad
  input. `kiosk`, `night` and `sun` are in the form now, ahead of S7.5/S7.6, with their planned defaults (`false`,
  `"auto"`, `"sun.sun"`); `docs/DECISIONS.md` has the S7.7 entry on why and that `FloorplanStudioCardConfig` does
  not carry them yet.
  - TDD: this task's own tests were written and passing before this closing pass (a previous run of this agent
    was killed mid-task after writing `config-editor.ts`, `config-editor-harness.html` and
    `config-editor.spec.ts` but before committing); this pass read the diff, added the docs, ran every gate fresh,
    and did a revert-check on the strip-defaults branch of `_set` (removed the `if (value === def) delete
    next[key]`, saw the two "drop at default" tests fail — 7 passed / 2 failed — restored it, saw 9/9 again).
  - Suites, run fresh in this pass: lint 0; `npm test` 904/904 (`NODE_OPTIONS=--no-experimental-webstorage`, the
    Node 26 workaround sprint/7 carries in its `test` script — this branch predates that fix, so it was set by
    hand rather than added again here); build 0; `PW_PORT=5307 npx playwright test` 478 passed / 1 skipped, 0
    failed, including the 9 new config-editor tests; the new spec alone `--repeat-each=10`: 90/90; `npm run
    docs:check` clean.
  - Not done: no CSS pair test — the element has no rule that depends on cascade specificity over another; every
    rule in its `static styles` is scoped to `:host` or a class this element alone defines.

### S7.8 People on the plan
- Outcome: a `person` device: an icon placed where the person usually is (their desk, their bed). Its entity is `person.*` or `device_tracker.*`. When the person is home the icon is full; away it is dimmed to 35 % with a small "away" mark; unknown as every other unavailable device. Optionally a `room` entity names the room the person is in right now (a BLE room-presence sensor: state, or an `area_id` or `area` attribute, that matches a room's `area` or name); then the icon moves to that room's centroid with a 600 ms CSS transition, and several people in one room spread on a ring. This is the answer to "is lighting up motion sensors enough?": motion shows that somebody is there, a person icon shows who and where.
- Files: `src/core/schema.ts` (`DeviceType` + `"person"`; `Device.room?: string`), `src/core/icons.ts` (mdi account), `src/core/ha.ts` (`TYPE_RULES.person`, `typeForEntity` for `person.` and `device_tracker.`), `src/core/render.ts` (position from `state[room]` when it names a room; class `home`/`away`; a `transform` transition class), the stylesheet, `src/card/actions.ts` (`person` in `NO_TOGGLE`; tap opens more-info), `src/editor/panels.ts` (device panel: "Room sensor" entity picker), `docs/SPEC.md`, `prompts/SCHEMA.md`, tests in `render.test.ts`, `card.spec.ts`, `editor.spec.ts`.
- Interface: `Device.room` is an entity id, validated like `entity`. `renderFloor` resolves it: `state[room].state` or `attributes.area_id` or `attributes.area`, matched against `room.area` then `room.name` case-insensitively; no match keeps the placed spot. The card passes attributes through in `state` as it already does for lights.
- Test (first): `render.test.ts`: home/away classes; a `room` state that names "Kitchen" moves the icon into the kitchen's centroid; two people in one room have different positions; an unmatched room keeps `x,y`. `icons.test.ts` and the `DEVICE_TYPES` iteration tests fail until every place is filled. `editor.spec.ts`: the device panel shows the Room sensor field only for `person`. `card.spec.ts`: a tap on a person fires more-info, never a service call.
- Done when: tests pass; the demo gains one person (in the study, home, no room sensor) so the shots show it.
- Break it: `room` set to the device's own entity (a person picking themselves) is refused by `validate` with a message. A room sensor whose state is `not_home` or `unknown` keeps the placed spot.
- Done, 2026-09-24. All of the above, as specified, plus a demo person (`person-alex`, first floor, Office, home, no room sensor). The 600 ms transition and the room-centroid match were mostly already in place from an earlier pass on this branch; this pass finished the remaining editor UI, tests, docs, demo data and the two outstanding revert-checks.
  - TDD note: the core logic (`schema.ts`, `render.ts`, `ha.ts`, `icons.ts`, `actions.ts`) was already written before this pass picked the branch back up, so its tests were written after the fact, not before — a deviation from finding 5, disclosed here. The editor.spec.ts Playwright tests (Room sensor field visibility, the CSS pair) were written and watched fail before the fix, since the panel UI itself was still unbuilt at the start of this pass.
  - Break-it results, actually run: disabling `.dev-person{transition:transform .6s ease}` (emptying the rule) failed "Opus review CSS pair: S7.8 a person glides..." with `{prop: "all", dur: "0s"}` instead of `{prop: "transform", dur: "0.6s"}`; restored, rerun green. Disabling `personRoom` (forcing an early `return -1`) failed "S7.8: when the room sensor changes, the person glides to the new room" (`moved.anims` came back `[]` instead of containing `"transform"`); restored, rerun green.
- Left out: no left-out item beyond what the brief itself scopes out.

### S7.9 mmWave radar targets
- Outcome: a `radar` device (an LD2450 through ESPHome, or any sensor that exposes target x/y in mm): the icon is the sensor; up to three dots show where the targets are, relative to the sensor's position and `rot`. The presence entity (a `binary_sensor.*occupancy`) colours the icon.
- Files: as S7.8 plus `Device.targets?: { x: string; y: string }[]` in `schema.ts`; `src/core/icons.ts` (mdi radar); `render.ts` draws `<circle class="target">` per target whose two sensors are finite; the editor panel lists target pairs with add/remove.
- Interface: the sensor's frame is x to the right, y forward, in mm, as ESPHome's LD2450 component reports; `rot` 0 means "forward" is screen-up. A target outside the floor's bounds is not drawn.
- Test (first): `render.test.ts`: a target at (0, 2000) with `rot: 90` draws 200 cm to the screen-right of the icon; `NaN` and `unavailable` draw nothing; three targets draw three dots. Union tests as S7.8.
- Done when: tests pass; `docs/card.md` has an ESPHome snippet naming the entity ids.
- Break it: 20 target pairs draw 20 dots; nothing caps it, nothing breaks.
- Done, 2026-09-24. All of the above. `Device.targets?: {x: string; y: string}[]`, validated per-pair (each an entity id, both required, hostile shapes never throw); `renderFloor` draws a `<circle class="target">` per pair whose two sensors are both finite, skipping a pair outside the floor's own outline (checked with the existing `inside()` point-in-polygon helper) rather than clamping it; `radar` in the eight places a new `DeviceType` touches (schema, icons, `ha.ts` type rules, render colour, `NO_TOGGLE`, editor panel, `docs/SPEC.md`, and `docs/schema.md` by generation — see `docs/DECISIONS.md`). The editor panel's Targets field adds/removes pairs one row at a time; a blank pair is dropped on remove, and `validate` (not the field) refuses a pair with only one of x/y filled, so a mid-edit layout can be interim without the writer needing to know that (finding 12). The demo gains one radar (`radar-office`, first floor, Office, one target) and `scripts/shots.mjs` gains a second (`mon-radar`, ground floor, Living, two targets, full on/off/gone states).
  - TDD note: as S7.8, the core logic predates this pass's tests; the editor's Targets-field-visibility test and its CSS pair were written first and watched fail, per finding 5.
  - Break-it results, actually run: removing `.dev-radar.on{--fp-dev:var(--fp-dev-radar)}` failed "Opus review CSS pair: S7.9 a radar wears --fp-dev-radar..." (`--fp-dev` came back the room-idle grey token instead); restored, rerun green. Removing the `d.type === "radar" ? targetsField(c, i) : nothing` conditional (forcing `nothing` always) failed "S7.9: the Targets field shows only for a radar..." (`#vtgadd` never appeared); restored, rerun green. Other break-it cases exercised directly in `render.test.ts` and `schema.test.ts` rather than by reverting: 20 target pairs all draw (no cap), a target just inside vs. just outside the outline is discriminated (not "always hidden"), every hostile `targets` shape in `schema.test.ts` ("never throws on a hostile targets shape") is checked against `[5, {x:"__proto__"}, [null, undefined, 5, "x"], [{x,y,extra:"><script>"}]]`.
  - Counts actually seen: `npm run lint` exit 0; `npm test` 924/924 passed, 29 files, exit 0 (after fixing an unrelated Node/vitest `localStorage` environment gap — `docs/DECISIONS.md`); `npm run build` exit 0; `PW_PORT=5308 npx playwright test` 455 passed, 1 skipped, exit 0; the seven new S7.8/S7.9 Playwright tests at `--repeat-each=10`: 70/70 passed, exit 0; `node scripts/validate-layout.mjs demo/layout.json` exit 0 ("ok", plus the pre-existing unconditional "devices or catalog are not empty" warning); `npm run docs:check` clean, exit 0.
  - `npm run shots` looked at: `card-ground-on-blueprint` and `card-ground-off-blueprint` (the radar's own icon — a distinctive three-quarter-circle sweep shape, confirmed not borrowed from `motion` or `person` — turns from idle grey to blueprint's single on-accent, with two target dots appearing only in the "on" shot, gone in "off"); `card-ground-on-light` (radar and its two target dots in radar's own purple, `--fp-dev-radar`, distinct from every other accent, dots outlined and not swallowed by the room fill or halo); `card-first-on-light` (the demo's own `radar-office` next to `person-alex`'s green "home" icon, both correctly coloured and the radar's one target dot visible — this only showed correctly after adding explicit on/off/gone states for `radar-office` to `scripts/shots.mjs`, since it had none at first and stayed idle-grey in every state).
  - Left out: no left-out item beyond what the brief itself scopes out (three-vs-many targets: the brief and this implementation both cap nothing).

### S7.10 Vacuums
- Outcome: a `vacuum` device: docked (idle grey), cleaning (active colour, a slow spin on the icon), returning (active, no spin), error (danger). Tap opens a dialog like the cover one: Start, Pause, Return to dock. No map position: most integrations expose the map as a camera or a proprietary blob, not coordinates; documented in `docs/card.md` and the decision log. A user who wants the robot to move can wait for a later task that reads a `sensor` pair, as S7.9 does.
- Files: as S7.8 (`"vacuum"`, mdi robot-vacuum, `TYPE_RULES.vacuum` on domain `vacuum`), `src/card/actions.ts` (a `vacuum` branch that opens `openVacuumDialog`), `src/card/floorplan-studio-card.ts` (the dialog, `vacuum.start|pause|return_to_base`).
- Test (first): `render.test.ts` for the four states; `card.spec.ts` taps a vacuum, asserts the dialog, clicks Return to dock, asserts `callService("vacuum", "return_to_base", { entity_id })`. A `--repeat-each=10` on the spin rule is not needed (CSS only), but the CSS pair test is.
- Done when: tests pass; the shots' monitored-types row includes a vacuum.
- Break it: state `unavailable` shows the dialog with the buttons disabled.
- Done, 2026-09-25. All of the above. `vacuum` in the eight places a new `DeviceType` touches (schema, mdi robot-vacuum path in `icons.ts`, `TYPE_RULES.vacuum` on domain `vacuum` in `ha.ts`, `render.ts` colour/class/spin, `NO_TOGGLE` in `actions.ts`, editor panel's `TYPE_LABELS`, `docs/SPEC.md`, `docs/schema.md` — a no-op regeneration since the `DeviceType` union isn't printed as its own export). `classOf()` in `render.ts` collapses `docked`/`idle`/`paused` to one idle-grey state (no map position, no distinct look between them — a decision, not an oversight, since HA reports these three almost interchangeably across vacuum integrations); `cleaning` is on with a `.spin` class (`@keyframes fp-spin`, 4s, `prefers-reduced-motion` drops it to none); `returning` is on without `.spin`; `error` is its own `danger` value, neither on nor off, painted `--fp-danger`, never conflated with `unavailable`. The dialog in `floorplan-studio-card.ts` models `_coverDialogTemplate`/`_openCoverDialog` almost exactly: a mutual-exclusion guard so only one of the cover and vacuum dialogs is ever open, and the existing `_onDialogKeydown`/Tab-cycle handler needed no change since it already queries `.fp-dialog-actions button` generically rather than by count. `unavailable`/`unknown` still opens the dialog with Start, Pause and Return to dock disabled and Cancel enabled, so a stray or unreachable vacuum can always be dismissed without leaving the user stuck.
  - TDD note, disclosed honestly: `render.ts`'s four-state class/spin logic, `actions.ts`'s vacuum tap branch and the dialog body in `floorplan-studio-card.ts` were written before their tests, continuing this task from a partially-completed state (the dialog was mid-edit when this session's continuation began) — not written test-first per finding 5. The new S7.10-specific unit tests (`ha.test.ts`, `schema.test.ts`, `render.test.ts`, `actions.test.ts`) and every Playwright test in `card.spec.ts`/`editor.spec.ts` were written afterwards but confirmed live via explicit break-it reverts (below), so each one is known to fail with its feature removed. Two pre-existing tests broke reactively when `vacuum` was added to `DEVICE_TYPES`/`typeForEntity`/the device-colours panel and were fixed, not written first: `tests/core/icons.test.ts`'s own hardcoded local `DEVICE_TYPES` list (27 → 28 keys), `tests/core/ha.test.ts`'s "falls back to other" example (`vacuum.x` now correctly maps, so the unmapped-domain example became `fan.x`), and `tests/editor/editor.spec.ts`'s "S1.36" device-colours row count (29 → 30).
  - Break-it results, actually run: reverted `.dev-vacuum.on{--fp-dev:var(--fp-dev-vacuum)}` in the stylesheet — "Opus review CSS pair: S7.10 a vacuum wears --fp-dev-vacuum..." failed, `--fp-dev` read back as the idle grey token instead of `#2f8f8f`; restored, rerun green. Reverted the `cleaning` branch's `.spin` class in `render.ts` (forced it off) — the "S7.10: a vacuum's four states" render test asserting `cleaning` spins failed (`animationName` read `none`); restored, rerun green. Reverted the `vacuum` branch in `actions.ts` to fall through to the default toggle — "actions: a vacuum opens its own dialog on a tap, never toggles" failed (`callService` was called instead of `openVacuumDialog`); restored, rerun green. Reverted `_vacuumDisabled()` to always return `false` — the card.spec.ts break-it test for `unavailable`/`unknown` (expecting `[false, true, true, true]` across Cancel/Start/Pause/Return) failed (all four read `false`); restored, rerun green. The mutual-exclusion guard was exercised directly rather than by reverting: a Playwright test taps a vacuum then a cover in the same layout and asserts only one `.fp-dialog` is ever in the DOM.
  - Counts actually seen: `npm run lint` exit 0. `npm test` 990/990 passed, 30 files, exit 0. `npm run build` exit 0. `PW_PORT=5310 npx playwright test --workers=4`: first full run caught one pre-existing regression (the S1.36 device-colours count, above, 1 failed / 520 passed / 1 skipped, exit 1); fixed, rerun clean at 521 passed / 1 skipped, exit 0. The new S7.10 Playwright tests (7 in `card.spec.ts`, 1 CSS pair in `editor.spec.ts`) at `--repeat-each=10`: 80/80 passed, exit 0. `node scripts/validate-layout.mjs demo/layout.json` exit 0 ("ok", plus the pre-existing unconditional "devices or catalog are not empty" warning). `npm run docs:check` clean, exit 0.
  - `npm run shots` looked at: `card-ground-on-light` (a teal robot-vacuum icon at the Hall row, `#2f8f8f`, visually distinct from the grey battery/cover/monitored icons beside it and from the radar's purple and the person's green); `card-ground-off-light` (the same icon, idle grey, matching every other off icon in the row — the docked state reads as "off", not as a fourth colour); `card-ground-gone-light` (dimmed to the same ~45% opacity as the rest of the row, no strikethrough); `card-ground-on-blueprint` (the icon collapses to blueprint's single on-accent orange, same as the person icon beside it, confirming blueprint's one-accent rule holds for the new type too, per finding 17/19). All four matched what the state was meant to show; no defect found by looking, unlike the S2.9 precedent finding 16 warns about.
  - Left out: the robot's live position/map is out of scope by the brief's own design (documented in `docs/card.md` and `docs/DECISIONS.md`) — a later task reading a `sensor` x/y pair, as S7.9 does for radar targets, would add it. Nothing else from the brief was skipped.

### S7.16 The card reads the plan from the websocket reply
- Outcome: a card with no `layout` and no `layout_url` draws the plan the integration stores. It did not: the card passed the `{ layout }` wrapper to `migrate` and showed "No layout" on every real dashboard (`docs/DECISIONS.md`, 2026-09-25 S7.16).
- Done, 2026-09-25. Tests first, each watched to fail: `card.test.ts` websocket fallback mock now returns `{ layout }` as `websocket.py` does (failed against the old card), "layout: null shows the no-layout message", "an invalid layout says why"; `validate-cli.test.ts` "a floor saved before unlinked existed passes" and "a plan migrate refuses fails with its reason". Checked against the maintainer's stored plan through the CLI, outside the repo, then deleted.

### S7.15 Page scroll over a plan at fit; doors as label obstacles
- Outcome: two deferred review items (`docs/DECISIONS.md`, 2026-09-25 S7.15): a phone can scroll the dashboard from a plan at fit, and no room or zone name crosses a door.
- Done, 2026-09-25. Tests first, each watched to fail: `render.test.ts` "S7.15: moves off a door that runs through the centroid" and the stroke-edge pair (name stayed at the centroid before the fix), the demo clash test extended to doors (reported "Garden" and "Garden pond" on door 2); `card.spec.ts` "touch-action: pan-y at fit and none once zoomed" (computed-style pair) and "a vertical swipe on the plan scrolls the page at fit and pans the plan once zoomed" (CDP touch, page made 4000 px tall). Snapshots updated for the two garden names. Shots rendered and looked at: `card-ground-off-blueprint`, `editor-blueprint`, garden corner before and after.

### S7.14 Sprint 7 review fixes
- Outcome: the five fixes the 2026-09-25 Opus review asked for before the tag (`docs/DECISIONS.md`, same date): the save size cap, radar 0/0 slots, the autosave notice, the fade field, the ESPHome snippet.
- Done, 2026-09-25. Tests first, each watched to fail: `render.test.ts` "an empty slot reads 0/0..." (drew one dot at the sensor before the fix), `trace.spec.ts` "Save refuses a plan whose JSON is over the save limit..." and "when the autosave has no room for the trace image...", `config-editor.spec.ts` "an empty or negative fade...". The twenty-pairs test moved off 0/0. Counts seen: lint 0; `npm test` 991/991; Playwright 524 passed, 1 skipped; the three new Playwright tests at `--repeat-each=10` 30/30; shots rendered and looked at (`card-ground-on-light`, `card-ground-off-light`: two radar dots on, none off); `docs:check` 0.

### S7.11 Trace over an image in the editor
- Outcome: a person with a scanned plan loads it under the drawing, scales it to a known length, traces the walls over it, then hides it or fades it. The image is saved with the plan so the work survives a reload; it never reaches the card, and File, Export leaves it out unless "Include trace image" is ticked.
- Files: `src/core/schema.ts` (`Floor.trace?: { src: string; x: number; y: number; w: number; rot: number; alpha: number; on: boolean }`, `src` a `data:image/...` URL ≤ 4 MB after downscaling to 2000 px on the long side, validated: prefix, size, finite numbers, `alpha` in [0, 1]), `src/core/render.ts` (draws `<image class="trace">` first, only when `opts.trace` is true; the card never passes it), `src/editor/editor-app.ts` (View, "Trace image…": Load, a Scale step, Opacity slider, Show toggle, Remove; `exportJson` strips `trace` unless the tick is on), `src/editor/state.ts` (`setTrace`, one undo step per change), `tests/core/schema.test.ts`, `tests/core/render.test.ts`, `tests/editor/editor.spec.ts`.
- Interface: Scale: the user clicks two points on the image and types the real distance in cm; the editor sets `w` so that distance is right and keeps the image's aspect ratio. Load reads the file with `FileReader`, draws it to a canvas capped at 2000 px, exports JPEG at 0.85; PNG stays PNG under 1 MB. A layout whose `trace.src` is over the cap fails `validate` with a message that says the limit.
- Test (first): `schema.test.ts` accepts a valid trace, rejects `src: "javascript:..."`, an oversize `src`, `alpha: 2`. `render.test.ts`: with `trace: true` an `<image>` is the first child of the floor group with the right `href`, `x`, `y`, `width`, `opacity` and `transform`; without the option nothing is drawn; the card's render never passes it (a card test asserts no `image.trace` in the card's svg for a layout that has one). `editor.spec.ts`: load a 20×10 PNG fixture through `setInputFiles`, the image appears; two-point scale to 500 cm sets `w` to 500 for a full-width pair; opacity 0.3 reaches the `opacity` attribute; Show off hides it and the layout still holds it; Export without the tick has no `trace` key, with the tick it has one.
- Done when: tests pass, `--repeat-each=10` clean; `docs/editor.md` has a "Trace over a scan" section; `prompts/SCHEMA.md` says `trace` exists and that an assistant must never write one.
- Break it: a 12 MB photo downscales and saves under 4 MB. A `trace` with `w: 0` is rejected. `Ctrl/Cmd+Z` after Load removes the image.
- Done, 2026-09-24. Playwright tests for this task live in their own `tests/editor/trace.spec.ts` (14 tests) rather than inside `editor.spec.ts`, which the "Files" line named — that file is already over 6,000 lines, and the Scale-step, Load and Export flows share no fixtures with it. Departures from the brief and why are in `docs/DECISIONS.md` ("S7.11 Trace image: where it departs from the brief"): PNG/JPEG/WebP only (no SVG), room fills go see-through while a trace is shown (editor only, CSS pair tested), undo history interns each distinct image once instead of once per step, autosave drops `trace` rather than failing outright when it does not fit localStorage. Full suite: lint (`eslint .` + `tsc --noEmit`) clean; 879 vitest passed (26 new: 8 schema, 4 render, 1 card, 1 migrate, 3 state); 463 Playwright passed / 1 skipped (14 new), `trace.spec.ts` alone with `--repeat-each=10` also clean (140/140) — the first full run at the default worker count threw 7 unrelated failures ("Target page ... has been closed") from browser crashes under load on this machine, reproduced as pre-existing flakiness (not from this change) by rerunning the whole suite at `--workers=4`, green. vitest needed `NODE_OPTIONS=--no-experimental-webstorage`: Node 26 on this machine shadows jsdom's `localStorage` with its own experimental (and here file-less, so throwing) global, breaking every `localStorage.clear()` test in the repo, S7.11's included — an environment issue, not a code defect; worth a project-level note if it recurs. `npm run docs:schema` a no-op (already regenerated), `npm run docs:check` clean. `npm run shots`: looked at `editor-blueprint.png` (unaffected — the demo carries no trace) and `card-ground-on-blueprint.png` (no trace image, as required). Revert-check: removed the `o.trace &&` guard in `renderFloor`, the "draws nothing without the option" render test failed as expected, then restored and re-passed.

### S7.13 Help steps show one chevron
- Found while looking at the S7.2 shots. Every Help step drew two chevrons: ours (`summary::before`) and the browser's own list marker. `::-webkit-details-marker{display:none}` no longer hides it in Chromium; `list-style:none` on the summary does.
- Done, 2026-09-24. `src/editor/editor-app.ts` `.guide summary` gained `list-style:none`. A CSS pair test in `editor.spec.ts` reads `list-style-type` of the summary ("none") and the `::before` content; it failed first with `disclosure-closed`, then 70/70 with the S5.5 guide tests at `--repeat-each=10`. Looked at the Help panel: one chevron per step.

### S7.12 Docs, README, skills, release 0.11.0
- Outcome: every new key, type and panel is documented where a user looks: `README.md` (features, status table, card yaml), `docs/card.md`, `docs/editor.md`, `docs/schema.md` (regenerated), `prompts/SCHEMA.md` and `prompts/SKILL.md` (new device types; `trace` and `available` are never written by an assistant), `CHANGELOG.md` 0.11.0, `manifest.json` 0.11.0.
- Test: `npm run docs:check`; `npm run docs:schema` is a no-op after the commit; the README yaml block is the one `docs/card.md` shows.
- Done when: green; Diego says yes to push and tag; release finished on his HA per `CLAUDE.md`.
- Done, 2026-09-25. `README.md`: status table gets rows for person/radar/vacuum, night/zoom/kiosk/config-form and the
  trace image (all "done (0.11.0)"); the feature bullets under "What you get" name the card's new device types,
  zoom/pan, kiosk mode, the Edit-card form and the trace image; a card yaml block was added (Install section) that
  is byte-identical to `docs/card.md`'s own second yaml block. `docs/card.md`: dropped a stale line in "The
  Edit-card form" claiming kiosk/night "land in the card itself with a later release" — S7.5 and S7.6 had already
  landed them by the time this task started, so the line was a code bug (see below), not just a doc gap; added a
  **Person** bullet to "What a device looks like" (it had none: radar and vacuum were documented, person was not).
  `docs/editor.md`: added a device-panel paragraph for the Room sensor (person) and Targets (radar) fields and a
  one-line note for vacuum, plus a "Preview night" section (View, Preview night existed in code and `SPEC.md` but
  had no entry in this file). `docs/schema.md`: `npm run docs:schema` was already a no-op — `git status --short`
  came back clean before any edit here, so nothing to commit for it. `prompts/SCHEMA.md`: the domain→type guess
  list now names `person`, `radar`, `vacuum`; two new lines describe `Device.room` and `Device.targets` for the
  "placing devices from an export" task, saying explicitly not to invent either. `prompts/SKILL.md`: added a line
  that `trace` is never written by the tracing skill either (it only had the devices/catalog prohibition before).
  `docs/SPEC.md`: already listed every S7 device type, config key and the `trace` field in full — read closely,
  no gap found, so no edit made (CLAUDE.md: no rewrites). `CHANGELOG.md`: read against every S7.1–S7.11 "Done"
  record; wording already matches what shipped, nothing invented or missing — no edit made.
  `custom_components/floorplan_studio/manifest.json`: `version` → `0.11.0`.
  - **A real code bug found, not fixed (docs-only scope):** `src/card/config-editor.ts` still carries S7.7's
    placeholder comment and UI hint ("Kiosk, Night and the sun entity land with S7.5 and S7.6; the card does not
    read them yet") and an `EditorConfig` interface that redeclares `kiosk`/`night`/`sun` as if
    `FloorplanStudioCardConfig` didn't already carry them. Both S7.5 and S7.6 landed those three keys onto
    `FloorplanStudioCardConfig` itself (`src/card/floorplan-studio-card.ts`) after S7.7 was written, so the form's
    own hint text is now false and shows the user a stale disclaimer for keys the card has read since 2026-09-24.
    Fixed on `sprint/7` right after the merge (2026-09-25): the hint now describes Night and Kiosk, and
    `EditorConfig` is an alias of the card's own config type.
  - Cleanup item (S7.12 point 9): the brief named a duplicated consecutive `await open(page);` pair in
    `tests/card/card.spec.ts` "from S7.6". Searched the file at this branch's base commit (`652554c`) for any two
    `await open(page);` lines within 3 lines of each other — none found (56 total calls, all singly placed). Either
    it was fixed by an earlier commit on `sprint/7` or the brief's line reference was stale; no change made since
    there was nothing to remove. Ran `PW_PORT=5312 npx playwright test tests/card/card.spec.ts --workers=4` anyway,
    as asked: 53 passed, exit 0.
  - Suites run fresh, in order, after the last edit: `npm run lint` exit 0. `NODE_OPTIONS=--no-experimental-webstorage
    npm test` 990 passed / 990, 30 files, exit 0. `npm run build` exit 0. `npm run docs:check` exit 0 (36 links
    checked across 8 files, 0 broken). `npm run docs:schema` then `git status --short docs/schema.md` empty (no-op,
    both before and after this task's other edits). `node scripts/validate-layout.mjs demo/layout.json` → `ok` (plus
    the pre-existing "devices or catalog are not empty" warning, expected since the demo has real devices).
    `node scripts/validate-layout.mjs prompts/examples/flat.json` → `ok`. `node scripts/validate-layout.mjs
    prompts/examples/two-floors.json` → `ok`. `PW_PORT=5312 npx playwright test --workers=4` (full suite): 521
    passed / 1 skipped, exit 0.
  - The release itself (push, tag, HACS refresh, HA restart) went out later the same day as 0.11.0, then 0.11.1
    (S7.15) and 0.11.2 (S7.16), on Diego's yes each time.

## Sprint 8 — after a day of use (E3, E5)

Diego, 2026-09-25, after 0.11.1 on his own Home Assistant. Release 0.12.0
closes the sprint.

### S8.1 Toolbar rework: Edit menu, Home Assistant popover, Place popup
- Outcome: the toolbar reads Filter, Add, Draw, View, Edit, File. View keeps what changes the look (Names joined it; the theme stays). Edit holds Add floor, Home Assistant, Group, Rotate, Device colours and Trace image…. Home Assistant is a button, disabled while nothing is listed, opening a draggable popover (X top-left) that says what its rows are, opens each item where HA edits it, and removes from there; opening it closes the menu. The room panel's Place opens a popup of the area's placeable entities, a tick each, a chip per type; noise (`other`, `battery`, `person`) is never offered (`docs/DECISIONS.md`, 2026-09-25 S8.1).
- Done, 2026-09-25. Tests first: `ha.test.ts` "every device type is in exactly one of AREA_PLACEABLE_TYPES and AREA_NOISE_TYPES" and the `placeableInArea` case (2 failed against the old core); `editor.spec.ts` three S8.1 Home Assistant popover tests, a CSS pair for `.fpanel`, three Place popup tests and the toolbar-order test; the S4.15, S4.10, S1.33, S1.36, S7.2, floor-add, rotation, Names and Group tests updated for the moved controls, `trace.spec.ts` for Trace image. New Playwright tests at `--repeat-each=10`: 80/80. One Escape step needed the editor focused first (a click on the plan, not off the svg): keyboard shortcuts belong to the editor host, by design. Opus review of the build found four things, all fixed with a test first: Escape did nothing from a ticked checkbox (the popup handles it itself now), a failed list load hid its error behind a disabled button (the button stays enabled and the popover shows the error), two overlapping loads let the older reply win (a sequence counter, proven by removing it), and the filtered `placeArea(i, only)` had no unit test. Also from the review: labelled ids are URL-encoded in the row links, and switching floors closes the Place popup.

### S8.2 Card sizing: fill the space instead of cropping
- Outcome: Diego reported the card cropped in Home Assistant's sections layout. `getGridOptions()` gives a numeric starting row count from the plan's aspect ratio (`columns: 12`, `min_columns: 6`, `min_rows: 3`); `:host` and `svg` both get `height: 100%`, matching Home Assistant's own thermostat and map cards, so a fixed-height row is filled and letterboxed instead of overflowing and being clipped, and an "auto" row is unchanged (`docs/DECISIONS.md`, 2026-09-25 S8.2).
- Done, 2026-09-25. Tests first: two Playwright tests in `card.spec.ts` (a fixed-height wrapper's svg fills it and never overflows — failed against the old CSS by 20 px before the fix; an unconstrained container is unchanged) and two unit tests in `card.test.ts` (`getGridOptions` shape and columns/min values; its `rows` changes with `layout.rotate`, same as `getCardSize`). Full suites green after the last edit: `npm run lint` exit 0; unit 1003/1003; `npm run build` exit 0; full Playwright 535/535 (1 skipped), exit 0; `npm run shots` identical to baseline, looked at `card-first-on-blueprint.png` by hand. Found and fixed two real regressions along the way, not papered over: `tests/card/harness.html` had the card as a direct child of `<body>`, so a test that sets `document.body.style.height` (S7.15, to give the page room to scroll) leaked straight into the new `height: 100%` and stretched the plan to the whole page — fixed by wrapping the card in a plain, unstyled div, matching how Home Assistant actually nests a card. Two rapid zoom-button taps followed immediately by a touch swipe also raced Chromium's compositor-thread commit of `touch-action: none` about 1 run in 10 (reproduced at `--repeat-each=20`, absent on `main` at the same rate over 40 runs); the S7.15 test now waits two rendered frames after the taps before swiping, a real rendering milestone, confirmed stable at `--repeat-each=30`.

### S8.3 Card: registry race and panel view height
- Outcome: the card defines itself again when HA's scoped-registry polyfill replaces `customElements` (it had lost the race on about half of Diego's hard reloads: "Custom element doesn't exist"), and in a panel view it takes the screen below the header instead of drawing the plan taller than the window (`docs/DECISIONS.md`, 2026-09-25 S8.3).
- Done, 2026-09-25. Diagnosed in Diego's Chrome on his HA: 2 of 4 hard reloads failed; the element was defined natively but the polyfill's `get` missed it; a second define on the new registry recovered the card live. Tests first: `tests/card/define.test.ts` (4 tests; the re-define one failed with the watch removed) and one Playwright test in `card.spec.ts` (panel caps the height at viewport minus 56 px, grid restores it; failed without the `:host([panel])` rule, green at `--repeat-each=5`). A second test that only checked the restore passed without the fix and was folded into the first. Panel CSS tried live on Diego's dashboard: card 846 px on a 902 px window, no page scroll. Then, at Diego's request, the card loads as a dashboard resource in storage mode (`panel.py`), `add_extra_js_url` only for YAML resources; 7 pytest tests in `test_panel.py`, each new one failing with its code removed (the filter test was strengthened after it passed with the filter gone). Released as 0.12.2.

### S8.4 Place popup starts empty; Select all / Deselect all
- Outcome: the room panel's Place popup opens with nothing ticked, not everything, so a click on the wrong row is never placed by accident; Place stays disabled at zero. A single `#placeAll` button replaces ticking rows off one at a time: it reads "Select all" while some shown row (respecting the type chip) is unticked and ticks every shown row, then flips to "Deselect all"; the button is disabled with nothing shown. Help text reads "Tick what to place" (`docs/DECISIONS.md`, 2026-09-25 S8.4/S8.5).
- Done, 2026-09-25. Tests first: two `editor.spec.ts` tests failed against the old `placeOff`-based popup (a ticked-by-default checkbox, no `#placeAll` locator) before `placeOn` and the toggle button existed. `npm test` 1015/1015; full Playwright suite green.

### S8.5 Add > Device becomes one floating panel with Floor / Room / Area / Type filters
- Outcome: Add's separate Device and Entities submenus merge into one `#addDevBtn` "Device…" that opens a floating, draggable `#addDevPanel` (search focused on open, Escape closes it) over every candidate: the catalog's unplaced entries and every HA entity not yet on the plan, one list, no duplicate (catalog wins an overlap). Four selects — Floor, Room, Area, Type — each list only the values present among candidates that pass the *other* active filters, narrowing as a filter is set; a final "None" option appears only when some filtered candidate lacks that field; a select with no value anywhere is hidden outright (no HA connected hides Area entirely). Floor and Room are plan concepts, found by matching an HA entity's area to the plan room that has it (any floor); Area is HA's own area name. Picking a candidate whose room lives on another floor switches to that floor first, so it lands in its own room; the panel stays open after a pick, so several devices go in one visit. `addCandidates(layout, ha)` in `src/core/ha.ts` is the pure function behind it (`docs/DECISIONS.md`, 2026-09-25 S8.4/S8.5).
- Done, 2026-09-25. Tests first: 8 `ha.test.ts` cases over every combination (catalog only, HA only, an overlap, no area, an area with no plan room, an area whose room is on floor 2, `ha: null`, an empty layout) — 4 failed with `locateEntity` stubbed to `return {}`. `editor.spec.ts`: rewrote ~20 references from the old `#mDev`/`#addEntSub`/`data-dev`/`data-ent` selectors to `#addDevPanel`/`data-add`, then added four more: select-narrowing with asymmetric data (Floor=First drops Living and every non-Climate type), the "None" option appearing only when a filtered candidate actually lacks the field, a cross-floor pick, and the search box holding focus on open. All four failed first: the floor/room/type narrowing and the None and cross-floor tests failed against `locateEntity` stubbed to `return {}`; the focus test failed for a real reason, not a test artefact — the toolbar's generic `onButtonClick` refocuses the host after *any* button click, same as it already did for `#addFloor` and `#helpClose`, so `#addDevBtn` needed the same exemption. New Playwright tests at `--repeat-each=10`: 80/80. Full suites green after the last edit: `npm run lint` exit 0; unit 1015/1015; `npm run build` exit 0; full Playwright 542/542 (1 skipped), exit 0; `.venv/bin/pytest tests/integration` 29/29; `npm run shots` identical to baseline, and the Add device panel looked at by hand (floor/area selects correctly absent with no HA connected, room/type selects present, rows grouped and muted with their room).

### S8.6 Devices, not entities, in every add list
- Outcome: Diego's own feedback: "in the device list i see plug network indicator and not the plug itself. just add the devices not the entities, and this applies everywhere." Add > Device, the room panel's Place popup, and a room's right-click "Add device from" now offer one row per HA device (`mainEntity`, `src/core/ha.ts`), not one per raw entity — a plug's switch, not its power sensor or diagnostic connectivity sensor. `mainEntity` drops any entity with a truthy `entity_category` ("config"/"diagnostic") first, then ranks what is left by domain (light > switch > climate > cover > fan > lock > media_player > vacuum > camera > binary_sensor > sensor > everything else); a device whose entities are all diagnostic gets no row. A device already placed through any one entity does not reappear through a sibling. `HaData` gained `devices` (the HA device registry) and `cat` on an entity, both optional so an older HA still works, grouping by the raw `dev` field and falling back to the main entity's own name. The one picker left alone is the already-placed device's own entity field (`deviceEntity`, `src/editor/panels.ts`), which still lists every entity — someone may want the power sensor once the icon exists — grouped under a `<optgroup>` per device within its existing tiers (`docs/DECISIONS.md`, 2026-09-25 S8.6).
- Done, 2026-09-25. Tests first: `ha.test.ts` `mainEntity`/`mainEntitiesByDevice` over a plug (switch + power + energy + diagnostic connectivity — main is the switch), a multisensor (motion + temperature + humidity + diagnostic battery — main is motion), a light bulb, and an all-diagnostic device (no row); `addCandidates` with a mocked device — one row, and a device placed via one entity does not reappear via a sibling. Proved the `cat` filter matters: commented it out, the all-diagnostic-device test failed (returned the config switch instead of undefined), restored, green. `hass-pickers.test.ts`: `haData` carries `name_by_user` over `name` for a device, and an entity's `entity_category` as `cat`; an HA with no device registry still returns, `devices` absent. `editor.spec.ts`: a plug device (switch + power + energy + diagnostic connectivity, one `dev` id) shows once as "Kitchen plug" in Add > Device, not once per entity, and places the switch — stable at `--repeat-each=10`. Full suites green: `npm run lint` exit 0; unit 1025/1025; `npm run build` exit 0; full Playwright 543/543 (1 skipped), exit 0.

### S8.7 Linking a light: floor switches, motion, auto-link
- Outcome: maintainer feedback: "when linking lights, only show the floor related switches, add also motion groups and motion sensors, or map them automatically, e.g. basement dumb light is managed by basement light switch." The light panel's "Controlled by" select is now floor-scoped (`switchChoicesForLight`, `src/core/ha.ts`) instead of listing every switch on the plan, with a unique same-area name-match candidate shown first, labelled "(suggested)". Edit gained a top-level "Link lights to switches" item, right after Group (Opus review finding 14 moved it out of the Group submenu, which it ignores — see `docs/DECISIONS.md`), which links every unbound light on the current floor to its suggested switch (`EditorState.autoLinkLights`) in one undo step. The select's own optgroup gained "Motion": picking a motion sensor or motion group never changes `bound`; it opens a "Turn on with X, off after N min, Create automation" row (the existing motion-group builder, generalised to also record the new `device.motion` field on the specific light, one undo step) and, once linked, an Unlink button that clears only `motion` — the automation itself is left in HA (`docs/DECISIONS.md`, 2026-09-25 S8.7).
- Done, 2026-09-25. Tests first: `schema.test.ts` "S8.7: a light's motion field" (5 cases, 3 failed with the old schema); `ha.test.ts` "switchChoicesForLight" (9 cases covering every suggestion combination in the brief — the "Basement dumb light"/"Basement light switch" 2-shared-token case, tied scores, sole-candidate, different area same floor, different floor, higher-score-wins, no-HA fallback, off-floor bound kept); `state.test.ts` `autoLinkLights` (links two lights on one floor in one undo step, leaves an already-bound light and a no-match floor untouched). New Playwright tests at `--repeat-each=10`: "Link lights to switches" (one click links every unbound light on the floor, one undo step reverts all of them — this test originally set up only one linkable light, so it never actually exercised "reverts all of them"; Opus review finding 9 caught it and it was strengthened with a second light/switch pair on 2026-09-25, see `docs/DECISIONS.md`), `boundField` floor-scoping and the suggested label, the Motion optgroup's writer gate and floor-only listing, and the full motion-link flow (pick leaves `bound` unchanged, Create automation posts the same config shape `motionLights` already built for the group flow, sets `motion` in one undo step, Unlink clears only `motion`) — all green, all failed first when temporarily disabled. Two existing `editor.spec.ts` tests ("choosing another free switch...", "a switch already bound elsewhere...") initially broke on the floor-scoped rewrite: they expected the old `{room} - {name}` label and catalog insertion order; `SwitchChoice` gained a `room` field and the unsuggested tier kept insertion order (no alphabetical sort) to match, both fixed without editing the tests. Full suites green after the last edit: `npm run lint` exit 0; unit 1041/1041; `npm run build` exit 0; full Playwright suite green (see the task report for the exact count).

### S8.8 A catalogued-but-unplaced device must never disappear
- Outcome: field bug from Diego's own Home Assistant — 34 real Living Room
  devices imported into the catalog but never dragged onto a floor vanished
  entirely from the room's Place popup, and showed only as raw per-entity
  `catalog:` rows, not device rows, in Add > Device. Cause: `placedDeviceIds`
  (`src/core/ha.ts`) counted a device as placed when any entity was placed
  *or* catalogued. "Placed" now means on a floor only. `addCandidates` and
  `placeableDevicesInArea` (and `unplacedDevicesInArea`) build one row per
  device via a new `deviceRows` helper: an unplaced catalog entry whose
  entity belongs to an HA device becomes that device's one row, named by
  the device, placing the catalog entry itself; multi-gang switches still
  get one row per gang (S8.4-S8.7). Add panel and Place popup rows now show
  name on one line (ellipsis, full name in `title`) and a muted subtitle
  (type · room/area). Both panels are 50% larger in width and list height,
  clamped to the viewport (`docs/DECISIONS.md`, 2026-09-25 S8.8).
- Done, 2026-09-25. Tests first, in `ha.test.ts`: a Hue bulb device with a
  catalogued-but-unplaced light (one device row, named by device); a
  two-gang switch device with both gangs catalogued (two rows); a plug
  whose switch is catalogued and power sensor is not (one row); a device
  placed on a floor (no row) — for both `addCandidates` and
  `placeableDevicesInArea`; plus a case proving a catalogued sibling merges
  into the device's row instead of hiding it. Reverting `placedDeviceIds`
  to the old catalog-checking version failed 6 of these tests (63/69
  passed), confirming they exercise the real fix; restored, 69/69 passed.
  New Playwright tests at `--repeat-each=10` (30/30, no flakiness, all
  confirmed to fail with `editor-app.ts` reverted): a long device name
  ellipsises with the full name in `title` (CSS pair on
  `white-space`/`text-overflow`/`overflow`); the Add panel and Place popup
  are both over 1.4x the S8.5 baseline width; a catalogued-but-unplaced
  device shows in the room Place popup by its device name (the 0.12.3
  field bug, reproduced and fixed). Two pre-existing Playwright tests broke
  on the new row markup (`button:text-is("Kitchen plug")` no longer
  matched once the button gained a `<small>` subtitle) and on the
  `ha-dev:` key format change (`${devId}` to `${entity.id}`, needed because
  a multi-gang device now produces more than one row from one `devId`);
  both fixed by retargeting to `.devrow-name` and the new keys, not by
  loosening the assertions. Full suites green after the last edit: `npm run
  lint` exit 0; unit 1063/1063; `npm run build` exit 0; full Playwright
  suite 554 passed, 1 skipped, exit 0. `npm run shots` run and the Add
  panel and Place popup shots looked at directly.

### S8.9 Thicker walls; a door/window/opening takes its own wall's thickness; sidebar section headings
- Outcome, part 1: a plain internal wall (`.e`) goes from 3 cm to 10 cm
  (`WALL_WIDTH`), an external wall (`.e.external`) from 6 cm to 20 cm
  (`WALL_WIDTH_EXTERNAL`), both named in `src/core/render.ts`; each wall's
  white halo stays 2 cm wider than its own wall. A door, window or opening
  now takes the thickness of the wall segment it actually sits on (10 cm
  internal, 20 cm external, 10 cm if off any wall), via a new shared
  `edgeKindAt()` (`src/core/geometry.ts`) and `wallWidthAt()`
  (`src/core/render.ts`), reusing the editor's own door-wall-snap tolerance
  (5 cm) so render and edit logic can never disagree. Every door/window now
  draws an invisible `.door-hit` twin line at the old fixed 22 cm width so
  its click target is unchanged. Corner and T-join linecaps (round internal,
  square external) are unchanged, checked clean at 4x zoom (`docs/DECISIONS.md`,
  2026-09-26 S8.9 part 1).
- Outcome, part 2: the editor sidebar groups every selection panel's fields
  under small section headings, added through one shared `heading(label)`
  helper in `src/editor/panels.ts` and styled once in `editor-app.ts`
  (`h4.pnl-h`). The order is fixed: Identity, Home Assistant, Links,
  Appearance, Automations, Danger (Danger last); a panel renders only the
  headings it has content for. Every panel was touched: floor, room, wall
  (both the free-standing `wallPanel` and the room-edge `edgePanel`), door,
  opening, stairs, furniture, an unlinked entity, a corner, a structure
  line, and every device type. The room panel's Delete stays next to
  Unsnap, not at the bottom, an earlier pinned decision kept rather than
  fought. Every `hint()` now also carries its full text on `title` and caps
  at one line with an ellipsis; the one hint with its own button (the floor
  panel's "Need help? Open Help") opts out via `.hint.help-line` so the
  button is never clipped (`docs/DECISIONS.md`, 2026-09-26 S8.9 part 2).
- Done, 2026-09-26. Tests first: part 1 — `render.test.ts` pins every
  `WallKind`'s thickness and the halo's +2cm rule (failed with `WALL_WIDTH`
  reverted to 3), plus a "door/window takes the thickness of the wall it
  sits on" block (4 cases); an `editor.spec.ts` CSS pair over a live
  internal wall, an external wall, and a door on each, confirmed to fail
  with the old 3/6/22 values. Part 2 — `editor.spec.ts` "the device panel's
  section headings appear in the stated order for a light": selects the
  demo's Living light, reads every `h4.pnl-h` in `#panel`, asserts each is
  one of the six canonical names and that they appear in that relative
  order, first is Identity, last is Danger; confirmed to fail (headings out
  of order, "Links" first) when the `heading()` calls were reverted; passed
  10/10 at `--repeat-each=10` once restored. Fixed along the way: 7
  Playwright regressions from part 1's two-line doors (`tapDoor()` and two
  pinned wall-thickness values needed `:not(.door-hit)` / updated numbers);
  and, caught only by rendering the sidebar and looking, two selection
  panels the first pass had missed — `edgePanel` (a room-boundary wall,
  the panel most clicks on a wall actually hit) and `cornerPanel` — both
  now grouped the same way. Full suites green after the last edit: `npm run
  lint` exit 0; unit 1069/1069; `npm run build` exit 0; full Playwright
  suite 556 passed, 1 skipped, exit 0. `npm run shots` run (wall thickness
  visible in every `card-*`/`editor-*` PNG, differs from baseline as
  expected); a dedicated ad hoc screenshot pass (not committed, run from
  `dist/editor.html`) covered every selection kind's sidebar in blueprint
  and light themes and at a 380px viewport — headings, dividers and the
  help-line hint all held up, no clipping. No "before" shots exist for part
  2 (not taken before the code changed, a process slip); the "after" state
  was reviewed directly against the code and against part 1's own
  `editor-*` baseline shots instead.

### S8.10 Toolbar right-aligned; Devices list collapsible and typed
- Outcome: maintainer feedback, two items. First, the toolbar's Filter
  through Help cluster floated in the middle instead of sitting flush
  against the right edge (floor chips stay left); the dead `.grow` spacer
  is gone, replaced by `.bar-right{flex:1 1 0%;min-width:0;justify-
  content:flex-end}` holding Filter through Help as one item, right-aligning
  its own wrapped rows down to 380px with no horizontal scroll. Second, the
  room panel's HOME ASSISTANT Devices list is now one collapsed
  `<details>` "Devices (N)", with one collapsed sub-group per
  `typeForEntity` type (`src/core/ha.ts`, the existing mapping, not a new
  one) sorted by name, unmapped entities last under "Other", groups in a
  fixed order; Helpers, Automations, Scripts and Scenes get the same
  treatment. Open/closed state lives in `EditorState.haGroups`, not layout
  or undo history, so it survives a room switch and a `hass` update
  (`docs/DECISIONS.md`, 2026-09-26 S8.10).
- Done, 2026-09-26. Tests first, real `page.mouse` clicks: a `.bar-right`
  computed-style pair (`justifyContent`, `flexGrow`, `flexBasis`) at 1280
  and 380, no horizontal scroll at 380 — failed against the pre-fix CSS via
  `git stash`; a stubbed mixed-entity area showing collapsed "Devices (7)",
  opening it to seven correctly-labelled collapsed sub-groups, opening
  "Lights" to only its two rows sorted by name; a persistence test across a
  room switch and a simulated `hass` update, checking both a group's and a
  device-type sub-group's open state survive. All new tests also run at
  `--repeat-each=10` (110/110). Investigating a genuine, previously-
  undetected Chromium layout-stability bug (a shrink-to-fit flex-wrap
  container nested as a flex item could settle on two different widths for
  identical content) led to the final `flex:1 1 0%` fix rather than the
  first `margin-left:auto` attempt. Two pre-existing S7.2 tests were updated
  (not reverted) for the new, intentional Help-last ordering, confirmed via
  a second `git stash` comparison that they passed unmodified on pre-S8.10
  code. The dropdown-viewport test passes either way (`.box` was already
  `position:absolute;right:0` inside its own `position:relative`), kept as a
  regression guard rather than claimed as a red-to-green proof. Full suites
  green after the last edit: `npx tsc --noEmit -p .` clean; `npm run lint`
  exit 0; `npx vitest run` exit 0; full `PW_PORT=5397 npx playwright test`
  567 passed, exit 0; `npm run shots` exit 0, all three editor themes
  reviewed directly. Manual screenshots of the toolbar and the room panel's
  opened device list, at 1280 and 380, reviewed directly (not committed).

### S8.11 An opening cuts a real hole in the wall

- Outcome: `renderFloor` (`src/core/render.ts`) wraps the wall-lines group
  (`.eh`, `.e`, internal and external alike) in an SVG `<mask>` that erases
  each opening's own footprint, round-capped so no sliver survives at the
  ends; `.opening` itself now paints `transparent` instead of the old
  light-grey band, which only ever looked like a hole because it happened
  to match `--fp-room-empty`. The mask's id is a short content hash
  (`tag()`, FNV-1a — mirroring `texturePatternId()`'s precedent), not a
  counter, so `renderFloor` stays pure; identical opening geometry safely
  shares one id (each card or editor is its own shadow root). The demo's
  first floor gets a new opening on the Office's south wall, the Office
  given its own colour so the hole is visibly distinct from the old grey.
  See `docs/DECISIONS.md`, 2026-09-26.
- Done, 2026-09-26. Tests first: six `render.test.ts` cases (mask
  presence/content, id determinism and uniqueness, cut width), all
  confirmed to fail before the mask existed. A Playwright pixel test
  (`editor.spec.ts`) screenshots the editor and decodes the PNG with a new
  dependency-free reader (`tests/core/util/png.ts`, round-tripped against a
  hand-built PNG in its own test) to assert the opening's centre shows the
  Office's own fill, not the wall colour; a second Playwright test confirms
  a real `page.mouse` click at the opening's true screen coordinates still
  selects it; a `card.spec.ts` test mounts two cards on the same layout and
  confirms they mint the identical id without cross-talk. All three
  confirmed to fail with `src/core/render.ts` reverted to its pre-S8.11
  state (via a WIP stash, not a commit). A pre-existing CSS pair whose
  premise the fix made obsolete ("an opening's erase stroke matches a plain
  room's own fill") is rewritten to assert the new invariant instead
  (transparent stroke, any theme, any room colour) rather than left
  asserting a coincidence. 30/30 at `--repeat-each=10` on the three new
  Playwright tests. `npm run shots` run and a 4x crop of the opening
  checked by eye in light, blueprint, ha-light and ha-dark: a real gap,
  room fill and its own outline continuing straight through, no grey band,
  no sliver at the ends. Full suites green after the last edit: `npm run
  lint` exit 0; unit 1093/1093; full Playwright suite 565 passed, 1
  skipped, exit 0.

### S8.13 A 150 cm light aura; alerts for motion and contact

- Outcome: maintainer request. A lit lamp's aura is 1.5x larger
  (`LIGHT_REACH` 150 cm; the camera keeps `DEVICE_REACH` 100) and draws
  under walls, doors, furniture and names. `viewBoxFor` pads only where a
  reach passes the outline. A triggered motion or contact sensor gets a
  60 % disc, a coloured ring and a pulsing `ping`; an open contact door gets
  a pulsing `door-alert` line. Reduced motion stops every pulse. See
  `docs/DECISIONS.md`, 2026-09-26.
- Done, 2026-09-26. Tests first, all watched failing: 5 new
  `render.test.ts` cases (reach, ping per type and state, door alert, CSS
  rules, draw order), 3 new `viewBoxFor` cases, 9 existing aura and
  viewBox cases moved to the new numbers, 2 Playwright computed-style
  pairs in `editor.spec.ts` (10 repeats clean). `npm run shots` now opens
  the front door and the bedroom window in the "on" state; looked at
  light, blueprint and HA dark.

### S8.12 Floor chips by default on a multi-floor layout; a Floor selector in the card form

- Outcome: maintainer report — a card added with the stub config drew only
  the first floor and had no switcher, since only `floor: "all"` or a
  `floors` list ever produced one. `FloorplanStudioCard._floorList()`
  (`src/card/floorplan-studio-card.ts`) now defaults to the switcher, over
  every floor in layout order, whenever `floors` names nothing usable,
  `floor` isn't `"all"`, and `floor` isn't pinned to a real floor id the
  layout has — but only when the layout holds more than one floor. An
  unknown `floor` id now counts as unset rather than a silent pin to the
  first floor, so it too gets the switcher on a multi-floor layout. `kiosk:
  true` still hides any switcher outright. The Edit-card form
  (`src/card/config-editor.ts`) gained a `<select id="floor">` — "All
  floors (switcher)" (the default, writes no `floor` key) or one option per
  loaded floor, which pins `floor` and drops `floors` in the same event —
  above the floor checkboxes, renamed "Switcher shows" and hidden once a
  single floor is picked. See `docs/DECISIONS.md`, 2026-09-26.
- Done, 2026-09-26. Tests first: 6 new `card.test.ts` cases (all confirmed
  to fail before the `_floorList()` change) plus one existing case
  rewritten (`floors: ["attic", "loft"]` with no `floor` set now falls into
  the new default switcher rather than showing none, so the old assertion
  was the opposite of the new behaviour); 5 new `config-editor.spec.ts`
  Playwright cases for the Floor select; 1 new `card.spec.ts` Playwright
  case driving a real `page.mouse` click on the second chip with no floor
  config at all. All 12 confirmed to fail first; the vitest case and one
  editor case again after reverting just their own source file (`git stash
  push -- <file>`), then restored. The new Playwright cases ran clean at
  `--repeat-each=10` (90/90). Full suites green after the last edit:
  `npm run lint` exit 0; unit 1099/1099; full Playwright suite 586 passed,
  1 skipped, exit 0. Screenshots (card with default config, light and a dark theme;
  the config form with All floors and with a single floor chosen) taken
  and looked at — see the report.

## Sprint 9 — the plan as a live view (E3)

Maintainer brief, 2026-09-27: better integration of sensors and home state.
Open doors and windows dashed and red, with a custom colour; icons that stay
visible on large plans; a floating list of active devices; a blue TV; a
speaker that radiates while it plays. The aura stays at 150 cm (0.12.7).
One increment: every task ships in the card, tested, with shots looked at.

### S9.1 Open doors and windows: dashed, in a colour the card can set

- Outcome: a door or window whose contact sensor is on draws dashed, and
  its line and the pulsing alert line under it (S8.13) use `--fp-open-door`,
  a fixed `#d64545` in every generated theme (superseding this entry's
  original default of `--fp-dev-contact`, which a role-generated theme
  collapsed to its one accent — orange in blueprint, the default theme, not
  the red the brief asked for; see `docs/DECISIONS.md`, Sprint 9
  integration). A new card option `open_color` (`#rrggbb`) overrides it. A
  cover door that is open keeps its own orange and is not dashed. An invalid
  colour is ignored, with the default applied.
- Test: render has the dash in a class rule and one colour variable for both
  lines; card sets the variable from `open_color` and ignores `"red;x"`;
  a computed-style pair in Chromium; the Edit-card form offers a colour.
- Done, 2026-09-27. Tests first, all watched failing then reverted-once to
  confirm: `render.test.ts` CSS text (dash, cover-open no-dash, alert-line
  token, theme-block completeness), two Chromium computed-style pairs
  (`editor.spec.ts`: dashed open, cover-open undashed even alongside
  `.open`), a card test for `open_color` (valid hex, `"red;x"`, `"#fff"`,
  clearing), two config-editor tests (field default/emit/Clear, setConfig
  fill). See `docs/DECISIONS.md`, 2026-09-27.

### S9.2 Icons stay visible on large plans

- Outcome: the card scales icons, names and values with the plan: factor
  `max(1, longest side of the view box / 1000 cm)`, times a new option
  `icon_size` (0.5 to 3, default 1). A plan of 1000 cm or less looks as
  today. The editor is unchanged.
- Test: at 2000 cm the icon group is scaled 2x; `icon_size: 1.5` on the demo
  gives 1.5x; out-of-range values clamp; a real click still hits a scaled
  icon.
- Done, 2026-09-27. Tests first, all watched failing then confirmed failing
  again on a source revert (git stash) and passing once restored: 6 new
  `card.test.ts` cases (byte-identical at ≤1000 cm and `icon_size` at its
  own default; 2000 cm → 2x; `icon_size: 1.5` → 1/1.5; `0`/`-1` → clamp to
  0.5; `10` → clamp to 3; `"big"`/`NaN` → default 1), 5 new
  `config-editor.spec.ts` Playwright cases for the new form field (50/50
  clean at `--repeat-each=10`), 1 new `card.spec.ts` Playwright case driving
  a real `page.mouse` click on a scaled icon on a 2000 cm plan (CLAUDE.md
  finding 3; threshold tightened from a first, weak version after measuring
  it would have passed unfixed too — finding 4; 10/10 clean at
  `--repeat-each=10`). Full suites green after the last edit: `npm run lint`
  exit 0; unit 1115/1115; full Playwright suite 595 passed, 1 skipped, exit
  0 (all three read bare, not through a pipe — finding 14). No floor in
  `demo/layout.json` exceeds 1000 cm, so `npm run shots` alone would not
  exercise the scale-up: rendered a scratch copy of the demo ground floor at
  2.5x (2000×1500 cm) through the built card with no `icon_size`,
  `icon_size: 1.5` and `icon_size: 3`, and looked at all three — icons,
  names and auras step up visibly larger at each setting, legible up to 1.5,
  crowding by design at 3 (the clamp's own top end on a very large house).

### S9.3 A TV is blue when on, in every theme

- Outcome: `--fp-dev-tv` is a fixed blue in every theme, including the
  single-accent ones (blueprint, slate, terminal) and `ha`. Decision
  recorded: TV is the one exception to "one accent".
- Test: iterate `THEMES`; the TV's computed fill when on is blue in each.
- Done, 2026-09-27. Tests first, watched failing then reverted-once to
  confirm: two `theme-roles.test.ts` cases (fixed value, `devices.tv`
  override ignored), `render.test.ts` cases for the light/midnight/
  solarized token strings, a Chromium computed-style pair iterating
  `THEMES`. See `docs/DECISIONS.md`, 2026-09-27.

### S9.4 A speaker radiates while it plays

- Outcome: a `speaker` or `media` device whose entity is `playing` draws
  two arcs that pulse out from its disc, in its own colour. A speaker gets
  an on colour (blue, as media). Under reduced motion the arcs hold still.
  Paused, idle, off, unavailable: no arcs.
- Test: arcs per state and type; computed-style pair including reduced
  motion; shots with a playing speaker.
- Done, 2026-09-27. Tests first, watched failing then reverted-once to
  confirm: `render.test.ts` cases per state and type (`speaker`/`media`,
  playing/paused/idle/off/on/unavailable/unknown/no state), the fixed
  Solarized/theme-block colour strings, a Chromium computed-style pair
  (`editor.spec.ts`) for stroke/fill/pointer-events/staggered delay and the
  reduced-motion hold. Opus review of the integrated build found two more
  defects, fixed on `task/S9-fix` and not part of this entry's own outcome:
  the arcs were not concentric with the halo (finding 8: rewritten from two
  `<path>` semicircles to two `<circle>`s), and the S9.5 Active list's
  `ACTIVE_LIST_RULE` had `speaker` left at a stale `"never"` (finding 2). See
  `docs/DECISIONS.md`, 2026-09-27 (both entries).

### S9.5 A floating list of active devices

- Outcome: the card shows a floating panel on the left, open by default,
  listing the devices that are active on every floor: lights on, motion
  and contact on, TVs and media players on or playing, heaters heating,
  plugs on, and every camera (a camera is a view, not an on/off thing).
  Grouped by type, each row shows the icon and name; a tap opens
  Home Assistant's more-info. The header drags the panel inside the card
  and collapses it; position and collapsed state are kept per browser.
  `active_list: false` hides it; kiosk hides it. It updates live and says
  "Nothing on" when empty. Keyboard: rows are buttons, Enter opens.
- Test: rows for exactly the active set; a real click on a row fires
  `hass-more-info` with its entity; a real drag moves it and stays inside;
  collapsed survives a reload; hidden under kiosk and `active_list: false`;
  dark mode shot.
- Done, 2026-09-27. `src/core/active.ts` is the one place that decides
  "active" (`ACTIVE_LIST_RULE`, `activeDevices`, `groupActiveByType`),
  reusing `classOf`/`acMode` (now exported from `render.ts`) so the panel
  and the plan can never disagree — except a vacuum, deliberately narrowed
  to `"cleaning"` only; see `docs/DECISIONS.md`, 2026-09-27. Tests first:
  40 `active.test.ts` cases (including a `DEVICE_TYPES` iteration per
  CLAUDE.md finding 17), confirmed to fail against a stubbed `active.ts`
  (38/40 failed, meaningfully — the module was written just ahead of its
  test file, so this stub-and-revert stood in for watching it fail before
  the code existed); 8 new `card.test.ts` cases for the panel's DOM
  integration against a stub `hass` covering both floors of the demo
  layout, 6 of 8 confirmed to fail with the panel's render stubbed to
  `null`; 5 new `card.spec.ts` Playwright cases (row click, header drag
  clamped both corners, a drag over a device not toggling it, collapsed
  surviving a reload, hidden under kiosk/`active_list: false`), all green
  at `--repeat-each=10` (50/50). The full existing `card.spec.ts` suite
  (69 tests) still passes with no coordinate changes needed: the panel's
  default position never covers a spot an existing test clicks. Full
  suites green after the last edit: `npm run lint` exit 0; unit
  1157/1157; full Playwright suite 594 passed, 1 skipped, exit 0.
  `npm run shots` run and the panel looked at in blueprint, ha-dark and
  light (on-state and off-state, camera still listed with everything
  else off) — see the report.
- Follow-up, 2026-09-27: an Opus review of the integrated build found nine
  defects across S9.1-S9.5, five of them in this panel (empty/unavailable
  entities wrongly listed, the storage key, the position clamp only
  applying while dragging, the collapsed-panel default on a narrow card,
  and the camera row's own colour). All fixed on `task/S9-fix`; see
  `docs/DECISIONS.md`, 2026-09-27, "Opus review of the integrated Sprint 9
  build".

### S9.6 A card pinned to one room

- Outcome: a card can set `center: [x, y]` (plan cm) and `zoom_level`
  (1 = whole floor, up to 8) to focus on a room, corridor or part of a home,
  so a dashboard can hold several cards each zoomed to a different place.
  This pinned view becomes the card's own "home": the reset button,
  `fp-zoomed`, double-tap and the zoom buttons' `atFit` all read it, but
  pinch/pan/wheel still clamp against the whole floor's fit, and S9.2's icon
  scale still reads the whole floor, not the pin. Either key alone is
  honoured; a malformed `center` or `zoom_level` never throws and falls back
  to the whole floor, the same silent-fallback pattern as `icon_size` and
  `open_color` (not `zoom`/`kiosk`, which throw). The editor's View menu has
  a "Copy card view" button that writes `center`/`zoom_level` for whatever
  the editor is currently showing, against the card's own pad-60 fit; the
  Edit-card form gets matching Center X, Center Y and Zoom level fields.
  `docs/card.md`, `docs/SPEC.md`, `CHANGELOG.md` and `README.md` cover the
  feature; `docs/DECISIONS.md` has the why.
- Test: vitest maths over `pinnedView`/`sameView` (asymmetric values,
  clamping, zoom_level alone, center alone, each malformed value, icon scale
  unaffected); Playwright card tests (pinned viewBox on load, zoom_level
  alone, center alone, malformed values, pinch/wheel/reset/double-tap
  returning to the pinned view, a real click on a device inside the pinned
  view, icon scale matching a whole-floor card); Playwright editor tests
  (Copy card view writes the two YAML lines and the status line, and
  round-trips within 1cm for a same-aspect viewport); config-editor spec
  tests for the three new form fields.
- Done, 2026-09-27. Tests written first and watched fail before the code:
  the vitest maths tests failed against the original `viewport.ts` (no
  `pinnedView`/`sameView`); reverting the finished `src/card/viewport.ts`
  and `src/card/floorplan-studio-card.ts` once (via a tagged stash) failed 2
  of the 7 new `card.spec.ts` tests meaningfully (the asymmetric-pin and
  zoom_level-alone maths cases); reverting the finished
  `src/editor/editor-app.ts` once failed both new `editor.spec.ts` tests
  (locator timeout on the missing "Copy card view" button), then both were
  restored and re-verified green. All 9 new Playwright tests green at
  `--repeat-each=10` (7 card.spec.ts: 70/70; 2 editor.spec.ts: 20/20).
  Full suites green after the last edit: `npm run lint` exit 0; unit tests
  1197/1197 (`npm test`); full Playwright suite (`PW_PORT=5330`) 624 passed,
  1 skipped, exit 0. `npm run shots` run; also rendered a standalone
  side-by-side of a whole-floor card and a card pinned to `center: [650,
  200], zoom_level: 2.5` from a scratch script and looked at it: the pinned
  card shows only the kitchen at the right zoom, the same icon size as the
  whole-floor card, and the same Active panel and lit-light glow. Skipped,
  and said so: `center`/`zoom_level` were not added to the editor's
  File → Install code YAML generator, since that YAML targets one default
  whole-floor dashboard and a per-floor pin doesn't fit that generator
  cleanly.

## Sprint 10 — a friendlier entity picker (E2)

Diego, 2026-09-27: "When I connect sensors and stuff to objects in the home,
give me a filterable combo box." One increment: every entity `<select>` in
the editor becomes one reusable combo, tested, with shots looked at.

### S10.1 A filterable combo box for every entity picker

- Outcome: `<fp-combo>` (`src/editor/combo.ts`) replaces every entity-picking
  `<select>` in the editor sidebar (device entity, "Controlled by", door
  cover, room/furniture "shows the state of", room sensor, radar targets,
  and every multi-attach list — contact/vibration sensors, locks, "Link
  lights to switches" callers). Typing narrows the list live, by label,
  entity id or group (room/domain), case-insensitively, every word required
  (AND). Arrow keys move, Enter picks, Escape restores the previous value
  and closes without picking. A pick fires one `change` event and one undo
  step, matching the `<select>` it replaces; an unchanged re-pick commits
  nothing (CLAUDE.md finding 6). Left native, out of scope: the plain
  enum selects (`#ra` room kind, `#haadd`, `#vtype` device type, `#theme`,
  `#floor`) and the furniture/add-device selects in `editor-app.ts` — none
  of these picks an entity, so a filter box buys nothing.
- Deviation from the brief: a device's entity list nests by tier (In room /
  Elsewhere / Everything else) and then by the device that owns several
  entities. A native `<optgroup>` cannot nest, so the original picker gave
  each device its own optgroup inside a tier's optgroup. `fp-combo`'s groups
  are one flat level, so a device's group label now carries its tier with it
  ("In Kitchen · Kitchen light") instead of nesting two headings. See
  `docs/DECISIONS.md`.
- Test: `combo.test.ts` (vitest) covers the pure filter — label, id, group,
  multi-word AND, no match, no group. `editor.spec.ts` adds real-browser
  coverage `combo.ts`'s DOM behaviour needs: filter narrows live as you
  type; a keyboard-only pick (type, arrow, Enter) commits in one undo step;
  Escape restores the label and picks nothing; a multi-attach combo clears
  itself after adding; typing inside a combo's filter box never reaches the
  editor's own keyboard shortcuts (Backspace/Delete would delete the
  selected device). Every existing `selectOption` call site on a migrated
  field became a combo-aware read (open, type or arrow, read `.value` or
  the rendered `<li>` rows) instead, keeping every original assertion.
- Done, 2026-09-27. `combo.ts` was written before `combo.test.ts` in an
  earlier session (not test-first); the filter was confirmed to fail
  without the fix by breaking it once and watching the vitest cases catch
  it, after the fact. Every new S10.1 Playwright test was written to its own
  failing run first. Migrating `#hsens` (heater temperature sensor) to a
  combo surfaced a genuine focus-management regression, not a test
  artefact: `fp-combo` uses `delegatesFocus`, and Playwright's
  `selectOption()` on the type selector immediately after left real DOM
  focus on that native `<select>`, which is exactly what the editor's own
  `onKey` guard is designed to ignore (CLAUDE.md finding 6) — so Ctrl+Z
  silently did nothing. Confirmed as a true regression, not pre-existing,
  by running the same test against the pre-migration baseline commit in an
  isolated git worktree (passed there, with real focus on the editor host).
  Fixed by adding a real canvas click before the type change, matching
  `onDown`'s own `this.focus()` call — a realistic user action, not a
  test-only workaround. All 5 new S10.1 Playwright tests green at
  `--repeat-each=10` (50/50). Full suites green after the last edit:
  `npm run lint` exit 0; unit tests 1217/1217 (`npm test`); full Playwright
  suite (`PW_PORT=5344`) 640 passed, 1 skipped, exit 0 (read bare, not
  through a pipe — finding 14). `npm run shots` run and the editor shots
  looked at; additionally rendered the combo open and filtered, in
  blueprint and light themes, from a scratch script against the real dev
  server and looked at all four: legible text, correct contrast, the active
  row highlighted, group headings in place, in both themes.

### S10.2 Attaching a placed sensor pulls its icon off the plan

- Outcome: Diego, 2026-09-27: "When adding sensors to a door/window or any
  other object that accepts them, allow pulling them out of the plan if they
  have been manually assigned." Attaching an entity through a door's
  sensors/vibration/locks/cover, a heater's TRVs/temperature sensors, an ac's
  linked entities, or an unlinked item's attached list, in the same undo
  step: sets the attachment and removes that entity's device icon from every
  floor, if it had one. Detaching (Remove, or clearing a cover) removes only
  the attachment; the catalog entry is untouched, so the entity shows in Add
  again — decided with Diego: it does not return to the plan.
- Acceptance criteria (all met):
  - [x] Attaching a placed entity removes its icon on every floor, one undo
    step; undo restores both the icon and the attachment, redo re-applies
    both.
  - [x] Attaching a non-placed entity attaches it and removes no icon.
  - [x] Every picker still offers a placed entity, labelled "(on plan)", and
    the filter still matches it by name.
  - [x] Detaching leaves the catalog entry; no icon reappears.
  - [x] A light's `bound` switch survives its switch being pulled elsewhere.
  - [x] The status line names the entity and the door/device/item once,
    e.g. "Hall contact attached to Front door; its icon left the plan."
  - [x] `validate()` passes after every combination exercised.
- Design: `EditorState.attachEntity(entity, apply, keepDeviceId?)` is the one
  new seam — a whole-layout snapshot (like `lightFromSwitch`/`addHaEntity`),
  since the pull touches every floor, not just the current one. `apply`
  writes the attachment; `attachEntity` then strips any device whose
  `entity` matches, everywhere, sparing `keepDeviceId` (a heater/ac's own
  icon, belt-and-suspenders alongside `deviceAttachChoices` already excluding
  a device's own entity from its choices). `panels.ts`'s `multiAttachField`
  grew an optional `attach` parameter that routes the "add" pick through it;
  `vctl` (the Controls automation draft, session state, not a layout field)
  passes none and is unchanged. The single-value `dcover` field got its own
  small attach/detach split inline. Selection: a door or unlinked selection
  lives in its own array, untouched by a devices splice; a `dev` selection
  (heater/ac panels) is re-found by id after the pull, since the splice can
  shift its index — covered by a dedicated test with the entity placed
  before the heater in the array, so the index really moves.
- Test: `tests/editor/attach-pull.test.ts`, table-driven over all 8 in-scope
  fields (dsens, dvibr, dlocks, htrv, hsens, aclink, uuattach, plus dcover
  covered directly) — each case is written to fail without the fix (watched:
  `attachEntity` did not exist, all 27 new cases failed with
  `TypeError: st.attachEntity is not a function`). Per field: attaching a
  placed entity pulls it everywhere in one undo step and undo/redo restore
  it exactly (with a *second* floor also holding the icon, so a
  current-floor-only bug would fail — finding 4); attaching a non-placed
  entity removes nothing; the device being attached to never removes its
  own icon (`keepDeviceId`); the layout validates after attach and after a
  plain detach. Plus dedicated tests for `attachEntity("", ...)` (no-op),
  a `door` selection surviving the pull untouched, and a `dev` selection
  whose index actually shifts. Playwright:
  `editor.spec.ts` places the demo's unplaced `contact-garage` next to the
  Garage door, attaches it via `#dsens` with a real click at real
  coordinates (`pickEntity`), counts `g[data-x]` before and after, checks
  the door's row and the status line, Undo (restores the icon, `g[data-x]`
  count back up), Redo (removes it again), then Remove on the row — no icon
  either way, and the entity is back in `Add`. Watched fail first without
  the source change (`attached.devices.some(...)` was `true` where the test
  expected `false`). Reselecting the door with a real canvas click before
  Ctrl+Z and before Remove was necessary — undo/redo clear the selection,
  same as everywhere else in this suite (S10.1's own note on `onDown`
  refocusing the host applies here too). Green at `--repeat-each=10`
  (10/10).
- Done, 2026-09-27. `npm run lint` exit 0. Unit tests 1248/1248 (`npm test`,
  exit 0, read bare). Full Playwright suite (`PW_PORT=5350`): 643 passed, 1
  skipped, exit 0. New unit tests (31) and the new Playwright test at
  `--repeat-each=10` (10/10) all green. `npm run shots` run; the editor
  shots looked at — no visual change, this task touches only `panels.ts`,
  `state.ts` and `editor-app.ts`'s wiring, no stylesheet or `render.ts`.

### S10.3 A triggered vibration sensor turns its door red, solid, on contact/vibration/crash

- Outcome: a door whose `vibration` sensor is `on` renders the same colour as
  an open contact (`--fp-open-door`, so `open_color` still applies) with the
  same pulsing alert line, but the door itself stays solid — dashed keeps
  meaning "open" alone. A door that is open and vibrating at once stays
  dashed (open wins the dash) and shows exactly one alert line, not two. A
  contact or vibration sensor attached to a door, not placed as its own
  device icon, now shows on the Active panel under the door's own name,
  deduped against any copy placed as its own icon; tapping that row opens
  the sensor's own more-info.
- Test: `render.test.ts` covers vibration → `alarm` not `open` (on, off,
  unavailable, unknown, no state), contact → `open` not `alarm`, both at
  once → both classes and exactly one `door-alert` line, and multiple
  vibration sensors on one door (any one `on` is enough). `active.test.ts`
  covers the new attached-sensor rows: contact on/off, vibration, exclusion
  when unavailable/unknown/absent, dedup against a placed icon, and a door
  with both a contact and a vibration sensor producing two rows. Two "Opus
  review CSS pair" `editor.spec.ts` tests assert the real computed stroke —
  solid in every theme, still dashed when open and vibrating together — plus
  a third that overrides `--fp-open-door` on `renderFloor`'s own
  `g[data-theme]` (the nearest ancestor that redeclares the token, closer
  than the svg) and checks the override reaches a vibrating door's stroke.
  `card.spec.ts` adds the active-panel row and its more-info tap, with a
  real `page.mouse` click at the row's coordinates. `npm run shots` gained a
  ground-floor-only "vibrating" state (blueprint and light themes, mirroring
  the existing "night" shot), added to `scripts/shots.mjs`'s runtime
  `monLayout` clone rather than to `demo/layout.json`, whose v1 fixture
  predates vibration sensors and is compared byte-for-byte against the v2
  migration output in `migrate.test.ts`.
- Done, 2026-09-27. Test-first throughout; each new test was watched fail
  first (the render tests against the class/line logic reverted once, the
  CSS-pair tests against the rule commented out). The CSS-pair tests ran at
  `--repeat-each=10`, the card tests at `--repeat-each=5`, both clean.
  `npm run shots` run and the ground-floor vibrating shot looked at in both
  themes: the door renders solid red, distinct from the dashed red of the
  existing "open" shot, and the Active panel lists the vibration row. See
  `docs/DECISIONS.md` for why solid, not a new dash pattern.

### S10.4 Tapping an object with more than one entity opens a chooser, not a guess

- Outcome: a pure `entitiesOfDevice`/`entitiesOfDoor` (`src/core/attachments.ts`)
  lists every entity a gesture on a device, a door or an unlinked appliance
  could mean — the object's own `entity` first when it has one, then its
  type's own attachment fields (a door's `cover` first among these, then
  `sensors`/`vibration`/`locks`; `trvs`/`tempSensors` for a heater, `linked`
  for an ac, each `targets` pair's x/y for a radar), then any `attached`
  list, deduplicated. Exactly one still opens more-info directly, unchanged
  from before this sprint. Two or more opens a chooser dialog in
  `floorplan-studio-card.ts` (`.fp-chooser-dialog`), naming the object and
  listing every entity by its Home Assistant `friendly_name` or its id;
  picking one fires `hass-more-info` and closes the dialog. The dialog
  follows the existing cover/vacuum conventions (one at a time, focus on
  Cancel, Escape closes, `role="dialog"`/`aria-modal`), plus one addition:
  a click on the backdrop outside the dialog also closes it. A light's
  `bound` switch, a light's `motion` link and a person's `room` sensor are
  deliberately never listed; see `docs/DECISIONS.md`.
- Which gesture reaches the chooser, after the S10.3 review below: a device
  that toggles (heater, ac...) opens the chooser on a plain **tap** when it
  names more than one entity, no longer toggling — a **long press** on it
  opens more-info for the device's own entity alone. A device with no
  toggle (camera, radar, person...) and a non-cover door are unaffected: a
  plain tap alone resolves to more-info or the chooser, no long press
  involved (never had one). A door with a `cover`: a tap always opens the
  confirm dialog first (S2.7, unchanged); a **long press** opens the
  chooser instead, `entitiesOfDoor` now naming the cover entity itself as
  well. An unlinked appliance (S4.25) has no toggle and no long press: a tap
  alone resolves its `attached` list.
- Test: `attachments.test.ts` (21 tests) iterates every `DEVICE_TYPES`
  member (finding 17) plus a dedicated case per type's own attachment field,
  the `light.bound`/`light.motion`/`person.room` exclusions, dedup, an
  `Unlinked` object with no own `entity`, a malformed-layout case per
  function (finding 1: non-array attachment fields never throw), and (added
  by the S10.3 review) a door's `cover` entity appearing first in
  `entitiesOfDoor`'s list. `actions.test.ts`'s S10.4 describe block covers a
  radar or door with two attachments opening the chooser, one (after dedup)
  opening plain more-info, a light with `bound` still opening plain
  more-info (never the chooser), and a pointercancel abandoning a would-be
  door chooser tap; three further describe blocks, added by the review,
  cover the tap-opens-chooser/hold-opens-own-more-info split on a toggling
  device, a cover door's hold opening the chooser (cover included, and the
  one-cover-only case opening plain more-info), kiosk mode starting no hold
  timer on a cover door, and an unlinked appliance's tap resolving one
  entity to more-info, several to the chooser, none to nothing, plus its own
  pointercancel and hit-test-via-inner-element cases. `card.spec.ts` gained
  eleven tests in the initial S10.4 pass (finding 3: real `page.mouse` taps
  at real coordinates) and eleven more in the S10.3 review: a heater with
  two TRVs opens the chooser on tap and more-info on hold (was the other
  way around); a cover door's hold opens the chooser with the cover entity
  among its rows, the cover-only case opens plain more-info, and kiosk mode
  starts no hold timer at all; four cases for an unlinked appliance's
  `attached` list (two entities, one, none, and a `getComputedStyle` check,
  finding 18, that its icon's painted children still accept pointer events).
- Done, 2026-09-27 (S10.4), reviewed and corrected the same day (the "S10.3
  review" fixes above — Opus's review of the finished S10.4 build, landed
  as one more commit on this same branch rather than a new task number). Not
  strictly test-first for the original S10.4 pass (finding 5):
  `attachments.ts` and the `actions.ts` changes were written in the same
  pass as their unit tests. Compliance with finding 4 (a
  test must fail with the feature removed) was verified twice: once for the
  original S10.4 build (a stash-equivalent isolation of the changed files,
  restored without ever running bare `git stash`, showed 10 of 11 new
  `card.spec.ts` tests fail, the 11th predating the feature), and again for
  each of the three S10.3 review fixes individually — `actions.ts` copied
  aside, one fix reverted at a time, `actions.test.ts` run, the file copied
  back — each reverted fix failing exactly the tests written for it (2, 2,
  then 3 failures) and nothing else. All new and changed `card.spec.ts`
  tests ran clean at `--repeat-each=10` (180 runs, 18 distinct tests, no
  flake). Full suites green: 1268 unit tests, 665 Playwright tests + 108 for
  a targeted `card.spec.ts` rerun (1 pre-existing skip, unrelated), lint and
  `tsc --noEmit` clean.

### S10.6 A door's sensor/vibration/lock picker is catalog-only, missing entities never placed

- Outcome: field bug found live — a Yale Linus lock existed in Home
  Assistant as `lock.*` and never showed in the front door's "smart locks"
  dropdown. `doorAttachChoices` filters `layout.catalog` only; nothing ever
  puts a lock's catalog entry there except placing it as its own icon on
  the plan first, a round trip a switch bound under a light never needs
  (`lightFromSwitch` catalogues the derived light with no icon step).
- Acceptance criteria (all met):
  - [x] `doorAttachChoices` (sensors/vibration/locks) also offers HA
    entities of the matching type that are neither placed, catalogued nor
    attached (`unplacedHaEntities`), via a new private
    `unattachedHaChoices`, shaped as a placeholder `CatalogEntry` the same
    way `controlsChoices` already does for HA groups.
  - [x] `attachEntity` creates the real catalog entry for such an entity at
    pick time, in the same undo step as the attachment, so it has a proper
    name instead of falling back to its raw entity id, and undoing the
    attach removes both together.
  - [x] `coverChoices`, `deviceAttachChoices` and `unlinkedAttachChoices`
    share the same catalog-only gap and are explicitly NOT fixed here — a
    separate task, scoped narrower to what was actually reported.
- Test: `tests/editor/state.test.ts` — two new cases, written to fail first
  (watched: both failed before the fix, `doorAttachChoices` returning `[]`
  for an uncatalogued lock and the catalog entry missing its name after
  attach; reverting just `src/editor/state.ts` and rerunning reproduced
  both failures, restored after). Full suite green after: `npm run lint`
  (0), `npm test` (1321 passed), `npx playwright test` (668 passed, 1
  skipped, unaffected baseline).

### S10.5 An attached entity is not offered in Add

- Outcome: field bug from S10.2 — attaching a placed sensor to a door,
  heater, ac or unlinked item pulls its icon off the plan (S10.2), but the
  entity still showed in Add (and every other "place this entity" list),
  because those lists only ever subtracted `placedEntities`, never checked
  whether the entity was attached elsewhere. A user could place a second
  icon right next to the door that already reads the sensor.
- Acceptance criteria (all met):
  - [x] A new core helper, `attachedEntities(layout)` (`src/core/bind.ts`,
    exported via `src/core/index.ts`), collects every entity named in a
    door's `sensors`/`vibration`/`locks`/`cover`, a device's
    `trvs`/`tempSensors`/`linked`, or an unlinked item's `attached`, across
    every floor. Never throws on hostile input (a non-array list, a
    non-string member, a floor missing a field).
  - [x] `unplacedCatalog` subtracts it, same as `placedEntities`.
  - [x] Every other list that offers an entity for placing also excludes it:
    `unplacedHaEntities` (and `placeableInArea`, which is built from it),
    `placeableDevicesInArea` (S8.1 Place popup), `unplacedDevicesInArea`
    (room "Add device from &lt;area&gt;" menu), `addCandidates` (Add > Device).
  - [x] `availableEntities` (S6.7, the File > Export snapshot) marks an
    attached entity `placed: true` too — an agent reading the exported file
    must not place it either.
  - [x] A light's `bound` switch and `motion` link, a person's `room`
    sensor and a radar's `targets` pairs are explicitly NOT attachments:
    none of them goes through `EditorState.attachEntity`, none of them ever
    loses its own icon, so each stays independently placeable exactly as
    before.
  - [x] Detaching (Remove on the row) makes the entity show in Add again —
    S10.2's own promise, unchanged and covered by both a unit test and a
    Playwright test.
  - [x] The attach pickers themselves (`doorAttachChoices`,
    `deviceAttachChoices`, `unlinkedAttachChoices`, `coverChoices`) are
    untouched — they already handle "attached elsewhere" their own way.
- Design: one set-builder, `attachedEntities`, reused everywhere a set of
  "already placed" ids was being unioned with "already attached" — each call
  site builds `new Set([...placedEntities(l), ...attachedEntities(l)])` (or,
  for `availableEntities`, ORs the two membership checks) rather than
  threading a new parameter through `deviceRows`, keeping the diff to the
  handful of lines that decide "offered or not" in each function.
- Test: `tests/core/bind.test.ts` — table-driven over every attachment
  field (door sensors/vibration/locks/cover, device trvs/tempSensors/linked,
  unlinked attached), each case written to fail without the fix (watched:
  reverting `src/core/bind.ts`/`ha.ts` to the pre-fix versions and rerunning
  failed 19 tests across `bind.test.ts`/`ha.test.ts` before the fix was
  restored); plus dedicated cases proving `bound`/`motion`/`room`/`targets`
  are NOT counted, and hostile input (a bare number where a list was
  expected, a non-string list member, `__proto__`-keyed floors) never
  throws. `tests/core/ha.test.ts` gets a new "S10.5" describe covering
  `placeableDevicesInArea`, `unplacedDevicesInArea` and `addCandidates` for
  both a device-less attached entity and one grouped under an HA device.
  Playwright: `editor.spec.ts` attaches the demo's catalogued, unplaced
  `contact-garage` to the Garage door through `#dsens` with a real click at
  real coordinates, opens Add and checks it is not listed, removes the
  attachment and checks Add lists it again — watched fail first (reverting
  the source made the "not offered while attached" assertion see the row
  where it expected none), green at `--repeat-each=10` (10/10).
- Done, 2026-09-27. `npm run lint`, `npm test`, and the full Playwright
  suite all read bare, `$?` checked on its own line — see the report for
  exact counts and exit codes.

## Sprint 16 (0.18.0): car, camera thumbnail, vacuum path

Diego, 2026-10-06. Four items. Each task starts with its failing test (CLAUDE.md findings 4, 5, 10, 16). Order: S16.1 car, S16.2 car at home or away, S16.3 camera thumbnail, S16.4 vacuum path research, then S16.5 if the research says yes. Sprint review by Opus once integrated.

- [ ] S16.1 A car you attach things to. Today `car` is an unlinked type and a furniture symbol with no state. It becomes a device that takes an `attached` list, as a speaker does: doors and windows (`binary_sensor`, `lock`), engine or ignition, battery level, charging, fuel, range, locked, plus the `device_tracker`. Add > Unlinked device > Car, the panel offers a car's entities first, the popup and tap open the chooser when it has several (`moreInfoOf`), the Active list shows it while the engine runs or it charges. Acceptance: a car with five attached entities lists them in the chooser; a door open draws the alert colour on the car; a layout with no car is unchanged; `validate` never throws on a car with junk attachments (finding 1); every `DEVICE_TYPES` and `NO_TOGGLE` decision for it is written down (findings 17, 20).
- [ ] S16.2 Home and away by position. One attached `device_tracker` (or the car's own) decides: `home` draws the car where it is parked on the plan; any other state draws it away, faded to 35 % with the away mark, as a person is (S7.8), and the popup names the zone. A tracker with GPS and no zone state: home when inside the layout's `home` zone radius, otherwise away (assumption: HA's own `home` state is used first, GPS only when it is missing). Acceptance: states `home`, `not_home`, a zone name, `unavailable`, no state, each drawn and tested in 2D, 2.5D and 3D; the car is never moved on the plan by GPS.
  Superseded 2026-10-17 by Sprint 35 (`docs/specs/car-s35.md`): S16.1 and S16.2 were never built; the car is now the
  furniture piece, and the GPS fallback is dropped (Home Assistant resolves zones itself).
- [x] S16.3 Camera thumbnail. A small live picture floats beside each camera icon, in 2D, 2.5D and 3D. View menu (studio and card option `camera_thumb`): Off / On, Size (small, medium, large), Position relative to the camera (above, below, left, right). Default off. Source: the camera's `entity_picture` through Home Assistant's own authenticated proxy, refreshed on an interval that the card pauses while the tab is hidden. No third-party request, no stored image, and a failed load draws nothing, not a broken icon (finding 9: no runtime network beyond HA). Acceptance: real-pointer tap on the thumbnail opens the camera's more-info; with the option off no image request is made; the thumbnail stays inside the card; `shots` for both themes (finding 16). Privacy: doc images use the demo camera with a stub picture only.
- [x] S16.4 Vacuum path, research first. Done 2026-10-21: NO, no core integration exposes a path and position is a plain attribute only on Dreame custom (see DECISIONS 2026-10-21). Roborock, Dreame and Roomba differ: in Home Assistant core none exposes the path as coordinates; the map is an image entity or a camera, and Dreame's custom integration puts a path on its map camera. Task: write down, per integration, which entity or attribute carries position and path, from its docs and a real example state (Diego's HA, read only), and what we can draw. Output: a note in `docs/DECISIONS.md` and a yes or no for S16.5. Not coded before that.
- [x] S16.5 Not built: no usable data (see DECISIONS 2026-10-21). Draw the path, if S16.4 finds usable data. A polyline over the plan, in the vacuum's own colour, clipped to the room, new points while it cleans, cleared when it docks; a map calibration (two points) if the data is in the robot's own frame. Spec and acceptance written after S16.4.

Choices confirmed by Diego, 2026-10-06 (defaults accepted): whether the car keeps its furniture symbol when unlinked [yes, the symbol stays for a plain drawing]; whether thumbnails refresh every 10 s [10 s, configurable].

## Later, not planned

- A custom car card (a vendor's own Lovelace card) in a popover on the car tap. Design in `docs/specs/car-s35.md` C11: a
  `car_cards` map in card YAML, created through `window.loadCardHelpers`, shown in the card's own sheet. Not now.
- Vacuum position from an integration that exposes coordinates (none of the common ones does today).
- Per-room presence heat map over a day.
- Import from ha-floorplan SVGs.
- Multiple layouts (several houses).

- ~~Export entity catalog, for an agent placing devices.~~ **Done as S6.7**
  (2026-09-24): `Layout.available` (`src/core/schema.ts`), built by
  `availableEntities()` (`src/core/ha.ts`), baked directly into File → Export's
  own download when `hass` is connected — not a separate button, and not part
  of Save or the live editor state. See `docs/DECISIONS.md` for why the
  earlier "keep it separate, not in `layout.json`" idea (below, struck
  through) was reversed.

## Sprint 11 — rooms own their sensors (E3)

Spec: `docs/specs/room-sensors.md`. Built 2026-10-04 (S11.1 to S11.4; S11.5 open).

- S11.1 Core: `Room.temps/humidity/motion`, validate, render readout under
  the room name, room motion perimeter and pulse from `motion`. Test: each
  acceptance criterion 1, 2, 7 fails with the feature removed.
  Done, 2026-10-04. Tests in `tests/core/room-sensors.test.ts`, a computed-style
  pair in `tests/editor/walls-doors-motion-css.spec.ts` (it caught a reduced-motion
  rule with too little specificity). `npm run shots` has a `roomsensors` set.
  Choices in `docs/DECISIONS.md`.
- S11.2 Editor: three room pickers, "Attach to room" on a loose sensor.
  Criteria 3, 4. Both surfaces draw through `renderFloor`.
  Done, 2026-10-04. Tests in `tests/editor/room-sensors.test.ts` and
  `tests/editor/room-sensors.spec.ts`; room lists count as attached in
  `tests/core/bind.test.ts`. Choices in `docs/DECISIONS.md`.
- S11.3 Card: tap a room selects it; the left panel's room section, rows that
  act. Criterion 5. Real-coordinate Playwright tests.
  Done, 2026-10-04. Tests in `tests/core/room-info.test.ts` and
  `tests/card/card-room-select.spec.ts`. Choices in `docs/DECISIONS.md`.
- S11.4 Card: expandable device info from `hass.devices`. Criterion 6.
  Done, 2026-10-04, with S11.3 (same panel, same specs).
- S11.5 Docs, schema reference, prompts/SCHEMA.md, studio-and-card table,
  review.
  Docs done, 2026-10-05 (closed in S12.6): `docs/schema.md` and the card guide's
  studio-and-card table already had the room `temps`/`humidity`/`motion`;
  `prompts/SCHEMA.md` now has them too. The Sprint 11 review is folded into the
  Opus review of Sprint 12.

## Sprint 12: real 3D view in the card (E4)

Spec: `docs/specs/real-3d.md`. Proposed 2026-10-05.

- S12.1 Remove 2.5D from the editor: view select, tilt, walls mode, preview
  note, view-memory `mode`. Card untouched. Test: each editor 2.5D test is
  moved to the card or deleted, with the count in the report; a stored
  `"2.5d"` opens 2D. Increment: a simpler editor.
  Done, 2026-10-05. Tests: `tests/editor/no-25d.spec.ts` (3),
  `tests/editor/view-memory-flat.test.ts` (6) written first and failing.
  Of the old editor 2.5D tests, 4 moved to the card (`tests/card/oblique-css.spec.ts`,
  `device-solids-css.spec.ts`), 27 deleted (each one drove the editor preview; the
  card has its own spec for the same render), the rest edited to flat only. Choices in `docs/DECISIONS.md`.
- S12.2 `src/core/scene.ts`: raw solids in cm from the layout, using
  `heights.ts`. Tests: demo numbers, a gap for each door and window, every
  device and furniture kind iterated, hostile layout. Increment: pure core,
  no UI.
  Done, 2026-10-05. 30 tests in `tests/core/scene.test.ts` (every DeviceType,
  FurnitureSymbol and RoomKind iterated; 5000 furniture; hostile floors).
  Choices in `docs/DECISIONS.md`. No CHANGELOG line (no user-visible change).
- S12.3 Spike, then the card's 3D option: can the chunk sit beside the card
  file or must it be inlined (gate K). Static scene, orbit, zoom, pan, theme
  tokens, WebGL fallback, dispose on disconnect. Increment: look at the house
  in 3D.
  Done, 2026-10-05. Chunk beside the card works (gate K): card 296271 -> 310732
  bytes (90818 -> 95581 gzip, +4763), chunk `floorplan-studio-3d-<hash>.js`
  856137 bytes, 182.8 KB gzip. 11 Playwright tests in `tests/card/card-3d.spec.ts`,
  unit tests for mesh, orbit and palette. Wall corners now closed in scene.ts.
  Choices in `docs/DECISIONS.md`.
- S12.4 Picking: ray to room and device, tap, hold, room panel, drag is not a
  tap. Real `page.mouse` coordinates, `--repeat-each=10`.
  Done, 2026-10-05. Part A: walls mode, closed T-joints, framing beside the
  list. Part B: pick.ts, device balls, ring, taps through `bindDeviceActions`
  `resolve`. 15 unit tests for the picker (5000 furniture), 12 Playwright tests
  in `tests/card/card-3d-pick.spec.ts` (120 runs at `--repeat-each=10`, all
  green after a test pause for the double-tap window), 4 for part A. Totals:
  vitest 2456, Playwright 916, pytest 30. Choices in `docs/DECISIONS.md`.
- S12.5 Live state: lamp light per room, open doors and windows, heating,
  room motion edge, readouts and icons as an HTML overlay.
  Done, 2026-10-05. `core/live.ts` (`liveOf`) hands the chunk plain JSON from
  the 2D helpers; the chunk gains `light.ts`, `ring.ts`, `fx.ts`, `overlay.ts`.
  19 Playwright tests in `tests/card/card-3d-live.spec.ts` (190 runs at
  `--repeat-each=10`, all green with 2 workers on a quiet machine), plus unit
  tests for live, light, ring, pick and palette. Sizes: card 98690 gzip
  (+7872 over the pre-3D 90818, over the 5 KB goal), chunk 199927 gzip.
  Totals: vitest 2490, Playwright 935 (1 skipped), pytest 30. Choices in `docs/DECISIONS.md`.
- S12.6 Floors, performance budget (criterion 9, 60/30 fps), docs, Opus
  review. The card keeps 2.5D as its low-power view.
  Done, 2026-10-05 (the Opus review is still to do). Size: `buildScene` and `liveOf` moved
  into the chunk (injected helpers, `core/three-deps.ts`), and a build plugin
  (`scripts/trim-three.mjs`) swaps three's WebXR, environment and shadow-map classes for
  stand-ins. Card 98690 -> 94341 gzip (+3561 over the pre-3D 90780, goal +5120),
  chunk 199927 -> 190424 (goal 200000); guarded by `tests/card/size-budget.spec.ts`.
  Floors: below dimmed at their real height, above not drawn, azimuth and polar kept
  on a switch (`Orbit.reframe`), 21 switches leave three's geometry count where 2 did
  (`tests/card/card-3d-floors.spec.ts`, 5 tests). Performance and hostile layouts:
  `tests/card/card-3d-perf.spec.ts`, 12 tests, 120 runs at `--repeat-each=10` green; none needed a
  code change. Choices in `docs/DECISIONS.md`.
- 3D fixes (task/3d-fixes), after the field report on 0.14.0: one floor at a time (the dimmed stack and its plumbing
  removed), icons held under the wall top, panning by middle button and by Space plus a drag. Done, 2026-10-05. The
  report's walls item was a data error in the layout, so `cut.ts` did not change. Tests: `tests/card/card-3d-pan.spec.ts`
  (8), `tests/card/card-3d-icons.spec.ts` (1), `tests/card/card-3d-floors.spec.ts` (one-floor test), 4 in
  `tests/core/scene.test.ts`. Choices in `docs/DECISIONS.md`.
- Sprint 12 review fixes: chunk retry, lost-context recovery, draw guard, coordinate bound, nest budget, test hook
  compiled out of the shipped build, narrow-card inset, ring disposal, debug lines. Choices in `docs/DECISIONS.md`.
- S13 (task/3d-textures-light): floor textures in 3D and the lamp's light on the walls of its own room. Done, 2026-10-05.
  Textures: a room's or tread's top face wears its texture, same size, turn and scale as 2D (`src/card/three/tex.ts`,
  `textureTile` in core handed over through `three-deps.ts`); flat colour until the tile is ready; textures freed on a
  floor switch and on `dispose()`. Light: an additive patch per lamp on the inside faces of its room, reach 300 cm,
  clipped to the drawn height (`glow.ts`, `light.ts`). Tests: `tests/card/three-glow.test.ts`, `three-tex.test.ts`,
  `tests/card/card-3d-tex-glow.spec.ts` (12, `--repeat-each=10` green). Sizes: card 94700 gzip (budget 95900), chunk
  193252 (budget 200000). Choices in `docs/DECISIONS.md`.

## Open doorway (small task, 2026-10-05)

- `task/open-door`, off `task/slit-window`. "To doors add as door type: open and do not draw the door." New `DoorKind`
  `open`: a door's cut, nothing drawn; keeps name, sensors, vibration, locks, cover and live state. Add, Openings, Open
  doorway, and the wall menu. Tests first: `tests/core/open-door.test.ts`, `tests/editor/open-door.spec.ts`,
  `tests/card/open-door.spec.ts`. Choices in `docs/DECISIONS.md`.

## Slit window (small task, 2026-10-05)

- `task/slit-window`. "To the window type add a slit window, configurable width but only 60 cm high, starting from the ceiling."
  New `DoorKind` `slit`: default 60 high, head at the ceiling of its own wall (`doorSpan(door, ceiling)`, `doorCeiling`),
  glass in 2.5D and 3D, a window in every other respect, a thin band in 2D, Add, Openings, Slit window in the editor.
  Tests first: `tests/core/slit.test.ts` (25), `tests/editor/slit.spec.ts` (6), `tests/card/slit.spec.ts` (2).
  Choices in `docs/DECISIONS.md`.

## Sprint 14 (0.16.0): interaction and polish

Spec `docs/specs/card-polish-and-light.md`, items 1-12. Order and one outcome each, tests first:
- [x] S14.1 Rename "slit window"; slit head 40 cm under the ceiling (items 1, 2). Core + editor. `task/S14.1`: the door type select reads "slit window" (the other labels already did), `SLIT_HEAD_GAP` = 40 in `heights.ts`, sill 150 and head 210 on 250.
- [x] S14.2 Tap popup, hover name, confirm-OFF, live values, light controls (items 3, 4, 5, 17, 18; item 6 siren is a separate task). Card, both views. Raise the size budget first.
- [x] S14.3 Effect size per device, editor field (item 7). Schema optional field, 2D and 3D. Done on `task/S14.3` (also item 6: a siren's louder rings). Tests: `tests/core/effect-size.test.ts`, `tests/card/effect-size-css.spec.ts`, the 3D block in `tests/card/card-3d-tex-glow.spec.ts`, `effect size:` in `tests/editor/editor.spec.ts`.
- [x] S14.4 View memory per floor, 2D and 3D (item 8). `task/S14.4`: `FloorView` list in `view-state.ts`, `Orbit.state/restore`, `View3D.camera/setCamera/onCamera`, the card stashes and applies on a floor switch. Tests: `view-state.test.ts`, `three-orbit.test.ts`, `card-view-memory.test.ts` ("per floor"), `card-view-memory-3d.spec.ts`.
- [x] S14.5 Open doorway alert band (item 9), lower presets (item 10), low and cutaway wall height (item 11).
- [x] S14.6 Active list and Room panel by collapsible category (item 12).
- [x] S14.8 Plug colour by power (item 24). `task/S14.8`: `powerHeat`/`heatRange` in `core/power.ts`, `--fp-heat` from `deviceMarkup`, card options `plug_heat_from`/`plug_heat_to`. Tests: `tests/core/plug-heat.test.ts`, `tests/card/plug-heat.spec.ts`, `plug_heat` in `tests/card/config-editor.spec.ts`.
- [x] S14.7 Room scenes (item 19). Done on `task/S14.7`: `src/core/room-scenes.ts`, `src/card/room-scenes-ui.ts`, `src/editor/room-scenes-ops.ts`, the Scenes section of the Room panel. Tests: `tests/core/room-scenes.test.ts`, `tests/editor/room-scenes-ops.test.ts`, `tests/card/card-room-scenes.spec.ts`, `tests/editor/room-scenes.spec.ts`.
Sprint review by Opus once the integrated build is done; then release 0.16.0 on Diego's yes.

## Patch 0.16.3: stale panel guard

- [x] P1 "Reload to finish updating" (Diego picked it, 2026-10-06). Twice a cached old panel looked like a crash after an update. The panel gets the installed integration version from the server (`panel.py` already versions its URLs) and compares it with its own build version; on a mismatch it shows a banner with a Reload button, and never edits or saves while the banner shows. Acceptance: a matching version shows nothing; a mismatch shows the banner and Reload calls `location.reload()`; the studio refuses Save while stale. Test first (unit for the compare, panel test for the banner).

## Sprint 15 (0.17.0): light

Items 13-15. Needs a short design pass first (S15.0: visibility-polygon maths in core, tested against walls and gaps).
- S15.1 Core light maths: gaps, visibility polygon, light map per floor.
- S15.2 3D: light from the device, passing gaps.
- S15.3 Daylight from `sun.sun`, card option. Extended 2026-10-06 (Diego): the sun comes from the right side. Split in four tasks, each with its own failing test:
  - S15.3a `north` in the studio: View, North (number field, 0-359) and a compass rose drawn by `renderFloor` in editor and card, turning with `rotate`; draggable in the studio; one undo step; validated as today. Acceptance: with `north: 90` the rose's N points right; a drag sets it; undo restores.
  - S15.3b Pure core `sunDir(azimuth, elevation, north)` giving the plan-space direction and slope; tests at the four compass points and with `north` 0, 90, 270 (asymmetric values), below-horizon and missing attributes return null.
  - S15.3c 3D: the scene's sun light uses `sunDir`; a south window on a south-facing plan lights its floor at noon and not at 02:00 (pixels, finding 16); null falls back to today's fixed daylight.
  - S15.3d 2D: the same as a soft wedge through windows and openings, drawn by `renderFloor`; card option `sun_light` (default on).
- S15.7 Studio panel sections fold (Diego, 2026-10-06). In the right-hand selection panel the sections Room (Identity and Appearance), Sensors, Scenes and Home Assistant become `<details>`-style folds that start collapsed; Danger stays always visible. Open or closed is kept per section for the session (not in the layout, not an undo step). Assumption to confirm: Identity is folded too, since "room" was in his list. Acceptance: a fresh selection shows only headers; a click opens one; the state survives selecting another room; keyboard works (button, aria-expanded).

Added 2026-10-06 (Diego's picks): S14.2 also does items 17-18 (live values, light slider); S14.7 room scenes (item 19);
S14.8 plug colour by power (item 24); S15.3 also the evening tint (22); S15.4 open leaf, sash and 3D alert band (20);
S15.5 top view and frame a room (21); S15.6 blob shadows (23). Not taken: room master switch, keyboard navigation.

## Sprint 18 (0.19.0): field report on the scene designer and furniture

Source: Diego's notes after 0.18.0, 2026-10-07. Each task: one outcome, one failing test first. Proposed, not yet approved.

### Sprint 18a: scene designer fixes (small, ship first)
- S18.1 A saved scene shows. Reproduce "I added a scene but it won't show" (list, card, or both), then fix. Find the cause before the fix.
- S18.2 Restore puts a light back off. `itemFromState` keeps `off` as a state, and `restoreScene` sends `turn_off` for it. Today a light that was off came back white.
- S18.3 Colours from a picture returns up to six colours, not four. Check `dominantColours` k and the 64 px sample.
- S18.4 Scenes drop climate (TRV) and gain cover (curtains) as a first-class device with an open/closed/position field. Climate stays valid in old files.
- S18.5 "Also offer" gets a plain label and a one-line hint. Today nobody can tell what it does.
- S18.6 New scene button is the primary button. A spacer line under it. Devices, automations and the rest move into their own foldable section.
- S18.7 Popups open centred in the viewport and never cut off, whatever the side bar length. Place popup and scene designer both.

### Sprint 18b: furniture that reads
- [x] S18.8 Furniture is filled, in theme colours, not an outline. A test iterates every furniture kind (finding 17).
- [x] S18.9 An active furniture item (TV, speaker) takes the ON colour, with waves.
- [x] S18.10 Speakers and TVs are easy to grab: bigger hit area, `closest("g[data-x]")`, real-mouse test.
- [x] S18.11 Adding a connectable device (speaker, TV, computer) creates it as furniture directly, movable.
- [x] S18.12 A connected speaker or TV gets its own colour. Connected = the piece has an entity (Diego, via the coordinator).
- [x] S18.13 Computer drawn as a desk with case, monitor and keyboard.
- [x] S18.14 Device type menu: popular types on top, a separator, the rest A to Z. Adds `alarm` and `siren` as choosable types. `isSiren` already keys on the entity domain; the type must agree.

### Open questions
1. S18.1: where does the scene not show: the room's scene list in the editor, or the card?
2. S18.12: "connected" means what? Playing, or grouped, or only the one the card tracks?
3. S18.14: which types are "popular"? Proposal: light, switch, motion, door, temperature, speaker, tv.

## Sprint 19: clean-up after 0.19.0

Each task: one outcome, one failing test first, one commit. Branch `task/s19-cleanup`.
- [x] S19.A Garden house floor missing in 3D. Not reproduced on the demo, but eight variants failed (a shed more than 30 cm over the border, half over, turned, bigger than the garden, across an L notch, crossing like a plus, two copies of one outline): neither room lifted, two fills at one height. Rule is now overlap, not corners: a room sits one step above the highest bigger drawn room it overlaps (Opus review: a count was not transitive, and zones counted).
- [x] S19.B `roomSummary` passes the plugs map to `pieceOn`, as `render.ts` does.
- [x] S19.C Look at siren, alarm, linked tv/speaker/computer pieces in `npm run shots`; fix what is wrong. Nothing visibly wrong; added a pin for the one state the shots do not draw (speaker piece `on`, not playing).
- [x] S19.D SPEC and README: siren, alarm, linked pieces, grouped type menu.
- [x] S19.E1 Kiosk popup closes on Escape. Not reproduced: a kiosk popup with no button and a pointer off the card still closes on Escape (a click focuses the card, which then owns the keys), in 2D and 3D. Pinned with a 2D spec; no source change. A real wall tablet may differ; needs Diego's description.
- [x] S19.E2 A stale tooltip goes when its target changes or leaves.
- [x] S19.E3 The card honours `layout.colors` as the editor does.
- [x] S19.E4 `temp` joins `NO_TOGGLE`.
- [x] S19.E5 Camera cone clip. Done as S21.1 (2026-10-22 note). Was skipped here: the cone markup is pinned by regexes in tests/core/render.test.ts, a CSS `url(#id)` clip does not cross the shadow DOM, and it was not asked for as a fix. Needs a decision.
- [x] S19.E6 Remove unused scene writers (`addScene`, `renameScene`, `addSceneItem`, `removeSceneItem`, `setSceneItem`); their tests now go through `saveScene`.
Not in this sprint: car in 3D/2D, old worktree clean-up.

## Sprint 20: floor select and All off (card)

Diego, 2026-10-07: "when selecting a room, in the menu, lights, add an 'All Off' button. Allow selecting the floor (clicking on the floor pill name) same as rooms; doing so loads the side menu." Card only; branch `task/s20-floor-select`. Each task: one outcome, its failing test first.
- [x] S20.1 All off in the room panel. One `light.turn_off` over the lights of the room whose own entity is on (`presetCalls`, the scene preset's builder); a lamp lit only by its bound relay is not a target. Hidden when none is. Accessible name "Turn off all lights in <name>". Test: real clicks, a stub `callService`, exact call; lamp off, relay-bound lamp, plug not in it.
- [x] S20.2 Select a floor from its pill. The pill shows the floor as before and opens the same side panel on a floor summary (`floorSummary`, one builder with `roomSummary`): lights on, devices, sensors, doors over every room. All off acts on the whole floor. A room pick replaces it; Escape, the empty plan, the x and the pill again clear it; a `hass` update keeps it; `setConfig` clears it. `aria-pressed` still marks the floor shown; `aria-expanded` and the class `fp-floor-picked` mark the floor selected. With `active_list: false` a pill only switches. Opus review fixes done 2026-10-07.


## Sprint 21: open items

Branch `task/s21-open-items`. Each task: one outcome, its failing test first.
- [x] S21.1 Camera cone clip (was S19.E5). The cone stops at the walls of the room its camera stands in; a camera in no room keeps the free cone. An inline `<clipPath>` in the same svg, named by a `clip-path` attribute on the cone, so it resolves inside the card's shadow root and the editor's. Tests: unit (id, polygon, transform round trip, 2.5D lift, no-room, ids), a Playwright pixel check that fails without the clip. The two pinned snapshots and one regex were changed on purpose.
- [x] S21.2 Humidity, motion, contact and vibration join `NO_TOGGLE`, as `temp` did in S19.E4. A test iterates `DEVICE_TYPES`: each type is in `NO_TOGGLE` or in a written list of types that toggle, with the reason.
- [x] S21.3 Verify: `npm run lint`, `npm test`, `npx playwright test`, each read bare.

## Roadmap after the 2026-10-08 review (sprints 22 to 34)

Diego, 2026-10-08: "do a review of the menus, submenus, right click menus, general user interface and usability of the studio and the card [...] propose a plan to make it better, cleaner, easier to use and navigate when one like me has hundreds of devices." Added: auto-align floors, floors below in 3D, an animated floor switch, "no cramming stuff in stacks". He said yes to this plan on 2026-10-08.

Review basis: a seeded stress house (3 floors, 46 rooms, 437 devices, 718 entities), three Opus reviews, 81 findings. Ids below: U = Studio, C/F/G/L/A/H = card, V = visual. Direction: one side sheet in the card (Overview › Floor › Room › Device), one Inspector and an Outline in the Studio, one ⌘K search in both, the same context menu per object everywhere. Off is quiet, on is solid.

| Sprint | Release | Goal | Exit test |
|---|---|---|---|
| 22 | 0.20.2 | Hotfix: C1, C3, U11, U1, U4, U12, U23 | A relay-lit lamp turns off from the card, real clicks |
| 23 | 0.21.0 | Visual foundations: off quiet, on solid, label token and 11 px floor, label placement, theme ramp for empty rooms and furniture, door arcs and three-line windows, glow falloff, unavailable mark | `npm run shots` on every theme, looked at; contrast test over every theme |
| 24 | 0.22.0 | Find and navigate: ⌘K search, Studio Outline, Layers replace Filter, card Overview sheet with Attention and Active by floor, rows locate devices, floor counts | Find a named device on the stress house in 2 actions, keyboard only |
| 25 | 0.23.0 | Scale on the plan: semantic zoom, room badges with rollups, spiderfy, CSS-px label placement, incremental render | One sensor update writes only its device |
| 26 | 0.24.0 | Studio editing at scale: Inspector modes, marquee and multi-select, bulk Controlled by, one Lock, context menus, menu clean-up, status bar, typed lengths, 15° snap | Bind 20 lights in 3 actions, one undo step |
| 27 | 0.25.0 | Floors: floor offset in the schema, Align to floor below with a score, ghost floor in 2D, floors below in 3D (off, ghost, solid), animated switch with a reduced-motion cut | A misaligned floor aligns within 2 cm; both motion paths tested |
| 28 | 0.26.0 | 2.5D and 3D polish: shadows, lighting, tree crowns, framed openings, 3D label collision | Shots at 4x, three themes |
| 29 | 0.27.0 | Hand align: floor rotation in the schema, every stack view turned through `floorPlace`, panel buttons and keys in chosen steps, stair report, Align stairs (Diego, 2026-10-11) | Align stairs on the hand-align fixture lines the 3D stairs up within 2 cm and 0.2° |
| 30 | 0.28.0 | Align searches angles | The turned fixture aligns automatically within 2 cm and 0.2° |
| 31 | 0.29.0 | Card layout and touch: chrome around the plan, fit to height, phone bottom sheet, ⋯ menu, 44 px targets, keyboard on the plan | Tablet and phone tasks at target tap counts |
| 32 | 0.30.0 | 3D framing in the card: the house fits after a resize, above the phone's bottom sheet, and a room pick focuses the room (Diego, 2026-10-14: "fix all 3") | `tests/card/card-3d-framing.spec.ts`, every case green, four sizes |
| 33 | 0.31.0 | Extras, part 1: fan type, `tap_action` and `hold_action`, saved views in the layout, dashboard strategy (split 2026-10-15, spec `docs/specs/extras-s33.md`, waits for Diego's yes) | One acceptance test each, criteria 1 to 12 |
| 34 | 0.32.0 | Extras, part 2: favourites, then a temperature heat map (presence over a day dropped) | Written after Q2 and Q3 |
| 35 | 0.33.0 | The car: nine models in 2D, 2.5D and 3D, body colour, attached entities, charging and away, tap more-info, hold chooser, Studio car panel (spec `docs/specs/car-s35.md`, waits for Diego's yes) | One acceptance test each, criteria 1 to 18 |

Separate product, not in this repo: the FloorPlan Digital Twin iOS app. A RoomPlan spike (T0) after sprint 24, in its own repo, after its own design and spec.

## Sprint 22 (0.20.2): hotfix from the review

Branch `task/s22-hotfix`. Each task: one outcome, its failing test first.
- [x] S22.1 (C1) A lamp lit by its bound relay can be turned off from the card. Its popup reads on, names the relay, and Turn off calls `switch.turn_off` on the relay (and `light.turn_off` on the light if that is on). Room and floor All off add every bound relay that is on. The relay is offered in the More info chooser. Test: real clicks, stub `callService`, exact calls.
- [x] S22.2 (C3) The device popup stays inside the visible viewport on a card taller than the screen. Test: a tap near the bottom of a tall card, popup box inside `innerHeight`.
- [x] S22.3 (U11) The Studio's Place and Add panels fit the window; their buttons are reachable. Test: 1440x900 and 1024x768, the Place button inside the viewport and clickable.
- [x] S22.4 (U1) A refused edit snaps back in its field, and the status line offers Unlock. Test: rename under a fixed plan, field shows the old name; Unlock, rename works.
- [x] S22.5 (U4) Escape closes an open toolbar menu. Test: open each menu, Escape, menu gone, focus back on its button.
- [x] S22.6 (U12) The room aside scrolls on its own; the plan stays put. Test: scroll the aside, the canvas bounding box does not move.
- [x] S22.7 (U23) The guide matches the UI. Test: every control the guide names exists by its label.

### Follow-ups from the Sprint 22 review

Fixed on `task/s22-fix`: every Fix plan refusal raises the Untick Fix plan banner (paint, floors, rotate, add floor,
add stairs, texture and furniture sliders); the menu Escape tests fail with the early return removed; All off's title
warns about a shared relay. Still open, each with its failing test first:
- [x] S22.F1 `card-3d-floors.spec.ts:86` "20 switches" times out under full-suite parallel load (about 12 s alone, 30 s budget). It predates Sprint 22. Find the cause (finding 13); no retries, no longer timeout. Done: every switch recompiled the 3D shader programs; the view now keeps one material per program (DECISIONS 2026-10-08). 29 s alone before, 4.5 s after.
- [x] S22.F2 A lamp whose relay is off and whose bulb is unavailable cannot be turned on from the card. Turn on should call the relay. Test: real tap, stub `callService`, exact call. Done 2026-10-21: 01817a9, the card turns the relay on when the bulb is unavailable.
- [x] S22.F3 The guide test checks control names, not menu paths. Test: each "[Menu], then [Item]" path in the guide opens with real clicks. Done 2026-10-21: 6bf9ddf, every menu path in the guide is followed with real clicks.
- [x] S22.F4 A room panel row for a relay-lit lamp shows the light's own state ("off") while the plan draws it on. Test: the row reads on, via the relay. Done 2026-10-18: 9bed911, `relayText` in `src/core/room-info.ts` reads the row as on via the relay.
- [x] S22.F5 The "Plan unlocked" toast overlaps the top of the Place popup at 1024x768. Test: the two boxes do not intersect. Done 2026-10-21: a732e3d, the overlap already did not happen; a guard test now keeps it so.

## Sprint 23 (0.21.0): visual foundations

Branch `task/s23-visual`. From the visual review (V-ids, review of 2026-10-08). Direction: calm plan, live accents; off is quiet, on is solid. Each task: one outcome, its failing test first; every rule that matters gets its `getComputedStyle` pair (finding 10); every per-type rule iterates `DEVICE_TYPES` (finding 17). Out of scope here: semantic zoom and count chips (sprint 25), reference-scale placement (sprint 25), 3D shadows, trees and openings (sprint 28), card chrome (sprint 29).
- [x] S23.1 (V2, V7, V8) One label style. Room names lose `opacity=".5"`; new token `--fp-label` (text mixed into the room colour), 12 px, weight 500, halo at `--fp-outline`. One `--fp-font` (HA's body font, else system-ui) for labels, values and chrome. Values use tabular-nums and a narrow no-break space before the unit. Zone and outdoor names: 10 px, 500, no opacity, outdoor in italic. Test: computed-style pairs; a contrast test over every theme, label against its room, at least 4.5:1.
- [x] S23.2 (V1) An 11 px floor. On a narrow card, room names never render under 11 CSS px and device discs never under 28 CSS px. Test: the card at 390 px wide, measured boxes of a room name and a disc.
- [x] S23.3 (V3, V6) Names stay in their room. More candidates (horizontal offsets, the pole of inaccessibility), a smaller font (down to 7k) before leaving the room, a tag on top when every spot is covered, and 2.5D stem feet count as obstacles. Test: on the demo and the stress layout, no room name's box lies in another room, and none sits under a device disc; 2.5D Hall stays in Hall.
- [x] S23.4 (V9 first rule, V10, V11) Off is quiet, on is solid. Off and idle devices: glyph only, no disc, `--fp-idle` at .7. On: a filled `--fp-dev` disc with an ink glyph chosen per theme for 4.5:1. Blueprint idle is desaturated. Test: iterate `DEVICE_TYPES` x every theme, on-glyph contrast at least 4.5:1; computed-style pairs for off and on.
- [x] S23.5 (V12) Unavailable is its own mark: a dashed `--fp-warn` ring, the glyph at idle, a small slash badge. A dead light, switch or plug is drawn unavailable, not off. Test: iterate `DEVICE_TYPES`, unavailable differs from off in the DOM and in computed style.
- [x] S23.6 (V16, V17, V23) Every surface follows the theme. Dark themes take empty rooms from their ramp; midnight gardens, terrace and pavement come from the ramp; furniture takes body and edge from the ramp; user paint is dimmed on dark themes (`--fp-paint-dim`), never recoloured; the checker texture is softened. Test: over every theme, empty room vs board and label vs empty room contrast; computed-style pairs.
- [x] S23.7 (V19, V20) Plan symbols. A door is a gap, a 1 px leaf and a 90° swing arc; a window is three hairlines across the wall; `--fp-glass` is window blue; red only when open. Outdoor kinds draw no outline; zones a 1 px dash at 35 %. 2D and 2.5D. Test: unit on the drawn paths (arc present, three lines), computed-style pairs, open still red.
- [x] S23.8 (V13, V14) Light is light. 2D glow is a radial falloff clipped to the light's room (the cone's clipPath), screen-blended on dark themes, multiply on light. 3D light-theme glow capped and warm-white. Test: a pixel probe just outside the room's wall shows no glow; computed blend per theme kind.
- [x] S23.9 Verify: lint, unit, Playwright bare; `npm run shots` on every theme, looked at, before and after in the report.

### Follow-ups from the Sprint 23 review

- [x] S23.F1 Leaders at 375 px with the controls in a column: add each placed leader to the obstacles and prefer spots off
      other rooms' interiors. "Garden pond" crosses the Hall's outer wall and the Garden leader runs through it
      (`render.ts` leader fallback).
- [x] S23.F2 Window lines under 3:1 on the new pane in light (2.4) and solarized (2.8). Try the pane as `--fp-bg` mixed
      15 % glass, and check the cut does not read as a hole again.
- [x] S23.F3 Put `--fp-text-out` in the generic `:host,.fp,[data-theme]` defaults so a nested theme group cannot inherit
      solarized's outdoor ink.
- [x] S23.F4 `strip-css-comments.mjs`: inside `url(`, skip a leading quoted string first, so `url("a)b")` cannot flip the
      quote state.
- [x] S23.F5 (done as S36.5, 2026-10-22) Left by the coders: paint dim in 3D; a heavier dash on a selected zone; 3D walls on HA dark still mix 55 %;
      JSDoc still ships in the card (about 16 KB gzip); `docs/img/themes/*.png` are out of date.
      Status 2026-10-21: paint dim in 3D and 3D walls on HA dark were done in S28.9, JSDoc in S24.4, the theme PNGs
      regenerated (`scripts/theme-shots.mjs`). Open: "a heavier dash on a selected zone" is not defined (the Studio
      already draws a 2 px `.hl` outline on a selected zone; the card has no selection). Needs Diego's call.
- [x] S23.F6 Door swing arcs removed (Diego, 2026-10-08).

## Sprint 24 (0.22.0): find and navigate

Branch `task/s24-find`. From the UX reviews of 2026-10-08 (U-, C-, F-, G-, A-ids). Goal: on the stress house (437
devices) any device is two keystrokes away, and the card says what is wrong before what is on. Design rules from the
review: one search everywhere (⌘K or `/`), Enter goes to the thing; chrome sits beside the plan, not over it; a list row
is one target. Each task: one outcome, its failing test first; per-type rules iterate `DEVICE_TYPES` (finding 17);
every CSS rule that matters gets its `getComputedStyle` pair (finding 10); real `page.mouse` and `page.keyboard`
(finding 3). Out of scope here: per-device lock and the Inspector (sprint 26), semantic zoom and room badges (sprint 25),
phone bottom sheet and ⋯ menu (sprint 29), drag from the Outline onto the plan (sprint 26).

Wave 1, core (parallel):
- [x] S24.1 (F1, U9) One search index. `src/core/search.ts` builds entries for floors, rooms and devices (friendly name,
      entity id, room, floor, type label) and ranks a query: exact name, then name prefix, then word prefix, then
      substring, then entity id, then room. Case and accents ignored; several words must all match. Test: on
      `tests/fixtures/stress-layout.json`, "bedside guest" ranks the guest bedroom bedside lamp first, an entity id
      finds its device, an empty query returns nothing, 437 devices query in under 5 ms.
- [x] S24.2 One search box for both apps. `<fp-search>` in `src/card/search-box.ts`: an ARIA combobox (input,
      listbox, `aria-activedescendant`), each option shows name and "room · floor · type", arrows move, Enter picks
      and fires `fp-pick`, Escape clears then closes. The host binds ⌘K, Ctrl+K and `/` on itself, never `window`
      (finding 6). Colours only through `--fp-*`. Test: Playwright on a harness page, real keyboard, every step.
- [x] S24.3 (G1, G2, G3) What is wrong. `src/core/attention.ts`: triggered alarm, then armed alarm, open doors and
      windows, unlocked locks, water and smoke on, low battery (under 20 %), unavailable (one folded row with a count).
      Per-floor counts and an alarm flag for the floor tabs. Room and floor facts split "Open" from "Unlocked"; an
      unlocked lock is no longer "open". Cameras leave the Active list (`ACTIVE_LIST_RULE` no longer "always").
      Test: iterate `DEVICE_TYPES`, each type's attention rule written down; the stress fixture's counts by hand.
- [x] S24.4 (S23.F5, S23.F3) Room for the sprint in the card budget: JSDoc out of the shipped card, the size limit
      unchanged; `--fp-text-out` in the generic defaults. Test: the size test; a nested group under solarized keeps
      its own theme's outdoor ink.

Wave 2, the apps (Studio and card in parallel, two tasks each in order):
- [x] S24.5 (U9, U20) Studio search and Outline. `<fp-search>` in the top bar; Enter switches floor, selects, centres
      at no less than 1:1 and pulses the device. A left column with an Outline tab: floors › rooms › devices with
      counts, a filter field, a tree with arrow keys; a click or Enter selects and centres. The last node, "Unplaced
      from HA", groups entities by area; a click opens Add > Device with it picked. The canvas `svg` gets
      `role="img"` and `aria-label="Floor plan, <floor>"`. The column collapses with a button and starts collapsed
      under 1100 px. Test: on the stress layout, `/`, a few letters, Enter: the device is selected and its icon's box
      sits in the canvas centre; the same through the tree by keyboard alone.
- [x] S24.6 (U6, U17, U16) Studio Layers replace Filter. A Layers tab beside Outline: one eye per family (the card's
      categories plus Furniture), all visible by default, one click hides, alt-click shows only that family. The
      status line names what is hidden ("Layers: lights hidden", "3 of 10 hidden"). Placing under a hidden layer says
      "Placed 7; 3 hidden by Layers [Show]". Room-scoped lists show friendly names with the id as small text, reuse
      Place's filter, and dedupe areas by id with the floor added when names repeat. Test: hide lights in one click,
      no light icon drawn; the status text; the Filter menu is gone.
- [x] S24.7 (G1, G2, F2, F3, A3, S22.F4) Card Overview sheet. The Active panel becomes the Overview: Attention on top,
      then Active by category with state text on each row; scope is the shown floor by default with an "All floors"
      toggle; the header shows count chips ("6 lights · 2 alerts") instead of one number. A row tap switches floor,
      pans to the device, pulses it and opens its popup. The whole row is the target; the ▸ chevron goes, its details
      move into the popup. A relay-lit lamp's row reads on, via the relay. Floor tabs read "Ground · 3" and turn
      `--fp-warn` on an alarm. Test: a `floor: ground` card on the stress layout lists ground only; a row tap on
      another floor's device (All floors) switches floor and the popup opens for it.
- [x] S24.8 (F1, C2, layers) Card search, floor off, layers. `<fp-search>` at the top of the sheet and on ⌘K and `/`;
      Enter locates like a row tap. "Turn off on this floor…" opens a checklist (lights with their relays, switches,
      plugs, media) with counts and one confirm; the exact service calls follow. Room "All off" becomes "Lights off";
      the preset All off leaves Scenes where the room button exists. Layer chips in the sheet, one per family, per
      viewer (kept in view memory). Test: on the stress layout, `/`, letters, Enter opens the popup of the right
      device on its floor; the checklist sends exactly the calls ticked; a hidden family draws no icon.
      Done 2026-10-09 on `task/s24-cardfind`: search, "Turn off on this floor…", "Lights off", and the layer chips.
- [x] S24.9 Verify: lint, unit, Playwright bare; new tests `--repeat-each=10`; `npm run shots` looked at; the
      sprint test, "find a named device on the stress house in two actions, by keyboard alone", in both apps.
      Done 2026-10-09 at e7d3177: lint 0, unit 0 (3326), Playwright 0 (1449 passed, 1 skipped: panel-live);
      shots looked at; the walk passed in the card (`/`, letters, Enter) and the Studio (⌘K, Enter) in the Opus
      review, which then re-checked R1–R12 closed.

### Follow-ups found during Sprint 24

- [x] S24.F1 `card.spec.ts:1058` "S7.15: a vertical swipe … pans the plan once zoomed" failed once under full-suite
      load: the page scrolled 1 px (`scrollY` 1, expected 0). Passes alone 30 of 30. A race in the card's touch
      handling (finding 13): find it, no retries. Done: the race was in the test, not the card. The first swipe's
      fling outlived the reset; the swipe now carries its own timestamps and rests before it lifts (no fling), and
      waits for `scrollend`. See DECISIONS 2026-10-09.
- [x] S24.R4 (Opus review 4) The Outline keyed a device or piece row by its bare id, and a piece's id is unique on its
      floor only. Two linked TVs with the id `tv` on Ground and First: "First TV" selected First on the plan but opened
      Ground › Living and marked no row. Row ids are now `d:<floor>:<id>`. Test: that layout, `/`, Enter, the First row
      marked, for a piece and for a device sharing an id with a piece on another floor.
- [x] S24.R8 (Opus review 8) A small tv, speaker or computer is picked from a padded box (`furnitureNear`, S18.10),
      which ignored Layers: with Furniture hidden, a click on the floor over the piece selected it and it came back.
      The pick now skips what `layerHides` (`src/core/layers.ts`) leaves off the plan, the selection kept as the plan
      keeps it. Devices have no computed pick; a hidden one has no element to hit. Test: real `page.mouse` in the
      padding, hidden, shown, and kept by a search.
- [x] S24.R10a (Opus review 10a) Adding an appliance under a hidden layer said "Added ups; hidden by Layers", the raw
      type id. It now says the type's label in lower case, an initialism kept: "Added UPS", "Added server"
      (`typeNoun`, `src/editor/panels.ts`). Test: every `DEVICE_TYPES` member reads without an underscore; the status
      line after Add > Unlinked device under hidden Power and Computing.

### Fixes from the Sprint 24 review (core and card)

- [x] S24.R5 Search: a test that fails without the shorter-name tie-break (two name prefixes, the longer first in
      the layout).
- [x] S24.R10b Search: `normalize` folds the letters NFD leaves whole (ø, ß, æ, ł, đ, þ, œ, ð, ı), so "Soren" finds
      "Søren" and "grosse" finds "Große".
- [x] S24.R3 Search: Escape twice gives focus back. `focus()` recorded `document.activeElement`, a shadow host that
      cannot take focus, so the input kept it and the next `/` typed a slash. It now records the deepest focused
      element; with nothing to go back to the input blurs. Tests: the card hovered, and a harness two shadow roots
      deep like Home Assistant's panel.
- [x] S24.R1 Low battery as HA reports it: a `battery` attribute, a battery sensor or binary_sensor placed as an icon,
      and the battery entity of a placed device's own HA device (`hass.entities`). Storage types never; a `battery`
      icon only when HA files its entity as diagnostic.
- [x] S24.R2 A jammed lock raises Jammed, between Open and Unlocked.
- [x] S24.R6 A device that is on stays in Active when its battery is low.
- [x] S24.R7 The card's pulse keyframes renamed `fp-pulse-ring`; a test reads both rings' keyframes.
- [x] S24.R9 `attention().floors` is a null-prototype object; a floor named `__proto__` is counted.
- [x] S24.R12 A sibling battery sensor counts only when HA files it diagnostic, so a home battery's or a car's charge
      on a switch's or plug's device is not an alert; the lowest of several is reported (now tested); a battery
      sensor in volts is not read as %.
- [x] S24.R11 `render.ts` drops its private copy of the Layers rule and imports `layerHides`; `src/core/index.ts`
      exports it. No behaviour change: the existing Layers tests stay green.

## Sprint 25 (0.23.0): scale on the plan

Branch `task/s25-scale`. Diego, 2026-10-09: "semantic zoom, allow a config in the view menu." Answers (defaults taken):
three detail levels; the View menu offers a mode, Auto, Always full or Always minimal, in Studio and card; kept per viewer
in the browser, with a card YAML key for the default. Goal: a 437-device house reads at fit zoom (rooms and what is wrong
in them) and shows everything when you zoom in. Rules: one draw path (finding 8); per-type rules iterate `DEVICE_TYPES`
(finding 17); every CSS rule that matters gets its `getComputedStyle` pair (finding 10); real `page.mouse` (finding 3);
look at `npm run shots` (finding 16); the Studio and the card get every view feature (parity). Out of scope: Inspector,
marquee, lock (sprint 26); floor offset (27); 3D shadows (28); card chrome and phone sheet (29).

Levels (zoom is relative to the floor at fit, `1` = whole floor): far below 1.6, mid from 1.6 to below 3.2, near from
3.2. Far: rooms, room names, room badges; devices that are on, alerting or unavailable stay as dots. Mid: device icons,
room names, badges. Near: everything, with device labels and readings. Mode `full` is always near; `minimal` is always
far; `auto` follows zoom. Thresholds are constants in core, not settings.

Wave 1, core (parallel):
- [x] S25.1 `detailLevel(zoom, mode)` in `src/core/detail.ts`: returns `far | mid | near`; unknown or non-finite input
      falls back to `near` (finding 1). Exported. Test: the three bands at their edges (1.59, 1.6, 3.19, 3.2), the
      modes pin, junk input.
- [x] S25.2 `renderFloor` takes `detail` and writes `data-detail` on the plan root; every level rule is CSS keyed on it,
      so editor and card cannot differ. Test: a render per level; a `getComputedStyle` pair per rule (far hides an off
      lamp's icon and keeps an on lamp's dot; mid hides device labels; near hides nothing); an iteration over
      `DEVICE_TYPES` so a new type has to say what it does at far.
- [x] S25.3 Room badges with rollups. `roomRollup(room, states)` in core: counts of lights on, alerts, open doors and
      windows, motion; a badge per room drawn by `renderFloor` at far and mid, hidden at near. Test: counts for a room
      with mixed states; the badge text; an empty room has no badge; the escape payload `"><script>` in a name.
- [x] S25.4 Labels placed in CSS px. A label keeps its on-screen size and offset at any zoom; placement is computed
      from the view scale, not from cm. Test: at zoom 1 and 6 the label's `getBoundingClientRect` height is the same
      (asymmetric values), and 11 px floor holds.

Wave 2, view and behaviour (after wave 1):
- [x] S25.5 Spiderfy. Devices closer than a touch target fan out on tap into a ring with their labels; Escape or a tap
      elsewhere folds them. Test: two stacked lamps, a real click on the stack opens the ring, a real click on one
      acts on that one; Escape folds.
- [x] S25.6 Incremental render. A state update for one entity rewrites only that device's nodes. Test: a mutation
      observer on the plan root sees changes under one device group only after one `hass` update, and none for an
      unrelated entity; the full render still happens on layout change.
- [x] S25.7 Studio View menu: a Detail group with Auto, Full, Minimal; kept in the browser, per viewer; the toolbar shows
      the pinned mode when it is not Auto. Test: real clicks, the plan root's `data-detail` follows, survives reload,
      one undo stack untouched.
- [x] S25.8 Card: the same control (a Detail button beside Layers in the chrome), same storage rule, and `detail:
      auto|full|minimal` in the card YAML as the default (untrusted config: bad value falls back to `auto`). The card
      config editor offers it. Test: real clicks; YAML default; a stored viewer choice wins over YAML.
- [x] S25.9 Docs: `docs/card.md`, `docs/editor.md`, `docs/SPEC.md` (levels, thresholds, the key), CHANGELOG,
      DECISIONS.

Review (one Opus pass on the integrated build) then fixes with their tests; exit test: one sensor update writes only its
device, on the stress house.

Door follow-ups from Diego, 2026-10-09 (own branch `task/doors-open-closed`):
- [x] S25.D1 Doors and glass doors: no leaf line; open or sensorless = a hole, closed (sensor `off`) = a thick line (1.6x the wall, max 20 cm).
- [x] S25.D3 New door kind `fullwindow` ("Full-height window"): a window with sill 0 and its head under the ceiling.
- [x] S25.D2 Rename the glass kind to "Glass door" (visible name only).

## Sprint 26 (0.24.0): Studio editing at scale

Branch `task/s26-edit`. Lanes branch off it as `task/s26-<lane>`, each in its own worktree with its own `PW_PORT`, and
merge back into `task/s26-edit`. Diego, 2026-10-09: "as planned. go." The roadmap row: "Studio editing at scale:
Inspector modes, marquee and multi-select, bulk Controlled by, one Lock, context menus, menu clean-up, status bar, typed
lengths, 15° snap." From the Studio review of 2026-10-08: U2, U3, U5, U7, U8, U14, U15, U18, U19, U22. Direction: one
Inspector and an Outline in the Studio, the same context menu per object everywhere, nothing new floats. Goal: on the
stress house, bulk work is a selection and one action. Exit test: bind 20 lights in 3 actions (marquee, Controlled by,
pick), one undo step.

Rules. Each task: one outcome, its failing test written first and watched failing (finding 5). Real `page.mouse` and
`page.keyboard` at real coordinates on the real top element (finding 3). One undo step per gesture, none when nothing
changed; keys bound on the editor host, never `window` (finding 6). A writer that builds schema objects gets a test over
every combination of its inputs, and every result passes `validate` (finding 12). Every CSS rule that matters gets its
`getComputedStyle` pair (finding 10). A new Playwright test runs `--repeat-each=10` before it is committed (finding 13).
Where behaviour is per member of a union (`DEVICE_TYPES`, `Sel["t"]`, the context-menu targets), a test iterates the
union (finding 17). Editor state survives a `hass` update. A visible change: screenshots at 1280 and 1024 wide, dark and
light, looked at; a change to `render.ts` runs `npm run shots`.

Out of scope: the Align tab and floor offset (27); a Floors menu and folding Draw into Add (27, with Align); Align,
Distribute, Duplicate, Move to room, cut, copy and paste; multi-select of anything but devices; offset Add picks (U13);
the outline icon rail at 1024 (U25; the column already collapses under 1100); long-press and card context menus (29).

Assumptions (defaults taken; Diego can overrule any):
- A multi-selection holds devices only, any types mixed. Shift+click toggles one; Shift+drag on empty canvas draws a
  marquee; a plain drag still pans. Ctrl/⌘+A selects every drawn device on the floor. A device the plan does not draw
  (Layers, detail) is never selected.
- Lock is the one word: "Lock plan" in the toolbar, "Lock" in panels and menus. A locked device, furniture piece or
  unlinked object does not move (drag, group drag); it can still be edited and deleted. A locked wall, door or opening
  keeps its length, as `locked` does today; its label says so. Devices gain `locked?: boolean` (schema stays v2).
- Lock plan holds geometry only: points, walls, openings, kinds, heights, stairs, furniture. Names, titles, colours,
  textures, area and entity links stay editable (review: "names and colours are never locked"). Supersedes the plan()
  rule of 2026-10-06; DECISIONS entry in S26.3.
- 15° steps apply while drawing, to the segment from the last point; a corner or an alignment with an earlier point of
  the shape wins inside its 14 px reach. Alt turns every snap off, as today. Shift keeps its meaning (detach a corner).
- A typed length is cm ("350"), or metres with an "m" ("3.5m"), along the rubber band's direction. Enter places the
  point; Escape clears the typed value first, then cancels the drawing.
- The status bar shows facts (selection, room, snap, floor, zoom, lock); messages and refusals keep the banner.
- Bulk Controlled by offers the first selected light's choices (they are floor-scoped, so the same for every light) and
  writes `bound` on the lights only; the Inspector says how many non-lights it left alone.

Wave 1, pure modules (parallel; one worktree each, two chained where noted; none touches `editor-app.ts`):
- [x] S26.1 (U3) Devices can be locked. `locked?: boolean` on a device in `src/core/schema.ts`; `validate` reports a
      non-boolean and never throws; `migrate` keeps it. `npm run docs:schema`; SPEC. Test: `locked` true, false,
      absent, `"yes"`, `1`, `null`, on a device whose id is `__proto__`.
      Files: `src/core/schema.ts`, `docs/schema.md`, `docs/SPEC.md`, a new `tests/core/device-lock.test.ts`.
- [x] S26.2 (U15, U18) Bulk writers, chained after S26.1 in the same worktree. Pure floor transforms in a new
      `src/editor/bulk.ts`: `bindLights(f, is, entity)` (lights only, `""` clears `bound`, returns how many it skipped),
      `removeDevices(f, is)`, `moveDevices(f, is, dx, dy)` (skips locked), `lockDevices(f, is, on)`, and
      `reindexAfterRemove(is, removed)`. Junk, duplicate and out-of-range indices are ignored; nothing changed returns
      an equal floor, so `edit` records no step. Test: iterate `DEVICE_TYPES` x bound or not x locked or not, with junk
      indices; every result passes `validate`; each no-op leaves no undo step through `EditorState.edit`.
      Files: `src/editor/bulk.ts`, `tests/editor/bulk.test.ts`.
- [x] S26.3 (U3) Lock plan holds geometry only. `EditorState.plan()` compares shapes, not names: under the lock a room,
      floor or door rename, a colour, a texture, an area or entity link is one undo step; a corner, wall, door
      position, kind, height, stairs or furniture change is still refused with `planBlocked`. DECISIONS entry. Test:
      unit over each field, allowed and refused. `refused-edit.spec.ts` and `plan-lock.spec.ts` used a rename as the
      refused edit: move them to a corner drag, on purpose, and say so in the commit.
      Files: `src/editor/state.ts`, `tests/editor/plan-lock.test.ts`, `tests/editor/plan-lock.spec.ts`,
      `tests/editor/refused-edit.spec.ts`, `docs/DECISIONS.md`.
- [x] S26.4 (U18) The plan draws a multi-selection. `RenderOpts.selection` also takes `{ t: "devs", is }`: each member
      gets `.sel` as a single device does, and a member under a hidden layer is drawn, as the single selection is. Absent,
      the markup is byte for byte as before. Test: iterate `DEVICE_TYPES`, each selected member has `.sel`; the render
      snapshot unchanged without it; a computed-style pair for `.sel` on two members; `npm run shots` looked at.
      Files: `src/core/render.ts`, `src/core/layers.ts` if `layerHides` needs the list, a new
      `tests/core/render-multi-sel.test.ts`, a pair in `tests/editor/editor.spec.ts`.
- [x] S26.5 (U18) Marquee hits. `marqueeHits(f, quad, skip)` in a new `src/editor/selection.ts`: the indices of devices
      whose centre (a point device's x,y, a segment device's midpoint) lies in `quad`, four corners in plan space (the
      screen rectangle taken back through the view's turn); `skip(i)` leaves out what is not drawn. A centre on the edge
      counts. Junk never throws and never hits. Test: an axis box, a 45° turned quad that a bounding-box test gets
      wrong, skip, NaN corners, an empty floor.
      Files: `src/editor/selection.ts`, `tests/editor/selection.test.ts`.
- [x] S26.6 (U19) One context-menu model. `ctxItems(target, facts)` in a new `src/editor/ctx-items.ts` returns the
      ordered `{ id, label, key?, disabled? }` for each target: canvas, room, edge, wall, door, opening, stairs, extra,
      furn, unl, dev, devs. Order from the review (Exhibit 14), only what exists: device: Rename, Controlled by… (a
      light), Select same type, Hide this type, Lock or Unlock, Delete; several: Controlled by… (any light), Lock or
      Unlock, Delete n; room: Rename, Place devices from area…, Select devices inside, Bring to front, Send to back,
      Delete; wall and edge: kind, Add a point, Add door, window, opening, Lock or Unlock (wall), Delete; canvas: Add
      device here…, Select all devices, Zoom to fit. `facts` (locked, has a light, count, HA present) come from the
      caller, so the module is pure. Test: iterate the target union, each has a list; every list but canvas ends in
      Delete; Lock follows `facts.locked`; Controlled by only with a light; ids unique; labels never say Fix.
      Files: `src/editor/ctx-items.ts`, `tests/editor/ctx-items.test.ts`.
- [x] S26.7 15° steps. `snapRay(from, p, stepDeg, grid)` in `src/editor/draw.ts`: `p` moved onto the nearest
      `stepDeg` ray from `from`, its length rounded to the grid (0: to 1 cm). Test: 17° gives 15°, 23° gives 30°, 352°
      gives 0°, grid 0, 5 and 10, `p` equal to `from`, NaN.
      Files: `src/editor/draw.ts`, `tests/editor/draw.test.ts`.
- [x] S26.8 Typed length, chained after S26.7 in the same worktree. `Draw` gets a typed buffer: `type(ch)`,
      `untype()`, `placeTyped(toward)` adds the next point at the typed length along the direction from the last point
      to `toward`. "350" is cm, "3.5m" metres; empty, 0, negative, over 10 000 cm, or no point yet: refused, nothing
      added. Test: unit, each case.
      Files: `src/editor/draw.ts`, `tests/editor/draw.test.ts`.

Wave 2, alone, after wave 1 is merged:
- [x] S26.9 Split the host, no behaviour change. Out of `editor-app.ts`: the toolbar template into `toolbar.ts`; the
      context menu (open, view, actions) into `ctx-menu.ts`; the aside, the Place and Add popups and their state into
      `inspector.ts`. Each module exports its own `css`; the host's `static styles` becomes an array. The pointer and key
      handlers stay in the host. This is what lets wave 3 run in parallel. Test: the whole suite bare, no test edited,
      and `npm run shots -- --strict` reports no change.
      Files: `src/editor/editor-app.ts`, new `src/editor/toolbar.ts`, `src/editor/ctx-menu.ts`,
      `src/editor/inspector.ts`.

Wave 3, four lanes in parallel, each on its own files; tasks inside a lane run in order:

Lane A, pointer and keys (`editor-app.ts` handlers only, plus new spec files):
- [x] S26.10 (U18) Select many on the plan. Shift+click toggles any device; Shift+drag from empty canvas draws a
      `.marquee` rectangle in the overlay and selects `marqueeHits` (adding to the selection); Ctrl/⌘+A selects every
      drawn device on the floor; Escape clears. A plain drag still pans. No undo step. Test: stress layout, Shift held
      with `keyboard.down`, a marquee over 4 lights selects exactly 4; again with the view turned 45°; a device of a
      hidden layer inside is not taken; Shift+click a switch into a light selection keeps both; computed-style pair on
      `.marquee`. New `tests/editor/multi-select.spec.ts`.
- [x] S26.11 (U18) A multi-selection moves and deletes as one. A drag on a member moves every unlocked member
      (`moveDevices`), one undo step; Delete or Backspace removes them all (`removeDevices`), one undo step; a locked
      device does not follow a drag, alone or in a group. Test: real drag of 3 lights, all moved by the same delta, one
      Undo restores all; Delete 3, one Undo; a locked member stays put.
- [x] S26.12 Typed lengths and 15° steps while drawing. `snapDraw` uses `snapRay` after the corner and alignment snaps;
      Alt turns it off. Digits typed while drawing show in a small field at the rubber band; Enter places the point
      (`placeTyped`). Test: draw a wall with the pointer at 17°, the segment is at 15°; Alt held, it is not; type 350,
      Enter: the segment is 350 cm; Escape clears the typed value, a second Escape cancels.
- [x] S26.13 (U22) `?` opens Help from the plan (not from a text field). Test: real key, panel open; in the Outline
      filter `?` types a character.

Lane B, the Inspector (`inspector.ts`, `panels.ts`):
- [x] S26.14 (U11, U12) Inspector modes. The aside gets tabs: Selection, Place, Add. Selection follows the selection;
      Place (a room's HA area) and Add (Add > Device…) open as modes in the aside, never as floating panels; the canvas
      does not move. Test: room, Place devices…, the Place tab is selected, no `.fpanel` in the DOM, the Place button
      is inside the viewport at 1024x768, the canvas box unchanged; the mode survives a `hass` update in the panel.
- [x] S26.15 (U15) The Inspector on a multi-selection. Count by type, then Controlled by (when any light is in it:
      `bindLights`, one undo step, says "Bound 20 lights; 2 others left alone"), Lock (ticked, unticked or mixed:
      `lockDevices`), Delete n, and Create group as before. Test: 20 lights and 2 sensors selected, pick a switch
      with real clicks: 20 `bound`, one undo step, the note names 2; the mixed Lock box; Delete n.
- [x] S26.16 (U3) Lock in every panel. The device panel gets a Lock box; "length locked" reads "Lock (keeps its
      length)" on a wall, door and opening; furniture and unlinked panels say Lock. Test: tick Lock on a device, the
      layout has `locked: true`, one undo step; no panel text says Fix or "length locked".

Lane C, menus (`toolbar.ts`, `src/editor/guide.ts`, `src/core/icons.ts`):
- [x] S26.17 (U5, U7, U8) Menu clean-up. Opening a submenu closes its siblings; a menu box never runs past the
      viewport (it scrolls); Add holds only buttons and submenus (Furniture and Unlinked device become submenus of
      buttons, furniture names through a table: "Patio, wood"); View has one Labels submenu (Device names, Names and
      values) and the version moves under Help. Test: real clicks at 1024x768, each menu's box inside the viewport;
      two subs never open at once; no `select` inside a menu; every furniture label has no hyphen; `#version` not in
      View. `guide-controls.spec.ts` follows any renamed control.
- [x] S26.18 (U22) Every menu item with a key shows it at its right edge (Undo ⌘Z or Ctrl+Z, Save, Search, Fit,
      Select all, Delete, Help ?). Test: each listed item's text ends in its key for the platform; a key named in a menu
      works when pressed (one per item, real keyboard).
- [x] S26.19 (U2) Lock plan, not Fix plan. A neutral toggle with an inline SVG lock (no emoji), "Plan locked" or "Plan
      editable"; the warning colour only on hover. Test: computed-style pair, the toggle's background is not
      `--fp-danger` (or the red it had) when on; its accessible name; the guide step names it.

Lane D, context menus (`ctx-menu.ts`):
- [x] S26.20 (U19) One context menu per object on the plan. Right-click on a device, a multi-selection, stairs, a
      structure line and the empty canvas now opens a menu; every menu takes its items and order from `ctxItems`;
      Escape and a click elsewhere close it, as today. Test: iterate the targets on the demo, a real right-click on
      each opens a menu whose labels equal `ctxItems` for it; device Lock then a drag does not move it; canvas "Add
      device here…" opens Add with the click point.

Wave 4, in order on `task/s26-edit` (each touches the host):
- [x] S26.21 (U19) The Outline offers the same menu. A right-click (or the Menu key) on a device or room row opens the
      plan's menu for it. Test: the labels from the Outline row equal the labels from a right-click on the same device
      on the plan. Files: `outline.ts`, the host's `sideView`, `ctx-menu.ts`.
- [x] S26.22 Status bar. A bar under the canvas: "4 selected · Living · Snap 10 cm · 15° · Ground · 100 %", and "Plan
      locked [Unlock]" while locked. The text comes from a pure `statusFacts(st, view)` in a new
      `src/editor/status-bar.ts`. Test: unit on the text for none, one, several, a turned view, Alt; Playwright: a marquee
      reads "4 selected", a zoom changes the %, a real click on Unlock unlocks; computed-style pair on the bar.
- [x] S26.23 (U14) Link lights with a preview. Edit, Link lights to switches opens a Link mode in the Inspector: the
      pairs (light, suggested switch) with ticks, scoped to the selection, else the selected room, else the floor;
      Apply binds the ticked ones in one undo step. `linkSuggestions(st, scope)` in `bulk.ts`. Test: unit on the
      scopes; Playwright: untick one of three, Apply, two bound, one Undo clears both.
- [x] S26.24 (U3) One word. No rendered string says Fix, fixed, Unfix or "length locked": banner "The plan is locked.
      [Unlock]", the scene-save refusal, the guide. Test: a sweep over the editor's shadow DOM text and `title`s after
      opening every menu, panel and context menu.
- [x] S26.25 Exit test and docs. On the stress layout with 20 lights and a switch in one room: Shift+drag over the
      lights (1), Controlled by (2), the switch (3); all 20 bound; one Undo unbinds all 20. `docs/editor.md`,
      `docs/SPEC.md`, guide, CHANGELOG, DECISIONS (multi-select, Lock, Inspector modes, status bar, typed length, snap).
- [x] S26.26 Verify: `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line; new tests
      `--repeat-each=10`; `npm run shots` looked at; screenshots of the Inspector modes, the marquee, a context menu and
      the status bar at 1280 and 1024, dark and light; the exit test walked by hand once. Verified 2026-10-22 (S36.6): suites green, 77 screenshots looked at, exit tests walked.

Review (one Opus pass on the integrated build) then fixes with their tests; exit test: bind 20 lights in 3 actions, one
undo step.

## Sprint 27 (0.25.0): floors

Branch `task/s27-floors`. Lanes branch off it as `task/s27-<lane>`, each in its own worktree with its own `PW_PORT`, and
merge back into `task/s27-floors`. Diego, 2026-10-08: auto-align floors, floors below in 3D, an animated floor switch.
Diego, 2026-10-10: "27", and furniture Lock must work under Lock plan. The roadmap row: "Floors: floor offset in the
schema, Align to floor below with a score, ghost floor in 2D, floors below in 3D (off, ghost, solid), animated switch
with a reduced-motion cut." Carried from Sprint 26: the Align tab, a Floors menu, folding Draw into Add. Why the offset
comes first: `docs/specs/real-3d.md` (I) records that a dimmed stack of the floors below was built in 0.14.0 and removed,
because on a real layout the floors drifted out of line. Exit test: a misaligned floor aligns within 2 cm; both motion
paths tested.

Rules. As Sprint 26: each task one outcome, its failing test written first and watched failing (finding 5); real
`page.mouse` and `page.keyboard` on the real top element (finding 3); one undo step per gesture, none when nothing
changed, keys on the editor host (finding 6); a writer that builds schema objects gets a test over every combination of
its inputs and every result passes `validate` (finding 12); layout input is untrusted, `validate` and the new core
functions never throw (finding 1); one draw path, the ghost is drawn by `renderFloor` (finding 8); every CSS rule that
matters gets its `getComputedStyle` pair (finding 10), and a presentation attribute is never the behaviour (finding 18);
a new Playwright test runs `--repeat-each=10` (finding 13); a change to `render.ts` runs `npm run shots` and is looked at
(finding 16); the card size test stays green with its limit unchanged; Studio and card parity for every view feature
(the parity table in `view-parity.spec.ts` gets its row). Motion: the floor switch adds no wait to any existing test; a
test that races the animation is fixed with a real end condition (`getAnimations()` finished), never a retry or a sleep.

Out of scope: rotating or scaling a floor to fit (translation only); aligning to any floor but the one below; floors
above in 3D; live state (glow, open doors) on floors below in 3D; an animated switch in 3D (it cuts, as today); holding
one point of the house on screen across a switch (each floor keeps its own view, S14.4); 3D shadows and the rest of 2.5D
and 3D polish (28); card chrome and the phone sheet (29).

Assumptions (defaults taken; Diego can overrule any):
- **The offset is a field, not a rewrite.** `Floor.offset?: [number, number]`, cm, x right and y down as every plan
  point: where the floor sits in the house. A point's place in the house is its stored point plus the floor's offset.
  Stored coordinates never change. Absent means `[0, 0]`; writers delete the key at `[0, 0]`. Schema stays v2: an old
  card ignores the field. Why not rewrite every point: Align would touch every array of the floor, the card's `center`
  pins, each viewer's saved floor view and the trace image would all point at the old spot, and repeated aligns would
  drift by rounding. With the field, one floor's own 2D view is byte for byte as before, Align is one key and one undo
  step, and only the new multi-floor views (ghost, 3D stack, Align) read it.
- `validate` reports an offset that is not two finite numbers within `COORD_LIMIT`. `migrate` drops such an offset, as
  `dropBadHeights` drops a bad height, so a hand-edited file still opens; a good one is kept as written.
- **The floor below** is the key before this one in `floors` order, the order `floorElevation` stacks. The lowest floor
  has none: no ghost, Align disabled with a reason.
- **The offset is geometry.** Lock plan refuses Align and offset edits with `planBlocked` and the Unlock offer (`plan()`
  already compares every floor key it does not drop). `addFloor` gives the new floor the lowest floor's offset, since it
  copies that floor's outline.
- **Align.** `alignFloor(upper, lower)` returns the translation that best lays `upper` on `lower`, in their stored
  coordinates, and its score; the new offset is `lower.offset + t`, rounded to whole cm. Structure lines of a floor: the
  outline's edges and every `external` wall; with neither, every room's edges. Score: the share of the upper floor's
  structure length, sampled every 10 cm, that lies within 5 cm of the lower floor's structure lines after the move,
  0 to 100 %. Candidates: every pair of corners (upper, lower), capped at the 64 corners with the longest edges each, plus
  no move; the best is refined by a translation-only nearest-line fit (at most 10 rounds, samples within 25 cm). A tie
  within 1 point goes to the smaller move. Under 50 % the result is "weak" and says so; Apply still works. Nothing to
  match (no lines, junk): `null`, never a throw.
- **Ghost floor.** The floor below drawn as faint lines under the current one, at its relative offset
  (`below.offset - current.offset`): outline, room edges, walls and stairs; no fills, devices, furniture, text or hit
  targets. Flat at floor level in 2.5D too. One token, `--fp-ghost`, in the generic defaults (a mix of `--fp-wall` into
  `--fp-bg`), so every theme has it. Studio: View > Floor below, off by default, kept per viewer like Detail; the Align
  mode shows it whatever the toggle says. Card: `ghost_floor: true|false` in YAML (default false, junk false) and a
  Floor below button in the view controls, kept per viewer in the view memory; a stored viewer choice wins over YAML.
- **3D floors below.** `floors_below: off|ghost|solid` in the card YAML, default `off` (today's look and today's
  one-floor test). Ghost: every lower floor translucent; solid: every lower floor in its own colours. Each at its own
  elevation under the current floor and its relative offset. Never pickable; the camera frames the current floor. A
  Floors below select beside Walls in 3D, kept per viewer. The Studio has no 3D view, so no Studio control.
- **Animated switch.** 2D and 2.5D, card and Studio. The plan of the new floor fades in from 16 px in the direction of
  travel (going up, it comes from above) over 220 ms; nothing of the old floor is kept (a copy would double every
  selector and hit test). `prefers-reduced-motion: reduce`: no animation at all, the floor is simply there.
- **Floors menu.** A Floors menu in the Studio toolbar: Add floor (moved from Edit, id kept), Align to floor below…,
  Move up, Move down, Delete floor… (the floor panel keeps its own buttons). Draw folds into Add: Openings ends with
  Draw opening, Wall gets a Draw submenu of the kinds, Areas ends with Draw room, zone, water, outline and structure line.
  Every id is kept, so tests and the guide follow by label only.
- **The Align tab** is an Inspector mode, as Place, Add and Link: the floor below by name, the score, the proposed move
  in words ("137 cm left, 61 cm down"), Apply, and the offset as two number fields for a hand nudge, with Reset.

Wave 1, five lanes in parallel, each in its own worktree; tasks inside a lane run in order:

Lane lock (`src/editor/state.ts` `plan()` only):
- [x] S27.1 Furniture Lock works under Lock plan. `EditorState.plan()` drops a furniture piece's `locked` from the
      compare, so ticking or unticking Lock on a piece under Lock plan is one undo step; moving, resizing or turning the
      piece is still refused. Supersedes the "known edge" of the S26.16 entry and the furniture line of S26.3 (DECISIONS,
      newest first). Test: unit, under Lock plan, `locked` on and off is allowed and one step each, `x`, `w`, `rot` are
      refused; Playwright, Lock plan on, tick the furniture panel's Lock and the context menu's Lock with real clicks: the
      layout has `locked: true` and no banner says locked.
      Files: `src/editor/state.ts`, `tests/editor/plan-lock.test.ts`, `tests/editor/plan-lock.spec.ts`, `docs/DECISIONS.md`.

Lane schema (`schema.ts`, `migrate.ts`, a new `src/core/floor-stack.ts`):
- [x] S27.2 Floors have an offset. `offset?: [number, number]` on `Floor`; `validate` reports anything but two finite
      numbers within `COORD_LIMIT` and never throws; `migrate` drops such a value and keeps a good one. `npm run
      docs:schema`; SPEC schema section. Test: absent, `[0,0]`, `[137,-61]`, `[1.5,2]`, `"1,2"`, `[1]`, `[1,2,3]`,
      `[NaN,0]`, `[2e7,0]`, `null`, on a floor whose key is `__proto__`; a migrated junk offset opens and validates.
      Files: `src/core/schema.ts`, `src/core/migrate.ts`, `docs/schema.md`, `docs/SPEC.md`, a new
      `tests/core/floor-offset.test.ts`.
- [x] S27.3 Floor stack helpers, chained after S27.2. `floorBelow(layout, key)` (the key before, or null),
      `floorsBelow(layout, key)` (every lower key, nearest first) and `floorShift(layout, from, to)` (cm to add to a
      point of `from` to draw it on `to`: `from.offset - to.offset`, junk read as `[0,0]`). Exported from core. Test:
      three floors with asymmetric offsets, the lowest floor, an unknown key, junk offsets, a `__proto__` key.
      Files: `src/core/floor-stack.ts`, `src/core/index.ts`, `tests/core/floor-stack.test.ts`.

Lane align (a new `src/core/align.ts`):
- [x] S27.4 Align with a score. `alignFloor(upper, lower)` returns `{ t, score, weak }` or null, as the assumption says.
      A new fixture `tests/fixtures/align-house.json` (demo-style, no real house): an L-shaped ground floor with external
      walls and a smaller first floor over one wing, shifted by `[137.4, -61.7]`. Test: the fixture aligns within 2 cm
      with a score over 90 %; the demo's identical floors give `[0,0]` and 100 %; a symmetric case takes the smaller
      move; a floor with no lines, an empty floor, NaN points and a 10 000-point outline give null or a result and never
      throw; the stress layout's floors align in under 200 ms.
      Files: `src/core/align.ts`, `src/core/index.ts`, `tests/core/align.test.ts`, `tests/fixtures/align-house.json`.

Lane render (`src/core/render.ts`):
- [x] S27.5 Ghost floor in `renderFloor`. `RenderOpts.ghost?: { floor: Floor; shift: Pt }` draws a `g.ghost` first,
      under everything: lines only, as the assumption says, stroke `--fp-ghost`, `pointer-events:none` by class rule.
      Absent, the markup is byte for byte as before. Test: unit, the ghost has paths and no `text`, `use` or device
      group, a payload `"><script>` in its room names never appears, junk ghost input draws nothing; the render snapshot
      unchanged without it; computed-style pairs for the stroke and `pointer-events` (card and editor stylesheets);
      `npm run shots` looked at with a ghost on, every theme.
      Files: `src/core/render.ts`, a new `tests/core/render-ghost.test.ts`, a pair in `tests/editor/editor.spec.ts`.
- [x] S27.6 Switch motion in core, chained after S27.5. `floorSwitch(keys, from, to, reduced)` returns
      `{ dir: "up" | "down" }` or null (same floor, unknown key, reduced). Keyframes `fp-floor-in-up` and
      `fp-floor-in-down` (220 ms) in `FLOORPLAN_CSS`, keyed on `data-switch` on the plan root, with no animation under
      `prefers-reduced-motion: reduce`. Test: unit on the helper; a computed-style pair, `animation-name` set without
      the media query and `none` with it (`page.emulateMedia({ reducedMotion: "reduce" })`).
      Files: `src/core/render.ts`, `tests/core/floor-switch.test.ts`, a pair in `tests/card/` (new spec).

Lane 3D (`scene-build.ts`, `src/card/three/`):
- [x] S27.7 The 3D view can draw floors below. `SceneOpts.shift?: Pt` moves every solid in plan x and y (junk: none).
      `View3D.setBelow(floors: { floor, elevation, shift }[], mode)` builds them under the current floor: `off` none,
      `ghost` translucent (opacity at most .25, no depth write), `solid` in their own colours; never in `pick`; disposed
      with the view and on every new call; cached per floor and theme. Test: unit on `shift`; Playwright on the stress
      layout through the test hook: `solid` gives a z range below 0, `ghost` materials are transparent, `off` matches
      today's one-floor test; a tap on a lower floor's garden picks nothing in every mode; 20 switches with `solid`
      leave no mesh behind; the 3D chunk stays under its size limit.
      Files: `src/core/scene-build.ts`, `src/card/three/view3d.ts`, `src/card/three/pick.ts` if needed, a new
      `tests/card/card-3d-below.spec.ts`, `tests/card/three-*.test.ts` as needed.

Wave 2, two lanes in parallel after wave 1 is merged; tasks inside a lane run in order:

Lane studio (`state.ts`, `editor-app.ts`, `toolbar.ts`, `inspector.ts`, `panels.ts`, `guide.ts`):
- [x] S27.8 Writers. `EditorState.setOffset(key, pt)` and `alignToBelow(key)`: one undo step, none when the offset is
      unchanged, `[0,0]` deletes the key, refused under Lock plan with `planBlocked`; `addFloor` gives the new floor the
      lowest floor's offset. Test: every combination of (offset absent, zero, set) x (lock on, off) x (lowest, middle,
      unknown floor); every result passes `validate`; each no-op leaves no step.
      Files: `src/editor/state.ts`, a new `tests/editor/floor-offset-state.test.ts`.
- [x] S27.9 Floors menu, and Draw folded into Add, as the assumption says. Test: real clicks at 1024x768: the Floors
      menu holds its five items in order and its box is inside the viewport; Align is disabled on the lowest floor with
      its reason; no `#mDraw`; every former Draw id opens from Add and starts drawing; `guide-controls.spec.ts` and the
      one-word sweep follow.
      Files: `src/editor/toolbar.ts`, `src/editor/guide.ts`, `tests/editor/floors-menu.spec.ts`, the specs that opened
      `#mDraw`.
- [x] S27.10 The Align tab. Floors, Align to floor below… opens the Align mode in the Inspector with the ghost on; it
      shows the score and the move, Apply writes the offset (one undo step) and says "Aligned to Ground: 94 % match";
      a weak result says so; the two offset fields nudge it, one step per change; Escape and the X close it, as Link.
      Test: on `align-house.json`, open, Apply with real clicks: the offset is within 2 cm of `[-137.4, 61.7]`, one Undo
      clears it; under Lock plan Apply is refused and offers Unlock; the mode survives a `hass` update.
      Files: `src/editor/inspector.ts`, `src/editor/editor-app.ts`, `src/editor/panels.ts`, a new
      `tests/editor/align-mode.spec.ts`.
- [x] S27.11 View > Floor below, after the card lane's S27.13 is merged into `task/s27-floors` (its parity row needs the
      card's button). The toggle passes `ghost` to `renderFloor`; kept per viewer in the browser, every storage access in
      try/catch; no undo step. A real click on the plan where only the ghost is drawn selects nothing. Test: the toggle
      draws `g.ghost` at the shift of an offset floor, survives reload; the click; the `ghostFloor` parity row.
      Files: `src/editor/toolbar.ts`, `src/editor/editor-app.ts`, `tests/card/view-parity.spec.ts`, a new
      `tests/editor/ghost-floor.spec.ts`.
- [x] S27.12 The Studio's floor switch is animated. A floor chip sets `data-switch` from `floorSwitch`. Test: default
      motion, a chip click starts an animation on the plan root and a real click during it selects on the new floor;
      reduced motion, no animation is ever running after the click.
      Files: `src/editor/editor-app.ts`, a new `tests/editor/floor-switch.spec.ts`.

Lane card (`floorplan-studio-card.ts`, `config-editor.ts`, `view-state.ts`):
- [x] S27.13 Card ghost floor. `ghost_floor` in YAML and the Floor below button, as the assumption says; the plan passes
      `ghost` with `floorShift`; the config editor offers it. Test: YAML default on and off, junk is off; a real click
      on the button toggles `g.ghost`; a stored viewer choice wins over YAML; the lowest floor draws none; a tap on a
      ghost-only spot opens nothing.
      Files: `src/card/floorplan-studio-card.ts`, `src/card/config-editor.ts`, `src/card/view-state.ts`, a new
      `tests/card/card-ghost.spec.ts`, `tests/card/card-view-memory.test.ts`.
- [x] S27.14 Card 3D floors below. `floors_below` in YAML and the select beside Walls, kept per viewer, the config editor
      offers it; the card calls `setBelow` with `floorsBelow`, `floorElevation` differences and `floorShift`. Test: the
      select's three values change the drawn z range as S27.7 does; YAML default; junk is `off`; a stored choice wins;
      the camera of each floor survives a switch (S14.4).
      Files: `src/card/floorplan-studio-card.ts`, `src/card/config-editor.ts`, `src/card/view-state.ts`,
      `tests/card/card-3d-below.spec.ts`.
- [x] S27.15 The card's floor switch is animated. `_selectFloor` sets `data-switch` from `floorSwitch`, in 2D and 2.5D;
      3D cuts. Test, both paths with real clicks on the floor tabs: default motion, an animation runs on the plan root
      with the right direction and is finished within 400 ms; reduced motion (`emulateMedia`), no animation runs and the
      new floor is drawn in the same frame; a search Enter onto another floor animates too.
      Files: `src/card/floorplan-studio-card.ts`, a new `tests/card/card-floor-switch.spec.ts`.

Wave 3, in order on `task/s27-floors`:
- [x] S27.16 Exit test and docs. `floors-exit.spec.ts`: load `align-house.json` in the Studio, Floors, Align to floor
      below, Apply: the offset is within 2 cm; Save; the card with `floors_below: solid` shows the first floor over the
      ground with their outer corners within 2 cm in the test hook's bounds; the card's ghost lines up the same way.
      Both motion paths are the S27.12 and S27.15 tests. Docs: `docs/SPEC.md` (offset, Align, ghost, floors below,
      switch), `docs/specs/real-3d.md` (criterion I and 8 superseded, why), `docs/card.md` (keys `ghost_floor`,
      `floors_below`, the parity table), `docs/editor.md`, guide, CHANGELOG, DECISIONS.
- [x] S27.17 Verify: `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line; new tests
      `--repeat-each=10`; `npm run shots` looked at, ghost on and off; screenshots of the Align tab, the Floors menu,
      the card's ghost and 3D ghost and solid at 1280 and 1024, dark and light; the exit test walked by hand once. Verified 2026-10-22 (S36.6): suites green, 77 screenshots looked at, exit tests walked.

Review (one Opus pass on the integrated build) then fixes with their tests; exit test: a misaligned floor aligns within
2 cm; both motion paths tested.

## Sprint 28 (0.26.0): 2.5D and 3D polish

Branch `task/s28-polish`. Lanes branch off it as `task/s28-<lane>`, each in its own worktree with its own `PW_PORT`, and
merge back into `task/s28-polish`. Diego, 2026-10-10: "start sprint 28". The roadmap row: "2.5D and 3D polish: shadows,
lighting, tree crowns, framed openings, 3D label collision." From the visual review of 2026-10-08: V5 (3D labels
collide), V21 (2D trees are grey discs), V22 (2.5D lollipops, bare 3D sticks: `scene-build.ts` says the crown is "the
viewer's" and no viewer draws one), V24 (2.5D has no contact shadow), V25 (3D floats in a void, flat materials), V26 (3D
doors are wall-height slabs, no frame). Carried: S23.F5 "paint dim in 3D" and "3D walls on HA dark still mix 55 %"; the
card-polish spec item 23 (S15.6 blob shadows); two leftovers of Sprint 27: the ghost floor keeps full contrast at night
while the rooms dim (`g.ghost` is pushed after the night overlay), and Align stalls about 0.8 s per nudge or undo on a
huge floor while the tab is open (the memo keys on floor objects, and every nudge and undo makes new ones). Exit test:
shots at 4x, three themes (blueprint, light, ha-dark), looked at.

Rules. As Sprint 27: each task one outcome, its failing test written first and watched failing (finding 5); layout input
is untrusted, every new builder never throws and skips junk (finding 1); every interpolated string escaped (finding 2);
one draw path, all 2D and 2.5D marks come from `renderFloor` and `solids.ts`, the 3D ones from `scene-build.ts` and the
view (finding 8); colours only through `--fp-*` variables, the 3D view reads them through `palette.ts` roles, never a hex
in code (finding 9); every CSS rule that matters gets its `getComputedStyle` pair, and a presentation attribute is never
the behaviour (findings 10, 18); a per-kind rule iterates its union (`FURNITURE_SYMBOLS`, `DOOR_KINDS`, every theme,
finding 17); a new Playwright test runs `--repeat-each=10` (finding 13). Visual work is proved three ways, all three
required: a structural assertion (markup, scene graph, instance count), a measured one (computed style, a pixel probe in
a real browser, a contrast ratio over every theme), and the 4x shots looked at in the three themes, day and night, before
the report (finding 16: a green suite does not mean the pixel is right). A pixel probe compares two spots of the same frame
(a wall foot against the middle of its room), never a stored image, so it holds across machines. Budgets stay as they are:
the card size test with its limit unchanged, the 3D chunk under `CHUNK_LIMIT`, `scripts/trim-three.mjs` unchanged (no
shadow map comes back), the 5000-furniture and hostile-layout tests in `card-3d-perf.spec.ts` and the scene budget in
`scene-budget.test.ts` green with their bounds unchanged. 2D and 2.5D at tilt 0 stay byte for byte as before where the
task does not say otherwise (the render snapshot changes only on purpose, said in the commit). Studio and card parity:
the Studio draws 2D only, so a 2D change (the tree crown, the ghost at night) shows in both through `renderFloor`; 2.5D and
3D are the card's.

Out of scope: real shadow maps, a sun that moves with the time of day, shadows in 2D (2D stays a plan); 3D camera framing
and the empty sky (V27, with card chrome in 29); wall weights in light (V18), icon glyphs (V15), placement parity between
editor and card (V4), state transitions and a 3D loading skeleton (V30); the 2D leader and window-contrast follow-ups
S23.F1 and S23.F2; any new YAML key or control (shadows, frames and crowns are always on); a 3D view in the Studio.

Assumptions (defaults taken; Diego can overrule any):
- **Shadows are contact shadows, baked, not cast.** No shadow map: three's is trimmed out (`trim-three.mjs`,
  `NoShadowMap`) and a shadow map costs a pass per light per frame on a tablet. What carries depth instead is ambient
  occlusion where things meet the floor: a soft band along each wall foot, a soft patch under each piece of furniture,
  appliance, device body and tree. It does not depend on where the sun is, so day and night share it, and nothing moves
  when the camera turns. The real-3d non-goal "real shadows from sunlight" stands.
- **One shade colour.** `--fp-shade` (the theme's `--fp-on-light`, near black) at `--fp-shade-alpha`, written by
  `themeExtras` per theme kind: .16 on a light theme, .32 on a dark one (a dark plan needs more to show at all). Generic
  defaults so all 13 themes have both. The coder may tune the two numbers by looking; the tests pin the ordering and a
  minimum step, not the value.
- **2.5D shadows have no blur filter.** An SVG `feGaussianBlur` is re-rasterised on every pan and zoom and would cost the
  most on the 5000-furniture plan. Softness comes from two stepped bands instead: 6 cm at full alpha, then 6 cm more at half.
  Drawn as one `g.shade` after the room fills and stairs and before the ghost, the night overlay, walls and furniture, so
  the night veil darkens them with the floor. Not drawn at rise 0: tilt 0 stays exactly the 2D plan.
- **The ghost floor dims at night, like the rooms.** `g.ghost` moves before the night overlay (still after the room fills
  and stairs, where review 27 put it, so a fill never hides it). In an unlit room the veil darkens it with the floor; in a
  lit room and on the bare board it is as by day. Chosen over a separate night stroke for the ghost: one less rule, and
  the ghost then reads exactly as the floor it lies on. The Align tab in the Studio shows the ghost under Preview night the
  same way.
- **A tree is a trunk under a crown, one shape in every view.** `treeShape(m)` in a new `src/core/tree.ts` gives, from a
  tree's `w`, `h` and its height (`furnitureHeight`, 400 cm by default): trunk top at 60 % of the height, crown from 50 % to
  100 %, crown radii `w / 2` and `h / 2`, trunk 12 cm (`TRUNK_SIDE`). Junk gives null. 2D: an 8-lobed crown outline in
  `--fp-tree` at .35 fill with a 1 px `--fp-tree-edge` edge, a trunk dot 6 % of `w`, and a soft patch offset (+4, +6) cm
  in `--fp-shade`. 2.5D: the shade patch on the ground at the trunk foot, the trunk to its top, the same crown symbol at
  the crown's lifted height. 3D: an icosahedron crown (detail 1, flat shaded) per tree, all trees one `InstancedMesh`, the
  trunk solid cut to the trunk top. `--fp-tree` and `--fp-tree-edge` are generic defaults mixed from `--fp-dev-garden`
  and `--fp-garden`, so every theme has them and none hard-codes a green.
- **Framed openings.** A door, a glass door and a window get a frame: two jambs and a head, plus a sill for a window whose
  sill is above the floor. Frame width 5 cm along the wall (`FRAME_WIDTH`), 2 cm proud of each face (`FRAME_PROUD`), in
  `--fp-frame` (a mix of `--fp-door` into the wall side, at least 1.5:1 against `--fp-wall-side` in every theme). A plain
  opening, an open doorway (`open`) and a sealed panel get none: they are holes or wall. In 3D the frame is an `opening`
  solid with tag `frame` and the door's `ref`, so a tap on a frame is a tap on its door, and it carries `wall` so it lowers
  with its wall. The 3D door leaf at rest is quiet (`--fp-door` 60 % into the wall side), red only when open or alarmed
  as now. A closed door stays shut: the review's "15° ajar" would draw a state the sensor did not report.
- **3D lighting.** The hemisphere and sun stay (`DAY`, `NIGHT` in `view3d.ts`); the change is in what they light. A
  ground plane under the house, 1.5 times the plan's box, `--fp-bg` mixed 6 % toward `--fp-ink` (role `ground`), at the
  lowest drawn slab bottom (under the floors below when they are drawn); never picked. Wall tops read lighter than the
  sun side, the sun side lighter than the shade side, and an empty floor lighter than the wall sides: each step at least
  6 % in relative luminance, measured, every one of the three themes. 3D walls read `--fp-wall-side-share` as 2.5D does
  (S23.F5, HA dark). `--fp-paint-dim` applies to the user's colours and textures in 3D: the token is parsed
  (`brightness(a) saturate(b)`, anything else none), so a painted floor matches its 2D colour.
- **3D labels do not overlap.** A new pure `declutter(boxes)` in `src/card/three/declutter.ts`: greedy by priority on a
  grid, device icons first, then room names (a room over a garden, a garden over water, larger area first), then room
  readouts, then device values and names. A loser is hidden with a 120 ms opacity fade (none under reduced motion). It
  runs when the camera settles (no change for one frame after a move) and on a live update, never mid-drag; during a drag
  the last answer holds. Element sizes are measured once per text change, not per frame.
- **Align caches by structure.** The search answer depends on the two floors' structure lines, not on the upper floor's
  offset. The memo keys on a structure signature that leaves `offset` out (a hash over the outline, `external` walls, room
  points and `owk`, kept per floor object in a WeakMap), and keeps the last 4 answers, so a nudge reuses the answer and an
  undo back to an earlier shape finds it again. A drag still holds its last answer, as review 27 decided.
- **The shots.** `npm run shots -- --polish` renders `shots/current/polish/`: the demo ground and first floor in 2.5D
  (tilt .5) and 3D (default camera and one orbit), blueprint, light and ha-dark, day and night, at deviceScaleFactor 4,
  plus 4x crops of a door, a window, a tree and a wall foot. The demo has no tree, so the script adds two to the demo
  garden in the page (as the ghost shots set an offset); `demo/layout.json` is not touched. The run fails if a file is
  missing or a frame is blank.

Wave 0, in order on `task/s28-polish`, one coder (every lane reads what it lays down):
- [x] S28.1 Groundwork. `treeShape(m)` in `src/core/tree.ts`, exported from core; `FRAME_WIDTH` and `FRAME_PROUD` in
      `solids.ts`; tokens `--fp-tree`, `--fp-tree-edge`, `--fp-frame`, `--fp-shade` in the generic defaults and
      `--fp-shade-alpha` in `themeExtras`; the `--polish` shot set. Nothing draws them yet. Test: unit `treeShape` on the
      default tree, asymmetric `w` and `h`, a set height, `w: 0`, NaN, a string height, a `__proto__` symbol: numbers or
      null, never a throw; a computed-style sweep over every theme (card and Studio): each token resolves, crown edge
      against `--fp-garden` at least 3:1, `--fp-frame` against `--fp-wall-side` at least 1.5:1, `--fp-shade-alpha`
      higher on every dark theme than on every light one; `npm run shots -- --polish` writes its files.
      Files: `src/core/tree.ts`, `src/core/index.ts`, `src/core/solids.ts` (two constants), `src/core/render.ts` (the
      generic token block only), `src/core/ink.ts`, `scripts/shots.mjs`, `tests/core/tree.test.ts`, a new
      `tests/card/polish-tokens.spec.ts`.

Wave 1, four lanes in parallel after S28.1, each in its own worktree; tasks inside a lane run in order:

Lane plan (`src/core/render.ts`, `src/core/solids.ts`, `src/core/icons.ts`):
- [x] S28.2 The ghost floor dims at night. `g.ghost` moves before the night overlay, as the assumption says. Test: unit,
      the markup order (fills, stairs, ghost, night, auras, walls) with night on and off; Playwright in the card and the
      Studio (Preview night), blueprint and light: the contrast of a ghost line against its unlit room at night is under
      .8 times the day contrast and over 1.15:1, and in a lit room within 2 % of the day contrast. Both fail on the old
      order. The review-27 paint-order pairs in `ghost-floor.spec.ts` and `card-ghost.spec.ts` follow the new order.
      Files: `src/core/render.ts`, `tests/core/render-ghost.test.ts`, `tests/editor/ghost-floor.spec.ts`,
      `tests/card/card-ghost.spec.ts`.
- [x] S28.3 A 2D tree is a crown (V21). The `tree` symbol becomes the crown, trunk dot and shade patch of the assumption,
      through `treeShape`; the patch offset stays (+4, +6) cm whatever `w`, `h` and `rot` are (drawn outside the scaled
      group). Classes, not attributes, carry the colours. Test: unit, the crown path has 8 lobes, the patch is offset by
      exactly (4, 6) cm for a 120 x 300 tree at `rot` 30, a payload name is escaped; computed-style pairs for the crown
      fill, edge and patch in both hosts; a selected tree still shows its selection and handles; a sweep over every theme,
      crown edge against the garden it stands on at least 3:1. Shots: 2D gardens looked at in the three themes.
      Files: `src/core/icons.ts`, `src/core/render.ts`, `tests/core/render.test.ts` or a new `tests/core/tree-2d.test.ts`,
      a pair in `tests/editor/editor.spec.ts` and one in `tests/card/`.
- [x] S28.4 A 2.5D tree stands (V22). `furnitureSolid` for a pole draws the shade patch at the trunk foot, a 12 cm trunk
      up to `treeShape`'s trunk top, and the S28.3 crown at the crown's lifted height, in that order inside the piece's
      group; its depth key is unchanged. Test: unit, the order, the trunk's end point equals `lift(foot, trunkTop)`, the
      crown's translate equals `lift(centre, crown middle)`, rise 0 draws the 2D tree; Playwright at 4x on the shot
      layout: the pixel at the lifted crown centre is the crown's computed colour and the pixel on the trunk halfway up is
      the trunk's. Shots: 2.5D gardens, three themes.
      Files: `src/core/solids.ts`, `src/core/render.ts` if the order needs it, `tests/core/solids-objects.test.ts`, a new
      `tests/card/tree-25d.spec.ts`.
- [x] S28.5 2.5D contact shadows (V24). One `g.shade`, as the assumption says: two stepped bands along both sides of every
      drawn wall run, one patch under each furniture box, unlinked box and device body, in `--fp-shade` at
      `--fp-shade-alpha`; `pointer-events:none` by class rule; nothing at rise 0. Test: unit, one `g.shade` in the order of
      the assumption, a band pair per wall run and a patch per box (count over the demo), none at rise 0, junk walls draw
      nothing; computed-style pairs for fill, opacity and pointer events; Playwright, light and blueprint: the pixel 4 cm
      off a wall foot inside a room is darker than the room's middle by at least 4 % relative luminance (fails without
      the group); the 2.5D render of 5000 furniture within the existing render bound. Shots: three themes, day and night.
      Files: `src/core/render.ts`, `src/core/solids.ts`, a new `tests/core/shade-25d.test.ts`, a new
      `tests/card/shade-25d.spec.ts`.
- [x] S28.6 2.5D framed openings. `wallSolids` draws jambs, head and (window) sill quads of `FRAME_WIDTH` on the face of
      each framed opening, class `frame`, under the cutaway like the wall (a lowered wall lowers its frame); the open and
      alarm red stays as it is. Test: unit, iterate `DOOR_KINDS` plus `opening`: door, glass, window, slit and fullwindow
      framed (fullwindow with no sill), `open`, `opening` and `sealed` not; frame quads lie inside the opening's span
      widened by `FRAME_WIDTH`; none at rise 0; a computed-style pair for `.frame`. Shots: the door and window crops.
      Files: `src/core/solids.ts`, `tests/core/solids-openings.test.ts`, a pair in `tests/card/`.

Lane 3D (`src/core/scene-build.ts`, `src/core/three-deps.ts`, `src/card/three/view3d.ts`, `palette.ts`, a new
`src/card/three/shade.ts`):
- [x] S28.7 3D tree crowns (V22). `scene-build` cuts a tree's trunk at `treeShape`'s trunk top (`treeShape` joins
      `SceneDeps`); the view draws one `InstancedMesh` of icosahedron crowns from the tree solids' `ref.size`, role
      `furniture-tree`, built with the scene, disposed with it, drawn for floors below too, never picked (a tap on a crown
      picks what is under it). Test: unit on the trunk height and on a pure `crownMatrices(solids)` (count, centre, scale;
      junk sizes skipped); Playwright through the hook on the stress layout: one crown mesh, `count` equals its trees, the
      crowns' z range is `treeShape`'s; a hostile case of 2000 trees draws inside the existing 10 s bound; 20 floor
      switches leave no crown mesh behind; the chunk under its limit. Shots: 3D gardens, three themes.
      Files: `src/core/scene-build.ts`, `src/core/three-deps.ts`, `src/card/three/view3d.ts`, a new
      `src/card/three/crowns.ts`, `tests/core/scene.test.ts`, a new `tests/card/three-crowns.test.ts`,
      `tests/card/card-3d-perf.spec.ts` (one case added).
- [x] S28.8 3D ground and contact shadows (V25, S15.6). The ground plane of the assumption, and one shadow mesh per drawn
      floor from a pure `contactShadows(solids)` in `shade.ts`: wall-foot bands both sides, a soft patch under each
      furniture piece, unlinked box, device body and tree crown, vertex alpha falling to 0 at the edge, `--fp-shade` at
      `--fp-shade-alpha`, no depth write, a hair above the floor. Neither is picked; both are disposed on every build.
      Test: unit, bands and patches counted on the demo, alpha 0 on every outer vertex, junk skipped, 5000 furniture in
      under 100 ms; Playwright: draw calls rise by at most 2 (the hook reads `renderer.info.render.calls`), the pixel 4 cm
      off a wall foot is darker than the middle of its room by at least 4 % in light and blueprint (fails without the mesh),
      a tap on the ground picks nothing, the 5000-furniture tap test still under a second. Shots: three themes, day and
      night, floors below solid.
      Files: `src/card/three/shade.ts`, `src/card/three/view3d.ts`, `src/card/three/palette.ts`, a new
      `tests/card/three-shade.test.ts`, a new `tests/card/card-3d-shade.spec.ts`.
- [x] S28.9 3D lighting and theme (V25, S23.F5). Face tones as the assumption says, by material and role, not new lights;
      3D walls read `--fp-wall-side-share`; `--fp-paint-dim` parsed and applied to user colours and textures. Test: unit
      on the paint-dim parser (the two theme values, `none`, junk, a `url(` payload: none); Playwright, each of blueprint,
      light and ha-dark: probes on a wall top, a sun-side face, a shade-side face and an empty floor of the demo give the
      ordering with 6 % steps; on midnight a painted room's 3D floor is within ΔE 3 of its 2D computed colour, and on light
      unchanged; night still darkens (the `NIGHT` probe below the day one).
      Files: `src/card/three/palette.ts`, `src/card/three/view3d.ts`, `tests/card/three-palette.test.ts`,
      `tests/card/card-3d-colors.spec.ts`.
- [x] S28.10 3D framed openings (V26). `scene-build` adds the frame solids of the assumption beside each leaf and pane;
      the door leaf's rest role is quiet. Test: unit, iterate `DOOR_KINDS` plus `opening`: which kinds get frames and how
      many (2 jambs and a head, a sill for a raised window), every frame within the span widened by `FRAME_WIDTH`, its
      depth the wall's thickness plus `2 * FRAME_PROUD`, `ref.wall` and `ref.index` set, a lowered wall clips it to
      `CUT_WALL_HEIGHT`; Playwright: a tap on a door's frame opens that door's popup; an open door's leaf is still
      `--fp-open-door` and a closed one is not. Shots: the door and window crops.
      Files: `src/core/scene-build.ts`, `src/core/three-deps.ts`, `src/card/three/palette.ts`, `tests/core/scene.test.ts`,
      `tests/card/card-3d-doorway.spec.ts`.

Lane labels (`src/card/three/overlay.ts`, a new `src/card/three/declutter.ts`):
- [x] S28.11 3D labels do not collide (V5). `declutter` and its use in `overlay.place`, as the assumption says. Test: unit,
      two overlapping boxes keep the higher priority, equal priorities keep the larger room then the lower index, a chain
      of three, no box shown overlaps another, 1000 boxes in under 5 ms, NaN boxes skipped; Playwright: on the stress
      layout in 3D after the camera settles, no two shown label boxes intersect (fails with `declutter` removed), the demo's
      garden pond and garden both stay when they do not touch; a drag shows no label flipping (the shown set is constant
      across the frames of one drag); reduced motion, no transition. Shots: 3D labels, three themes.
      Files: `src/card/three/overlay.ts`, `src/card/three/declutter.ts`, a new `tests/card/three-declutter.test.ts`, a new
      `tests/card/card-3d-labels.spec.ts`.

Lane studio (`src/editor/editor-app.ts`, `src/core/align.ts`):
- [x] S28.12 Align does not search on a nudge or an undo. `alignKey(floor)` in `align.ts` and the memo of the assumption.
      Test: unit, `alignKey` equal for a floor and its copy with another offset, different for a moved outline point, an
      added external wall, a changed `owk`; never throws on junk. Playwright on the stress layout's largest floor, Align
      open: 10 nudges and 10 undos leave `alignSearches` unchanged; a moved wall then adds one search; the median nudge,
      from key to the next frame, under 100 ms (it is about 800 now).
      Files: `src/core/align.ts`, `src/editor/editor-app.ts`, `tests/core/align.test.ts`, `tests/editor/align-mode.spec.ts`.

Wave 2, in order on `task/s28-polish` after every lane is merged:
- [x] S28.13 Exit and docs. `npm run shots -- --polish` on the integrated build; the coordinator opens every 4x shot and
      crop in the three themes, day and night, and lists in the report what each shows and anything wrong (each defect
      goes back to its lane, test first). Docs: `docs/SPEC.md` (2.5D and 3D: shadows, crowns, frames, labels; the ghost at
      night), `docs/card.md` (2.5D and 3D sections), `docs/specs/real-3d.md` (contact shadows; sun shadows still a
      non-goal), `docs/specs/card-polish-and-light.md` item 23 done, CHANGELOG, DECISIONS (one entry per assumption that
      held, and each change from it).
- [x] S28.14 Verify: `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line; new tests
      `--repeat-each=10`; the size test and the 3D perf file read on their own; `npm run shots` and `--polish` looked at.

Review (one Opus pass on the integrated build, the 4x shots open beside the diff) then fixes with their tests; exit test:
shots at 4x, three themes.

## Sprint 29: Release 0.27.0, hand align

Branch `task/s29-hand-align`. Lanes branch off it as `task/s29-<lane>`, each in its own worktree with its own `PW_PORT`,
and merge back into `task/s29-hand-align`. Diego, 2026-10-11: a way to hand align a floor over the floor below; the
stairs of his three floors (basement up, ground both, first down) do not line up in 3D; Align scores 20 to 24 % on his
house because his floors differ; the misalignment is a rotation plus an offset. Revised the same day: no dragging and no
turn handle; the Align panel moves and turns the floor in steps he picks. Spec: `docs/specs/hand-align.md` (pose,
panel, keys, session pose, acceptance criteria 1 to 12). Exit test: Align stairs on `hand-align-house.json` lines the
3D stairs of all three floors up within 2 cm and 0.2 degrees.

Rules. As Sprint 27: each task one outcome, its failing test written first and watched failing (finding 5); real
`page.mouse` and `page.keyboard` at real coordinates on the real top element (finding 3); one undo step per press,
none when nothing changed, keys on the editor host (finding 6); a writer that builds schema objects gets a test over
every combination of its inputs and every result passes `validate` (finding 12); layout input is untrusted, the new
core functions never throw (finding 1); one draw path, the ghost and floors below come from `renderFloor` and
`buildScene`, the overlay draws the pivot mark only (finding 8); every CSS rule that matters gets its
`getComputedStyle` pair, and a presentation attribute is never the behaviour (findings 10, 18); a new Playwright test
runs `--repeat-each=10` (finding 13); a change to `render.ts` runs `npm run shots` and is looked at (finding 16); a
stubbed shape is copied from the code that sends it (finding 21); no spec opens a menu it does not use, and the Align
panel works with the toolbar wrapped (1024 and 380 px; the CI finding of 2026-10-10). Pose maths in tests uses
asymmetric values (a 4.00 degree turn, a `[83, -41]` shift), never 90 degrees or a square, so a sign or axis swap fails.

Out of scope: dragging or turning on the plan, a turn handle, snapping, point pairs (dropped by Diego); scale; turning
a floor's own view; aligning to any floor but the one below; turning the lowest floor from the UI; the automatic angle
search (Sprint 30); editing geometry while Align is open; any card YAML key.

Models. Every coder is Sonnet (`docs/WORKFLOW.md`). Marked **judgement** below: the task has a design call inside it;
the brief carries the spec's formulas and the coordinator reads the coder's design note (a short comment block at the
top of the change) before the code is accepted. Opus is spent on the one review of the integrated build, as always.

Assumptions: see the two 2026-10-11 entries in `docs/DECISIONS.md`; the newer one (panel buttons) wins where they differ.

Wave 0, in order on `task/s29-hand-align`, one coder (every lane reads what it lays down):
- [x] S29.1 Floors have a rotation (Sonnet). `rotation?: number` on `Floor`; `validate` reports a non-finite value or one
      outside -180..180 and never throws; `migrate` drops such a value and keeps a good one. `npm run docs:schema`; the
      SPEC schema line. Test, failing first: absent, `0`, `-180`, `180`, `3.25` kept; `NaN`, `Infinity`, `"3"`, `null`,
      `181`, `-180.5`, `[4]` reported and dropped, also on a floor whose key is `__proto__`; a migrated junk rotation
      opens and validates; the render snapshot and the 3D scene snapshot unchanged.
      Files: `src/core/schema.ts`, `src/core/migrate.ts`, `docs/schema.md`, `docs/SPEC.md`, a new
      `tests/core/floor-rotation.test.ts`.
- [x] S29.2 Pose helpers and the fixture, chained after S29.1 (Sonnet, **judgement**: the sign conventions). In
      `floor-stack.ts`: `floorPose`, `floorPlace`, `placePoint`, `invertPlace`, `composePlace`, `poseFromPlace`,
      `floorPivot`, as the spec says, exported from core; `floorShift` stays for now. A new fixture
      `tests/fixtures/hand-align-house.json` (demo-style, no real house): basement, ground and first, no `offset` or
      `rotation` on any floor; the ground's outline has a wing the basement lacks (so the auto score is weak); the ground
      is drawn turned -2.50 degrees and shifted `[-57, 112]` from the basement, the first turned 4.00 degrees and
      shifted `[83, -41]` from the ground; a straight stair on each at the matching spot (basement `up`, ground `both`,
      first `down`). The true places live in `tests/fixtures/hand-align-truth.ts`. Test: round trips within 1e-9 for
      three asymmetric poses; A to C equals A to B then B to C; both rotations 0 gives `floorShift` exactly (the S27.3
      cases); junk on either floor reads as identity; `poseFromPlace` then `floorPlace` gives the place back; `floorPivot`
      is the structure bounds centre, falls back to stairs then `[0, 0]`, and does not change with the pose; a
      `__proto__` key; the fixture validates and its truth puts each stair's corners on the floor below's within 0.5 cm.
      Files: `src/core/floor-stack.ts`, `src/core/index.ts`, `tests/core/floor-stack.test.ts`,
      `tests/fixtures/hand-align-house.json`, `tests/fixtures/hand-align-truth.ts`.

Wave 1, three lanes in parallel after wave 0, each in its own worktree; tasks inside a lane run in order:

Lane draw: the consumers (`src/core/render.ts`, `src/core/scene-build.ts`, `src/card/three/`,
`src/card/floorplan-studio-card.ts`):
- [x] S29.3 The ghost turns (Sonnet). `RenderOpts.ghost.turn?: number`: each ghost point is `placePoint({ turn, shift })`
      before it is drawn, so 2.5D gets it flat at floor level as today; absent or 0, byte for byte as before; junk turn
      draws nothing. Test: unit, a turned ghost's first outline point is the computed one; a payload name never appears;
      the snapshot without a turn unchanged; Playwright in the card on the fixture's first floor with the ghost on: the
      pixel at the computed screen point of a ghost corner is ghost-coloured and the one 6 px off along the corner's
      bisector is not, at view turn 0 and 90 (fails with the turn ignored). `npm run shots` looked at with a turned ghost.
      Files: `src/core/render.ts`, `tests/core/render-ghost.test.ts`, a new `tests/card/card-ghost-turn.spec.ts`.
- [x] S29.4 3D floors below turn (Sonnet, **judgement**: which builders read `ref` instead of points). `SceneOpts.turn?`
      turns every solid's base, holes and point about the origin before `shift`; `setBelow` entries carry `turn`; the
      crown matrices and the contact shadows of a floor below follow the turn (a tree's crown ellipse turns with it);
      the below cache keys on the turn. Test: unit, a turned scene's slab corner, a wall end, a stair step corner and a
      crown centre are `placePoint` of the stored ones within 1e-6, and a crown's ellipse axis is turned; Playwright
      through the hook on the fixture, `floors_below: solid`: the ground's stair footprint corners under the first floor
      lie where the truth says within 1 cm; a tap on the turned floor below picks nothing; 20 floor switches leave no
      mesh behind; the chunk under its limit.
      Files: `src/core/scene-build.ts`, `src/card/three/view3d.ts`, `src/card/three/crowns.ts`,
      `src/card/three/shade.ts`, `tests/core/scene-shift.test.ts`, `tests/card/card-3d-below.spec.ts`.
- [x] S29.5 The card reads the pose (Sonnet). The card's ghost and `_sync3dBelow` call `floorPlace`; `_sync3dBelow`'s
      compare includes the turn. Test: changing only a floor's `rotation` in the card's layout redraws the ghost and
      calls `setBelow` again (fails with the old compare); the ghost-only tap opens nothing on a turned ghost; the card's
      and the editor's ghost path `d` are equal for the same layout and floor (parity, through `renderFloor` in both).
      Files: `src/card/floorplan-studio-card.ts`, `tests/card/card-ghost.spec.ts`, `tests/card/card-3d-below.spec.ts`,
      `tests/card/view-parity.spec.ts`.

Lane writer (`src/editor/state.ts`, `src/core/align.ts`):
- [x] S29.6 One pose writer and the session pose (Sonnet, **judgement**: when the exact pose is trusted).
      `EditorState.setPose(key, { rot, off })`: normalises, rounds the rotation to 0.01 and the offset to 0.1 cm, one
      undo step, none when unchanged, deletes each key at 0, refused under Lock plan with `planBlocked`, false beyond
      `COORD_LIMIT`; `setOffset` becomes a wrapper (now 0.1 cm); `addFloor` copies the lowest floor's rotation.
      `nudgeFloor(key, screenDir, cm, viewTurn)` and `turnFloor(key, deg, pivot)` apply to the exact session pose as the
      spec says and write through `setPose`; the exact pose resets whenever its rounding differs from the stored pose.
      Test: every combination of (rotation absent, 0, set) x (offset absent, zero, set) x (lock on, off) x (lowest,
      middle, unknown floor) x (rotation in range, 180, -180, 359.99, NaN), every result passes `validate`, each no-op
      leaves no step; the drift property: 3600 turns of +0.1 then 3600 of -0.1, and a seeded mix of all four angle steps
      and all moves, with the pivot at `[12, -7]` and at `[1830, 940]`: the rotation back within 0.01, the offset within
      0.1 cm, the pivot's house point within 0.1 cm at every press; a nudge at view turn 90 moves along the screen
      direction; after an undo the next press starts from the stored pose.
      Files: `src/editor/state.ts`, `tests/editor/floor-offset-state.test.ts`, a new `tests/editor/floor-pose.test.ts`.
- [x] S29.7 Align keeps the turn (Sonnet). `alignFloor(upper, lower, turn = 0)` turns the upper floor's lines by `turn`
      before it searches; the result's `t` is in the lower floor's frame, so the new place is `{ turn, shift: t }`;
      `alignKey` adds the turn. Test: the S27 fixture unchanged at turn 0; the hand-align fixture's first floor with its
      true turn given finds its true shift within 2 cm; a move only keeps the key, a turn changes it; junk turn reads
      as 0, never a throw.
      Files: `src/core/align.ts`, `tests/core/align.test.ts`.

Lane report (a new `src/core/hand-align.ts`):
- [x] S29.8 Stair report and Align stairs (Sonnet, **judgement**: the reversed flight). `stairAxis(t)` (low-edge and
      top-edge middles of a straight flight, the centre of a round one, from `stairBlocks`); `stairReport(upper, lower,
      place)` (per upper stair the nearest lower stair, centre distance, axis angle modulo 180, none for round);
      `stairPlace(upper, lower, place)` (the Align stairs answer and its words). Test: on the fixture's truth,
      `stairPlace` from identity gives the true place within 2 cm and 0.2 degrees; a flight drawn reversed on one floor
      gives the same; round stairs move only; no stairs, one floor without, junk stairs give null and never throw; the
      report's numbers on a hand-computed case.
      Files: `src/core/hand-align.ts`, `src/core/index.ts`, a new `tests/core/hand-align.test.ts`.

Wave 2, one lane after wave 1 is merged; tasks run in order (they share `editor-app.ts` and `inspector.ts`):

Lane studio (`src/editor/editor-app.ts`, `src/editor/inspector.ts`, `src/editor/guide.ts`, `src/editor/styles.ts`):
- [x] S29.9 The Studio's ghost and the panel's buttons (Sonnet). `ghostOpts` uses `floorPlace`; the ghost shows while
      Align is open; no edit handles, the pivot cross by class rule; the Move cross, the Turn pair and the two step
      controls with their defaults and `localStorage` memory as the spec says; the "this floor moves" line and the
      button labels; Apply keeps the turn (S29.7) through `setPose`. Test, real `page.mouse` at each button's centre on
      the fixture's first floor: each of the six buttons changes the pose by the selected step in the right direction,
      one undo step each, at view turn 0 and 90; the ghost corner's pixel moves the opposite way on screen; a step
      choice changes the next press and survives a reload; `localStorage` throwing gives the defaults and no error; no
      `circle.h` while open; computed-style pairs for the selected step (`aria-pressed`) and the pivot cross's
      `pointer-events`.
      Files: `src/editor/editor-app.ts`, `src/editor/inspector.ts`, `src/editor/styles.ts`,
      `tests/editor/align-mode.spec.ts`, a new `tests/editor/align-buttons.spec.ts`.
- [x] S29.10 Keys, readout and Reset (Sonnet). Arrows and `,` `.` on the editor host while Align is open, by the selected
      steps; `ev.repeat` ignored; nothing while a text field has focus; arrows still pan outside Align; the offset and
      rotation boxes (typed values, one step per change, junk shows the value again); Reset zeroes both in one step;
      Help lists the keys. Test, real `page.keyboard`: one press, one step of the right size and sign for each of the
      six keys; `keyboard.down` with five auto-repeat events then `up` gives one step; a key in the offset box leaves
      the floor alone; outside Align, ArrowRight pans and leaves the layout alone; the boxes take `3,5` and `-2.25` and
      ignore `abc`; Reset is one undo step; `guide-controls.spec.ts` follows.
      Files: `src/editor/editor-app.ts`, `src/editor/inspector.ts`, `src/editor/guide.ts`, a new
      `tests/editor/align-keys.spec.ts`.
- [x] S29.11 Stair report, Align stairs, and the panel at any width (Sonnet). The report rows and Align stairs through
      `stairReport` and `stairPlace`, the report live on every press; the panel order of the spec. Test: on the fixture
      the report's numbers match `stairReport` within 1 cm and 0.1 degree and change after a press; Align stairs gives
      the truth within 2 cm and 0.2 degrees in one step with its status text; disabled with no stairs below; at
      1024 x 768 and 380 x 800 with the toolbar wrapped, each panel control's centre is its own top element
      (`elementFromPoint`) after scrolling it into view, 44 px on a coarse pointer; reduced motion leaves no running
      animation.
      Files: `src/editor/inspector.ts`, `src/editor/editor-app.ts`, a new `tests/editor/align-stairs.spec.ts`.

Wave 3, in order on `task/s29-hand-align`:
- [x] S29.12 Exit test and docs (Sonnet; the docs part may go to Haiku). `hand-align-exit.spec.ts`: load the fixture in
      the Studio, Align stairs on the ground and then on the first floor with real clicks, Save; the card with
      `floors_below: solid` on the first floor: each floor's stair footprint corners within 2 cm of the one below's in
      the hook's bounds; the card's ghost corner pixel test as S29.3. `floorShift` removed from core, and a unit test
      greps `src/` for it. Docs: `docs/SPEC.md` (pose, `floorPlace`, the Align panel), `docs/editor.md` (Align: buttons,
      steps, keys, Reset, stairs), `docs/card.md` (the ghost and floors below follow the turn), the guide, CHANGELOG
      under Unreleased, DECISIONS (one entry per assumption that held and each change from it).
      Files: a new `tests/editor/hand-align-exit.spec.ts`, `src/core/floor-stack.ts`, `src/core/index.ts`, the docs.
- [x] S29.13 Shots (Sonnet; the coordinator looks). `npm run shots` gains a turned ghost on the demo's first floor (the
      page sets a rotation, as the ghost shots set an offset; `demo/layout.json` is not touched) and the 3D fixture with
      floors below solid; the coordinator opens them in blueprint, light and ha-dark and the Align panel at 1280 and
      380, dark and light, and lists what each shows.
      Files: `scripts/shots.mjs`.
- [x] S29.14 Verify (Sonnet): `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line; new
      tests `--repeat-each=10`; the size test and `card-3d-perf.spec.ts` read on their own; the exit test walked by hand
      once in the Studio.

Review (one Opus pass on the integrated build) then fixes with their tests; exit test: Align stairs lines the 3D stairs
up within 2 cm and 0.2 degrees.

## Sprint 30: Release 0.28.0, align searches angles

Branch `task/s30-align-angles`. Lanes branch off it as `task/s30-<lane>`, each in its own worktree with its own
`PW_PORT`, and merge back into `task/s30-align-angles`. Diego, 2026-10-11: his floors are turned against each other by a
few degrees, Auto align scores about 20 % on his house, and his stairs are not drawn alike on every floor. 0.27.0 gave
him hand align and Align stairs; this sprint makes Auto align find the turn itself. Spec: `docs/specs/hand-align.md`,
section "Sprint 30 (0.28.0)" (the search, the choice, weak evidence, the memo, criteria 13 to 24). Exit test: on
`hand-align-house.json` with no pose, Auto align then Apply on the ground and then on the first floor, with real
clicks, puts every outline corner of each floor within 2 cm of where the truth puts it and the turn within 0.2 degrees,
and the 3D stairs line up within 2 cm.

What the fixture says today (measured 2026-10-11, `alignFloor` of 0.27.0 at a given turn): the first floor scores 19.7 %
at turn 0, 81.9 % at its true 4 degrees and 81.3 % at -176; the ground 25.3 % at 0, 68.4 % at -2.5 and 68.4 % at 177.5.
So the fixture reproduces Diego's 20 % and also the trap: a half turn of a near-rectangular floor fits as well as the
right answer. The design must pick the small turn and say that the other one exists.

Rules. As Sprint 29: each task one outcome, its failing test written first and watched failing (finding 5), and the
report says how it failed; layout input is untrusted, every new core function never throws and checks every number
(finding 1); real `page.mouse` and `page.keyboard` at real coordinates on the real top element (finding 3); one undo step
per Apply, none when nothing changes (finding 6); a writer that builds a pose gets a test over every combination of its
inputs and every result passes `validate` (finding 12); a new Playwright test runs `--repeat-each=10` (finding 13); run
each command bare and read `$?` on its own line (finding 14); a change to a stylesheet runs `npm run shots` and is looked
at (finding 16). Test angles are asymmetric and not round (4.00, -2.50, 7.30, -9.70, 93.00), turned about a point that is
not the origin, so a sign, an axis or a pivot error fails. No coordinate from Diego's house anywhere: the fixtures are
`hand-align-house.json`, `align-house.json`, `stress-layout.json`, `demo/` and shapes built in the test.

Out of scope: a ghost preview of the proposal before Apply (Apply then Undo does it; open question 3); scale; matching
stairs or rooms as evidence for the search (stairs differ between Diego's floors, which is why Align stairs is a button);
aligning to any floor but the one below; a search run off the main thread; any card change (the card reads the pose).

Models. Every coder is Sonnet (`docs/WORKFLOW.md`). S30.1 is a design note owned by Opus: it fixes the constants, the
choice rule and the speed plan, and writes no product code. Marked **judgement** below: the brief carries the design
note's text and the coordinator reads the coder's own note (a comment block at the top of the change) before it accepts
the code. Opus reviews the integrated build once, as always.

Assumptions (Diego's open questions, below, each with the default this plan builds): the whole circle is searched, a
small change from the current turn is preferred and a far turn must win clearly; a symmetric floor's other answer is
named in the panel; no preview before Apply.

Wave 0, on `task/s30-align-angles`, before any code:
- [x] S30.1 Design note (Opus, **judgement**; no product code). Done 2026-10-12: no triage, an exact line index
      instead; `FAR_MARGIN` 25; `SAME_TURN` 2; every fit refined (DECISIONS). Fix, with a number and a reason each: the histogram (bin
      width, smoothing, the shortest line that counts, how many peaks), the candidate turns, the triage that keeps the
      full translation search affordable (what is evaluated must not depend on the current turn, see the spec's memo
      rule), the joint refinement (unknowns, linearisation point, weights, cap on the turn it may move, stop rule), the
      choice (`SMALL_TURN`, `FAR_MARGIN`, `ALT_WITHIN`, the tie order), determinism, and the time budget split. Probe the
      constants on the fixtures with a scratch script (scratchpad, never the repo) and paste the numbers: per candidate
      turn the score of the first and the ground floor, and the timing of the stress pair and the heavy floor. The
      spec's Sprint 30 section is the starting point; where the note changes it, the spec changes in the same commit.
      Done when: every constant in the spec has a value and a reason, the probe output is in the DECISIONS entry, and
      the coordinator has read it. Files: `docs/DECISIONS.md`, `docs/specs/hand-align.md`.

Wave 1, after S30.1. Two lanes in parallel, each in its own worktree; tasks inside a lane run in order.

Lane search (`src/core/align.ts`, `src/core/index.ts`, `tests/core/align.test.ts`, a new `tests/core/align-turn.test.ts`,
a new `tests/fixtures/align-turn.ts`):
- [x] S30.2 Candidate turns from direction histograms (Sonnet, **judgement**: the circular correlation and its peaks).
      0.27.0's `alignFloor(upper, lower, turn)` is renamed `alignShift` (same code, same answers); the S29.7 tests move to
      it unchanged. `turnCandidates(upper, lower)` returns the candidate turns in degrees, as S30.1 fixed them: each
      correlation peak `θ` in (-45, 45] and `θ ± 90`, `θ + 180`, plus 0; sorted, deduplicated, at most the cap; `[0]` for
      junk or a floor with no lines. A new test helper `tests/fixtures/align-turn.ts`: `turnedFloor(floor, deg, about,
      shift)` (structure points and stairs placed by a known place, with the true place it returns), a seeded noise
      generator, a symmetric square house, a plus-shaped house, and a floor with no lines. Test, failing first: for the
      `align-house` first floor and the hand-align first and ground floors, turned by each of -9.70, -6.20, -3.30, -1.10,
      -0.35, 0.40, 1.80, 4.00, 7.30, 9.95, 23.00, -31.00 and 93.00 degrees about `[370, -120]`, the candidates hold the
      true turn within 0.5 degree (the probe: within 0.020); at most the cap for a 10 000-point circle (a flat histogram); `[0]` for junk and no
      lines; the same input twice gives the same array; the outline started at another vertex and the walls in
      reverse order give the same array.
      Files: `src/core/align.ts`, `src/core/index.ts`, `tests/core/align.test.ts`, `tests/core/align-turn.test.ts`,
      `tests/fixtures/align-turn.ts`.
- [x] S30.3 Joint refinement of turn and shift (Sonnet, **judgement**: the linearisation point and the weights).
      `refinePlace(samples, lines, place)` as S30.1 says: robust weighted least squares in turn and shift together,
      linearised about the samples' weighted centre, the same weights as `refine`, the turn moved by at most the note's
      cap, kept only when the score is no lower and the residual smaller (as `refine`). Test, failing first: from a start
      0.6 degree and 8 cm off the truth, on the turned `align-house` first floor and on a plain rectangle, it ends within
      0.05 degree and 0.5 cm, in both directions of each error (not on the hand ground: its basin is narrower, two of
      four starts end 0.13 degree off); a start already at the truth stays within 0.01 degree and 0.1 cm; one sample
      (no lever) leaves the turn alone; one wall on one wall turned 0.6 degree is found; junk never throws. With the turn
      unknown removed (shift only), the first case fails.
      Files: `src/core/align.ts`, `tests/core/align-turn.test.ts`.
- [x] S30.4 `alignFloor` searches the turn (Sonnet, **judgement**: the choice rule and the tie order).
      `alignCandidates(upper, lower)` (every candidate turn searched with `alignShift`'s translation search, every fit
      refined by `refinePlace`, rounded as the spec says, scored on all samples, merged within `SAME_TURN`; independent
      of any current turn);
      `chooseAlign(fits, from = 0)` (the spec's choice: small tier about `from`, far tier by `FAR_MARGIN` and not weak,
      ties, `alt`); `alignFloor(upper, lower, from = 0)` is the two together and returns `{ turn, t, score, weak, alt }`
      or null. Test, failing first (they fail with `alignFloor` = `alignShift`):
      - the hand-align first floor from identity: the truth within 0.2 degree and every outline corner within 2 cm; the
        same for the ground; `alt` names a turn within 1 degree of the half turn (the rectangle and the L's block fit
        both ways), and `weak` is false;
      - each of the turns in S30.2's list, in both directions, on the three floors, from `from = 0`: within 0.2 degree
        and 2 cm at every outline corner for the small ones; 23.00, -31.00 and 93.00 on the `align-house` L over a copy
        of itself are found (the far tier wins by its margin); the `align-house` rectangle at plus or minus 93 gives the
        truth or its half-turn twin, with `alt` naming the other; the hand-align floors at 23.00 and -31.00 are found,
        and at plus or minus 93 either found or answered near 0 with `alt` naming the truth or its twin (never
        confident and wrong);
      - prior: the hand-align first floor with `from = 184` gives -176 (within 0.2), with `from = 0` gives 4;
      - a symmetric square house turned 2 degrees: the answer is 2 within 0.2 and `alt` is not null; never a confident
        answer (`weak` false and `alt` null) on it;
      - noisy but answerable: the `align-house` first floor turned 3.40 degrees, every point jittered up to 4 cm (seeded)
        and 15 stray lines added: within 0.5 degree and 5 cm, and its score below the clean one's;
      - no answer: two unrelated seeded random star polygons (6 to 10 corners, a few stray walls): `weak` is true or
        `alt` is not null, for each of 20 seeds (not orthogonal houses: they share real corners);
      - the far margin: the 0.27.0 corner-rectangle generator, 2000 seeds, never lands turned (at `FAR_MARGIN` 15 it
        did 23 times);
      - far from the origin: an L at [1e7 - 900, 1e7 - 700] turned 3.37 about its centre is found within 0.2 degree and
        2 cm (it fails without keeping the centre when the turn is rounded);
      - a floor with no lines, or a lower floor with none: null; junk floors and junk `from` (`NaN`, `"4"`, `null`, `[4]`,
        `1e308`) never throw, junk `from` reads as 0;
      - determinism: twice deep equal; another start vertex, reversed walls and shuffled rooms within 0.01 degree and
        0.1 cm; `alignCandidates` is equal whatever `from` the caller later passes;
      - every S27, S28 and S29 `alignFloor` test still passes with `turn` 0 (the demo's identical floors give turn 0
        exactly, `t` `[0, 0]`, score 100; the 200 seeded corner rectangles never land in another corner or at 90
        degrees).
      Files: `src/core/align.ts`, `src/core/index.ts`, `tests/core/align.test.ts`, `tests/core/align-turn.test.ts`.
- [x] S30.5 Time budget (Sonnet). Make the search fit the budget without changing an answer: every S30.4 test still
      passes. How (S30.1): the exact line index of the spec's time budget, used by every score, nearest and residual
      query. First record golden answers from the scan (`alignShift` and `alignFloor` on every fixture pair and the
      seeded cases), then add the index and check deep equality on all of them. No triage. Test (vitest, the slower of two runs counts): each consecutive floor pair of `stress-layout.json`, as stored
      and with the upper floor turned 7.30 degrees about its centre, under 600 ms; the stress first floor with the 300
      short external walls of `align-mode.spec.ts` on it and on the ground, under 600 ms; the 10 000-point circle still
      under 8000 ms; `alignShift` on the stress pair still under 200 ms. Report the measured numbers.
      Files: `src/core/align.ts`, `tests/core/align.test.ts`.

Lane words (a new `src/core/align-words.ts`; reads only the result shape S30.1 fixed):
- [x] S30.6 What the panel says (Sonnet). Done 2026-10-12: `alignSummary` returns `{ score, alt, move }`, `alignStatus(result, place, name)` the Apply line (DECISIONS). `alignSummary(result, place, pivot)` returns the panel's lines as plain
      strings: the score line (match, weak, or alt as the spec words them), the change from the current place in words
      ("Turn 4.0° clockwise, move the centre 34 cm right, 12 cm up"; the move is the pivot's, in the floor below's frame;
      no turn words under 0.05 degree; "Already aligned" when nothing changes), and Apply's status ("Aligned to Ground: 82
      % match, turned 4.0°"). Test, failing first: each of the spec's states with asymmetric numbers; clockwise and
      anticlockwise; a turn that crosses 180 says the short way ("turn 3.0° anticlockwise", not 357); `alt` of the half
      turn reads "a half turn (-176.0°)"; junk numbers give no `NaN` in any string; a name with `"><script>` is never
      in the output unescaped where it is HTML (it is text: the panel renders it with Lit text bindings, finding 2).
      Files: `src/core/align-words.ts`, `src/core/index.ts`, a new `tests/core/align-words.test.ts`.

Wave 2, after wave 1 is merged. Two lanes in parallel:

Lane state (`src/editor/state.ts`):
- [x] S30.7 `alignToBelow` applies the turn (Sonnet). `EditorState.alignToBelow(key)` reads `from` from
      `floorPlace(layout, key, below).turn`, calls `alignFloor(upper, lower, from)` and writes
      `poseFromPlace(layout, key, below, { turn: r.turn, shift: r.t })` through `setPose`: one undo step, none when the
      pose does not change, refused under Lock plan, the exact session pose starts again from the stored one. Test,
      failing first: on the hand-align house from no pose, `alignToBelow("ground")` then `"first"`: each floor's outline
      corners in the house within 2 cm of the truth's and the rotation within 0.2 degree; every combination of (upper
      rotation absent, 4, -176) x (lower rotation absent, -2.5) x (offset absent, set) x (lock on, off) x (lowest,
      middle, unknown floor): every result passes `validate`, each no-op leaves no undo step; a turn press after it
      still moves by one step (hand align after Apply).
      Files: `src/editor/state.ts`, `tests/editor/floor-offset-state.test.ts`, `tests/editor/floor-pose.test.ts`.

Lane studio (`src/editor/editor-app.ts`, `src/editor/inspector.ts`, `src/editor/styles.ts`):
- [x] S30.8 The Align panel shows and applies the turn (Sonnet, **judgement**: the memo split). Done 2026-10-12 (DECISIONS). `alignPreview`
      memoises `alignCandidates` on `alignKeyOf(upper)#alignKeyOf(lower)` (no turn: the expensive part does not read it)
      and calls `chooseAlign(fits, place.turn)` on every render (cheap). The panel's Auto align block shows
      `alignSummary`'s lines: `#alignScore`, a new `#alignAlt` (only with `alt`), `#alignMove`; Apply writes the turn and
      the offset through `setPose` with `alignSummary`'s status. Apply stays a button whatever the score; Move, Turn,
      the boxes and Align stairs work after it. Test, real `page.mouse` on `hand-align-house.json` (a new
      `tests/editor/align-turn.spec.ts`): the ground from no pose shows "Turn 2.5° anticlockwise" in `#alignMove` and an
      `#alignAlt` line, Apply puts the ground's outline corners within 2 cm of the truth, one undo step, Undo restores
      no pose; then a Move right press moves by the step; a Turn press, ten Move presses and ten undos run no search
      (`alignSearches` unchanged) and a moved wall runs one; with the first floor stored at the truth's pose the panel
      says "Already aligned" and Apply is disabled; a weak case (a lower floor that shares only one wall) shows the weak
      line and Apply still applies; Lock plan refuses Apply and writes nothing; opening Align on the heavy stress
      floor shows `#alignScore` within 1500 ms of the click. `align-mode.spec.ts` and `align-buttons.spec.ts` follow
      (the old "a turn searches once" and the preview of a turned floor change meaning: say so in the DECISIONS entry).
      A `getComputedStyle` pair for `#alignAlt` if it gets its own rule (finding 10). At 1024 x 768 and 380 x 800 with
      the toolbar wrapped, Apply and `#alignAlt` are their own top element at their centre.
      Files: `src/editor/editor-app.ts`, `src/editor/inspector.ts`, `src/editor/styles.ts`, a new
      `tests/editor/align-turn.spec.ts`, `tests/editor/align-mode.spec.ts`, `tests/editor/align-buttons.spec.ts`.

Wave 3, in order on `task/s30-align-angles`:
- [x] S30.9 Exit test and docs (Sonnet; the docs part may go to Haiku). `tests/editor/align-turn-exit.spec.ts`: load
      the hand-align house with no pose in the Studio; Align on the ground, Apply; Align on the first floor, Apply; with
      real clicks; Save; the saved file validates; each floor's outline corners in the house within 2 cm of the truth's
      and the rotation within 0.2 degree; the card with `floors_below: solid` on the first floor: each floor's stair
      footprint corners within 2 cm of the one below's in the hook's bounds. Docs: `docs/SPEC.md` (Align finds the turn;
      the 0.28.0 note), `docs/editor.md` (Auto align: what it says, the other-turn line, Apply), the guide, the README
      state table, CHANGELOG under Unreleased, DECISIONS (one entry per assumption that held and each change from it).
      Files: a new `tests/editor/align-turn-exit.spec.ts`, `src/editor/guide.ts`, the docs.
- [x] S30.10 Shots (Sonnet; the coordinator looks). `npm run shots` gains the Align panel on the hand-align ground from
      no pose (the turn line and the other-turn line showing) and after Apply, at 1280 and 380, in blueprint, light and
      ha-dark. The coordinator opens them and lists what each shows.
      Files: `scripts/shots.mjs`.
- [x] S30.11 Verify (Sonnet): `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line;
      new tests `--repeat-each=10`; the S30.5 budget numbers read on their own; the exit test walked by hand once in the
      Studio; each S30.4 group run once with the turn search removed (`alignFloor` = `alignShift`) to see it fail, then
      restored.

Review (one Opus pass on the integrated build, against `docs/WORKFLOW.md`'s checklist plus: can any path write a pose
the user did not press Apply for; can a symmetric floor get a confident wrong answer; is the result the same on a second
run and in another line order), then fixes with their tests and the re-check. Exit test: S30.9.

### Open questions for Diego (each with the default this plan builds)

1. **How far does Auto align look?** Default: the whole circle, but a turn within 10 degrees of the floor's current turn
   is preferred, and a turn further away wins only when it scores 25 points better and is not weak (15 in the first
   draft; S30.1 measured why 15 is too few). Other option: look
   only within 10 degrees (faster, simpler, never finds a plan traced sideways).
2. **Say when another turn fits as well?** Default: yes, one line under the score, such as "A half turn (-176.0°) fits
   about as well (81 %). Check the plan before you apply it." On a near-rectangular house, likely yours, that line will
   show every time. Other option: name it only when both turns are within 10 degrees of the current one.
3. **Preview before Apply?** Default: no. Apply is one undo step, so Apply, look, Undo is the preview. Other option: draw
   the proposed place as a second ghost while the panel is open (a render change, a day more).

## Sprint 31: Release 0.29.0, card layout and touch

Branch `task/s31-card-touch`. Lanes branch off it as `task/s31-<lane>`, each in its own worktree with its own `PW_PORT`,
and merge back into `task/s31-card-touch`. Roadmap row 31, from Diego's review of 2026-10-08: "one side sheet in the
card (Overview › Floor › Room › Device)"; chrome sits beside the plan, not over it. Spec: `docs/specs/card-layout-touch.md`
(today's card, decisions D1 to D4, the old keys in the new frame, accessible names, criteria 1 to 12, tap tasks K1 to
K5). Exit test: K1 to K5 at their target tap counts on 768 x 1024 and 390 x 844, real taps, from a cold card.

**Waits for Diego's yes on D1 to D4** (open questions at the end). Until then the defaults are the assumptions
(DECISIONS 2026-10-13). Wave 0 and wave 1 do not depend on the answers; wave 2 does.

Rules. As Sprint 30: each task one outcome, its failing test written first and watched failing, and the report says how it
failed (finding 5); real `page.touchscreen`, `page.mouse` and `page.keyboard` at real coordinates on the real top element
(finding 3); a new Playwright test runs `--repeat-each=10`, no `waitForTimeout`, no retry, waits on a state (finding 13);
each command bare, `$?` on its own line (finding 14); every CSS rule that matters gets its `getComputedStyle` pair, a
coarse rule beside its fine twin (finding 10); behaviour lives in a class rule, never a presentation attribute (finding
18); a test that pinned an old default or an old chrome spot sets its own premise (finding 19); a stubbed `hass` shape is
copied from what the card sends (finding 21); a change to a stylesheet runs `npm run shots` and is looked at (finding 16);
every interpolated name goes through a Lit text binding (finding 2). Keys stay on the card host, never `window`
(finding 6). Nothing new is drawn by `renderFloor`; `src/core/render.ts` is not touched (finding 8).

Studio parity. Everything here is card chrome: the header bar, the sheet, ⋯, the cluster, fit to height, the 44 px
rules, the plan's focus ring. None of it is a plan view feature, so the Studio gets no twin (memory: every **view**
feature of the editor is also in the card; that still holds, `view-parity.spec.ts` keeps one row per Studio control and
only the "In the card" column moves). Keys on the plan: the Studio selects by its Outline and its own keys (S24.5); no
twin. Say so in each task's DECISIONS line.

Out of scope: the Studio; new YAML keys; Sprint 32 extras; 3D centring; any change to `src/core/render.ts`.

Models. Every coder is Sonnet (`docs/WORKFLOW.md`). Marked **judgement** below: the brief carries the spec's section
and the coordinator reads the coder's note (a comment block at the top of the change) before it accepts the code. Opus
reviews the integrated build once.

Wave 0, on `task/s31-card-touch`, one coder, before any product code:
- [x] S31.1 Tap tasks red, and the baseline (Sonnet). A helper `tests/card/touch-helpers.ts`: `bootTouch(page, size,
      config)` (stress layout, the `card-find.spec.ts` states, `__realDetailDefault`, storage cleared, `hasTouch` and
      `isMobile` so `pointer: coarse` matches, asserted), `tapRole(page, role, name)` (finds the control by the spec's
      accessible name inside the card's shadow root, scrolls it in, checks it is the top element at the tap point,
      taps with `page.touchscreen.tap`, counts), `taps(page)`, `typed(page)`. `tests/card/card-tasks.spec.ts`: K1 to K5
      on tablet and phone, each asserting its tap count, its exact `callService` calls and (K2 phone) the icon box
      above the sheet. Run on 0.28.1 by hand with the old controls to measure today's counts (a scratch script, not
      committed); the tests themselves use the new names, so they fail now: mark each failing one `test.fail()` with
      "S31.11 removes this". Measure the card's gzip size against the size test's limit.
      Done when: the counts of today and the headroom are in a DECISIONS entry; every `test.fail()` fails for the
      reason expected (a missing named control, not a timeout); the helpers are used by no other file yet.
      Files: new `tests/card/touch-helpers.ts`, new `tests/card/card-tasks.spec.ts`, `docs/DECISIONS.md`.

Wave 1, three lanes in parallel after S31.1, new files only, each in its own worktree:

Lane frame (a new `src/card/frame.ts`, pure, no DOM):
- [x] S31.2 Frame maths (Sonnet, **judgement**: the phone minimum and the snap rule). `frameMode(width)` (`side` at 640
      and up, `bottom` under, `none` for kiosk or no sheet); `sideWidth(width)` (`clamp(260, 32 %, 320)`);
      `sideOpenByDefault(width)` (900 and up); `cardHeight({ planAspect, width, viewportH, haHeader, chrome, mode })`
      (D4 assumption and D2's phone minimum); `sheetStops(cardH, headerH)` (peek 64, half `max(50 %, 340)` capped, full);
      `snapSheet(h, velocity, stops)` (nearest; a fling over 0.5 px/ms goes one stop its way); `nextOnHandleTap(stop)`.
      Test, failing first: the breakpoints at 639, 640, 899, 900; a 1:3 tall and a 3:1 wide plan at 390, 768, 1024 wide
      under 844, 1024, 768 high; the phone minimum on; every stop from every stop with velocities -2, -0.6, -0.4, 0,
      0.4, 0.6, 2; a card shorter than peek plus header; junk (`NaN`, negative, `Infinity`) never throws and gives a
      finite answer.
      Files: new `src/card/frame.ts`, new `tests/card/frame.test.ts`.

Lane menu (a new `src/card/more-menu.ts`):
- [x] S31.3 `<fp-menu>` (Sonnet). A menu button and its menu, like `<fp-search>`: takes `items` (sections of
      `radio`, `check` and `action` items with label, value, checked, disabled), fires `fp-menu-pick` with the item;
      ARIA menu (`aria-haspopup`, `aria-expanded`, `menuitemradio`, `menuitemcheckbox`, `menuitem`); Enter, Space and
      ArrowDown open it on the first checked or first item; arrows, Home, End move; Escape and Tab close it and give
      focus back to the button; a tap outside closes it; it opens below the button and stays inside its host's box
      (a full-width panel when the host is under 640 px); colours only through `--fp-*`; items 44 px under
      `pointer: coarse`, 32 under fine, each with its computed-style pair. Test: Playwright on a new
      `tests/card/menu-harness.html`, real keyboard and real taps, every step; two menus on one page; a label
      `"><script>` shows as text.
      Files: new `src/card/more-menu.ts`, new `tests/card/menu-harness.html`, new `tests/card/menu-harness.ts`,
      new `tests/card/more-menu.spec.ts`.

Lane focus (a new `src/card/plan-focus.ts`, and `src/card/view-keys.ts`):
- [x] S31.4 Spatial focus and the plan's keys (Sonnet, **judgement**: the direction cone and the tie-break).
      `nextInDirection(points, from, dir)` over screen points: the nearest point inside a 45 degree half-cone about
      `dir`, by distance along `dir` plus twice the cross distance; none, `from`. `firstFocus(points, centre)`.
      `planKeyFor(ev, deviceFocused)` beside `viewKeyFor`: plain arrows move focus when a device has focus and pan
      otherwise; Shift + arrows pan always; Enter and Space open; Escape leaves; Space resets only without a focused
      device. `viewKeyOf` keeps its answers for the Studio (its tests unchanged). Test, failing first: a 5 x 5 grid
      turned 45 degrees about `[37, -12]`, every point to every direction by hand; collinear points; two at equal cost
      (stable: lower index); one point; empty; junk points skipped; every key x (device focused, not) x (Shift, not) x
      (in a text field, not).
      Files: new `src/card/plan-focus.ts`, `src/card/view-keys.ts`, new `tests/card/plan-focus.test.ts`,
      `tests/card/view-keys.test.ts`.

Wave 2, one lane after wave 1 is merged and Diego has answered; tasks run in order (they share
`src/card/floorplan-studio-card.ts`):

Lane card (`src/card/floorplan-studio-card.ts`, `src/card/popup-ui.ts`, a new `src/card/touch-css.ts`):
- [x] S31.5 Chrome around the plan (Sonnet, **judgement**: the grid and the test migration). The host becomes a grid:
      header bar, side sheet, stage (the `svg` or `.fp-3d`), cluster on the stage. Floor tabs move into the header;
      Search and View options buttons there (View options opens today's toolbar in a plain box until S31.6); the
      Overview becomes the side sheet at 640 and up through `frameMode`, with the rail, Back and the crumb; drag and
      `_activePos` go (the stored `x`, `y` are ignored, the fold kept); `_positionToolbar` and `_placeTopDock` go;
      under 640 the sheet stays today's panel until S31.8. Old keys as the spec's table. Test, failing first: criterion
      2 at 1280 x 900 and 768 x 1024; criterion 5; criterion 9 for each key; the plan's box is the stage's; a pan, a
      pinch and a double tap land where they did (the zoom maths read the stage). Migrate the tests that read
      `.fp-zoom`, `.fp-stack`, `.fp-floors` positions or `.fp-active` drag; list each one and why in the report.
      Files: `src/card/floorplan-studio-card.ts`, `tests/card/card-chrome.spec.ts` (new), the migrated specs.
- [x] S31.6 ⋯ holds the look (Sonnet). `<fp-menu>` with D3's items; Layers and Detail leave the Overview; the old
      toolbar and stack go, the cluster keeps +, −, Fit (Reset camera in 3D). Each item writes what the old control
      wrote, through the same view memory. `docs/card.md` "Studio and card" table: the "In the card" column for each
      moved control. Test, failing first: criterion 7; each item changes the plan as the old control did (the S7.4,
      S12, S25.8 and S24.8 specs that drove the old controls now drive the menu); `view-parity.spec.ts` passes.
      Files: `src/card/floorplan-studio-card.ts`, `docs/card.md`, `tests/card/card-menu.spec.ts` (new),
      `tests/card/view-parity.spec.ts`, the specs of the old controls.
- [x] S31.7 Fit to height (Sonnet). The host's height from `cardHeight`, read from `visualViewport` and HA's
      `--header-height`; a resize recomputes. Sections rows and `:host([panel])` unchanged. Test, failing first:
      criterion 4, on the demo and the stress house at 1024 x 768, 768 x 1024 and 390 x 844; a sections-like parent
      with a fixed height gives the 0.28.1 box; a panel-view host gives it too.
      Files: `src/card/floorplan-studio-card.ts`, `tests/card/card-fit-height.spec.ts` (new).
- [x] S31.8 The phone bottom sheet (Sonnet, **judgement**: the drag and the pan-to-visible). Under 640: the sheet at
      peek under the plan; the handle drags with pointer capture through `snapSheet`; levels Overview › Floor › Room ›
      Device; a device tap and a locate open the Device level at half with today's popup content (the popup does not
      float on a phone); the plan pans so the room or device is in the visible part; Back and Escape step up. Test,
      failing first: criterion 6 with real `page.mouse` drags (down, ten moves, up) and real taps; K1, K2 and K5 on the
      phone reach their screens (counts are S31.11's); the icon box above the sheet after a locate; reduced motion;
      `hass` mid-drag; a floor switch at Device level.
      Files: `src/card/floorplan-studio-card.ts`, `src/card/popup-ui.ts`, `tests/card/card-bottom-sheet.spec.ts` (new).
- [x] S31.9 44 px on a coarse pointer (Sonnet). `TOUCH_CSS` in a new `src/card/touch-css.ts`, joined to the card's
      styles: header controls, tabs, rail, Back, handle, rows (40 to 44), layer and detail chips, popup buttons and
      sliders, dialog buttons and checkbox rows, the cluster; fine pointer unchanged. Test, failing first: criterion 3
      over every state it lists, at 768 x 1024 and 390 x 844, by walking every control in the shadow root and in
      `<fp-search>`; a computed-style pair per rule (coarse 44, fine its old size), each red with its rule removed.
      Files: new `src/card/touch-css.ts`, `src/card/floorplan-studio-card.ts`, `tests/card/touch-targets.spec.ts` (new).
- [x] S31.10 Keys on the plan (Sonnet). The stage is one Tab stop with D4's role and name; the focus ring is chrome
      placed over the device's screen box (like `.fp-pulse`), with a hidden status line; `planKeyFor` and
      `nextInDirection` over the drawn devices' screen centres (`g[data-x]` boxes; hidden ones skipped); a focused
      device off view pans in; Enter opens the popup or the Device level; focus survives `hass`, is dropped on a floor
      switch and on `setConfig`. Test, failing first: criterion 8 with real `page.keyboard`, on the demo turned 45
      degrees; a focus ring computed-style pair (`pointer-events: none` by class); two cards.
      Files: `src/card/floorplan-studio-card.ts`, `tests/card/card-plan-keys.spec.ts` (new).

Wave 3, in order on `task/s31-card-touch`:
- [x] S31.11 Exit test, docs, shots, verify (Sonnet; the docs part may go to Haiku). Remove every `test.fail()` from
      `card-tasks.spec.ts`; K1 to K5 pass at their counts on both sizes, `--repeat-each=10`. Docs: `docs/card.md`
      (Size, Studio and card, Kiosk mode, Overview, Picking a room, Tap hold and hover, View memory keys), `docs/SPEC.md`
      card behaviours, the README state table, CHANGELOG under Unreleased, DECISIONS (each assumption that held, each
      change). `scripts/shots.mjs`: criterion 12's shots; the coordinator opens them in three themes and lists what
      each shows. `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line; the size
      test read on its own; K2 walked by hand once at 390 x 844.
      Files: `tests/card/card-tasks.spec.ts`, `scripts/shots.mjs`, the docs.

Review (one Opus pass on the integrated build, against `docs/WORKFLOW.md`'s checklist plus: does any chrome cover the plan
where the spec says it must not; is every coarse target 44 px in a state the test does not walk; can a key reach a second
card; does a `hass` update reset the sheet, the menu or the focus), then fixes with their tests and the re-check. Exit
test: S31.11.

### Open questions for Diego (each with the default this plan builds)

1. **D1, where the chrome goes.** Default: a header bar (floor tabs, Search, ⋯), one sheet beside the plan from 640 px
   (folded to a rail under 900 px), a bottom sheet on a phone, only +, −, Fit on the plan; a tap on the plan opens the
   popup on a tablet, the Device level on a phone. Other option: keep the floating Overview from 640 px up.
2. **D2, the phone sheet.** Default: peek 64 px, half `max(50 %, 340 px)`, full; drag, fling or tap the handle; the card
   is at least `min(screen, 640 px)` tall on a phone. Other option: peek and full only, by tap.
3. **D3, the ⋯ menu.** Default: everything about the look (View, Tilt, Walls, Floor below, Theme, Labels, Names,
   Detail, Layers, Rotate, Reset view). Other option: View and Rotate stay in the header.
4. **D4, keys on the plan.** Default: one Tab stop, arrows walk devices once one has focus, Shift + arrows pan, Enter
   opens. Other option: each device a Tab stop, arrows always pan.

## Sprint 32: Release 0.30.0, 3D framing

Branch `task/s32-3d-framing`. Lanes branch off it as `task/s32-<lane>`, each in its own worktree with its own `PW_PORT`,
and merge back. From Diego, 2026-10-14: "fix all 3", the three Known limits of `docs/card.md` (no re-fit when the card
narrows, the half sheet covers the house, a room pick does not move the camera). Spec: `docs/specs/card-3d-framing.md`
(terms, decisions F1 to F4, criteria 1 to 13, open questions Q1 to Q5). The roadmap's row 32 (extras) moves to Sprint 33,
0.31.0; S32.8 updates the table.

**Waits for Diego's yes on Q1 to Q5.** Until then the defaults are the assumptions. Waves 0 and 1 do not depend on the
answers; S32.6 and S32.7 do.

Exit test: `tests/card/card-3d-framing.spec.ts`, every case green with no `test.fail()` left, at 768 x 1024,
1024 x 768, 390 x 844 and 844 x 390, `--repeat-each=10`; then the full suite.

Rules. As Sprint 31: each task one outcome, its failing test written first and watched failing, the report says how it
failed (finding 5); real `page.mouse`, `page.touchscreen` and `page.keyboard` at real coordinates on the real top element
(finding 3); a new Playwright test runs `--repeat-each=10`, no `waitForTimeout`, waits on `data-easing` and `data-drawn`
(finding 13); each command bare, `$?` on its own line (finding 14); a camera is measured on screen through the test
hook's projection against the visible box read from the DOM, never by reading back the number the code set; untrusted
input never throws (finding 1); a test that pinned the old sphere distance moves to the new premise in the same commit
(finding 19); no new CSS is planned, and any rule that appears gets its `getComputedStyle` pair (finding 10); a change
to 3D drawing runs `npm run shots` and is looked at (finding 16). `src/core/render.ts` is not touched (finding 8).

Studio parity. The Studio has no 3D view (`real-3d.md`, decision B). No twin; each DECISIONS line says so.

Out of scope: 2D and 2.5D framing; framing a device (Q4); new YAML keys; Sprint 33's extras.

Models. Coders are Sonnet. **Judgement** tasks carry the spec section in the brief, and the coordinator reads the
coder's note (a comment block at the top of the change) before accepting. Opus reviews the integrated build once.

Wave 0 and wave 1 run together, three lanes, no shared file:

Lane red (test hook and the exit spec):
- [x] S32.1 The framing tests, red (Sonnet). Test hook in `view3d.ts`, inside `if (__FP3D_TEST__)` only: `box("floor")`
      and `box(roomIndex)`, the eight corners of the box (spec, Terms) projected by `project`, as `{left, top, right,
      bottom}` on the page. `tests/card/helpers-3d.ts`: `visibleBox(page)` (the `.fp-3d` rect, less the bottom sheet's
      cover at its `data-stop` from the card's `--fp-sheet-*`), `inside(box, vis, 8)`, `fitted(box, vis)`,
      `settled(page)` (waits for `data-easing` absent and `data-drawn` stable over two frames). New
      `tests/card/card-3d-framing.spec.ts`: criteria 1 to 9, each case on its sizes. Mark every case that fails today
      `test.fail()` with "S32.n removes this"; criterion 1 at the start camera may already pass at some sizes: say which.
      Done when: each `test.fail()` fails on its assertion (outside, not fitted, camera unchanged), not a timeout; the
      shipped `www/` build has no hook (the size test passes unchanged).
      Files: `src/card/three/view3d.ts` (hook block only), `tests/card/helpers-3d.ts`, new
      `tests/card/card-3d-framing.spec.ts`.

Lane maths (the 3D chunk, pure):
- [x] S32.2 `fitBox`, `project` and `glide` (Sonnet, **judgement**: the bisection bounds and the lens shift sign). New
      `src/card/three/frame3d.ts`, no three.js import, as spec F4. Test, failing first, `tests/card/three-frame3d.test.ts`:
      criterion 10. `project` against three's `PerspectiveCamera` plus `setViewOffset` (vitest imports three) over 500
      seeded boxes, angles, canvases and visible boxes, 0.01 px; `fitBox` tight on one side within 0.5 px, the other
      inside; a visible box off-centre (the lower half covered) puts the box's centre on its centre; `glide` ends, short
      way across ±π, log distance; junk (`NaN`, `Infinity`, negative, zero canvas, inverted box, visible box outside
      the canvas) returns null or finite, never throws.
      Files: new `src/card/three/frame3d.ts`, new `tests/card/three-frame3d.test.ts`.

Lane cover (the card's frame maths, pure):
- [x] S32.3 `coverOf` (Sonnet). In `src/card/frame.ts` beside `sheetStops`: `coverOf(stage, card, frame, stops, stop)`
      returns `{top, right, bottom, left}` px: only `bottom` in the `bottom` frame, `stage.bottom − (card.bottom −
      stops[stop])` clamped to `[0, stage height]`; 0 for `side` and `none`. Test, failing first, in
      `tests/card/frame.test.ts`: each stop at 390 x 844 and 360 x 640, a card shorter than peek plus header, side and
      none frames, junk rects.
      Files: `src/card/frame.ts`, `tests/card/frame.test.ts`.

Wave 2, after S32.2:
- [x] S32.4 The orbit frames a box (Sonnet, **judgement**: F1's rule). `src/card/three/orbit.ts`: the unit (spec, Terms),
      a px cover with a two-axis `shift`, `frameTo(box)` through `fitBox`, `setVisible(canvas, cover)` with F1 (framed:
      frame again; moved: distance follows the unit; under 120 px: ignored; under 1 px: ignored), `focus(box)` and
      `unfocus()` that keep the pre-focus camera, `state()` as the floor camera while focused, `restore` not framed,
      any `rotate`, `zoom` or `pan` makes it moved. `setInset`, `setAspect` go. Test, failing first, in
      `tests/card/three-orbit.test.ts`: every F1 branch; framed then resized gives a fresh fit; moved then resized keeps
      angles, target and `state().zoom`; focus, orbit, `state()` is the floor camera with the new angles; unfocus
      returns the pre-focus distance and target; the S14.4 state and restore tests still hold (premise kept: zoom is a
      multiple of the unit). Migrate the inset tests (named in the report).
      Files: `src/card/three/orbit.ts`, `tests/card/three-orbit.test.ts`.

Wave 3, one lane, in order (each task shares `view3d.ts` and the card file):
- [x] S32.5 Re-fit on a new box (Sonnet). Limit 1. `view3d.ts`: `setFrame({ cover, room })` replaces `setInset`
      (idempotent by key, `data-frame` instead of `data-inset`), `prepare` applies the two-axis shift, the
      ResizeObserver calls `orbit.setVisible`, pointer and wheel mark the camera moved. Card: `_apply3dInset` becomes
      `_apply3dFrame` with `coverOf` (room passed as null in this task). Remove the `test.fail()` of criteria 1, 2 and
      3. Migrate the tests that pinned `dist` or read `data-inset` (`card-3d-narrow`, `card-3d`, `card-3d-floors`,
      `card-3d-pan`, `card-3d-live`, `card-view-memory-3d`), each named with its new premise.
      Files: `src/card/three/view3d.ts`, `src/card/floorplan-studio-card.ts`, the migrated specs.
- [x] S32.6 Frame above the bottom sheet (Sonnet). Limit 2. The card calls `_apply3dFrame` on every stop change
      (handle tap, snap, Back, a pick), not on drag moves; the view glides on a cover change and jumps on a canvas
      resize (F1); reduced motion jumps. Remove the `test.fail()` of criterion 4.
      Files: `src/card/floorplan-studio-card.ts`, `src/card/three/view3d.ts`.
- [x] S32.7 Room focus (Sonnet, **judgement**: the glide's cancel and the double-tap delay). Limit 3. View: `room` in
      `setFrame` focuses the room box (from the room's solid, padded 50 cm), unfocus on null, the glide in the frame
      loop with `data-easing`, cancelled by pointerdown and wheel on the canvas, `camera()` the floor camera. Card: the
      room from `_picked()`; a canvas tap's pick reaches `setFrame` after `DOUBLE_TAP_MS` (a timer cleared by the
      second tap, by `setConfig` and by disconnect); a row or search pick at once; `_forgetCamera` drops the focus.
      Remove the `test.fail()` of criteria 5 to 9. Migrate `card-3d-pick` cases that tap one point twice (re-project
      after the glide).
      Files: `src/card/three/view3d.ts`, `src/card/floorplan-studio-card.ts`, `tests/card/card-3d-pick.spec.ts`.

Wave 4, on `task/s32-3d-framing`:
- [x] S32.8 Exit, docs, shots (Sonnet; the docs part may go to Haiku). Docs part done 2026-10-14 (card.md, SPEC.md, roadmap table, CHANGELOG, DECISIONS). Still open: shots, `--repeat-each=10` of the whole file, the full suite, the phone walk. No `test.fail()` left in
      `card-3d-framing.spec.ts`; the whole file `--repeat-each=10`. Docs: `docs/card.md` 3D view (resize, sheet, room
      focus, Back) and Known limits (the three lines go; anything still true stays), `docs/SPEC.md` card behaviours, the
      roadmap table (32 is 3D framing, extras move to 33, 0.31.0), CHANGELOG under Unreleased, DECISIONS (each default
      that held or changed, Q1 to Q5 as answered). `npm run shots`, the 3D shots looked at in three themes before
      `--accept`. `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line; the size test
      read on its own; 3D on a phone walked once by hand at 390 x 844.
      Files: `tests/card/card-3d-framing.spec.ts`, `docs/card.md`, `docs/SPEC.md`, `docs/PLAN.md`, `CHANGELOG.md`,
      `docs/DECISIONS.md`, `shots/` baseline.

Review: one Opus pass on the integrated build, against `docs/WORKFLOW.md`'s checklist plus: is the house measured on
screen or only read back; can a resize snap a turned camera; does a `hass` update or a second card restart a glide; is
a focused camera ever stored. Fixes with their tests, then the re-check.

- [x] S32.9 Release 0.30.0. After the review and Diego's yes on push and tag: `docs/WORKFLOW.md`, Release, every step,
      ending with the version read back from Home Assistant and 3D tried on the phone. Done 2026-10-14: tag v0.30.0 (c64d52d), CHANGELOG 0.30.0. The Home Assistant read-back and the phone check are not recorded in the repo.

Dependencies: S32.1, S32.2, S32.3 at once; S32.4 after S32.2; S32.5 after S32.1, S32.3, S32.4; S32.6 after S32.5;
S32.7 after S32.6; S32.8 after S32.7; S32.9 after the review.

### Open questions for Diego (each with the default this plan builds)

1. **A turned camera on resize.** Default: keeps its angles and target, the distance follows the box, never snapped.
   Other: after a change of over 25 % (a tablet turned) fit the house again at the current angles.
2. **A room already in view.** Default: a pick always glides to the room. Other: move only when it is not wholly in view.
3. **Back.** Default: the camera from before the first focus, at the current angles. Other: a fresh fit of the floor.
4. **A device from Search in 3D.** Default: the camera does not move. Other: focus the device's room.
5. **The first 3D picture.** Default: the exact box fit for every framing. Other: keep the 0.85 sphere for the first
   draw and Reset.

## Sprint 33: Release 0.31.0, extras part 1

Branch `task/s33-extras`. Lanes branch off it as `task/s33-<lane>`, each in its own worktree with its own `PW_PORT`,
and merge back. Diego, 2026-10-15, asked whether the six extras of roadmap row 33 should be split. They are: Sprint 33
takes the four with one clear reading (fan type, `tap_action`, saved views, dashboard strategy); Sprint 34 takes
favourites and the heat map, which need his answer first. Spec: `docs/specs/extras-s33.md` (the split, decisions X1 to
X6, criteria 1 to 12, open questions Q1 to Q6).

**Approved by Diego 2026-10-15 with the defaults.** Lane fan
depends on Q6 only in S33.1's two table rows; lane views on Q1; lane tap on Q5; lane strategy on Q4.

Exit test: one acceptance test per item, green with no `test.fail()` left: `tests/core/fan-type.test.ts` and
`tests/card/card-fan.spec.ts` (criteria 1 to 4), `tests/card/card-tap-action.spec.ts` (5 to 7),
`tests/core/saved-views.test.ts`, `tests/editor/saved-views.spec.ts` and `tests/card/card-saved-views.spec.ts` (8 to
10), `tests/card/strategy.test.ts` (11); then the full suite (12).

Rules. As Sprint 32: each task one outcome, its failing test written first and watched failing, the report says how it
failed (finding 5); real `page.mouse` at real coordinates on the real top element (finding 3); a new Playwright test
runs `--repeat-each=10`, no `waitForTimeout` (finding 13); each command bare, `$?` on its own line (finding 14);
layout files and card YAML are untrusted, `validate`, `migrate` and every config reader never throw (finding 1);
every interpolated name escaped, tested with `"><script>` (finding 2); a writer never commits an invalid layout, tested
over every combination of its inputs (finding 12); a new union member is a decision in every per-type table
(findings 17, 20); a stubbed reply is copied from the code that sends it (finding 21); a change to `render.ts` or a
stylesheet runs `npm run shots` and is looked at (finding 16); any new CSS rule that matters gets its
`getComputedStyle` pair (finding 10).

Studio parity (memory rule). Saved views: both, `viewsSub` joins `view-parity.spec.ts`. Fan: both, through
`renderFloor` and the type menu. `tap_action`: card only, on purpose (a Studio click selects). Strategy: card bundle
only; the Studio's Install code shows the snippet. Each DECISIONS line says which.

Out of scope: favourites, heat map (Sprint 34); a 3D camera in a saved view; per-device `tap_action`; retyping
existing `fan.*` devices; schema v3.

Models. Coders are Sonnet. **Judgement** tasks carry the spec section in the brief, and the coordinator reads the
coder's note before accepting. Opus reviews the integrated build once.

Wave 1, four lanes, no shared file except where named:

Lane fan (core tables, then the popup):
- [x] S33.1 Fan is a device type (Sonnet). `fan` joins `DeviceType` and `DEVICE_TYPES` after `alarm`, with spec X1's
      entry in every per-type table. Test, failing first, new `tests/core/fan-type.test.ts`: `typeForEntity` of a
      `fan.*` is `fan`; `validate` takes a fan device; `DEVICE_ICONS.fan` starts with `M`; `NO_TOGGLE` lacks it;
      `ROOM_ROW_TAP.fan` is `toggle`; `FLOOR_OFF_GROUP.fan` is `fans` and `OFF_GROUPS` is lights, switches, plugs, fans,
      media; `--fp-dev-fan` is set in every theme. Then adding the member turns every iterating test red;
      work down them (the report lists each with its decision; the `room-info` test that pins the toggle set moves to
      the new premise, finding 19). The two copied lists, `src/card/three/palette.ts` and `tests/core/icons.test.ts`,
      do not fail on their own: update them by hand, and make `icons.test.ts` import `DEVICE_TYPES`. `npm run
      docs:schema`. `npm run shots`, the fan in both states in every theme, looked at.
      Files: `src/core/schema.ts`, `src/core/ha.ts`, `src/core/icons.ts`, `src/core/render.ts` (colour var only),
      the theme files, `src/core/{active,attention,categories,floor-off,heights,room-info,solids,state-text,layers}.ts`,
      `src/card/three/palette.ts`, `src/editor` type menu, the iterating tests, `docs/schema.md`, the demo (one fan).
- [x] S33.2 Fan speed in the popup (Sonnet). Spec X1, Speed. A `fan` with `percentage` and `supported_features & 1`
      gets a slider; release makes one `fan.set_percentage`. Test, failing first, `tests/card/card-fan.spec.ts`:
      criteria 3 and 4 with real clicks and a real drag; a fan without SET_SPEED gets no slider; `percentage` junk
      (`"40"`, `NaN`, 140) draws no slider or a clamped one, never throws.
      Files: `src/card/popup.ts`, `src/card/popup-ui.ts`, `tests/card/card-fan.spec.ts`.

Lane tap (pure first):
- [x] S33.3 Read `tap_action` and `hold_action` (Sonnet). New `src/card/tap-action.ts`: `tapActionOf(raw)` and
      `holdActionOf(raw)` return one of spec X2's actions; a string is the action; anything else is the default plus a
      `warn` flag. Test, failing first, new `tests/card/tap-action.test.ts`: every action, every unsupported HA action,
      `__proto__`, arrays, numbers, null, an object with a getter that throws.
      Files: new `src/card/tap-action.ts`, new `tests/card/tap-action.test.ts`.

Lane views (schema first):
- [x] S33.6 `Layout.views` in the schema (Sonnet). Spec X3: the type, `MAX_VIEWS`, `validate`, and `migrate` passing
      `views` through and dropping bad entries. Test, failing first, new `tests/core/saved-views.test.ts`: criterion 8,
      plus a layout saved with views, run through `migrate` and `validate` again, keeps them (today `migrate` drops the
      key). `npm run docs:schema`.
      Files: `src/core/schema.ts`, `src/core/migrate.ts`, new `tests/core/saved-views.test.ts`, `docs/schema.md`.

Lane strategy (pure first):
- [x] S33.9 Build a dashboard from a layout (Sonnet). New `src/card/strategy.ts`: `dashboardFor(result, config)`,
      where `result` is the load reply or an error, returns the Lovelace dashboard of spec X4. Test, failing first,
      new `tests/card/strategy.test.ts`: three floors in order, slugs, merged `card` options that never replace `type`
      or `floor`, a floor named `__proto__`, a title with `"><script>` (passed as data, never as HTML), no layout, an
      error, an invalid layout, junk `config`.
      Files: new `src/card/strategy.ts`, new `tests/card/strategy.test.ts`.

Wave 2, after wave 1. Lane views' Studio task runs beside the card lane; the card file takes one task at a time:

- [x] S33.7 Saved views in the Studio (Sonnet, **judgement**: what "Save current view" stores when the floor is
      shown whole). Spec X3, Studio. View menu `#viewsSub`: Save current view (name, Open in), apply, Rename, Delete;
      one undo step for save, rename and delete, none for apply; Delete floor drops its views in the same step. Test,
      failing first: `tests/editor/saved-views.test.ts` (state: every floor operation on a layout with views, then
      `validate`; one undo step each; an unchanged rename is no step, finding 6) and
      `tests/editor/saved-views.spec.ts` (criterion 9 with real clicks; a `"><script>` name drawn as text).
      Files: `src/editor/state.ts`, `src/editor/toolbar.ts`, `src/editor/editor-app.ts`, the two tests.
- [x] S33.4 `tap_action` in the card (Sonnet, **judgement**: where the toggle branch sits against the stack and the
      vacuum). `bindDeviceActions` takes the two actions; the card passes them from `setConfig`; one console warning
      per card for an unsupported action. Test, failing first, new `tests/card/card-tap-action.spec.ts`: criteria 5 to
      7 with real clicks and a real 600 ms hold, `hass.callService` recorded; a stack still fans first; kiosk never
      holds; doors and appliances unchanged.
      Files: `src/card/actions.ts`, `src/card/floorplan-studio-card.ts`, the new spec.
- [x] S33.5 Tap and Hold in the Edit-card form (Sonnet). Two selects; a default left out of the YAML. Test, failing
      first, in `tests/card/config-editor.spec.ts`: pick Toggle, the config gains `tap_action: {action: toggle}`; back
      to Popup, the key is gone.
      Files: `src/card/config-editor.ts`, `tests/card/config-editor.spec.ts`.
- [x] S33.8 Saved views in the card (Sonnet). After S33.4 (shared card file) and S33.6. Spec X3, Card: the Views
      section of the ⋯ menu, apply as a viewer's pick, Reset view to the config. Test, failing first, new
      `tests/card/card-saved-views.spec.ts`: criterion 10 with real clicks, in 2D and 3D; a view on a floor the card's
      `floors` leaves out is not offered; a `hass` update keeps the applied view; the `viewsSub` row in
      `view-parity.spec.ts` and the table in `docs/card.md`.
      Files: `src/card/more-menu.ts`, `src/card/floorplan-studio-card.ts`, `tests/card/card-saved-views.spec.ts`,
      `tests/card/view-parity.spec.ts`, `docs/card.md` (the parity table only).
- [x] S33.10 The strategy element (Sonnet). After S33.9 and S33.8 (the card bundle's entry). `defineElement(
      "ll-strategy-dashboard-floorplan-studio", ...)` with `static async generate(config, hass)` calling
      `floorplan_studio/load` and `dashboardFor`. Test, failing first, in `tests/card/strategy.test.ts`: the element
      is defined after the bundle loads; `generate` with a stub `hass.connection.sendMessagePromise` whose reply is
      `{ layout }` (shape copied from `custom_components/floorplan_studio/websocket.py`, said in the test) returns
      criterion 11's dashboard; a rejected promise returns the error view. Studio: File, Install code shows "Or as a
      strategy" with the three lines; a test reads them.
      Files: `src/card/strategy.ts`, the card entry, `src/editor/editor-app.ts` (Install code only), the tests.

Wave 3, on `task/s33-extras`:
- [x] S33.11 Exit, docs, shots (Sonnet; the docs part may go to Haiku). Every exit-test file green, `--repeat-each=10`
      on each new Playwright file. Docs: `docs/card.md` (Config keys: `tap_action`, `hold_action`; Tap, hold and hover:
      the line that says `tap_action` is not an option goes; Saved views; A premade dashboard: the strategy; fan in
      What a device looks like), `docs/editor.md` (Saved views), `docs/SPEC.md` (schema `views`, fan type, the `ac`
      line), `README.md` state table, CHANGELOG under Unreleased (the older-card note from the spec's Risks),
      DECISIONS (each default that held or changed, Q1 and Q4 to Q6 as answered). `npm run shots`, looked at in three
      themes before `--accept`. `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its own line.
      Files: the docs, `shots/` baseline.

Review: one Opus pass on the integrated build, against `docs/WORKFLOW.md`'s checklist plus: can any Studio operation
leave a view on a missing floor; does `migrate` keep views through a save and a reload; does `toggle` ever turn a
non-light off without asking; does every table name `fan`, the two copied lists too; does the strategy ever throw on
a bad layout. Fixes with their tests, then the re-check.

- [x] S33.12 Release 0.31.0. After the review and Diego's yes on push and tag: `docs/WORKFLOW.md`, Release, every step,
      ending with the version read back from Home Assistant, a fan tapped on the phone, and a dashboard made from the
      strategy on Diego's HA, read back. Done 2026-10-15: tag v0.31.0 (3b4bc25), CHANGELOG 0.31.0. The Home Assistant read-back and the phone check are not recorded in the repo.

Dependencies: S33.1, S33.3, S33.6, S33.9 at once; S33.2 after S33.1; S33.7 after S33.6; S33.4 after S33.3; S33.5
after S33.4; S33.8 after S33.4 and S33.6; S33.10 after S33.8 and S33.9; S33.11 after all; S33.12 after the review.

### Open questions for Diego (each with the default this plan builds)

The spec's Q1 to Q6; Q2 and Q3 belong to Sprint 34.

1. **Saved views.** Default: in the layout, saved in the Studio, shown by every card. Other: per viewer, in the
   browser, from the card.
4. **Strategy.** Default: one panel view per floor. Other: one view with the switcher.
5. **`tap_action`.** Default: card-wide, `popup`, `more-info`, `toggle`, `none`; OFF asks for non-lights. Other:
   per device too, or HA's full action set.
6. **Fan.** Default: in All off as Fans, ceiling height. Other: left out of All off, floor height.

## Sprint 34: Release 0.32.0, extras part 2

Branch `task/s34-extras`. Lanes branch off it as `task/s34-<lane>`, each in its own worktree with its own `PW_PORT`,
and merge back. Spec: `docs/specs/extras-s34.md` (decisions F1 to F9 and H1 to H9, criteria 1 to 16, questions Q1 to
Q3). Diego, 2026-10-17, took the defaults of S33's Q2 and Q3: favourites are a card YAML list, not per user; the heat
map is current temperature or humidity from the room's existing sensors, no history, no new room key.

**Approved by Diego 2026-10-17 on the defaults; questions below use their defaults.** Lane heat depends on Q1 in
S34.6's scale table, on Q2 in S34.6's source rule, on Q3 in S34.7's two CSS pairs and the night branch.

Exit test: one acceptance test per item, green with no `test.fail()` left: `tests/card/favourites.test.ts` (criterion
1), `tests/card/card-favourites.spec.ts` (2 to 6), `tests/core/search.test.ts` (7), `tests/card/config-editor.spec.ts`
(8), `tests/core/heat.test.ts` (9), `tests/core/render-heat.test.ts` (10, 11), `tests/card/heat-css.spec.ts` (12),
`tests/card/card-heat-map.spec.ts` (13), `tests/editor/heat-map.spec.ts` and `tests/card/view-parity.spec.ts` (14);
then the shots (15) and the full suite (16).

Rules. As Sprint 33: each task one outcome, its failing test written first and watched failing, the report says how it
failed (finding 5); real `page.mouse` at real coordinates on the real top element (finding 3); a new Playwright test
runs `--repeat-each=10`, no `waitForTimeout` (finding 13); each command bare, `$?` on its own line (finding 14);
card YAML and stored view memory are untrusted, every reader never throws (finding 1); every interpolated name
escaped, tested with `"><script>` (finding 2); a per-member table iterates its union (`DEVICE_TYPES`, `RoomKind`,
`HEAT_KINDS`) so a new member fails until decided (findings 17, 20); every CSS rule that matters gets a
`getComputedStyle` pair that fails with the rule removed (finding 10); a change to `render.ts` or a stylesheet runs
`npm run shots` and is looked at (finding 16); a test that pins a theme sets it first (finding 19); a stubbed `hass`
state is copied from what Home Assistant sends (finding 21).

No schema change: no new layout key, `validate` and `migrate` untouched, so no schema review pass. The Opus pass reads
the two YAML readers and `parseStoredView` as untrusted input instead.

Studio parity (memory rule). Heat map: both, through `renderFloor`; the Studio's View menu gets `#heatSub`,
`view-parity.spec.ts` and `docs/card.md` get its row. Favourites: card only, on purpose (Overview chrome; the Studio has
its Outline; a card cannot write a layout and the Studio does not read card YAML). Search rank: shared code, the Studio
passes no favourites. Each DECISIONS line says which.

Out of scope: per-user favourites, a popup star; heat from history; heat in 3D; a room key for the heat sensor;
`climate` as a heat source; card keys for the scale.

Models. Coders are Sonnet. **Judgement** tasks carry the spec section in the brief, and the coordinator reads the
coder's note before accepting. Opus reviews the integrated build once.

Wave 1, three lanes, pure code, no shared file:

Lane fav (pure first):
- [x] S34.1 Read `favourites` (Sonnet). New `src/card/favourites.ts`: `favouritesOf(config)` returns `{ ids, warn }`
      per spec F1 (`favourites`, alias `favorites`, entity-id shape, repeats, `MAX_FAVOURITES` 24). Test, failing first,
      new `tests/card/favourites.test.ts`: criterion 1, plus a getter that throws and a 10,000-item list.
      Files: new `src/card/favourites.ts`, new `tests/card/favourites.test.ts`.
- [x] S34.2 Resolve favourites to things on the plan (Sonnet). After S34.1, same file. `favouriteRefs(layout, ids,
      floors)` returns `{ entity, floor, ref: ThingRef }[]` in the list's order: a device's `entity` or a linked piece's
      (`pieceDevice`), first in layout order, only on the floors given; unknown entities dropped (F4). Test, failing
      first, in `tests/card/favourites.test.ts`: order kept; a piece; an entity on a floor left out; two devices on
      one entity; a floor named `__proto__`; junk layout rows skipped, never thrown on.
      Files: `src/card/favourites.ts`, `tests/card/favourites.test.ts`.

Lane search:
- [x] S34.3 Favourites rank first in Search (Sonnet). `searchIndex(index, query, limit, first?)`: within a tier a
      favourite entity sorts first (F6). Test, failing first, in `tests/core/search.test.ts`: criterion 7 with an
      asymmetric case (the favourite's name longer than the other's, so name length alone would put it second);
      `first` omitted gives today's order on the demo, entry for entry.
      Files: `src/core/search.ts`, `tests/core/search.test.ts`.

Lane heat (pure first):
- [x] S34.6 Heat maths (Sonnet, **judgement**: the unit and bounds rules at the edges). New `src/core/heat.ts`:
      `HEAT_KINDS` (`off`, `temperature`, `humidity`), `heatKindOf(raw)` (junk is `off` plus a warn flag),
      `HEAT_SCALE` (spec H3), `HEAT_SOURCE: Record<DeviceType, HeatKind | null>`, `roomHeat(f, i, kind, state)`
      returning `{ text, t } | null` by spec H2 and H3, and `heatLegend(kind)`. `readings.ts` gains `meanValue` (the
      number and unit behind `meanReading`, which then formats it; its output is unchanged, its tests untouched).
      Test, failing first, new `tests/core/heat.test.ts`: criterion 9; °F 75.2 is `t` 0.8; 15 °C and 30 °C clamp to
      0 and 1 with the real number in `text`; humidity 101 and temperature 95 are not readings; a list with one
      unavailable and one readable sensor uses the readable one; a list with none readable falls back to the devices;
      `HEAT_SOURCE` iterates `DEVICE_TYPES` against a table written in the test; `RoomKind` iterates against
      `ROOM_OWNS`; every `HEAT_KINDS` member but `off` has a scale and a legend.
      Files: new `src/core/heat.ts`, `src/core/readings.ts`, `src/core/index.ts` (exports), new
      `tests/core/heat.test.ts`.

Wave 2, after wave 1. The card file takes one task at a time:

- [x] S34.7 Heat in `renderFloor` (Sonnet, **judgement**: the three humidity tokens and the mix share, read off the
      shots in every theme). After S34.6. `RenderOpts.heat?: HeatKind`. Spec H4, H5: class `heat` and `--fp-heat` on a
      heated room's polygon; the readout line shows the heat value for the mode's kind, also under `labels: false`
      (class `heat-val`); no `room-night` in a heat mode; tokens `--fp-hum-dry`, `--fp-hum-mid`, `--fp-hum-wet` beside
      the plug ramp; the rule `.room.heat` mixing the ramp 55 % into `--fp-room-fill` in oklch. Tests, failing first:
      new `tests/core/render-heat.test.ts` (criteria 10 and 11, the byte-for-byte case run over every `RenderOpts`
      combination the existing render tests use) and new `tests/card/heat-css.spec.ts` (criterion 12, every theme in
      `THEMES`, each pair reverted once to watch it fail). `scripts/shots.mjs` gains `heat-temperature` and
      `heat-humidity` states on the `on` states; `npm run shots`, blueprint, light and midnight looked at, Living and
      Bedroom at 4x, before `--accept`.
      Files: `src/core/render.ts`, the two new tests, `scripts/shots.mjs`, `shots/` baseline.
- [x] S34.4 The Favourites section (Sonnet, **judgement**: where the inline confirm sits in a row on a phone). After
      S34.2 and S34.3. Spec F2, F3, F5, F9: the section above Attention at the Overview level, rows with the popup's
      primary button through `_popupOp` and `_runOp`, the fold, floor badges; the card passes the favourite set to
      Search. One `console.warn` per card from `setConfig` when `favouritesOf` says so. Test, failing first, new
      `tests/card/card-favourites.spec.ts`: criteria 2 to 6 with real clicks and `hass.callService` recorded; a fold
      leaves Attention in view at 390 x 844; Search ranks the favourite (criterion 7 end to end); the row button per
      type iterates `DEVICE_TYPES` and matches what the popup offers for the same state.
      Files: `src/card/floorplan-studio-card.ts`, `tests/card/card-favourites.spec.ts`.
- [x] S34.5 Favourites in the Edit-card form (Sonnet). After S34.1. Spec F7: the input with its `datalist` of the
      layout's entities, Add, the list with remove buttons, the refusal line. Test, failing first, in
      `tests/card/config-editor.spec.ts`: criterion 8 with real clicks and typing; a `"><script>` friendly name in the
      datalist is text.
      Files: `src/card/config-editor.ts`, `tests/card/config-editor.spec.ts`.

Wave 3, after wave 2:

- [x] S34.8 The heat map in the card (Sonnet). After S34.4 (card file) and S34.7. Spec H7, H8: `heat_map` read with
      `heatKindOf`, one warning; the Heat map section of the ⋯ menu after Layers, hidden in 3D, kept under
      `view_switch: false`; `StoredView.heat` with `parseStoredView` dropping junk; `heat_map` in `_viewStorageKey`;
      Reset view; the legend strip (`heatLegend`) at the plan's bottom left in a heat mode, 2D and 2.5D only. Test,
      failing first, new `tests/card/card-heat-map.spec.ts`: criterion 13 with real clicks; a `hass` update keeps the
      mode; junk `heat_map` (`"Temperature"`, `1`, `__proto__`) is off and warns once; kiosk with `heat_map:
      temperature` heats the plan and shows the legend; a stored `heat: "lava"` is dropped. Plus a unit case in
      `tests/card/view-state.test.ts` for `parseStoredView`. Screenshots of the legend at 1280 and 380 wide, blueprint
      and light, looked at.
      Files: `src/card/floorplan-studio-card.ts`, `src/card/view-state.ts`, the new spec, `tests/card/view-state.test.ts`.
- [x] S34.9 Heat map in the Edit-card form (Sonnet). After S34.5 (same file). A Heat map select (Off, Temperature,
      Humidity); `off` drops the key. Test, failing first, in `tests/card/config-editor.spec.ts`: pick Humidity, the
      config gains `heat_map: humidity`; back to Off, the key is gone; junk shows Off and fires nothing.
      Files: `src/card/config-editor.ts`, `tests/card/config-editor.spec.ts`.
- [x] S34.10 The heat map in the Studio (Sonnet). After S34.7; its parity row after S34.8 merges. Spec H9: View,
      `#heatSub` (Off, Temperature, Humidity), kept in `view-memory.ts`, passed to `renderFloor`; the status bar shows
      `heatLegend`, or "Heat map: no readings" when no room is heated. Test, failing first, new
      `tests/editor/heat-map.spec.ts`: criterion 14 with real clicks, panel harness with states and standalone; the
      pick survives a reload and a `hass` update; the `heatSub` row in `tests/card/view-parity.spec.ts`
      (`item: "heat:temperature"`) and in the `docs/card.md` table.
      Files: `src/editor/toolbar.ts`, `src/editor/editor-app.ts`, `src/editor/view-memory.ts`,
      `src/editor/status-bar.ts`, the new spec, `tests/card/view-parity.spec.ts`, `docs/card.md` (the parity table
      only).

Wave 4, on `task/s34-extras`:
- [x] S34.11 Exit, docs, shots (Sonnet; the docs part may go to Haiku). Every exit-test file green, `--repeat-each=10`
      on each new Playwright file. Docs: `docs/card.md` (Config keys: `favourites`, `heat_map`; Overview: Favourites;
      a Heat map section; Studio and card: the parity line for favourites), `docs/editor.md` (View, Heat map),
      `docs/SPEC.md` (Card behaviours: heat map and favourites; no schema change), `README.md` feature list, CHANGELOG
      under Unreleased, DECISIONS (each default that held or changed, Q1 to Q3 as answered). `npm run shots`, looked at
      in three themes before `--accept`. `npm run lint`, `npm test`, `npx playwright test`, each bare with `$?` on its
      own line.
      Files: the docs, `shots/` baseline.

Review: one Opus pass on the integrated build, against `docs/WORKFLOW.md`'s checklist plus: can junk YAML or junk
memory throw or heat a room; can a favourite's inline button turn a non-light off without the confirm; does any heat
value print `NaN` or disagree with the room's readout; does `heat` omitted change one byte of the plan; does every
heat rule have a pair that fails without it; are the Studio and the card the same plan in a heat mode. Fixes with their
tests, then the re-check.

- [x] S34.12 Release 0.32.0. After the review and Diego's yes on push and tag: `docs/WORKFLOW.md`, Release, every step,
      ending with the version read back from Home Assistant, a favourite switched from the phone's Overview, and the
      heat map read on Diego's own floors. Done 2026-10-17: tag v0.32.0 (36ea843), CHANGELOG 0.32.0. The Home Assistant read-back and the phone check are not recorded in the repo.

Dependencies: S34.1, S34.3, S34.6 at once; S34.2 after S34.1; S34.7 after S34.6; S34.4 after S34.2 and S34.3; S34.5
after S34.1; S34.8 after S34.4 and S34.7; S34.9 after S34.5; S34.10 after S34.7 (its parity row after S34.8); S34.11
after all; S34.12 after the review.

### Open questions for Diego (each with the default this plan builds)

The spec's Q1 to Q3.

1. **Heat scale.** Default: fixed, 16 to 26 °C, 30 to 70 %, no key. Other: card keys for both ends, as the plug's.
2. **Sensors that feed a room.** Default: the room's own list when readable, else the sensor devices in the room.
   Other: the mean of both.
3. **Paint and night in a heat mode.** Default: the heat covers a painted room and the night veil is not drawn. Other:
   paint and veil stay.

## Sprint 35: Release 0.33.0, the car

Branch `task/s35-car`. Lanes branch off it as `task/s35-<lane>`, each in its own worktree with its own `PW_PORT`, and
merge back. Spec: `docs/specs/car-s35.md` (decisions C1 to C11, criteria 1 to 18, questions Q1 to Q9). Diego,
2026-10-17: a better car with attached entities, nine models, a tap that opens Home Assistant's dialog, a real fade
when away, and a question about a custom car card in a popover. Supersedes S16.1 and S16.2 (planned, never built).

**Waits for Diego's yes.** The plan builds the defaults. Q1 (the cap) gates S35.4, S35.6 and S35.8; Q2 shapes S35.1
and S35.7; Q3 and Q4 shape S35.6; Q6 sets two rows of S35.2's table; Q7 sets S35.4's level and alert; Q9 S35.4's old
symbol. Q5 (custom card) adds no task.

Exit test: one acceptance test per criterion, green with no `test.fail()` left: `tests/core/car-schema.test.ts` (1),
`tests/core/car-parts.test.ts` (2), `tests/core/car-status.test.ts` (3, 4), `tests/core/render-car.test.ts` (5, 6),
`tests/card/car-css.spec.ts` (7), the shots (8), `tests/core/scene-car.test.ts` and `tests/card/card-3d-car.spec.ts`
(9 to 11), `tests/card/card-car.spec.ts` (12 to 15), `tests/editor/car-panel.test.ts` and
`tests/editor/car-panel.spec.ts` (16), `size-budget.spec.ts` (17); then the full suite (18).

Rules. As Sprint 34: each task one outcome, its failing test written first and watched failing, the report says how it
failed (finding 5); real `page.mouse` at real coordinates on the real top element (finding 3); a new Playwright test
runs `--repeat-each=10`, no `waitForTimeout` (finding 13); each command bare, `$?` on its own line (finding 14); layout
files are untrusted, `validate` and `migrate` never throw and `migrate`'s output passes `validate` (finding 1); every
interpolated string escaped, tested with `"><script>` (finding 2); a writer never commits an invalid layout, tested
over every combination of its inputs (finding 12); a per-member table iterates its union (`DEVICE_TYPES`,
`CAR_MODELS`) so a new member fails until decided (findings 17, 20); every CSS rule that matters gets a
`getComputedStyle` pair that fails with the rule removed (finding 10); a change to `render.ts` or a stylesheet runs
`npm run shots` and is looked at (finding 16); a test that pins a theme sets it first, and a changed default moves the
tests that pinned it, each named (finding 19); a stubbed state is copied from what the integration sends, and the test
says which (finding 21).

Size. The card file is 117,117 gz; the cap is 118,000 until Diego answers Q1 (default 119,000). Every task that touches
a file in the card bundle (`src/core/*` but `scene-build.ts` and `live-build.ts`, `src/card/*` but `three/`) reports
`gzip -9 -c dist/floorplan-studio-card.js | wc -c` before and after. Only S35.8 changes `CARD_GROWTH_LIMIT`, and only
to the number Diego gave. The 3D work belongs in the chunk.

Schema: three optional keys on a car piece, no version bump. The Opus pass reads `validate` and `migrate` for the car
as untrusted input.

Studio parity (memory rule). The car on the plan: both, through `renderFloor`. The car panel and Convert: Studio only
(editing). Tap, hold, chooser, 3D: card only (a Studio click selects; the Studio has no 3D). No new View control, so no
`view-parity.spec.ts` row. Each DECISIONS line says which.

Out of scope: a custom card in a popover (C11, Later); GPS placement; car alerts in Attention; car commands from the
card; cylinder wheels, opening doors, lights; a Studio 2.5D or 3D preview.

Models. Coders are Sonnet. **Judgement** tasks carry the spec section in the brief, and the coordinator reads the
coder's note before accepting. The docs part of S35.8 may go to Haiku. Opus reviews the integrated build once.

Wave 1, pure core, two lanes:

Lane schema:
- [x] S35.1 Car keys in the schema (Sonnet). Spec C2. `CarModel`, `CAR_MODELS`, `MAX_CAR_ATTACHED` in
      `src/core/schema.ts`; `Furniture` gains `model`, `color`, `attached`; `validate` reports each junk shape, car only;
      `migrate` keeps the good parts and drops the rest; `attachedEntities` counts a car's `attached`. Test, failing
      first, new `tests/core/car-schema.test.ts`: criterion 1, every junk case through `validate` (no throw, the piece
      named) and through `migrate` then `validate` (passes, good parts kept); a layout with the keys round-trips;
      `attachedEntities` lists a car's attached. `npm run docs:schema`.
      Files: `src/core/schema.ts`, `src/core/migrate.ts`, `src/core/bind.ts`, new `tests/core/car-schema.test.ts`,
      `docs/schema.md`.
- [x] S35.2 Car models and shape (Sonnet, **judgement**: the profile numbers and the `truck` and `utility` reading, Q6,
      tuned by looking at the shots). After S35.1 (the union). Spec C3, C4. New `src/core/car.ts`: `CAR_SPEC` (footprint,
      height, profile), `carParts(model)` (unit-frame polygons: outline, rear glass, roof, windscreen, mirrors, bed,
      wheels, grille), `carTop(model)` (the 2D markup in the 100 x 100 symbol frame, paths built from the polygons).
      `FURNITURE.car` becomes 470 x 182; `furnitureHeight` of a car with no `height` is its model's H. Test, failing
      first, new `tests/core/car-parts.test.ts`: criterion 2 iterating `CAR_MODELS`; `carTop` holds only numbers and
      fixed class names; an unknown model is the sedan. The tests that pinned 450 x 180 or 150 move, each named.
      Files: new `src/core/car.ts`, `src/core/icons.ts`, `src/core/heights.ts`, `src/core/index.ts`, the new test, the
      moved tests.

Lane status:
- [x] S35.3 Car status and the per-type decisions (Sonnet, **judgement**: the role rules at their edges). Spec C5. In
      `src/core/car.ts` (own section; coordinate with S35.2 by committing it after S35.2's first commit, or in a
      separate `src/core/car-status.ts` if S35.2 is not merged yet): `carStatus(m, states)`, `carText`. `pieceDevice`
      reports a car piece with a main entity as `{ type: "car", entity, attached }`; `classOf` of a car is on while
      charging; `personClass` gives `away` to a car whose entity is a `device_tracker`; `stateText` for `car` is
      `carText`; `car` joins `NO_TOGGLE`; `ACTIVE_LIST_RULE.car` is `on`. Test, failing first, new
      `tests/core/car-status.test.ts`: criteria 3 and 4, states copied from the integrations' value lists in the spec
      (Renault `battery_charging`, Tesla Fleet and Volvo enum `charging`, Renault `charge_in_progress`, `stopped`);
      the per-type test iterates `DEVICE_TYPES` against C5's table; `no-toggle-types` and `active` tests move to the
      new premise, each named.
      Files: `src/core/car.ts` or new `src/core/car-status.ts`, `src/core/solids.ts` (`pieceDevice`),
      `src/core/render.ts` (`classOf`, `personClass` only), `src/core/state-text.ts`, `src/core/active.ts`,
      `src/card/actions.ts` (`NO_TOGGLE` only), the new test, the moved tests.

Wave 2, after wave 1. Three lanes; the card file takes one task at a time:

Lane plan:
- [x] S35.4 The car in 2D and 2.5D (Sonnet, **judgement**: how each model and state reads, in every theme). After S35.2
      and S35.3. Spec C4, C5, C7. `renderFloor` draws `carTop` for a car piece, the body colour through
      `--fp-car-body`, the classes `away`, `charging`, `alert`, the away mark and bolt badge, the level value (hidden at
      far detail); 2.5D draws the body and cabin prisms. `--fp-dev-car` in light, midnight and solarized, `devFor` in
      the rest. The demo gains a car on the ground floor's outside ground with `device_tracker.demo_car`,
      `sensor.demo_car_battery`, `binary_sensor.demo_car_charging`, `lock.demo_car_doors`, `sensor.demo_car_range` (in
      `demo/layout.json` and `demo/layout.v1.json`, as the fan was). Tests, failing first: new
      `tests/core/render-car.test.ts` (criteria 5 and 6, a `"><script>` name and a forged `color` that `migrate`
      dropped) and new `tests/card/car-css.spec.ts` (criterion 7, every theme in `THEMES`, each pair reverted once).
      `scripts/shots.mjs`: the three demo states and a test-only floor with the nine models (criterion 8). `npm run
      shots`, looked at at 4x before `--accept`. Card size before and after.
      Files: `src/core/render.ts`, `src/core/solids.ts` (the car's 2.5D), the theme files, `demo/layout.json`,
      `demo/layout.v1.json`, `scripts/shots.mjs`, the two new tests, `shots/` baseline.

Lane 3D:
- [x] S35.5 The car in 3D (Sonnet, **judgement**: the depth pre-pass and how the parts read at the 3D camera's angles).
      After S35.2 and S35.3. Spec C4, C6, C7. `Shape` gains `loft`; `scene-build.ts` emits the car's parts for its model
      (index, entity, role on each); the viewer meshes a loft, builds a car's parts as piece bodies, and applies
      `Live3D.pieces[i]` `{ on, away, charging, alert }` (`live-build.ts`) in place: charging lights the greenhouse, alert
      the roof, away the 0.35 fade with depth twins. The overlay draws the car's badge and level from the same markup as
      2D. New roles in `src/card/three/palette.ts`. Tests, failing first: new `tests/core/scene-car.test.ts` (criterion
      9's scene half, every model, `electric` without a grille, a junk piece never throws) and new
      `tests/card/card-3d-car.spec.ts` (criteria 9 to 11 with real taps on body, wheel and glass; the pixel test of
      criterion 10 through the `__fp3d` hook, which gains a way to hide the wheels; home again with no rebuild). Chunk
      size before and after; the card file must not grow from this task.
      Files: `src/core/scene-build.ts`, `src/core/live-build.ts`, `src/core/three-deps.ts`, `src/card/three/mesh.ts`,
      `src/card/three/view3d.ts`, `src/card/three/overlay.ts`, `src/card/three/palette.ts`, the two new tests.

Lane card and Studio:
- [x] S35.6 Tap, hold and kiosk for the car (Sonnet). After S35.3. Spec C8. In `bindDeviceActions`, a car piece: tap is
      more-info of the main entity, hold the chooser titled with the name and `carText`, rows main first then
      `attached`; kiosk taps on every linked piece do nothing. The chooser's title shows `carText`. Test, failing first,
      new `tests/card/card-car.spec.ts`: criteria 12 to 15 with real clicks and a real 600 ms hold, `hass-more-info`
      events recorded; criterion 13 fails on 0.32.0 (say so in the report); a `hass` update with the chooser open.
      Card size before and after.
      Files: `src/card/actions.ts`, `src/card/floorplan-studio-card.ts` (chooser title only), the new spec.
- [x] S35.7 The Studio's car panel (Sonnet, **judgement**: the order of the attached suggestions). After S35.1 and
      S35.2. Spec C9. The furniture panel's Car block: Model select with the `carTop` swatch, Colour (palette, input,
      Theme colour), main entity (trackers first), Attached with device-first suggestions and Add all from this car,
      Convert to car piece on a device or unlinked `car`. Tests, failing first: new `tests/editor/car-panel.test.ts`
      (every writer over every combination of its inputs, `validate` after each and after Undo and Redo; one step each,
      none for an unchanged value) and new `tests/editor/car-panel.spec.ts` (criterion 16 with real clicks, panel
      harness with an entity registry whose `dev` groups a car's entities, copied in shape from `hass-pickers.ts`'s
      `EntityReg`). Screenshots of the panel at 1280 and 380 wide, light and blueprint, looked at.
      Files: `src/editor/panels.ts`, `src/editor/state.ts`, the two new tests.

Wave 3, on `task/s35-car`:
- [x] S35.8 Exit, docs, shots, size (Sonnet; the docs part may go to Haiku). Every exit-test file green,
      `--repeat-each=10` on each new Playwright file. `size-budget.spec.ts`: `CARD_GROWTH_LIMIT` to the cap Diego gave
      (Q1), and the measured card and chunk sizes in DECISIONS. Docs: `docs/card.md` (What a device looks like: the car;
      Tap, hold and hover: the car piece row; Kiosk: linked pieces), `docs/editor.md` (the Car block, Convert),
      `docs/SPEC.md` (schema `model`, `color`, `attached` on a car piece; the car's state rules), `docs/schema.md`,
      README feature list, CHANGELOG under Unreleased (the older-card note: a card older than 0.33.0 draws a car piece as
      the old box and ignores the three keys), DECISIONS (each default that held or changed). "Later, not planned"
      keeps the custom-card item. `npm run shots`, looked at in three themes before `--accept`. `npm run lint`,
      `npm test`, `npx playwright test`, each bare with `$?` on its own line.
      Files: the docs, `tests/card/size-budget.spec.ts` (the limit only), `shots/` baseline.

Review: one Opus pass on the integrated build, against `docs/WORKFLOW.md`'s checklist plus: can a junk car key throw,
or survive `migrate` and fail `validate`; can a car's colour or name reach a style or markup unescaped; do 2D, 2.5D and
3D put the nose the same way at every `rot`; does an away car show its own wheels through its body from any camera;
does any car gesture switch anything, or reach Home Assistant's dialog in kiosk; does every per-type table name `car`
as C5 says; is the card file within the cap. Fixes with their tests, then the re-check.

- [x] S35.9 Release 0.33.0. After the review and Diego's yes on push and tag: `docs/WORKFLOW.md`, Release, every step,
      ending with the version read back from Home Assistant, Diego's car tapped on his phone (more-info opens), held
      (the chooser lists its entities), and seen away in 2D and 3D. Done 2026-10-18: tag v0.33.0 (7f61f25), CHANGELOG 0.33.0. The Home Assistant read-back and the phone check are not recorded in the repo.

Dependencies: S35.1 at once; S35.2 after S35.1's union; S35.3 at once (its file per the note); S35.4 after S35.2 and
S35.3; S35.5 after S35.2 and S35.3; S35.6 after S35.3, and after S35.4 if both touch the card file in the same week;
S35.7 after S35.1 and S35.2; S35.8 after all; S35.9 after the review.

Size of the sprint, honestly: seven build tasks, three of them judgement, in three waves; larger than Sprint 34's
pure-code lanes because it spans schema, 2D, 2.5D, 3D, card gestures and the Studio. The 3D task (S35.5) is the
largest and the riskiest. Drop first, in order: the level value and the alert outline (S35.4, C5) and their 3D twins;
then Convert to car piece (S35.7); then the 2.5D cabin prism (one box again). Never dropped: the schema, the models in
2D and 3D, the tap, the away fade.

### Open questions for Diego (each with the default this plan builds)

The spec's Q1 to Q9, in one line each.

1. **Card cap.** Default: 119,000 gz. Other: hold 118,000 and drop level, alert and the 2.5D cabin.
2. **Which object is the car.** Default: the furniture piece; device and unlinked cars keep working, Convert offered.
3. **Tap and hold.** Default: tap more-info of the main entity, hold the chooser; `tap_action` stays for icons only.
4. **Kiosk.** Default: a tap on any linked piece does nothing in kiosk (fixes a leak).
5. **Custom car card in a popover.** Default: not now; Later, card YAML only, the card's own sheet.
6. **`truck` and `utility`.** Diego: truck is a Ford F-150 pickup; utility is a VW Golf hatchback.
7. **On the plan.** Default: away fade and mark, charging green with a bolt, alert outline, level %; nothing in
   Attention.
8. **Body colour.** Diego: user-selected (any hex, palette offered, default theme furniture colour); tyres black, glass black.
9. **Default model.** Default: sedan; existing car pieces lose the old box.

## Sprint 36: phase A, be seen

Branch `task/s36-phase-a`. From `docs/REVIEW-2026-10-22.md` and Diego's answers (DECISIONS, 2026-10-22). No new
feature: this sprint shows what exists. Lanes branch off it as `task/s36-<lane>` in their own worktrees and ports.

- [x] S36.1 Decisions, this plan, the phase B backlog (Sprint 37), worktree clean-up. Coordinator.
- [x] S36.2 Demo home (2026-10-22). `demo/home.json`: a basement and two floors above it, furnished, stairs that line up across
      the three floors, a garden, a car, a vacuum, every device type the card styles. Passes `validate`; looks right in
      2D, 2.5D and 3D in blueprint, light and ha. File › Load demo and the standalone editor load it; `demo/layout.json`
      stays the test fixture. Test: the shipped demo validates, has three floors, and every `DEVICE_TYPES` member the
      demo claims to show is on it; Load demo puts in `home.json`, not the fixture.
- [x] S36.3 Card picker hook (2026-10-22, `task/s36-picker`; +130 gz, the size test waits for S36.4). The `window.customCards` entry implements `getEntitySuggestion` so the Home Assistant
      2026.6 card picker lists the card under Community with a preview. Shape copied from the HA frontend source, and
      the test says where. No cap rise: needs S36.4's room.
- [x] S36.4 Room in the card (2026-10-22: card 124,646 -> 122,835 gz, chunk 159,207 -> 162,094). Code that only the 3D view runs moves from the card file into the lazy 3D chunk. No
      behaviour change; the full suite is the test. Report `gzip -9` of card and chunk before and after.
- [x] S36.5 A selected zone in the Studio (S23.F5). Its selection outline is dashed and heavier (3 px, dash 6 4)
      where a selected room's is solid 2 px, so a selected zone still reads as a zone. Overlay only (finding 8).
      `getComputedStyle` pair: a selected zone's outline has a dash array; a selected room's has none.
- [x] S36.6 Verify S26.26 and S27.17. The screenshots both boxes ask for, from today's build, looked at; the two exit
      tests walked once by script. Then tick both with the date.
- [x] S36.7 Issue templates: bug, a layout that fails to load, feature request; a `config.yml` pointing questions to
      the forum thread.
- [x] S36.8 (2026-10-24) README and media, after S36.2. First line: the floor plan with a real editor. Hero: the demo home in 3D.
      Then the phone sheet, the Studio, the 13 themes, a new `demo.gif` from the demo home. Every image regenerated
      from `home.json`; the "from before 0.29" notes go.
- [x] S36.9 Forum and Reddit drafts in `docs/ANNOUNCE.md` for Diego to post. Coordinator. Posting is Diego's.
- [x] S36.10 Integrate, full suite, Opus review, release 0.35.0 on a Friday after Diego's yes.
  - 2026-10-24: released 0.35.0 (a Saturday, Diego's call); HA reads 0.35.0 back on 2026-10-25. Integrated on `task/s36-phase-a`; Opus review found no defects (lint 0, unit 0, Playwright 2503 passed, 1 skipped). Nits fixed: a guard that the 3D chunk imports nothing from the card, the CHANGELOG opening paragraph, no "preview" claim for the picker. 
Not in this sprint: GitHub Discussions (a repository setting, Diego's yes), the remote branches.

## Sprint 37: phase B, the first five minutes

From the review's plan B. Diego took the defaults on 2026-10-25 (`docs/DECISIONS.md`). S37.4 and S37.7 started first.

- [x] S37.1 Studio first run: three doors on a blank plan, Load the demo, Start from your Home Assistant areas, Blank.
      Done on task/s37.1-first-run; the choice is HA-only (standalone always opens on a plan), see DECISIONS.
- [x] S37.2 Rooms from areas: one rectangle per HA area on a grid, its entities placed inside as icons, walls on every
      edge; the user drags corners after.
- [x] S37.3 The Studio under 700 px wide says it is a desktop tool, instead of a stacked layout that half works.
      Done on task/s37.3-narrow: the Studio's own width, a message and (in the panel) a dashboard link; the editor stays underneath.
- [x] S37.4 Non-admin wall tablets follow a save: `floorplan_studio/subscribe` in `websocket.py`; the card re-reads.
- [x] S37.5 Card translations for its own strings, keyed on `hass.language`: it, es, pt, fr, de, nl, zh (Diego,
      2026-10-22). Defaults: add pt-BR, zh-Hans and pl; zh-Hant later.
      Done on task/s37.5-i18n. Backlog: a native speaker reviews each of the nine catalogues (none has); zh-Hant; the Studio is still English.
- [x] S37.6 2D icons on at the card's default size; dots only when the plan is small.
- [x] S37.7 Small layout defects from the S36.6 walk (2026-10-24): the "Plan unlocked" toast covers "Add floor"; wall
      handle dots hide part of the length labels; at 1024 wide the toolbar wraps and the toast sits on the search box;
      the light Studio sits on the standalone page's dark body; at 1024 the card's zoom buttons cover the ghost
      outline; the Align aside cuts off its angle-step row at 800 px high.
      Done on task/s37.7-layout. Not fixed: at 1024 the toolbar still wraps (the toast no longer lands on it); the Align panel
      still scrolls below 800 px high.
- [x] S37 review fixes (Opus, 2026-10-25): one key per meaning (Home, Area), whole phrases instead of lower-cased words, plural-aware
      chips, the release checks the nine language chunks, the first-run button gives two reasons. Done on task/s37-review-fixes.
- Deferred from the S37 review (nits, not done):
  - A stored error text is translated when it is set, not when it is drawn, so a language change leaves the old message in the old language.
  - The plan's measured size reads width only near the 400 px bound (ghost-floor clearance can move it), and has no hysteresis.
  - The raw-English lint covers 5 files, and misses the SVG `<title>` type names in `src/core/render.ts`.
  - Two HA areas with the same name give equal `catalog.room` values.
- Later (plan C): vacuum position and trail; a 24 h history replay. The sun and the four nits above: Sprint 38.

## Sprint 38: Release 0.37.0, the sun, a performance budget, the S37 nits

Branch `task/s38-sun`. Diego, 2026-10-27: "Plan Sprint 38: sun on the 3D house, the performance budget test, and the
four S37 nits." His answers: sun direction, low-sun warmth and sun patches through the windows; no new config key; the
budget on the 2D update of the stress house, 3D checked by hand; the nits fixed as proposed. Spec:
`docs/specs/sun-s38.md` (criteria 1 to 13). Decisions: `docs/DECISIONS.md`, 2026-10-27.

The card file is 124,495 gz against a cap of 124,650 (155 bytes). S38.2, S38.6, S38.7 and S38.8 each add card bytes, so
S38.0 makes room first. Every lane reports `gzip -9` of the card and the chunks before and after. No lane raises the cap.

Lanes, each in its own worktree and `PW_PORT`: **room** S38.0, then **card** S38.2, S38.6, S38.7, S38.8 (one coder,
in order, since all touch the card file); **sun** S38.1, S38.3, S38.4 (starts at once, the chunk only; S38.3 joins
S38.2 at integration); **perf** S38.5; **areas** S38.9.

- [x] S38.0 Room in the card (2026-10-27: card 124,495 -> 119,214 gzip -9, 5,281 B of room under the 124,650 cap; the form is `floorplan-studio-form-<hash>.js`, 24,828 gz, a bundle of its own beside the card; `tests/card/size-budget.spec.ts` caps it at 26,000; the release zip checks for exactly one). The card form (`src/card/config-editor.ts`, imported statically today) becomes a lazy
      chunk, loaded by `static async getConfigElement()`. HA awaits that call; copy the shape from the HA frontend
      source and say where in the test (finding 21). The release zip check counts the new chunk as it counts the 3D
      one. No behaviour change: `tests/card/config-editor.spec.ts` and the full suite are the test, plus one new test
      that the card file no longer holds the form's element name. Report gz before and after.
- [x] S38.1 (2026-10-27) `sunDir(azimuth, elevation, north)` in `src/card/three/sun.ts` (S15.3b, moved from core to the chunk so the
      card does not carry it). Spec criterion 1.
- [x] S38.2 (2026-10-27) The card hands the sun to 3D: `azimuth` and `elevation` of the `sun` entity (config `sun`, default
      `sun.sun`) go into `setLive`, or nothing. Day only, as `_night()` decides. Spec criterion 2.
- [x] S38.3 (2026-10-27) The 3D sun light follows `sunDir`: direction, strength by elevation, warmth under 15°; no sun is today's
      light, pixel for pixel. Spec criteria 3 to 7.
- [x] S38.4 (2026-10-27) Sun patches through windows that face the sun, clipped to the room, at most 24, built only when the floor,
      the theme or the sun moves. Spec criteria 8 to 13. Shots looked at in three themes, the patches at 4x.
- [x] S38.5 Performance budget (review item 18). In `tests/card/plan-incremental.spec.ts`, the 400-device case and the
      stress house (`tests/fixtures/stress-layout.json`, 3 floors, 437 devices) on its largest floor: one sensor update,
      all lights on, all off, each the median of 5 runs, under a fixed budget in ms. Today, on Diego's Mac: one change
      23.2 ms, all on 40.4 ms, all off 27.8 ms (2026-10-27). The coder measures a forced full render too, and sets each
      budget between the two, with CI headroom, so the test fails with S25.6's incremental path reverted (revert it once
      and show the failure). If CI cannot tell the two apart, stop and report. `docs/WORKFLOW.md`, Release: the release
      report asks Diego for one 3D number from his tablet (time to first frame), and it goes in the CHANGELOG.
      Done 2026-10-27, changed from the plan: the incremental and the full render cost the same (renderFloor's markup
      dominates), so time cannot pin S25.6. ms, median of 5, Diego's Mac, incremental / full. 400 devices: one 19.0 / 23.4,
      all on 36.4 / 35.1, all off 25.8 / 24.0. Stress ground (182 devices): one 17.1 / 18.3, all on 21.1 / 21.1, all off
      19.3 / 19.0. Time is a ceiling at about 5x (400: 100 / 200 / 130; stress: 90 / 110 / 100). S25.6 is pinned by the
      root untouched, the same device node, and a write ceiling (2461 nodes -> 2710; stress 421 -> 465). See DECISIONS.
- [x] S38.6 (2026-10-27) Nit: a stored error is translated when it is drawn. The card stores the key and its values
      (`{ key, vars }`), not the text. Test: an error set in English, then `hass.language` to `de`, shows German without
      a new error.
- [x] S38.7 (2026-10-28) Nit: hysteresis on the icons-or-dots bound. Icons from a plan 420 px wide, dots under 380, the last level
      kept in between. The S37.6 straddle test (380/420 boxes) still sees one switch per resize; a new one at 400 sees
      none in either direction. Built with dots at a plan of 380 and under (a 380 px box makes a 380 px plan, and the
      straddle test needs it to read dots).
- [x] S38.8 (2026-10-28) Nit: the `<title>` type names in `src/core/render.ts` are translated in the card. `renderFloor` takes an
      optional `tr` function; the card passes `t`, the Studio passes nothing and stays English. The raw-English lint
      covers `render.ts`. Test: a German card's device `<title>` reads the German type name; a payload `"><script>` in a
      name is still escaped (finding 2). Only the type name is translated; the rest of a title is a name from the layout,
      a number and a unit. English (the card in English, and the Studio) keeps the type id, so no title text changed.
- [x] S38.9 (2026-10-27) Nit: two HA areas with the same name. `layoutFromAreas` names the second room "Office 2", the third
      "Office 3", so `catalog.room` values differ. Unit test with three areas named "Office" and one blank.
- [x] S38.10 (2026-10-28) Integrate on `task/s38-sun`, full suite, shots, Opus review, release 0.37.0 after Diego's yes. Released 0.37.0; HA reads v0.37.0 back. Tablet 3D first frame: waits for Diego.

Not in this sprint: the 2D sun wedge (S15.3d); the card file split beyond the form (review item 15); CI shards.

## Sprint 39: Release 0.38.0, history replay, the card file split

Branch `task/s39-replay`. Diego, 2026-10-28: "ok, do the replay", "then plan D". His answers: card only; a bar under
the plan, opened from the ⋯ menu; the whole shown floor in 2D and 3D; plan D one item per sprint, the card split in
this one. Spec: `docs/specs/replay-s39.md` (criteria 1 to 15). Decisions: `docs/DECISIONS.md`, 2026-10-28.

The card file is 119,612 gz against a cap of 124,650. The replay's maths goes in a lazy chunk; the bar and the wiring
stay in the card. Every lane reports `gzip -9` of the card and the chunks before and after. No lane raises the cap.

Lanes, each in its own worktree and `PW_PORT`: **split** S39.0 first, alone on the card file; **replay** S39.1 (the
chunk only, starts at once); **card** S39.2, S39.3, S39.4 after S39.0 lands (one coder, in order); then S39.5.

- [x] S39.0 Split the card file (2026-10-28: element source 275,489 -> 142,657 B, seven modules `card-menu`, `card-sheet`, `card-overview`, `card-dialogs`, `card-popup`, `card-view-state`, `card-zoom`; card gzip -9 119,612 -> 119,638, +26 B, cap 124,650; vitest 5517 passed; the 3D host glue and the sun and night logic stay on the element). (review item 15). `src/card/floorplan-studio-card.ts` is 275 KB of source. Move whole
      concerns out into modules beside it (the 3D host glue, the sheet and popup wiring, the header and menu, the floor
      row, the measuring and level logic), each a plain function or a small helper class over the element; the element
      keeps its state and lifecycle. No behaviour change, no new public name, and the card's gzip bytes do not grow by
      more than 1 %. The full suite is the test; report source size of the element before and after, and the gzip.
- [x] S39.1 (2026-10-28) The replay chunk: `src/card/replay/history.ts` with `parseHistory(reply, asked)` and `stateAt(index, t)`,
      built as `floorplan-studio-replay-<hash>.js` (the Vite chunk naming rule today calls every non-language chunk
      `3d`; give the replay its own name). Spec criteria 1, 2. Pure, unit tests only.
- [x] S39.2 (2026-10-28) The bar and the fetch: "Replay" in the ⋯ menu, the bar (slider, time, play/pause, Live), the
      `history/history_during_period` call per floor, busy and error states. Spec items 1 to 4, 10; criteria 3, 10 to
      13.
- [x] S39.3 (2026-10-28) One draw path for the past: `_stateForRender()`, motion fade, `_night()`, `_sun()` and the 3D `now` read
      the replayed moment; `hass` updates held; taps off. Spec items 6 to 9; criteria 4 to 9.
- [x] S39.4 (2026-10-28) Words and pictures: the new strings in all ten catalogues, the raw-English lint over the new files, the
      release zip check for the replay chunk, the shots of criterion 15 looked at. Criteria 14, 15.
- [ ] S39.5 Integrate on `task/s39-replay`, full suite, shots, Opus review, release 0.38.0 after Diego's yes. The tablet's
      3D first frame in the CHANGELOG.

Not in this sprint: CI shards, the surface freeze, the editor-app split (Sprints 40 and 41); vacuum position.

## Sprint 40: Release 0.39.0, quick wins from a field report

Branch `task/s40-quick-wins`. Diego, 2026-10-29: "Quick wins first", and "can we have a replay button at the bottom
(where the replay bar would be) if i click the button replay bar shows and i can use it. then a X button to close the
replay bar." Spec: `docs/specs/quick-wins-s40.md` (items 1 to 17, criteria 1 to 15).

Lanes, each in its own worktree and `PW_PORT`, one Sonnet coder each: **card** S40.1 then S40.3 (both touch the card's
tap and bar code); **editor** S40.2 then S40.4 (both in the editor's panels). S40.3's editor field waits for S40.2 to
land, since both edit the device and trace panels' file. Every card lane reports `gzip -9` of the card before and
after; no lane raises the cap.

- [x] S40.1 Replay button and X: the button under the plan while the bar is closed, the X in place of Live, focus going
      to play and back to the button. Spec A, items 1 to 5; criteria 1 to 3.
- [x] S40.2 Move and turn the trace image: Move toggle, drag, arrow nudge, the Rotation field, Move off on Escape,
      Scale, Hide and Remove. Spec B, items 6 to 9; criteria 5 to 8.
- [x] S40.3 A device's `view`: schema and `validate` (unit first, the hostile list of criterion 9), the card's tap,
      then the device panel's field. Spec C, items 10 to 13; criteria 9 to 11. Docs: `docs/schema.md`, `docs/SPEC.md`.
- [x] S40.4 Single entities in Add device: the Entities group while searching, the 50-row cap, the pick placing one
      entity. Spec D, items 14 to 17; criteria 12 to 14.
- [ ] S40.5 Words and pictures, integrate, review: the strings in all ten catalogues and the lint (criterion 4), the
      shots of criterion 15 looked at, the full suite on the merge, the Opus review, release 0.39.0 after Diego's yes.

Not in this sprint: the trace image on the card, a combined history chart in the popup, temperature range warnings, a
generic value sensor with its own icon. Each needs its own design; they are next after this one.

## Sprint 41 (outline): room for the card, replay review, a brainstorm, CI shards and the surface freeze

S41.0 first. Then two discovery tasks, asked by Diego on 2026-10-30; their output is a spec and a plan for Sprint 42 on, not
code. Then Plan D, items 16 and 17. Detailed when Sprint 40 closes.

- S41.0 Room for the card, first (Diego, 2026-10-30, after 0.39.0). The card ships at 124,649 bytes gzip against a cap of
  124,650, so no card feature fits. Find what turns `?.` into `==null?void 0:` in `dist/floorplan-studio-card.js`
  (22 places in 0.39.0: Vite's lib default, the esbuild pass in `scripts/minify-output.mjs`, or a dependency's own
  output); set the target to the oldest that Home Assistant's frontend itself requires (read its browserslist, cite it
  in DECISIONS) for the card, form, replay, language and 3D chunks. Done when the saving is measured in DECISIONS, the
  full suite passes, the cap's headroom is a written decision, and a test fails if a shipped chunk carries
  `==null?void 0` from our own source. If the saving is under 1 KB gzip, the task lists the three next-largest savings
  with sizes and Diego picks. Alone: every other task runs the build.
- S41.r Review the replay to widen it. Read the S39 and S40 replay code and DECISIONS, use it on Diego's HA, and
  answer with evidence: event markers on the slider (lamps, motion, doors, alarms), clustered when they crowd;
  a longer window (48 h, 7 days: what HA's recorder keeps, `purge_keep_days`, the cost of one history call per floor,
  and statistics for long ranges); jump to the next event; filters by type or room. Also more cues on the live plan
  that a replay can then show: open doors and windows, recent motion trails, a room that was busy, a value out of its
  range. Output: `docs/specs/replay-2.md` with criteria, sizes measured against the card's gzip cap, and the order.
  Done 2026-10-30: `docs/specs/replay-2.md`, approved by Diego with its defaults; tasks in Sprints 43 and 44.
- S41.b Brainstorm with Diego (build-flow design interview), from what is built: new features, and improvements to
  usability, readability and integration with Home Assistant (areas, labels, the dashboard, Assist, notifications).
  Prepared beforehand: a list of candidates from the field reports, open DECISIONS items and the four deferred field
  requests (trace on the card, a combined history chart, temperature range warnings, a generic value sensor), each
  with value, cost and risk. Output: a ranked list in `docs/ROADMAP.md` or PLAN outlines, and Diego's picks.
  Done 2026-10-30: Diego picked eleven items; they are Sprints 46 to 49 below; the scene editor Diego added the same day is Sprints 50 and 51.

- S41.c Shard the Playwright job in `.github/workflows/ci.yml` (a matrix of 4, `--shard=i/4`), a merged report, and
  `globalSetup` building once per shard. Done when CI on `main` is under half today's wall time with the same count of
  tests, and a deliberately failing test still turns CI red.
  Done 2026-10-30 (PR 4): CI 22 min to 10.5 min, 2,700 tests in four shards; a planted failing test turned shard 3 red.
- S41.d The surface freeze in `docs/WORKFLOW.md`: no new theme, no new car model, a new config key needs a removed one
  or a DECISIONS entry that says why. A unit test lists today's config keys and themes, so a new one fails until the
  list and the reason are written down (finding 17).
  Done 2026-10-30: `docs/WORKFLOW.md` "Surface freeze", `tests/card/surface-freeze.test.ts` (37 keys, 13 themes, 9 cars).

## Sprint 42: temperature range warnings

Spec: `docs/specs/temp-range.md`, approved by Diego on 2026-10-31 with its defaults. A room too cold or too
hot gets a tint and an Attention line; one house range in the layout, a room may override it; a 0.5 °C band and a hold,
default 5 minutes; at most 1,000 bytes gzip on the card. Tasks S42.1 to S42.6 are in the spec. S42.1 first; S42.2, S42.3
and S42.5 in parallel after it; S42.4 after S42.1 to S42.3.
Done 2026-10-31: S42.1 to S42.5 merged (PRs 8 to 15). The sprint spends +1,752 bytes gzip, accepted by Diego over the
1,000 set (DECISIONS). S42.6: README, then the Opus review.

## Sprint 43 (outline): replay 2, part 1

Spec: `docs/specs/replay-2.md`, approved by Diego on 2026-10-30 with its defaults (24 h per minute at any length, arming
and disarming are alarm events, a lamp's event is its turning on, 7 days behind the gate). After Sprint 42, so the card's
room serves temperature warnings first. The card spends at most +600 bytes gzip across both sprints; the rest goes into
the replay chunk, whose limit rises from 1,500 to 6,000 in R2.1.

- R2.1 Leaner fetch: two history calls per floor (attribute domains in full, the rest with `significant_changes_only`
  and `minimal_response`), the request moved into the chunk, the chunk limit raised.
  Done 2026-10-31: `fetchHistory` and `historyRequests` in `src/card/replay/history.ts`; card 123,568 to 123,558 gzip, replay
  chunk 1,455 to 1,653, limit 6,000.
- R2.2 The event table per device type and the onsets, no UI; a test iterates `DEVICE_TYPES` (finding 17).
  Done 2026-10-31: `src/card/replay/events.ts` (`EVENT_RULES`, `NO_EVENT`, `onsets`); card 123,558 to 123,557 gzip, replay
  chunk 1,653 to 2,665, limit 6,000.
- R2.3 Markers on the slider, the motion band, clusters, a tap on a marker.
  Done 2026-10-31: `src/card/replay/markers.ts` (`clusters`, `motionBuckets`), the strip in `bar.ts`; card 123,557 to 123,672 gzip, replay
  chunk 2,665 to 3,656, limit 6,000.
- R2.4 Jump to the previous and next event: buttons and Shift+arrows.
  Done 2026-11-01: `neighbour` in `replay/events.ts`, the buttons and value text in `bar.ts`, Shift+arrows and pause in `card-replay.ts`; card 123,672 to
  123,833 gzip, replay chunk 3,656 to 3,985, limit 6,000.

## Sprint 44 (outline): replay 2, part 2

- R2.5 48 h and the length selector.
  Done 2026-11-01: `replay/window.ts` (`WINDOWS`, `purgedFrom`, `dayAndTime`), the length buttons and the purge grey in `bar.ts`, `setHours` and the
  window-aware keys in `card-replay.ts`; card 123,845 to 123,958 gzip (+113), replay chunk 4,046 to 4,725, limit 6,000.
- R2.6 Filters by group and room; they change markers and jumps, never the plan.
  Done 2026-11-01: `replay/filters.ts` (state), `allows` and `Onset.rooms` in `replay/events.ts`, `doorRoomIndexes` in `core/active.ts`, the button and
  list in `bar.ts`; card 123,959 to 124,060 gzip (+101), replay chunk 4,770 to 5,906, limit 6,000.
- R2.7 The 7-day gate: a 180k-row fixture parsed and indexed in under 1.5 s at 4x CPU throttle and under 60 MB of heap,
  or 7 days is cut and the reason goes into DECISIONS.
  Done 2026-11-01: the gate passed (61 ms and 12.9 MB at 4x throttle on the Mac), so 7 days ships: one `WINDOWS` entry, "7 d" button, date in the time past
  48 h; `tests/card/replay-gate*.ts` hold the fixture and the CI ratio test; card 124,060 to 124,059 gzip, replay chunk 5,906 to 5,941, limit 6,000.

## Sprint 45 (outline): split editor-app

Plan D, item 15, second half. `src/editor/editor-app.ts` (220 KB of source) split as S39.0 split the card: whole
concerns into modules, no behaviour change, the full suite as the test.

- [x] S45.1 Split the editor file (2026-11-02: `editor-app.ts` 225,730 -> 72,014 B source, 3,412 -> 992 lines, fifteen modules `editor-*.ts`, each member a function over the element with a one-line delegate; editor panel gzip -9 192,133 -> 191,810, card 124,096 unchanged; vitest 6267, Playwright 2786 passed). Move whole concerns out of `src/editor/editor-app.ts` into modules beside it, each a
  plain function or a small helper over the element: the remembered view, the pointer handlers, the floating popups
  (Place, scene designer, Add > Device), the trace image, search and Outline, draw mode and drawing, saved views. The
  element keeps its state, lifecycle and `render`. No behaviour change, no new public name, no new test needed: the
  full unit and Playwright suites are the test. `dist/editor.js` gzip does not grow more than 1 %; the card's bytes do
  not change. Report the element's source size and the editor gzip before and after.

## After the 2026-10-30 brainstorm (S41.b): Sprints 46 to 51

Diego's picks from 25 candidates, each rated for value, cost and risk. Not picked: vacuum position (the research said
no), several houses, a 2D sun wedge, the car card popover, ha-floorplan SVG import, Studio translations (after the
split), an Attention sensor in Python (the rules would exist twice, finding 8). Card bytes: no sprint of its own; the
first picked feature that does not fit the cap moves the popup, dialogs or overview into lazy chunks first. Each sprint
gets its spec before it starts.

### Sprint 46 (done): the plan and Home Assistant agree

Implemented (`docs/specs/ha-agree-s46.md`): 0 card bytes, one-click admin-confirmed HA sync in Studio (`#haSyncPanel`, `Edit > Check HA sync…`):
- [x] 2026-11-18 Follow renames / orphans (`findOrphans`, `replaceEntityInLayout`, `removeOrphanFromLayout` in `src/editor/ha-sync.ts`): lists missing entities across all floors with suggested domain/slug matches, domain-filtered replacement picker, and 1-click removal (each 1 undo step).
- [x] 2026-11-18 Area check (`findAreaChecks`): lists rooms without an HA area (1-click Link or Create area in HA) and devices whose HA area differs from their room (1-click Move in HA).
- [x] 2026-11-18 Plan floors to HA floors (`findFloorChecks`, `createFloor` / `setAreaFloor` in `src/editor/hass-write.ts`): 1-click Create floor in HA, Link matching HA floor, and Assign room areas to HA floor.
- [x] 2026-11-18 Studio at 1024 wide and under 800 high: compact toolbar `@media (max-width:1120px) and (min-width:769px)` keeps the bar on one row at 1024px; `#alignPanel` fits cleanly in 720px height.

### Sprint 47 (done): Attention acts

Implemented (`docs/specs/attention-acts-s47.md`):
- [x] 2026-11-18 Attention to notify: `attentionNotify` in `src/editor/automations.ts`, `notifyAutomation` in `src/editor/editor-ha.ts`, and `#attentionPanel` (`Edit > Attention…`, 0 card bytes).
- [x] 2026-11-18 Attention snooze: `attentionSnoozeKey` and `snooze` parameter in `src/core/attention.ts` (shared across Overview, floor pills, badges, and plan dots), `localStorage` persistence (`fp-snooze-v1`) in the card, and `.fp-ov-snooze` / `.fp-ov-snooze-clear` in the lazy Overview chunk.

### Sprint 48 (done): history and readability on the card

Implemented (`docs/specs/readability-s48.md`):
- [x] 2026-11-20 History chart: popup history chart for a room's or device's sensors in a zero-import lazy chunk (`src/card/history/index.ts`, `floorplan-studio-history-<hash>.js`) sharing Replay 2's `fetchHistory` (`fetchHistoryFor` in `src/card/card-replay.ts`), opened from device popups and room Overview sections.
- [x] 2026-11-20 Value icon on `other`: `Device.icon?: "value"` on `type === "other"` with `VALUE_ICON` (`mdiGauge`), live `<text class="val">` readout, schema validation, and Studio `#vicon` selector (`src/editor/panels.ts`).
- [x] 2026-11-20 Plan legend: zero-import lazy chunk (`src/card/legend/index.ts`, `floorplan-studio-legend-<hash>.js`) opened from the Overview panel (`Legend`), showing Glow, Rings, and Attention theme swatches.

### Sprint 49 (done): trace on the card

Implemented (`docs/specs/trace-on-card-s49.md`):
- [x] 2026-11-20 Trace on the card: optional `Trace.card?: boolean` in `src/core/schema.ts` (zero card YAML config keys; surface freeze unchanged), card `renderFloor` + `svg.tracing` + shared `FLOORPLAN_CSS` (`image.trace{pointer-events:none}`, `svg.tracing .room{fill-opacity:.4}`) in `src/core/render.ts` & `src/card/floorplan-studio-card.ts`, Studio `#traceCard` toggle (`Show on card`, disabled while hidden, one undo step via `setTrace`) in `src/editor/editor-trace.ts` & `src/editor/state.ts`, and selective serving in `custom_components/floorplan_studio/websocket.py` (`_without_trace` keeps `trace` only when `on` and `card` are both `True`).
- (Moved to Sprint 50: every scene saved is a Home Assistant scene.)

### Sprint 50 (done): the scene editor in the card

Implemented (`docs/specs/scene-editor-s50.md`):
- [x] 2026-11-24 One lazy WYSIWYG scene editor chunk (`src/card/scene/index.ts`, `floorplan-studio-scene-<hash>.js`, zero runtime imports) shared by both the card (`.fp-scene-ed-btn` in the room Scenes section, minimal loader in `src/card/card-extras.ts`) and Studio (`src/editor/scene-designer.ts`).
- [x] 2026-11-24 Magnified `renderFloor` room preview cropped to the room with synthesized WYSIWYG states (without touching the house), tap-to-select device controls, "Capture the room now", palette, and Try it / Restore.
- [x] 2026-11-24 New per-item fields `transition` (lights, 0..300 s), `tilt` (covers, 0..100 %), and `fan_mode` (climate, 1..80 chars) across `schema.ts`, `room-scenes.ts`, `room-scenes-ops.ts`, and `scene-try.ts`.
- [x] 2026-11-24 Save as real Home Assistant `scene.*` (`POST config/scene/config/<id>` + entity registry area & `floorplan-studio` label, admin-only with read-only + Try it for non-admins, clear missing `scene: !include scenes.yaml` error, and explicit one-time migration of legacy custom room scenes).

### Sprint 51 (done): dynamic scenes

Implemented (`docs/specs/dynamic-scenes-s51.md`):
- [x] 2026-11-24 Multi-step dynamic scenes (`DynamicStep`: items, duration, transition, play once or loop) inside the shared lazy scene editor chunk (`src/card/scene/index.ts`), with native light `effect_list` chips offered first (zero Zigbee loop traffic) and optional `SceneItem.effect`.
- [x] 2026-11-24 Zigbee traffic budget (`checkDynamicBudget`: refuses loop steps under `2 s` per light and scenes over `30` calls/min with clear reasons) and native Home Assistant `script.fp_dyn_*` saving (`haDynamicScriptPayload`, `saveHaDynamicScene`, `POST config/script/config/<id>` + entity registry area & `floorplan-studio` label).
- [x] 2026-11-24 Playing dynamic scenes shown on the card (`haScenesFor` includes `script.fp_dyn_*` in the room's area with `playing: true` when `"on"`, highlighted `.fp-scene-play` with `■`, tap calls `script.turn_off` to stop or `script.turn_on` to start).


## After the 2026-11-01 interview: Sprints 52 to 61

Order changed 2026-11-02 (Diego): after Sprint 45 come Sprints 52 and 53, then 46 to 51, then 54 on.

Spec: `docs/specs/batch-s52.md`, approved by Diego on 2026-11-01 with its defaults. Comes after Sprint 51. Sprint 52 frees card bytes first; no
feature task starts before it has measured what it freed. The card spends about +3,720 gzip across the batch. Each
task measures its real figure and records it in DECISIONS.

### Sprint 52: room for the card

- [x] B52.1 Measure the popup, the dialogs and the overview as lazy chunks (gzip saved, and first open at 4x CPU throttle).
  Diego picks from the figures. Done 2026-11-02: overview 6,145 saved, popup 2,226, dialogs 1,331; Diego picked the
  overview (DECISIONS).
- [x] B52.2 Move the picked parts into chunks, loaded on first open with the retry-by-URL rule. They get the card's helpers
  through deps, never by import. Done when at least 4,000 bytes are freed, the popup opens in under 300 ms at 4x, and
  `size-budget.spec.ts` has each chunk's limit (spec criterion 1).
  Done 2026-11-02 (Diego picked the overview alone, so only it moved): card 124,096 to 118,059 gzip, 6,037 freed; chunk
  8,443 (cap 9,000). First paint of the panel at 4x, median of 12 fresh pages: side sheet 102.7 to 121.6 ms, phone
  118.6 to 148.3 ms. The popup stayed in the card. DECISIONS 2026-11-02, B52.2.

### Sprint 53: furniture and the louder car

- B53.1 `sofa-l`, `coffee-table`, `bookcase`, `buffet`: symbols, heights, sizes, picker, the 3D palette. A test walks
  `FURNITURE_SYMBOLS` against every table (criterion 2).
  Done 2026-11-02: the four draw as plain boxes (the L and `mirror` stay with B53.2); the picker calls `sofa-l` "Corner
  sofa" because the menu test forbids a hyphen in a name. Card 118,579 gzip.
- [x] 2026-11-06 B53.13 Linking, generalised: every electric piece links; a smart plug gives working, watts and kWh; the robot vacuum and its dock (spec 19f).
- [x] 2026-11-06 B53.12 Gym, chaise, cube shelf, mirrors, robot vacuum and dock, shower box; a mirror snaps to a wall (spec 19e).
- [x] 2026-11-06 B53.11 Link appliances and plants to HA entities: running, door open, thirsty plant glow, popup, Active (spec 19d).
- [x] 2026-11-06 B53.10 More pieces: wardrobe, dresser, nightstand, desk, armchair, counter, stove, fridge, dishwasher, washer, dryer, rug, plant (spec 19c).
- [x] 2026-11-06 B53.2 `mirror` on `sofa-l`, and the L as two blocks: one shape function for 2.5D and 3D (criterion 3).
  Done: validate, migrate, Mirror box (one undo step), the flip in 2D, 2.5D and 3D checked on 240 x 160; `npm run shots -- --blocks`.
- [x] 2026-11-06 B53.4 Paint a piece: `color` or `texture` on any furniture, the room swatches in its panel, one `paint` step; 2D
  fill, 2.5D and 3D block colour (spec items 19a, criterion 3a). Done: `furniturePaint`, `EditorState.paint("furniture")`, validate and migrate, a painted sofa and table in the demo.
- [x] 2026-11-06 B53.5 Shapes from blocks: `furnitureBlocks` for table, sofa, bed, chair, cabinet, sink, buffet, bathtub, feeding
  2.5D and 3D; the L sofa (B53.2) uses it (spec item 19b, criterion 3b). Shots at 4x in both themes.
  Done: `src/core/furniture-blocks.ts`; 2.5D and 3D draw the same blocks, legs and plinths 20 % darker. Card 122,865 gzip (was 121,531).
- [x] 2026-11-02 B53.3 The charging car's glow and 2.4 s breath in 2D and 3D, still under reduced motion. Computed-style pairs, and
  shots in both themes at 4x (criterion 7).

- [x] 2026-11-05 B53.9 Wall colour: `Layout.wallColors` (wall, external, fence) and a colour per wall (`Wall.color`, `Room.wc`, `Floor.owc`),
  in 2D, 2.5D and 3D, in the Studio (Colours panel, a Colour row on a wall) and the card. One shared-edge rule.
  Computed-style pairs in two themes (Diego, 2026-11-05: "also add an option to select the color of walls").
- [x] 2026-11-05 B53.6 AC unit body (`ac-wall`, `ac-floor`) with the wind animation; `Device.body`, `bodyPlacement`, 2D, 2.5D, a cool or heat tint in 3D.
- [x] 2026-11-05 B53.7 Type `screen`, "Control screen": never toggles, every per-type table decided, demo device.
- [x] 2026-11-05 B53.8 The Body select in the device panel, limited to what fits the device; Default removes the key.

### Sprint 54: worktop and underfloor heating

- [x] 2026-11-07 B54.1 The worktop's schema: `pts`, the box kept in step, `validate` (criterion 4).
- [x] 2026-11-07 B54.2 The worktop drawn in 2D, 2.5D and 3D at 90 cm.
- [x] 2026-11-07 B54.3 Worktop editing: draw by points, vertex handles, add, remove, move, one undo step each. The polygon code is
  shared with rooms (criterion 5).
- [x] 2026-11-07 B54.4 `underfloor` on `climate` and `heater`: `--fp-floor-heat` in every theme, the wash and the pipe pattern in 2D,
  the warm floor in 3D (criterion 6). Done: `heatedRooms` in core feeds the wash, the pipes and `Live3D.heated`; the 3D tint rides `paintLifts`.
  Card 129,746 gzip (was 129,295, +451).

Closed 2026-11-07, released as 0.45.0. Tests at close: vitest 7,090+, Playwright 2,918 passed and 6 skipped; card 131,018 gzip
(cap 138,000). Opus reopened it once: the 3D underfloor tint darkened dark themes (the old tint could not raise red), a refused
worktop corner drag left an undo step, and retyping a turned piece to a worktop kept the wrong box. All fixed and re-checked, then
two follow-ups (a wrong status once the undo history is full; a wrong reason on a corner dragged back). Lessons: a pixel test pins
every theme it claims, not only the default; a gesture that every move refuses must not commit. Carried over: the 3D time-to-first-frame
number from the wall tablet; the dark-theme heat tint is modest (a different mechanism if wanted).

### Sprint 55: room badges

- [x] 2026-11-07 B55.1 Schema: `badges`, `power`, `water`, with `validate`, and the room panel's settings and sensor lists.
- [x] 2026-11-07 B55.2 `BADGE_OF` over `DEVICE_TYPES`, and `badgeInfo` in core: rows per icon, live and at replay time (criterion 9).
- [x] 2026-11-07 B55.3 `renderFloor` draws the badges in the corner, with the L-room slide (criterion 8, the drawing).
- [x] 2026-11-07 B55.4 The bubble: hover on desktop; tap, tap away and 4 s on touch, with each engine's event shapes. The words go
  into the ten languages (criterion 8, the bubble).

Closed 2026-11-07, not yet released. Tests at close: vitest 7,207+, Playwright 2,941 passed and 6 skipped; card about 134.3k gzip
(cap 138,000). Opus reopened it twice: badges sat on the room name and walls in L-rooms, then on the name again in a turned plan.
Fixed (clear of every wall by radius plus half a wall, clear of the name box, tested in the name's upright frame) and re-checked.
Lessons: a slide aimed at the label point always ends on the label; clearance tests must cover turned plans and wall thickness,
not only "centre inside". Follow-up 2026-11-24: widened short-name box floor (`Math.max(name.len * 0.6, 2.8)`) with `"WC"` at 225°
DOM clearance test, and added `tests/editor/room-badges-live.spec.ts` for Studio live-view hover. Still open (by design): a room
under ~20x20 cm puts badges outside it; at 420 px a top-right `ne` badge can sit under the floating zoom buttons (user can pick another corner).

### Sprint 56: replay always visible, energy counters

- [x] 2026-11-15 B56.1 `replay: always`: rests at live, fetches on the first drag back, has a Live button and returns after 5 minutes
  idle. DECISIONS gives the freeze reason (criterion 10).
- [x] 2026-11-15 B56.2 First, check `energy/get_prefs` as a non-admin on Diego's HA. Then the energy chunk and its loader: the prefs
  and one 5-minute statistics call, with stubs copied from HA's replies (criteria 11 and 15).
- [x] 2026-11-15 B56.3 The counter maths: the sum to t, interpolation inside a bucket, the electricity formula, and the cost rules
  (criteria 11 and 12).
- [x] 2026-11-15 B56.4 The chips: icon, value and sparkline; the settings to hide each chip, choose use, cost or both, and turn the
  sparkline off.

### Sprint 57 (done): the overlay chart and the device tree

- [x] 2026-11-17 B57.1 The see-through overlay chart: 5-minute bars, faded after t, a line at t, dragged by its header within the
  card, one at a time (criterion 13).
- [x] 2026-11-17 B57.2 The device tree from `device_consumption`, nested by `included_in_stat`, with the untracked remainder
  (criterion 14).

### Sprint 58 (done): 3D Studio, stage 1, the preview pane

- [x] 2026-11-17 B58.1 Loads the card's exact `floorplan-studio-3d-<hash>.js` chunk in both the HA panel and HTTP/dev Studio builds (and degrades cleanly on `file://`).
- [x] 2026-11-17 B58.2 Split pane beside the 2D plan (`#btn3d`, draggable `#splitDiv`), rebuilt within 80 ms of edits on the current floor, live HA state & night sync, room rings & selection wireframes, wall cutaway/reset controls, 0 card bytes (criterion 16).

### Sprint 59 (done): 3D Studio, stage 2, pick and move

- [x] 2026-11-17 B59.1 Shared selection across 2D and 3D panes: clicking items, doors, walls, edges, stairs, rooms, or bare floor selects in `st.sel` with zero undo steps.
- [x] 2026-11-17 B59.2 Floor-plane drag for devices, furniture and unlinked appliances with grid snap (`Alt` unsnapped), `R` 15° rotation, `Shift`-drag vertical `z` height (`0..MAX_HEIGHT`), `Escape` cancel, and one undo step per drag (criterion 17).

### Sprints 60 and 61 (done): 3D Studio, stage 3, structure

- [x] 2026-11-17 Stage 3 direct structure manipulation in `#ov3d`: floor-plane drag for wall ends, room corners, outline corners, worktop corners and straight stair corners; vertical-plane drag for wall height, room height, door/window/opening sill and head, and floor height and slab (`validate()` verified, one undo step per drag).

### Sprint 62 (done): lamps that look the part

Implemented (`docs/specs/lamps.md`): seven `device.lamp` kinds (`floor`, `desk`, `strip`, `ceiling`, `spot`, `pole`, `flood`) on `light` devices, lazy `floorplan-studio-lamp-<hash>.js` chunk, 2D/2.5D symbols & room-clipped emissions, 3D fixture shapes (`ceiling`/`spot` at `roomHeight`) & shaped/clipped floor pools/cones, and Studio kind selector, fields, and plan drag handles.


## After the 2026-11-24 roadmap close: Sprints 63 to 65

Approved by Diego 2026-11-24: F (scene round-trip + Hue migration & HA disconnect), B (card headroom + rich car popover), G (wall-tablet & mobile kiosk polish).

### Sprint 63 (done): scene round-trip editing & Hue migration

Spec: `docs/specs/scene-roundtrip-hue-s63.md`. `0 B` card gzip (inside lazy `floorplan-studio-scene-<hash>.js`).
- [x] 2026-11-24 S63.1 Discover existing HA scenes (`scene.*`), Hue scenes (`platform === "hue"`), and dynamic scripts (`script.fp_dyn_*`) in the room's area (`listRoomHaScenes`), plus `disableHaEntity` (`disabled_by: "user"`).
- [x] 2026-11-24 S63.2 Round-trip parsers & loaders (`parseHaSceneConfig`, `loadHaScene`, `parseHaDynamicScript`, `loadHaDynamicScene`) for editing existing HA scenes and dynamic scripts in place.
- [x] 2026-11-24 S63.3 Hue scene migration flow (activate → settle → capture into WYSIWYG draft → save native HA scene → optionally disable original Hue entity in HA registry) in both Card and Studio.

### Sprint 64 (done): card headroom & rich car popover

Spec: `docs/specs/car-popover-s64.md`. Card gzip dropped to `137,159` B (841 B under cap).
- [x] 2026-11-24 S64.1 Move card modal dialogs (`cover`, `floor-off`, `vacuum`, `chooser`) into lazy zero-import `src/card/dialogs/index.ts` (`floorplan-studio-dialogs-<hash>.js`, `1,686` B gzip).
- [x] 2026-11-24 S64.2 Rich car card popover (`src/card/car/index.ts`, `floorplan-studio-car-<hash>.js`, `2,320` B gzip): battery/fuel progress bar, range, charging power & ETA, door/window/lock status chips, inline-confirmed unlock, and climate/switch quick controls inside `.fp-pop`.

### Sprint 65 (done): wall-tablet & mobile kiosk polish

Spec: `docs/specs/kiosk-polish-s65.md`. Card gzip `137,996` B (`<= 138,000` B).
- [x] 2026-11-24 S65.1 `idle_return` (seconds): auto-close popups/dialogs/extras/overview pick, reset zoom/pan, and return to default floor after idle.
- [x] 2026-11-24 S65.2 `idle_dim` (screensaver / auto-dim overlay with 24 h clock & optional weather, wake on first tap without accidental device toggle).
- [x] 2026-11-24 S65.3 Optional `header_clock` chip (24 h clock + weather from `weather` entity) in normal header and floating top-left pill in `kiosk: true` mode.

### Sprints 70 to 76 (done, released in v0.58.0)

- [x] 2026-11-25 S70 Studio badges, collapsible Badges section, `power_meter` device type, and 3D technical devices (`camera`, `server`, `ups`, `computer`, `printer`, `power_meter`, `battery`, `inverter`).
- [x] 2026-11-25 S71 Studio 30-second autosave for dirty non-blank layouts.
- [x] 2026-11-25 S72 White-only lights (`whiteOnly?: true` and ignoring `rgb_color` without a colour mode).
- [x] 2026-11-25 S73 New default `home` theme (light + dark auto-following HA) and luminous 2D/3D lighting + outdoor light pools.
- [x] 2026-11-25 S74 Streamlined Overview sidebar with Home Glance KPIs.
- [x] 2026-11-25 S75 Fixed Studio 2D/3D right-click context menu with Quick add furniture grid and Copy/Cut/Paste/Duplicate/Rotate.
- [x] 2026-11-25 S76 Card 2D/3D right-click context menu in lazy `dialogs` chunk.

### Sprints 77 and 78 (done)

- [x] 2026-11-26 S77 Per-room presence heat map over a day (`heat_map: presence`, union of room motion/radar intervals in lazy `history` chunk, `0 h` to `8 h+` scale, all 9 card i18n catalogues).
- [x] 2026-11-26 S78 Custom car Lovelace card in popover (`car_cards` YAML map mounted via `window.loadCardHelpers()` inside lazy `car` chunk with clean fallback to built-in car popover; recorded in `surface-freeze.test.ts`).

### Sprint 79 (done): Import from `ha-floorplan` SVGs

- [x] 2026-11-26 S79 `src/editor/svg-import.ts` (`importHaFloorplanSvg`) wired to Studio `File > Import SVG…` (`#impSvg`): safe `DOMParser` with size/node/room/device caps, ancestor transform composition, room polygon extraction, HA entity ID device placement with type inference, and single-step undo (0 B added to card).

### Sprint 80 (done): 3D outdoor sun casting and house/tree/car shadows

- [x] 2026-11-27 S80 On-demand `PCFSoftShadowMap` in `src/card/three/view3d.ts` + `sunShadowBox` in `src/card/three/sun.ts`: house walls, tree crowns/trunks, cars, and furniture cast live directional sun shadows onto gardens, terraces, pavements, walls, and the ground plane (`0 B` added to card, zero orbit shadow-pass cost).

### Sprint 81 (done): 2D sun wedge and outdoor directional shadows

- [x] 2026-11-27 S81 2D sun wedge (`--fp-sun-wedge`) and outdoor directional shadows (masked house outline, trees, parked cars) in `src/core/render.ts`, fed by `this._sun()` in `floorplan-studio-card.ts` (`139,703 B` gz, cap `140,000 B`).

### Sprint 82 (done): 3D weather atmosphere

- [x] 2026-11-27 S82 `src/card/three/weather.ts` wired into `view3d.ts` and `host.ts`: live overcast lighting, `FogExp2` mist, animated 3D rain streaks and drifting snowflakes driven by `weather.*` (`0 B` added to card, respects `prefers-reduced-motion` and tab visibility).

### Sprint 83 (done): Studio interactive measurement ruler tool

- [x] 2026-11-27 S83 `src/editor/ruler.ts` wired into Studio `View > Ruler` (`#ruler`, shortcut `M`, `Esc` to exit): two-point snapped distance measurement in `m`/`cm` + `Δx`/`Δy` (`0 B` added to card).

### Sprint 84 (done): Straighten walls & merge collinear segments

- [x] 2026-11-27 S84 `src/editor/straighten.ts` (`simplifyFloorWalls`, `straightenFloorWalls`) wired to Studio `Edit` (`Straighten walls (90°)`, `Straighten walls (45°)`, `Merge collinear walls`), keeping stitched rooms intact in one undo step (`0 B` added to card).

### Sprint 85 (done): Exact corner angle inspector & presets

- [x] 2026-11-27 S85 `cornerAngleDeg` + `setCornerAngle` wired into `cornerPanel` (`src/editor/panels.ts`) with live interior angle readout, custom degree input, and `90°`/`45°`/`60°`/`120°`/`135°`/`180°` preset buttons (`0 B` added to card).

### Sprint 86 (done): External-wall floor alignment & copy perimeter/stairs

- [x] 2026-11-27 S86 `externalWallPlace` + `alignExternalWall`, `copyPerimeterFromBelow`, `copyStairsFromBelow` in `#alignPanel` (`src/editor/inspector.ts`, `src/editor/editor-align.ts`, `0 B` added to card).

### Sprint 87 (done): Draggable Studio icon palette & Fullscreen mode

- [x] 2026-11-27 S87 `src/editor/tool-palette.ts` draggable/collapsible 8-tool icon rail in Studio + Fullscreen mode in Studio (`#fullscreenBtn`, shortcut `F`, `.fs-pop` fallback) and Card (`⋯` menu `Fullscreen`, 9 languages).

---

## Sprint 88 — City and street lights

- [x] **S88.1** Street light `LampKind` (`"street"`), `LampSpec.color` + `autoNight`, 2D/3D pole+arm+lantern rendering, night light pools, and Studio `Add > Street light` + sodium/LED/neon presets.

---

## Sprint 89 — Living hedges and multi-colour fences

- [x] **S89.1** Added `"hedge"` `WallKind` (45 cm thick foliage wall in 2D/2.5D/3D, 160 cm default height, shadow-casting in 3D) and quick colour presets for fences and hedges in Studio.

---

## Sprint 90 — Carports and extensible sun covers / awnings

- [x] **S90.1** Added `"carport"` (wall-attached + 4 poles on long side + translucent polycarbonate roof in 2D/3D) and `"awning"` (wall-mounted extensible sun cover that scales dynamically with linked HA `cover.*` `current_position`).

---

## Sprint 91 — Garden houses and sheds

- [x] **S91.1** Added `"garden-house"` standalone outdoor building (`300 x 250 x 260 cm`, pitched gable roof with overhang in 2D/3D, custom paint/texture, optional HA entity link, listed under `Add > Furniture > Outdoor`).

---

## Sprint 92 — Dedicated roof floor and roof fixtures

- [x] **S92.1** Added `Floor.roof` (`gable`, `hip`, `shed`, `flat`, pitch, ridge, overhang, colour), 2D/3D roof rendering, `Floors > Add roof floor` (+40 cm overhang), Roof inspector panel, and `"skylight"`, `"chimney"`, `"solar-panel"`, `"roof-vent"` symbols under `Add > Furniture > Roof`.

---

## Sprint 93 — Aerial and drone roof photo import

- [x] **S93.1** Added `src/editor/aerial-roof.ts`, `File > Import aerial / drone photo…`, and `Align to North`, `Fit to outline`, and `Trace roof outline…` tools in Studio's Trace / Aerial photo panel.

---

## Sprint 94 — Air quality sensor, smoke detector, and room warning signs

- [x] **S94.1** Added `"air_quality"` and `"smoke"` device types, `Room.airQuality` / `Room.smoke` / `Device.airSensors`, CO2/VOC/formaldehyde/PM2.5/PM5/PM10/CO/gas thresholds (`src/core/air-quality.ts`), small yellow air-quality and bigger red smoke room warning signs (`src/core/render.ts`), HA auto-detection, and Studio room attachment.

---

## Sprint 95 — Smooth lofted multi-wing roofs and roof fixes

- [x] **S95.1** Replaced stepped roof pyramid with smooth `{ type: "loft" }` planes, added `RoofSpec.wallHeight` (`0..250 cm`, default `0`), removed stairs & parapet walls from roof floors, and added multi-wing angled roof support (one oriented loft per roof room polygon + flat terrace sections).

---

## Sprint 96 — Align to floor above

- [x] **S96.1** Added `floorAbove` (`src/core/floor-stack.ts`) and `Floors > Align to floor above…` in Studio reusing the full Align mode (ghost overlay, auto-align, move/turn, stairs, external wall, copy perimeter/stairs).

---

## Sprint 97 — Street light spill and smooth atmospheric falloff

- [x] **S97.1** Removed garden/room boundary clip on `street` lights in 2D and 3D (now illuminates garden + house exterior), and added smooth multi-stop atmospheric falloff (`fp-street-falloff` in 2D, softer `pow(1-f, 2.8)` in 3D).

---

## Sprint 98 — Room badges visibility, air/smoke kinds, and 4-quadrant slots

- [x] **S98.1** Fixed bar-heater badge detection and active `.cb.on` visibility, added `"air"` and `"smoke"` badge kinds with live bubble info, and added optional 4-quadrant `RoomBadges.slots` (`[TL, TR, BL, BR]`) with 2x2 rendering and Studio quadrant picker.

---

## Sprint 99 — Demo home upgrade, screenshots, and README refresh

- [x] **S99.1** Upgraded `demo/home.json` and `demo/home-states.json` across ground and first floors with carport, extensible awnings, garden house, hedges, coloured fence, street lamp, air quality & smoke sensors, and 4-quadrant room badges; regenerated `docs/img/*.png` + added `card-outdoor-2-5d.png` and `card-first-floor.png`; updated `README.md`.

---

## Sprint 100 — Roof & outdoor polish

- [x] **S100.1** Added 3D room air-quality and smoke warning badges (`src/core/live-build.ts`, `src/card/three/overlay.ts`), live HA solar production readout & highlight on `solar-panel` roof fixtures in 2D and 3D (`src/core/render.ts`, `src/card/three/view3d.ts`, `overlay.ts`), and Brave Browser fallback in `scripts/demo-gif.mjs` and `scripts/replay-gif.mjs`.

---

## Sprint 101 — Per-wing editable roofs & auto-seated roof fixtures

- [x] **S101.1** Added per-wing `Room.roof` (`src/core/schema.ts`, `src/core/roof-wing.ts`), Studio Roof wing panel & draggable amber ridge handles (`src/editor/panels.ts`, `editor-overlay.ts`, `editor-pointer.ts`), 2D/3D per-wing sloped lofts with ridge caps, auto-seated roof fixtures (`roofElevationAt`), and fixed 3D solar-panel `ref.entity` badges.

---

## Sprint 102 — Demo home roof floor & 3D roof README screenshot

- [x] **S102.1** Added multi-wing editable `roof` floor to `demo/home.json` + solar states to `demo/home-states.json`, updated `tests/core/demo-home.test.ts`, generated `docs/img/card-roof-3d.png`, and added it to `README.md`.

---

## Sprint 103 — Dreame vacuum live position & cleaning trail

- [x] **S103.1** Added `Device.vacuumMap` (`src/core/schema.ts`), 2-point similarity calibration & trail projection (`src/core/vacuum-map.ts`), 2D live movement + `.vac-trail` polyline (`src/core/render.ts`), 3D live `at` position (`src/core/live-build.ts`), Studio Vacuum map calibration panel (`src/editor/panels.ts`), and unit tests (`tests/core/vacuum-map.test.ts`).

---

## Sprint 104 — Freehand roof spine/hip planar graph, always-on 3D preview, Clear all & attic toggle

- [x] **S104.1** Added planar roof graph face builder (`src/core/roof-graph.ts`), 3D `face` mesh (`faceTriangles` in `mesh.ts`, `scene-build.ts`, `view3d.ts`), `RoofSpec.ridgeHeight`/`ridges`/`hips`/`showCover`, always-on live mini-3D roof preview in Studio (`editor-app.ts`, `editor-3d.ts`), Clear all, Draw spine/hip tools (`draw.ts`, `editor-draw.ts`, `panels.ts`), and unit tests (`tests/core/roof-graph.test.ts`).

---

## Sprint 105 — Roof `owc` fix, Clear all outline wipe, and Overview Lights off + red floor-off

- [x] **S105.1** Fixed `owc` length mismatch when creating/converting roof floors (`editor-actions.ts`, `panels.ts`) and healed mismatched `owc` in `migrate.ts`; updated roof `Clear all` to wipe `outline`/`owk`/`owc`/`stairs`; added one-click **Lights off** button (all floors) next to red `--fp-danger` **Turn off on this floor…** in Overview (`src/card/overview/panel.ts`, `css.ts`).

---

## Sprint 106 — Interactive red ridge points and orange hip edge points

- [x] **S106.1** Extended `RoofSpec` with `ridgePts`, `ridgeEdges`, and `hipPts` (`src/core/schema.ts`), draggable red ridge dots (auto-connecting to nearest ridge with thick `#e05252` line) and border-snapped orange hip dots (auto-connecting to nearest ridge with `#f59e0b` line), default 4-sided hip seed (`seedDefaultRoofGraph`), and right-click delete (`editor-overlay.ts`, `editor-pointer.ts`, `panels.ts`).

---

## Sprint 107 — Rebuilt roof creation with true overhang offset and Connect ridge

- [x] **S107.1** Added true polygon outward edge-normal offset (`offsetOutline`, default `40 cm`, custom `0–150 cm`) for non-convex/L-shaped roof perimeters, removed auto-generated roof on `Add Roof floor`, removed overlapping legacy `data-rh` handles on roof floors, rendered thick red/orange ridge & hip lines directly in the Studio overlay, and added **Connect ridge** (`Shift+click` two red dots, `toggleRidgeEdge`).

---

## Sprint 108 — Full-height Studio canvas, floating notices, and icon top bar

- [x] **S108.1** Removed blank space under Studio canvas (`calc(100dvh - 64px)` + flex panel host), floated top update/draft/conflict and error banners at `z-index: 60`, moved **Fullscreen** & **3D** out of the floating canvas palette into the top bar / **View** menu, and converted **3D**, **Help**, **Undo**, and **Redo** to icon-only buttons (`panel.ts`, `editor-app.ts`, `inspector.ts`, `tool-palette.ts`, `toolbar.ts`).

---

## Sprint 109 — Card 3D vertical angle (pitch) controls

- [x] **S109.1** Added **Tilt up (`▲`)** and **Tilt down (`▼`)** buttons to the card's 3D view stack (`floorplan-studio-card.ts`) wired through `View3D.tiltBy` (`view3d.ts`) and `Orbit.pitchBy` (`orbit.ts`), clamped to `[MIN_POLAR, MAX_POLAR]` and persisted per floor, with unit tests (`tests/card/three-orbit.test.ts`).

---

## Sprint 110 — Glowing 3D light fixtures

- [x] **S110.1** Coloured and illuminated emitting 3D lamp fixture parts (`:strip`, `:shade`, `:ceil`, `:spot`, `:head`, `:flood`) in their live Home Assistant RGB/kelvin colour + emissive glow when ON (`src/card/three/view3d.ts`).

---

## Sprint 111 — Overview Air Quality gauge and CO₂ / HVOC / PM KPIs

- [x] **S111.1** Added Air Quality status gauge (`Good` / `Fair` / `Poor`) and 3 main KPIs (`CO₂`, `HVOC`, `PM`) to the Overview left-bar glance strip and room summary whenever `room.airQuality` or `air_quality` devices are associated (`src/card/overview/panel.ts`, `css.ts`).

---

## Sprint 112–113 — Expandable Replay timeline drawer with selectable signals

- [x] **S112–S113.1** Added collapsed-by-default expandable drawer under the Replay bar (`energyDrawerView` + `sampleDrawerSignals` in `src/card/energy/index.ts`, `replay/bar.ts`, `card-replay.ts`) with ultra-slim `22 px` lanes for **Energy**, **Solar**, **Gas**, **Water**, **Heating**, **Temperature**, **CO₂**, **Battery**, and **Events**, direct lane scrubbing, per-signal checkboxes persisted in `localStorage`, and full 2D/3D/Overview resize on toggle.

---

## Sprint 114 — Test suite & docs hygiene

- [x] **S114.1** Fixed all 14 Vitest drifts (`tests/core/attention.test.ts` smoke rule, `tests/core/roof.test.ts` loft filter with ridge caps, `tests/editor/panel.test.ts` 4-floor demo home, and `tests/card/i18n-catalogue.test.ts` raw-string wrapping + translations across all 9 languages) and logged S105–S114 in `docs/PLAN.md`.

---

## Sprint 115 — Replay drawer SVG fix, 3D room badges, and draggable sidebar cards

- [x] **S115.1** Fixed empty Replay timeline drawer graphs (`src/card/energy/index.ts` SVG namespace fix), centered the collapsed Replay button (`src/card/card-replay.ts`), rendered enabled room corner badges in 3D view (`src/core/room-badges.ts`, `three-deps.ts`, `live-build.ts`, `src/card/three/overlay.ts`), and redesigned the Floor/Room left sidebar into draggable, reorderable, collapsible cards with persisted order and fold state (`src/card/overview/panel.ts`, `css.ts`, `room-scenes-ui.ts`, all 9 i18n catalogues).

---

## Sprint 116 — Free-floating canvas cards and 2-column Active/Devices blocks

- [x] **S116.1** Detached desktop Overview/Room cards from the docked left sidebar so they float freely over the full floorplan stage with pointer-drag `(x, y, z)` placement persisted in `localStorage` (`fp-ov-pos-v1`) + `↺` reset button (`src/card/card-sheet.ts`, `src/card/overview/panel.ts`, `css.ts`), and styled Active and Devices category groups as 2-column rounded blocks.

---

## Sprint 117 — Scene button colors and View-menu Cards visibility

- [x] **S117.1** Colored scene buttons with their scene colors/gradients (`src/core/room-scenes.ts`, `src/card/room-scenes-ui.ts`), added a `×` hide button to every floating/sidebar card (`src/card/overview/panel.ts`, `css.ts`), and added a **Cards** checkbox section in the `⋯` View menu (`src/card/card-menu.ts`, `card-overview.ts`) with full persistence in `localStorage` (`fp-ov-hidden-v1`, `fp-ov-pos-v1`, `_foldedCats`).

---

## Sprint 118 — Top command pill controls & v0.69.0 release

- [x] **S118.1** Moved Search, Lights off, Turn off on this floor, All floors, and Legend into the top unmovable header pill (`.fp-active-head .fp-head-bar` in `src/card/overview/panel.ts`, `css.ts`) and removed the separate Search floating card (`card-menu.ts`).

---

## Sprint 119–120 — Masonry Active packing, per-floor card setup, and pan-at-1x view memory

- [x] **S119.1** Switched `.fp-ov-act` and `.fp-room-devices` to 2-column CSS masonry (`src/card/overview/css.ts`) so category blocks flow tightly without vertical voids.
- [x] **S120.1** Persisted floating card positions, visibility, order, and collapsed state per floor (`src/card/card-overview.ts`, `card-menu.ts`, `overview/panel.ts`), and enabled panning at `1×` fit zoom (`src/card/viewport.ts`) so each floor remembers both its card layout and the house's position in the preview area.

---

## Sprint 121 — Scene deduplication & colours, and Music Assistant room card

- [x] **S121.1** Deduplicated room scenes by normalized name and added Hue/standard scene name colour palettes (`src/core/room-scenes.ts`, `src/card/room-scenes-ui.ts`), and added a floating **Music** player & Music Assistant media selector card for rooms with music players (`src/card/overview/panel.ts`, `css.ts`, `card-menu.ts`, all 9 i18n catalogues).

---

## Sprint 122–123 — Header pill polish and Studio contextmenu / roof fixes

- [x] **S122.1** Reorganized top header pill (`All floors` top-right beside `↺`/`▾`, Search on line 1, off buttons + `Legend` on line 2).
- [x] **S123.1** Added capture-phase `contextmenu` suppression on `FloorplanStudioEditor.renderRoot`, cleared competing modes and `showCover` guard for manual roof ridge/hip point placement, and preserved floor-below `rotation`/`offset` in `applyRoofOverhang` (`editor-app.ts`, `editor-overlay.ts`, `editor-actions.ts`).

---

## Sprint 124 — Per-section independent roof ridge & hip graphs

- [x] **S124.1** Moved interactive ridge/hip graphs to per-section `RoomRoof` (`src/core/schema.ts`, `roof-graph.ts`, `scene-build.ts`) with section-targeted placement, dragging, linking, deletion, and UI controls (`editor-overlay.ts`, `editor-pointer.ts`, `panels.ts`).

---

## Sprint 125 — Resizable Studio mini 3D preview

- [x] **S125.1** Added top-left drag-resize handle (`.mini3d-resize`, `fp-mini3d-size-v1` persisted in `localStorage`) and live Three.js viewport resize on `#pane3d.mini3d` (`src/editor/editor-app.ts`).

---

## Sprint 126 — Mini 3D resizable preview on all floors

- [x] **S126.1** Enabled `showMini3d` across all floors in 2D mode (not just roof floors), persisted its toggle (`fp-mini3d-on-v1`), and added a **3D preview** button in the Studio **View** menu (`src/editor/editor-app.ts`, `toolbar.ts`).

---

## Sprint 127–131 — Roof sections, per-section height, window contextmenu, panel cleanup & 4-step guide

- [x] **S127.1** Auto-roof (`addRoofFloor` / `applyRoofOverhang`) and drawn roof sections create selectable `structure` roof sections without auto-generated `topPts` or duplicate roofs (`editor-actions.ts`, `draw.ts`, `panels.ts`, `editor-overlay.ts`, `render.ts`, `scene-build.ts`).
- [x] **S128.1** Capture-phase `contextmenu` suppression on `window`, host, and `renderRoot` using `composedPath()[0]` (`editor-app.ts`).
- [x] **S129.1–S131.1** Per-section pitched/flat roof height in 3D, trimmed general roof panel, tooltips, and 1-2-3-4 steps roof guide (`panels.ts`, `scene-build.ts`).

---

## Sprint 132–138 — Floor above ghost, Device icons toggle, Road pavement, Building focus & 2D Studio perf

- [x] **S132.1** Added **View > Floor above** ghost outline toggle (`toolbar.ts`, `state.ts`, `editor-align.ts`, `render.ts`).
- [x] **S133.1–S136.1** Added Card **Device icons** toggle near Labels, hid device icons in Studio mini 3D preview, added `road` pavement kind across all themes and 3D, and focused 2D/3D framing on the building instead of large land lots (`card-menu.ts`, `floorplan-studio-card.ts`, `overlay.ts`, `schema.ts`, `render.ts`, `scene-build.ts`, `view3d.ts`).
- [x] **S137.1–S138.1** Eliminated 2D Studio lag/OOM by memoizing SVG plan render (`guard`) and caching `Studio3D.sync()` with `f.trace` excluded, and stripped devices/unlinked items from the mini 3D preview (`editor-app.ts`, `editor-3d.ts`).

---

## Sprint 139–140 — Light Scene Designer (2D/3D), Animated Scenes, Card Multi-Light Drag-Select & 2D Light Icons

- [x] **S139.1** Built Studio **Light Designer** mode (2D & 3D, lights-only locked editing, click/drag-select/click-room, live preview On/Off, global intensity/colour/whites, image palette extractor, per-light controls with round `−` remove and double-pulse highlight, required Room/Floor/House assignment, CW/CCW animated colour rotation), upgraded Studio room scene list (collapsed & grouped, colour previews, Edit/Rename/Copy/Assign/Delete), and added Card multi-light drag-select + floating popover (`light-designer.ts`, `panels.ts`, `schema.ts`, `room-scenes.ts`, `floorplan-studio-card.ts`, `dialogs/index.ts`, `overview/panel.ts`).
- [x] **S140.1** Styled 2D light icons with glowing coloured disc when on and subtle pill when off (`render.ts`).

---

## Sprint 141 — Floor/House Scenes on Card Overview & Mobile Quick-Room Bar

- [x] **S141.1** Surfaced Floor (`f.scenes`) and House (`layout.scenes`) scenes in the Card Home Overview deck with colour previews, animated `↻` CW/CCW runner, and View-menu card visibility toggle (`overview/panel.ts`, `room-scenes-ui.ts`, `card-menu.ts`).
- [x] **S141.2** Added compact horizontal scrollable `.fp-quick-rooms` chip bar on mobile (`!side`) with lit-room indicator dots and one-thumb room zoom/toggle (`overview/panel.ts`, `overview/css.ts`).

---

## Sprint 142 — Dreame Vacuum Interactive Calibration, Full Attribute Support & 3D Trail

- [x] **S142.1** Upgraded `src/core/vacuum-map.ts` to parse `Tasshack/dreame-vacuum` & Xiaomi Map Extractor nested/multi-segment `path` shapes, robot heading angle (`a`/`angle`/`phi`), `map_name` readout, and live in-memory trail recording (`recordVacuumTrail`) when no `path` attribute is exposed (clearing on `docked`).
- [x] **S142.2** Rendered 2D dock marker (`.vac-dock`) + heading chevron (`.vac-dir`) in `render.ts`, 3D cleaning trails (`createTrails` in `fx.ts`, `live-build.ts`, `view3d.ts`), and card trail caching (`floorplan-studio-card.ts`, `host.ts`).
- [x] **S142.3** Added interactive 2-point Dreame calibration in Studio (`panels.ts`, `editor-app.ts`, `editor-pointer.ts`, `editor-overlay.ts`, `editor-keys.ts`) with live camera readout, Capture P1/P2 buttons, Pick P1/P2 on plan click mode, and P1/P2 overlay pins.

---

## Sprint 143 — Green CI & Full Test Suite Recovery

- [x] **S143.1** Wrapped multi-light popover strings in `t()` (`src/card/dialogs/index.ts`) and added `Device icons`, `Select lights`, and `White temp` to all 9 i18n catalogues (`src/card/i18n/*.ts`).
- [x] **S143.2** Fixed outdoor `road` exclusion in `src/card/three/sunpatch.ts`, padded `.lbl-tag` bounds check in `src/core/render.ts`, and `.fp-active-collapse` class conflict on the Overview `↺` Reset button (`src/card/overview/panel.ts`, `css.ts`).
- [x] **S143.3** Updated `CHANGELOG.md` through `0.75.0` and reconciled `schema.test.ts`, `three-sunpatch.test.ts`, `panels.test.ts`, `card-keys.test.ts`, and `card.test.ts` so the entire 7,550+ Vitest suite and GitHub Actions `CI` pass cleanly.

---

## Sprint 144 — Multiple Layouts (Several Houses / Buildings)

- [x] **S144.1** Extended HA `LayoutStore` (`storage.py`) and `websocket.py` with `list_layouts`, `create_layout`, `rename_layout`, `delete_layout`, and optional `layout_id` on `load`/`save`/`subscribe` (keeping default layout at `.storage/floorplan_studio.layout` for 100% backwards compatibility).
- [x] **S144.2** Added `layout_id` support to `load.ts`, `floorplan-studio-card.ts` (independent cache, subscription filtering, storage key seed), and `config-editor.ts` (Layout dropdown).
- [x] **S144.3** Added House/Layout switcher (`+ New`, `Rename`, `Delete`, YAML hint) in Studio `panel.ts`, plus Python (`test_multi_layout.py`) and TS (`multi-layout.test.ts`) tests.

---

## Sprint 145 — Studio UI Translation (i18n)

- [x] **S145.1** Created `src/editor/i18n.ts` with complete Studio UI dictionaries for all 9 card languages (`it`, `es`, `pt`, `pt-BR`, `fr`, `de`, `nl`, `zh-Hans`, `pl`) plus `resolveStudioLang()` and `localStorage` preference persistence.
- [x] **S145.2** Wired Home Assistant `hass.language` auto-detection and **View > Language** manual override into `editor-app.ts`, `panel.ts`, and `toolbar.ts`, with unit tests in `tests/editor/studio-i18n.test.ts`.

---

## Sprint 146 — Green CI (`web` + `python`) & GitHub Actions Quota Guards

- [x] **S146.1** Omitted `layout_id` from `ws_subscribe` events for `"default"` layout (`websocket.py`) and registered `layout_id` in `surface-freeze.test.ts` so both `web` and `python` CI jobs pass 100%.
- [x] **S146.2** Added `concurrency: cancel-in-progress` and per-job `timeout-minutes` guards in `.github/workflows/ci.yml` so rapid pushes and runaway Playwright shards cannot exhaust Actions minutes.

---

## Sprint 147 — Studio 2D `planRev` Cache Fix & Smart Mini 3D Default

- [x] **S147.1** Added `planRev` invalidation counter to `FloorplanStudioEditor` (`editor-app.ts`) so `guard()` re-renders 2D SVG immediately on in-place edits (`changed`, `undo`, live drags, texture/item sliders) while keeping pan/hover memoized.
- [x] **S147.2** Scoped default auto-open of `showMini3d` to roof floors while keeping manual **View > 3D preview** persisted across all floors (`fp-mini3d-on-v1`), updated `furniture-pieces.spec.ts`, and added `tests/editor/s147-plan-rev.test.ts`.

---

## Sprint 148 — Hue-to-HA Scene Conversion & Light Designer UX Polish

- [x] **S148.1** Added 1-click **→ HA** Hue-to-HA scene conversion (`convertHueSceneToHa` in `editor-popups.ts`, wired in `panels.ts` and `light-designer.ts`), keeping room, name, colours, intensity, and saturation as an editable HA + Studio scene.
- [x] **S148.2** Scaled Light Designer map icons 20% bigger (`svg[data-ld] .dev-light`), added distinct unselected (`.ld-unsel`), selected (`.ld-sel`), and focused (`.ld-focused` + badge) indicators, ensured map click toggles selection without turning off lights on, and stopped room clicks from forcing lights on.
- [x] **S148.3** Added collapsed **Room scenes** group (`#ldRoomScenes`) and streamlined the Light Designer UI into clean cards with sticky Save/Cancel footer (`light-designer.ts`, `editor-app.ts`, `s139-light-designer.test.ts`).

---

## Sprint 149 — Batch Hue-to-HA Convert, HA Scene Sync & Light Designer Quick Actions

- [x] **S149.1** Added batch **Convert all → HA** (`convertAllHueScenesToHa` in `editor-popups.ts`, wired in `panels.ts` and `light-designer.ts`) to convert all Hue/HA scenes in a room sequentially with live progress status.
- [x] **S149.2** Added optional **Also save as HA scene** sync in `saveLightDesignerScene`, **All on floor / Clear** quick selection buttons, and `Escape` exit in `editor-keys.ts` (`light-designer.ts`, `editor-keys.ts`, `s139-light-designer.test.ts`).

---

## Sprint 150 — Studio First-SVG Invariant Fix & Playwright E2E Stability

- [x] **S150.1** Converted Studio toolbar `.bico` (`toolbar.ts`) and Layers `.leye` (`editor-search.ts`, `editor-app.ts`) icons from inline `<svg>` to CSS `mask` spans so the floorplan `<svg>` is always the first `<svg>` in `floorplan-studio-editor`'s shadow root, and pinned the invariant with `tests/editor/s150-first-svg.test.ts`.
- [x] **S150.2** Added `smoke` (`null`) and `air_quality` (CO2 ppm) states to `ON` in `tests/card/device-states-css.spec.ts` and updated `tests/editor/menu-keys.spec.ts` for icon-only `#undo`/`#redo` buttons.

---

## Sprint 151 — Card Floating Windows: Resize, Hierarchical Memory, Border Snapping & Push-Below

- [x] **S151.1** Added hierarchical window preferences (`src/card/window-prefs.ts`) storing position (`x`, `y`), size (`w`, `h`), z-order, and visibility (`hidden`) per `house -> floor -> area -> room -> device` with per-property inheritance and legacy fallback.
- [x] **S151.2** Made floating overlay cards (`overview/panel.ts`, `overview/css.ts`) and floating device popups (`card-popup.ts`, `popup-ui.ts`) resizable with a corner grip (double-click to reset size), unified default overlay card width to 320 px, added border snapping on drag/resize with visual snap feedback, and added cascading push-below when expanding or resizing a card taller over cards snapped underneath (`tests/card/s151-window-prefs.test.ts`).
- [x] **S151.3** Fixed `pairs()` regex (`[a-z0-9_-]`) and `--fp-warn-ink` generation in `src/core/ink.ts` (plus default `--fp-warn-ink:#000` in `src/core/render.ts`) so `access_point` and `air_quality` active discs meet WCAG 4.5:1 contrast across all 15 themes.

---

## Sprint 152 — Web CI Green Recovery (`Resize` i18n) & Card E2E Fixes

- [x] **S152.1** Added `"Resize"` to all 9 card language catalogues (`src/card/i18n/*.ts`) and updated `tests/card/s115-ui.test.ts` for `fp-win-prefs-v1` so the `web` CI suite passes 100%.
- [x] **S152.2** Restored `.fp-room-name` on the room summary card title (`src/card/overview/panel.ts`) and aligned `tests/card/card-3d-sun.spec.ts` with `DAY`/`NIGHT` light constants in `src/card/three/view3d.ts`.

---

## Sprint 153 — Studio Right-Click Hit Target, Coarse-Pointer Touch Targets & Off-Light E2E

- [x] **S153.1** Recorded `ev.target` on right-button `pointerdown` before `setPointerCapture` (`editor-kit.ts`, `editor-pointer.ts`, `editor-app.ts`) and applied `padFurniture` in `openCtxMenuAt`, fixing Studio right-click context menus across all object types.
- [x] **S153.2** Enforced 44×44 coarse-pointer touch targets in `src/card/overview/css.ts` and offset default floating card `y` below `.fp-active-head` in `src/card/overview/panel.ts` to prevent header overlap on tablets.
- [x] **S153.3** Reconciled off-light ring assertion in `tests/card/device-states-css.spec.ts` with the S139 idle light pill style.

---

## Sprint 154 — Coarse-Pointer Tablet Clearance & Rotated-Plan Studio E2E Selectors

- [x] **S154.1** Offset default floating card `y` positions on coarse-pointer viewports (`src/card/overview/panel.ts`) so cards clear `.fp-active-head` and top-right zoom controls on first render.
- [x] **S154.2** Replaced `:scope > g.plan-turn` with `g.plan-turn` across 25 `tests/editor/*.spec.ts` files and aligned `tests/editor/editor.spec.ts` with `theme: home` and `demo/home.json`'s `roof` floor.

---

## Sprint 155 — Tablet Zoom-Button Clearance, Clipped Roof Hint & Studio E2E Alignment

- [x] **S155.1** Raised coarse-pointer `rightY` and `roomY` to `184px` in `src/card/overview/panel.ts` so right-column floating cards clear the 3 stacked 44px zoom buttons on tablets.
- [x] **S155.2** Removed the clipped inline roof-floor hint in `src/editor/panels.ts` (tooltip already covers it) and aligned `tests/editor/editor.spec.ts` with `hedge` wall kind, 37 device types, S139 off-light disc, and floor-panel help text.

---

## Sprint 156 — Docked Card Border-Following (Expand, Collapse & Resize)

- [x] **S156.1** Added transitive border-attachment helpers (`findAttachedBelow`, `findAttachedRight`, `followAttachedBorders`) in `src/card/window-prefs.ts` so docked cards follow the border they are attached to in both directions (down on expand/grow, up on collapse/shrink, right/left on width resize).
- [x] **S156.2** Wired bidirectional border-following into `onToggleFold` and `onResizeDown` in `src/card/overview/panel.ts` with `.fp-card-following` live tracking and smooth `left`/`top` transitions in `src/card/overview/css.ts`, covered by `tests/card/s151-window-prefs.test.ts`.

---

## Sprint 157 — Snap Guide Lines, Dock Presets, Master Lit-Lights Dimmer & Card Touch/Scene Fixes

- [x] **S157.1** Added live snap guide coordinates (`guideX`/`guideY`) to `snapMove`/`snapResize`, `dockStackPositions` (Left/Right/Split cycle button `.fp-ov-dock`), and `hasLevelCustomPrefs` (custom-override dot on `↺`) in `src/card/window-prefs.ts`, `overview/panel.ts`, and `overview/css.ts`.
- [x] **S157.2** Added floor/house master lit-lights brightness slider (`.fp-lit-dim`) in `glanceSection` (`overview/panel.ts`) sending one batched `light.turn_on` on release.
- [x] **S157.3** Enforced 44×44 coarse-pointer touch targets on Music card controls (`overview/css.ts`), moved default room `scenes` card higher to stay inside 700–800 px viewports, added `"Dock"` across all 9 card i18n catalogues, and cleaned up `docs/ideas/BACKLOG.md`.

---

## Sprint 158 — Landing Site Polish (`site/index.html`) & Energy/Solar Dashboard Spec

- [x] **S158.1** Updated `site/index.html` to reflect `v0.88.0` features (Light Scene Designer, dockable/resizable cards, hierarchical layout memory, Dreame vacuum trails, Music Assistant, master lit-lights dimmer, 9-language Studio), added light/dark adaptive theme, canonical/OG/Twitter metadata, and verified all local assets.
- [x] **S158.2** Authored Sprint 159 Energy & Solar dashboard spec and plan in `docs/specs/energy-solar-dashboard.md` (awaiting approval before implementation).

---

## Sprint 159 — Energy & Solar Dashboard Polish

- [x] **S159.1** Implemented pure `computeSolarSummary` & `formatEta` (`src/core/solar-metrics.ts`) computing live solar generation, bi-directional net grid export/import, daily self-consumption ratio, and battery SoC/ETA forecast (`tests/core/solar-metrics.test.ts`).
- [x] **S159.2** Rendered compact `.fp-solar-box` (bi-directional net-export/import gauge, self-consumption bar, and battery SoC/ETA bar) inside the Overview card (`overview/panel.ts`, `overview/css.ts`, wired via `card-overview.ts`).
- [x] **S159.3** Added `"Export"`, `"Import"`, `"Self-consumed"`, `"Full in {time}"`, and `"Empty in {time}"` translations across all 9 `src/card/i18n/*.ts` catalogues and verified lint, Vitest, build, and size budgets.

---

## Sprint 160 — External Plan Exporters, Spatial/Semantic Home Graph & Live Graph Overlay

- [x] **S160.1** Implemented pure exporters (`src/core/export-formats.ts`) for AutoCAD ASCII DXF, standalone Architectural SVG (with CSS, scale bar, and true-north compass), RFC 7946 GeoJSON, and 3D Wavefront OBJ (`tests/core/export-formats.test.ts`).
- [x] **S160.2** Implemented Spatial & Semantic Home Graph engine (`src/core/home-graph.ts`) inferring room/device nodes, door/opening passages, multi-floor stair links, containment, and relay/power edges, with JSON, Mermaid, GraphML, and DOT export (`tests/core/home-graph.test.ts`).
- [x] **S160.3** Wired `File → Export as…` submenu and live interactive `View → Graph overlay` in Studio (`editor-file.ts`, `editor-overlay.ts`, `editor-app.ts`, `toolbar.ts`, `i18n.ts` across all 9 languages) with 0 B added to the card bundle.

---

## Sprint 161 — Full 2D, 3D & Card UI Visual Polish + Backlog Update

- [x] **S161.1** Updated `docs/ideas/BACKLOG.md` with archived S157–S160 deliveries and new product roadmap candidates (Home Graph automations, RF heatmap, HA Assist export, energy flow overlay, 2D sun shadows, perimeter mode, RoomPlan/SweetHome3D import, multi-select align toolbar).
- [x] **S161.2** Upgraded 2D visual rendering (`src/core/textures.ts`, `src/core/render.ts`): richer procedural wood/stone/herringbone/parquet SVG patterns, soft furniture drop shadows, 5-stop inverse-square lamp falloff, and reduced-motion-safe state transitions.
- [x] **S161.3** Upgraded 3D realism (`src/card/three/view3d.ts`, `src/card/three/weather.ts`): specular glass panes with architectural window mullions (`>= 100 cm`), warm interior night window glow, procedural night starfield dome, and smooth floor-switch camera fly-to glide.
- [x] **S161.4** Polished Kiosk clock/screensaver glassmorphism (`src/card/card-kiosk.ts`) and tactile press micro-interactions on floating card controls (`src/card/overview/css.ts`).

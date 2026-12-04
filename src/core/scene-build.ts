// The 3D scene of one floor: raw solids in cm, plain data, no three.js and no DOM. Where solids.ts returns projected SVG
// for the 2.5D view, this returns the same things before any projection, so a viewer can turn them into meshes.
// Every height comes from the resolvers in heights.ts and every fixed size from solids.ts, so the 2.5D and the 3D view
// cannot disagree (docs/specs/real-3d.md, R3). A layout file is untrusted input (CLAUDE.md finding 1): nothing here
// throws, and a piece that cannot be built is skipped while the rest is kept.
//
// Frame: x and y are the plan's, in cm, y down as on the plan; z is up, in cm, 0 the walking surface of the floor.
// `opts.elevation` lifts the whole scene (the floor's slab top, `floorElevation`) so floors can be stacked.
import { debugOnce } from "./debug-once";
import type { FloorsAround } from "./stairs";
import type { Device, Floor, FurnitureSymbol, Pt } from "./schema";

// What this file needs from the rest of core arrives as `SceneDeps` (core/three-deps.ts). The card already carries those
// modules for the 2D and 2.5D plan; if this file imported them, the bundler would give the 3D chunk a second copy of them
// (or the card a shared chunk to load first). So the lazy 3D chunk holds this builder and the card hands it the helpers.
type Heights = typeof import("./heights");
type Render = typeof import("./render");
type Solids = typeof import("./solids");
type Schema = typeof import("./schema");
type Blocks = typeof import("./furniture-blocks");
type BlockTone = import("./furniture-blocks").Block["tone"];
export type SceneDeps = Pick<Blocks, "furnitureBlocks" | "darkenedHex"> & Pick<Heights, "deviceZ" | "doorSpan" | "edgeHeight" | "floorHeight" | "floorSlab" | "furnitureBottom" | "furnitureHeight" | "openingSpan" | "radiatorSpan" | "roomHeight" | "unlinkedHeight" | "wallHeight">
  & Pick<Render, "attachedTest" | "inside" | "roomAt"> & Pick<typeof import("./stairs"), "resolveStairDirection"> & Pick<typeof import("./wall-colour"), "wallColourMap" | "wallEdgeKey">
  & Pick<Solids, "bodyOf" | "bodyPlacement" | "FURNITURE_SOLID" | "FRAME_PROUD" | "FRAME_WIDTH" | "KERB_HIGH" | "KERB_OUT" | "OPENING_FILL" | "OPENING_FRAMED" | "RADIATOR_DEEP" | "SPEAKER_HEIGHT" | "SPEAKER_SIDE" | "TV_HEIGHT" | "TV_THICK" | "TV_WIDTH" | "UNLINKED_BASE" | "WELL_DEPTH" | "pieceDevice" | "stairBlocks" | "turnAbout" | "tvPlacement" | "within">
  & Pick<Schema, "DEVICE_TYPES" | "ROOM_KINDS" | "WALL_KINDS"> & Pick<typeof import("./tree"), "treeShape"> & Pick<typeof import("./car"), "carParts" | "carSpec"> & Pick<typeof import("./furniture-paint"), "furniturePaint"> & Pick<typeof import("./polygon"), "worktopFrame" | "worktopPts"> & Pick<typeof import("./roof-wing"), "wingRoofGeometry" | "roofElevationAt"> & Pick<typeof import("./roof-graph"), "buildRoofFaces" | "resolvedRoofLines">; // B54.2 / S101 / S104 / S106

/**
 * A vertical extrusion of a polygon from `z0` to `z1` (every box is one), or a single point (a device with no body of its own).
 * S35.5: a `loft` joins a convex ring `base` at `z0` to a convex ring `top` at `z1` with the same number of points, straight
 * between them: a car's greenhouse, whose windscreen and rear glass slope.
 * S104: a `face` is an arbitrary 3D sloped polygon (`[x, y, z][]`) built by the planar roof graph.
 */
export type Shape = { type: "prism"; base: Pt[]; z0: number; z1: number; /** Convex polygons the prism does not fill: a stairwell, which may lie inside `base`, touch its edge or cross it. Optional. */ holes?: Pt[][] } | { type: "loft"; base: Pt[]; top: Pt[]; z0: number; z1: number } | { type: "face"; pts: [number, number, number][]; base: Pt[]; z0: number; z1: number } | { type: "point"; at: Pt; z: number };
export type SolidKind = "floor" | "room" | "wall" | "opening" | "furniture" | "unlinked" | "stair" | "device";
/**
 * What the viewer needs to find the thing again. `poly` is "o" (the outline), "r<n>" (room n) or "w" (a free wall) and
 * `index` the edge or wall in it, for a wall. For everything else `index` is the item's own index in its floor array
 * (a door's, for an opening). `room` is a room fill's index. `entity` is a device's entity, or a door's first sensor;
 * `entities` is every entity a door owns. `size` is a furniture piece's own [w, h], for the crown of a tree.
 * A wall also carries `faces`, the unit normals (plan frame, y down) of the sides that face out of a room or the outline
 * ("out" is away from what the polygon holds); a free wall has both sides, as it has no inside. An opening's infill carries
 * `wall`, the `poly:index` of the wall it sits in, so a viewer that lowers that wall can lower the infill with it.
 */
export interface SolidRef { /** A device's body (B53.8), so the viewer builds the one the device names, not its type's. */ body?: string; poly?: string; index?: number; room?: number; id?: string; entity?: string; entities?: string[]; size?: [number, number]; faces?: [number, number][]; wall?: string;
  /** A tree's crown (S28.7): its z range in the scene (lift included, as the shapes' are) and the tree's turn in degrees. The viewer draws it; the trunk is the prism. */
  crown?: { z0: number; z1: number; rot: number };
  /** A device that is a room's own sensor (its `temps`, `humidity` or `motion` list): it draws no marker, and a tap passes through it (DECISIONS S11.1, S12.5). */
  hidden?: true }
/** `role` is a token the viewer maps to a theme colour; `color` and `texture` are the user's own choice, passed on as written. */
/** `textureRot` and `textureScale` are the layout's own values, untrusted: the reader normalises them (core/textures.ts). */
export interface Paint { role: string; color?: string; texture?: string; textureRot?: number; textureScale?: number }
export interface Solid { id: string; kind: SolidKind; tag: string; shape: Shape; ref: SolidRef; paint: Paint }
/**
 * S38.4: an opening as the sun sees it, once per opening: its two ends on the wall's line, its sill and head above the floor (not lifted), the wall's thickness,
 * the wall's outward normals (`faces`) and whether the wall has the outside on one side (an outline edge or an `external` wall). A doorway (`open`) leaves no solid, so this is where it is found.
 */
export interface Aperture { kind: string; a: [number, number]; b: [number, number]; sill: number; head: number; thick: number; faces: [number, number][]; outer: boolean }
export interface Scene { solids: Solid[]; bounds: { min: [number, number, number]; max: [number, number, number] }; focusBounds?: { min: [number, number, number]; max: [number, number, number] }; apertures: Aperture[] }
export interface SceneOpts {
  /** cm: lifts everything. The floor's own `floorElevation`. Default 0. */
  elevation?: number;
  /** Whether a floor lies above and below, which sets where an unmarked stair goes (see `resolveStairDirection`). Absent: up. */
  around?: FloorsAround;
  /** cm: moves every solid in plan x and y (S27.7: a floor below drawn at its place in the house). Anything but two finite numbers: none. */
  shift?: Pt;
  /** Degrees, clockwise on screen: turns every solid about the origin of the plan, before `shift` (S29.4: a floor below drawn at its place in the house, which now has a turn: `placePoint({ turn, shift })`). Anything but a finite number within -360..360: none. */
  turn?: number;
}

/** cm. How thick a wall is, by kind (the plan draws 10, and 20 for an external wall; a fence is a thin rail). Centred on its line. */
export const WALL_THICKNESS: Record<string, number> = { wall: 10, external: 20, fence: 4, hedge: 45, edge: 10, boundary: 10, parapet: 20 };
/** cm. A glass pane, a closed door's leaf, a stair-side trunk and the slab of a room fill. */
export const PANE_THICKNESS = 2, LEAF_THICKNESS = 4, TRUNK_SIDE = 12, ROOM_THICKNESS = 1;
/** cm. How high a wall stands where a viewer lowers it to show the rooms behind it: ONE figure for the 3D view's "cut" and "low" walls (S14.5: 30 -> 110, Diego: low was too low). */
export const CUT_WALL_HEIGHT = 110;
/** cm. A device's icon and point stay this far under the top of the floor's walls, so a ceiling light or camera does not float over the house (S14.5: 10 -> 25, with the lower presets). */
export const ICON_MARGIN = 25;
/** cm. A car (S35.5): the body clears the ground by 18; the tyres are 64 high; the roof slab is 4; a wheel's outer face is 0.3 inside the body side; the grille plate is 1 proud of the nose and 0.7 deep. */
export const CAR_CLEARANCE = 18, CAR_TYRE = 64, CAR_ROOF = 4, CAR_WHEEL_INSET = 1.2, CAR_GRILLE_PROUD = 1, CAR_GRILLE_DEPTH = 0.7;
/** Most rooms for which nesting is worked out (it is quadratic); more than this and every fill sits at the same height. */
const NEST_LIMIT = 300;
/** The most point tests nesting may cost: the square of the total points of all rooms bounds it (S12 review). Over it, no nesting, as past NEST_LIMIT. */
const NEST_WORK = 1e7;
/** cm. Two wall ends this close are one corner. */
const JOINT_TOLERANCE = 1;

/** The scene builder, bound to the helpers of core it needs. The 3D chunk builds one per view; `core/scene.ts` binds the real ones for the tests. */
export function makeBuildScene(d: SceneDeps): (floor: Floor, opts?: SceneOpts) => Scene {
  const { deviceZ, doorSpan, edgeHeight, floorHeight, floorSlab, furnitureBottom, furnitureHeight, openingSpan, radiatorSpan, roomHeight, unlinkedHeight, wallHeight, attachedTest, inside, resolveStairDirection, roomAt, bodyOf, bodyPlacement, FURNITURE_SOLID, KERB_HIGH, FRAME_PROUD, FRAME_WIDTH, KERB_OUT, OPENING_FILL, OPENING_FRAMED, RADIATOR_DEEP, SPEAKER_HEIGHT, SPEAKER_SIDE, TV_HEIGHT, TV_THICK, TV_WIDTH, UNLINKED_BASE, WELL_DEPTH, pieceDevice, stairBlocks, turnAbout, tvPlacement, within, furnitureBlocks, DEVICE_TYPES, ROOM_KINDS, WALL_KINDS, treeShape, carParts, carSpec, wallColourMap, wallEdgeKey, wingRoofGeometry, roofElevationAt, buildRoofFaces, resolvedRoofLines } = d;
  const { furniturePaint, darkenedHex: darkHex, worktopFrame, worktopPts } = d; // B53.4, B54.2
  const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  const isPt = (p: unknown): p is Pt => Array.isArray(p) && fin(p[0]) && fin(p[1]);
  const ring = (p: unknown): Pt[] | null => (Array.isArray(p) && p.length >= 3 && p.every(isPt) ? (p as Pt[]) : null);
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const isObj = (x: unknown): x is Record<string, any> => typeof x === "object" && x !== null;
  const has = <T extends string>(table: Record<T, unknown>, k: unknown): k is T => typeof k === "string" && Object.prototype.hasOwnProperty.call(table, k);
  const oneOf = <T extends string>(set: readonly T[], k: unknown): k is T => typeof k === "string" && (set as readonly string[]).includes(k);
  /** Turns a negative zero into zero: a normal that went through JSON must equal the one that did not. */
  const nz = (v: number): number => (v === 0 ? 0 : v);
  const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

  /** A rectangle `len` long from `a` to `b` and `thick` across, centred on the line, between t0 and t1 along it. */
  function slab(a: Pt, b: Pt, t0: number, t1: number, thick: number): Pt[] {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, h = thick / 2, nx = uy * h, ny = -ux * h;
    const at = (t: number): Pt => [a[0] + ux * t, a[1] + uy * t];
    const p = at(t0), q = at(t1);
    return [[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]];
  }

  interface WallSeg { a: Pt; b: Pt; h: number; kind: string; poly: string; index: number; external: boolean; faces: Pt[]; outline: boolean; /** B53.9: the wall's own colour, by the shared rule of `wallColourMap`. */ color?: string }

  /** Every edge and free wall that has a height and a length, once each. The rule of `collectWalls` in solids.ts, without the cutaway. */
  function collectWalls(f: Floor): WallSeg[] {
    const out: WallSeg[] = [];
    const polys: { id: string; pts: Pt[]; room: Floor["rooms"][number] | null }[] = [];
    const outline = ring(f.outline);
    if (outline) polys.push({ id: "o", pts: outline, room: null });
    list(f.rooms).forEach((r, i) => {
      const rf = isObj(f.roof) ? (f.roof as NonNullable<Floor["roof"]>) : null;
      const hasGraph = rf && ((Array.isArray(rf.ridges) && rf.ridges.length > 0) || (Array.isArray(rf.ridgePts) && rf.ridgePts.length > 0));
      if (rf && rf.showCover !== false && !hasGraph && isObj(r) && (r.kind === "room" || r.kind === "structure")) return;
      const pts = isObj(r) && r.kind !== "zone" ? ring(r.pts) : null;
      if (pts) polys.push({ id: `r${i}`, pts, room: r as Floor["rooms"][number] });
    });
    for (const P of polys) {
      const wk = (P.room ? P.room.wk : f.owk) as unknown;
      // Shoelace in plan coordinates (y down): for a positive sum the outward normal of a to b is (dy, -dx), for a negative one (-dy, dx).
      const sign = Math.sign(P.pts.reduce((s, a, i) => { const b = P.pts[(i + 1) % P.pts.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0));
      P.pts.forEach((a, i) => {
        const b = P.pts[(i + 1) % P.pts.length], h = edgeHeight(f, P.room, i), k = Array.isArray(wk) ? wk[i] : undefined;
        if (!(h > 0) || !(Math.hypot(b[0] - a[0], b[1] - a[1]) > 0)) return;
        const kind = oneOf(WALL_KINDS, k) ? k : P.room ? "wall" : "external";
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), faces: Pt[] = sign === 0 ? [] : [[nz((sign * (b[1] - a[1])) / len), nz((sign * -(b[0] - a[0])) / len)]];
        out.push({ a, b, h, kind, poly: P.id, index: i, external: kind === "external", faces, outline: P.id === "o" });
      });
    }
    list(f.walls).forEach((w, i) => {
      if (!isObj(w) || !isPt(w.a) || !isPt(w.b)) return;
      const h = wallHeight(f, w as never);
      if (!(h > 0) || !(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 0)) return;
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n: Pt = [nz((w.b[1] - w.a[1]) / len), nz(-(w.b[0] - w.a[0]) / len)];
      out.push({ a: w.a, b: w.b, h, kind: oneOf(WALL_KINDS, w.kind) ? w.kind : "wall", poly: "w", index: i, external: w.kind === "external", faces: [n, [nz(-n[0]), nz(-n[1])]], outline: false });
    });
    // The same edge twice (a room's wall on the outline, two rooms side by side) is one wall: the taller wins, and the external kind.
    const seen = new Map<string, WallSeg>();
    for (const w of out) {
      const k = wallEdgeKey(w.a, w.b), o = seen.get(k);
      if (!o) { seen.set(k, { ...w, faces: [...w.faces] }); continue; }
      o.faces.push(...w.faces);
      o.outline ||= w.outline;
      if (w.h > o.h) { o.h = w.h; o.kind = w.kind; o.poly = w.poly; o.index = w.index; }
      if (w.kind === "external") o.kind = "external";
    }
    const colours = wallColourMap(f);
    for (const [k, w] of seen) { const c = colours.get(k); if (c) w.color = c; }
    return [...seen.values()];
  }

  interface Span { a: Pt; b: Pt; at: (ceiling: number) => { sill: number; head: number }; kind: string; index: number; id?: string; entities: string[] }
  function spansOf(f: Floor): Span[] {
    const out: Span[] = [];
    list(f.doors).forEach((d, i) => {
      if (!isObj(d) || !isPt(d.a) || !isPt(d.b)) return;
      const entities = [...list(d.sensors), ...list(d.vibration), ...list(d.locks), d.cover].filter((e): e is string => typeof e === "string");
      out.push({ a: d.a, b: d.b, at: (c) => doorSpan(d as never, c), kind: String(d.kind), index: i, id: text(d.id), entities });
    });
    list(f.openings).forEach((o, i) => {
      if (isObj(o) && isPt(o.a) && isPt(o.b)) out.push({ a: o.a, b: o.b, at: () => openingSpan(o as never), kind: "opening", index: i, id: text(o.id), entities: [] });
    });
    return out;
  }

  /**
   * S35.5: a car piece as its parts (spec C4), all of the piece's index and entity, so a tap on any of them is a tap on the car.
   * The unit-frame polygons of `carParts` are scaled by the piece's `w` and `h` and turned by `rot` about its centre, as the 2D
   * symbol is, so the views cannot disagree. Heights are fractions of the car's height, with a ground clearance under the body.
   */
  function carSolids(m: Record<string, any>, i: number, z0: number, entity: string | undefined, add: (kind: SolidKind, id: string, tag: string, shape: Shape, ref: SolidRef, paint: Paint) => void) {
    const parts = carParts(m.model), spec = carSpec(m.model), H = furnitureHeight(m as never), c: Pt = [m.x, m.y];
    const belt = z0 + spec.belt * H, top = z0 + H, clear = Math.min(CAR_CLEARANCE, 0.5 * (belt - z0));
    const at = (p: number[], grow = 0): Pt => turnAbout([c[0] + p[0] * m.w + grow * Math.sign(p[0]), c[1] + p[1] * m.h], m.rot, c);
    const ring = (poly: number[][]): Pt[] => poly.map((p) => at(p));
    const ref: SolidRef = { index: i, id: text(m.id), size: [m.w, m.h], ...(entity ? { entity } : {}) };
    const paint = (role: string, withColour = false): Paint => (withColour && typeof m.color === "string" && /^#[0-9a-f]{6}$/i.test(m.color) ? { role, color: m.color } : { role });
    const part = (tag: string, n: number, shape: Shape, p: Paint) => add("furniture", `furniture:${i}:${tag}:${n}`, tag, shape, ref, p);
    part("car-body", 0, { type: "prism", base: ring(parts.outline), z0: z0 + clear, z1: belt }, paint("car-body", true));
    // The glass footprint at the belt is the rear glass' foot to the windscreen's; the top ring is the roof's own rectangle.
    const g = parts.rearGlass, w = parts.windscreen, r = parts.roof;
    part("car-glass", 0, { type: "loft", base: ring([g[0], w[1], w[2], g[3]]), top: ring(r), z0: belt, z1: top - CAR_ROOF }, paint("car-glass"));
    part("car-roof", 0, { type: "prism", base: ring(r), z0: top - CAR_ROOF, z1: top }, paint("car-body", true));
    // A wheel stands on the ground; its outer face is a hair inside the body side, or the two fight for the same pixels.
    const tyreTop = Math.min(CAR_TYRE, belt - z0);
    parts.wheels.forEach((q, n) => part("car-tyre", n, { type: "prism", base: ring(q.map(([u, v]) => [u, v - Math.sign(v) * (CAR_WHEEL_INSET / m.h)])), z0, z1: z0 + tyreTop }, paint("car-tyre")));
    // The grille is a thin plate a centimetre proud of the nose.
    if (parts.grille) {
      const y = parts.grille.map((p) => p[1]), lo = Math.min(...y), hi = Math.max(...y), x0 = 0.5 - CAR_GRILLE_DEPTH / m.w, x1 = 0.5 + CAR_GRILLE_PROUD / m.w;
      part("car-grille", 0, { type: "prism", base: ring([[x0, lo], [x1, lo], [x1, hi], [x0, hi]]), z0: z0 + clear + 6, z1: Math.max(z0 + clear + 7, belt - 8) }, paint("car-trim"));
    }
  }

  /** The scene of one floor. Never throws; the order is fixed (slab, rooms, walls with their openings, stairs, furniture, unlinked, devices), each in array order. */
  function buildScene(floor: Floor, opts: SceneOpts = {}): Scene {
    const solids: Solid[] = [];
    const lift = isObj(opts) && fin(opts.elevation) ? opts.elevation : 0;
    const sh: Pt = isObj(opts) && isPt(opts.shift) && Array.isArray(opts.shift) && opts.shift.length === 2 ? opts.shift : [0, 0];
    const turn = isObj(opts) && fin(opts.turn) && Math.abs(opts.turn) <= 360 ? opts.turn : 0, tc = turn === 0 ? 1 : Math.cos((turn * Math.PI) / 180), ts = turn === 0 ? 0 : Math.sin((turn * Math.PI) / 180);
    /** The place of a stored point: R(turn) then the shift. With no turn it is the old `p + shift`, to the last bit. A direction (a wall's normal) is turned and not shifted. */
    const put = (p: Pt): Pt => (turn === 0 ? [p[0] + sh[0], p[1] + sh[1]] : [p[0] * tc - p[1] * ts + sh[0], p[0] * ts + p[1] * tc + sh[1]]);
    const aim = (n: Pt): Pt => (turn === 0 ? n : [n[0] * tc - n[1] * ts, n[0] * ts + n[1] * tc]);
    const f = (isObj(floor) ? floor : {}) as Floor;
    /** One choke point: a shape with a non-finite number or no thickness never leaves here. */
    const add = (kind: SolidKind, id: string, tag: string, shape: Shape, ref: SolidRef, paint: Paint) => {
      if (shape.type === "prism") {
        if (shape.base.length < 3 || !shape.base.every(isPt) || !fin(shape.z0) || !fin(shape.z1) || !(shape.z1 > shape.z0)) return;
        // the crown's z range is given without the lift, like the shape; its turn (the tree's own `rot`) joins the floor's, and the wall normals turn with it (S29.4)
        let at = ref.crown ? { ...ref, crown: { ...ref.crown, z0: ref.crown.z0 + lift, z1: ref.crown.z1 + lift, rot: ref.crown.rot + turn } } : ref;
        if (turn !== 0 && at.faces) at = { ...at, faces: at.faces.map(aim) };
        const holes = shape.holes?.filter((h) => h.length >= 3 && h.every(isPt)).map((h) => h.map(put));
        solids.push({ id, kind, tag, shape: { type: "prism", base: shape.base.map(put), z0: shape.z0 + lift, z1: shape.z1 + lift, ...(holes?.length ? { holes } : {}) }, ref: at, paint });
      } else if (shape.type === "loft") {
        if (shape.base.length < 3 || shape.top.length !== shape.base.length || !shape.base.every(isPt) || !shape.top.every(isPt) || !fin(shape.z0) || !fin(shape.z1) || !(shape.z1 > shape.z0)) return;
        solids.push({ id, kind, tag, shape: { type: "loft", base: shape.base.map(put), top: shape.top.map(put), z0: shape.z0 + lift, z1: shape.z1 + lift }, ref, paint });
      } else if (shape.type === "face") {
        if (shape.pts.length < 3 || !shape.pts.every((q) => Array.isArray(q) && q.length === 3 && q.every(fin))) return;
        const pts: [number, number, number][] = shape.pts.map((q) => { const p = put([q[0], q[1]]); return [p[0], p[1], q[2] + lift]; });
        const zs = pts.map((q) => q[2]);
        solids.push({ id, kind, tag, shape: { type: "face", pts, base: pts.map((q) => [q[0], q[1]] as Pt), z0: Math.min(...zs), z1: Math.max(...zs) }, ref, paint });
      } else if (isPt(shape.at) && fin(shape.z)) solids.push({ id, kind, tag, shape: { type: "point", at: put(shape.at), z: shape.z + lift }, ref, paint });
    };
    /** Runs one piece's builder; whatever it throws, the piece is lost and the scene is not. */
    const piece = (fn: () => void) => { try { fn(); } catch (e) { debugOnce("3D scene: a piece of the layout could not be built and was left out", e); } };

    // The footprints of the flights that go down: the slab and the room fills are open there, or the flight lies under a lid (0.26.1).
    const wells: Pt[][] = [];
    if (!isObj(f.roof)) list(f.stairs).forEach((t) => piece(() => {
      const blocks = isObj(t) ? stairBlocks(t as never) : null;
      if (blocks && resolveStairDirection(t as never, opts?.around) === "down") wells.push(blocks.foot(0));
    }));
    /** The wells that meet `base`'s box (the mesh clips the exact shape: a well may lie inside, touch the edge or cross it, and in a real house it does). */
    const holesIn = (base: Pt[]) => {
      const xs = base.map((v) => v[0]), ys = base.map((v) => v[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const h = wells.filter((w) => w.every(isPt) && Math.max(...w.map((v) => v[0])) > x0 && Math.min(...w.map((v) => v[0])) < x1 && Math.max(...w.map((v) => v[1])) > y0 && Math.min(...w.map((v) => v[1])) < y1);
      return h.length ? { holes: h } : {};
    };

    // The slab under the house, its top at the walking surface.
    piece(() => { const o = ring(f.outline); if (o) add("floor", "floor", "slab", { type: "prism", base: o, z0: -floorSlab(f), z1: 0, ...holesIn(o) }, {}, { role: "slab" }); });

    // Room fills. A zone is an overlay and a structure has no floor of its own (ROOM_OWNS in render.ts says neither owns a point);
    // a fill with no name is not drawn, as in render.ts. Both keep their edges as walls. A room inside a bigger one sits above it.
    const rooms = list(f.rooms), rings = rooms.map((r) => (isObj(r) ? ring(r.pts) : null));
    const area = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
    const areas = rings.map((p) => (p ? area(p) : 0));
    const points = rings.reduce((n, p) => n + (p ? p.length : 0), 0);
    const nestable = rooms.length <= NEST_LIMIT && points * points <= NEST_WORK;
    // Two room fills at one height fight for the pixel and one floor goes missing (Diego, 2026-10-06 and 07: the garden house). So a room
    // that overlaps a bigger one sits above it, however it sits: over the border by a few cm or by half, turned, in a notch, across it.
    // Rooms that only share a border do not overlap. A corner within TOUCH cm of the other's edge is on it, not in it; the even-odd
    // `inside` is arbitrary there. This replaces the 30 cm corner rule of 0.18.2, which left a shed over the border by more unfixed.
    const TOUCH = 1;
    const near = (v: Pt, q: Pt[], tol: number) => q.some((a, k) => {
      const b = q[(k + 1) % q.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / l2)) : 0;
      return Math.hypot(v[0] - (a[0] + t * dx), v[1] - (a[1] + t * dy)) <= tol;
    });
    const mid = (p: Pt[]): Pt => [p.reduce((s, v) => s + v[0], 0) / p.length, p.reduce((s, v) => s + v[1], 0) / p.length];
    const side = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    /** Two edges cross at a point inside both (an end touching the other edge is not a crossing: the corner tests see that). */
    const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    const overlap = (p: Pt[], q: Pt[]) => inside(mid(p), q) || inside(mid(q), p)
      || p.some((v) => inside(v, q) && !near(v, q, TOUCH)) || q.some((v) => inside(v, p) && !near(v, p, TOUCH))
      || p.some((a, i) => q.some((c, j) => cross(a, p[(i + 1) % p.length], c, q[(j + 1) % q.length])));
    // Only a drawn room can be under another: zones, structures and unnamed fills have no floor here.
    const drawn = (r: unknown) => isObj(r) && oneOf(ROOM_KINDS, r.kind) && r.kind !== "zone" && r.kind !== "structure" && !(r.kind === "fill" && !r.name);
    const box = (p: Pt[]) => [Math.min(...p.map((v) => v[0])), Math.min(...p.map((v) => v[1])), Math.max(...p.map((v) => v[0])), Math.max(...p.map((v) => v[1]))];
    // Overlap is not transitive (a shed on a terrace on a garden, the shed clear of the garden), so a count would put the shed level with the
    // terrace. Go biggest first, equal areas by array order (the one drawn last on the plan is on top): a room is one step above the
    // highest bigger room it overlaps. Boxes that do not meet skip the exact test.
    const level: number[] = rooms.map(() => 0), boxes = rings.map((p) => (p ? box(p) : null));
    if (nestable) {
      const order = rooms.map((_, i) => i).filter((i) => rings[i] && drawn(rooms[i])).sort((x, y) => areas[y] - areas[x] || x - y);
      order.forEach((i, n) => {
        const p = rings[i]!, bi = boxes[i]!;
        for (const j of order.slice(0, n)) {
          const bj = boxes[j]!;
          if (bj[0] > bi[2] || bi[0] > bj[2] || bj[1] > bi[3] || bi[1] > bj[3]) continue;
          if (level[j] + 1 > level[i] && overlap(p, rings[j]!)) level[i] = level[j] + 1;
        }
      });
    }
    const nest = (i: number) => level[i];
    rooms.forEach((r, i) => piece(() => {
      const p = rings[i];
      if (!p || !isObj(r) || !drawn(r)) return;
      const z0 = nest(i) * ROOM_THICKNESS, paint: Paint = { role: `room-${r.kind}` };
      if (typeof r.color === "string") paint.color = r.color;
      if (typeof r.texture === "string") paint.texture = r.texture;
      if (typeof r.textureRot === "number") paint.textureRot = r.textureRot;
      if (typeof r.textureScale === "number") paint.textureScale = r.textureScale;
      add("room", `room:${i}`, r.kind, { type: "prism", base: p, z0, z1: z0 + ROOM_THICKNESS, ...holesIn(p) }, { room: i }, paint);
    }));

    // S92 / S95 / S101 / S104: Roof shell (planar ridge/hip graph when `rf.ridges` is drawn, else per-wing editable lofts), skipped when `rf.showCover === false` to expose attic rooms.
    if (isObj(f.roof) && (f.roof as NonNullable<Floor["roof"]>).showCover !== false) piece(() => {
      const rf = f.roof as NonNullable<Floor["roof"]>, out = ring(f.outline);
      const wallH = fin(rf.wallHeight) ? Math.max(0, Math.min(250, rf.wallHeight)) : 0;
      const ridgeH = fin(rf.ridgeHeight) ? Math.max(20, Math.min(500, rf.ridgeHeight)) : 180;
      const baseCol = typeof rf.color === "string" ? rf.color : undefined;
      const gl = resolvedRoofLines(rf);
      const hasFloorGraph = gl.ridges.length > 0 || gl.hips.length > 0 || gl.ridgePts.length > 0;
      const roofWings: { id: string; poly: Pt[]; wingRoof?: Floor["rooms"][number]["roof"] }[] = [];
      rooms.forEach((r, i) => {
        const p = rings[i];
        if (!p || !isObj(r)) return;
        if (r.roof || (!hasFloorGraph && (r.kind === "room" || r.kind === "structure"))) roofWings.push({ id: `wing:${i}`, poly: p, wingRoof: r.roof });
      });
      if (roofWings.length > 0) {
        for (const wing of roofWings) {
          const poly = wing.poly, wr = wing.wingRoof;
          const wh = fin(wr?.wallHeight) ? Math.max(0, Math.min(250, wr!.wallHeight!)) : wallH;
          const rh = fin(wr?.ridgeHeight) ? Math.max(20, Math.min(500, wr!.ridgeHeight!)) : fin(wr?.height) ? Math.max(20, Math.min(500, wr!.height!)) : ridgeH;
          const col = typeof wr?.color === "string" ? wr.color : baseCol;
          const paint: Paint = { role: "roof", ...(col ? { color: col } : {}) };
          const ridgePaint: Paint = { role: "roof", ...(col ? { color: darkHex(col) } : {}) };
          if (wh > 0) add("wall", `roof:${wing.id}:wall`, "external", { type: "prism", base: poly, z0: 0, z1: wh }, {}, { role: "wall-external" });
          if (wr?.shape === "flat") {
            const fh = fin(wr?.height) ? Math.max(10, Math.min(400, wr.height)) : 14;
            add("floor", `roof:${wing.id}:flat`, "roof", { type: "prism", base: poly, z0: wh, z1: wh + fh }, {}, paint);
            continue;
          }
          const wgl = wr ? resolvedRoofLines(wr as unknown as NonNullable<Floor["roof"]>) : { ridges: [], hips: [], ridgePts: [] };
          if (wgl.ridges.length > 0 || wgl.hips.length > 0) {
            const faces = buildRoofFaces(poly, wgl.ridges, wgl.hips, wh, rh, [], wgl.ridgePts);
            faces.forEach((fc, fi) => {
              const zs = fc.pts.map((q) => q[2]);
              add("floor", `roof:${wing.id}:face:${fi}`, "roof", { type: "face", pts: fc.pts, base: fc.pts.map((q) => [q[0], q[1]] as Pt), z0: Math.min(...zs), z1: Math.max(...zs) }, {}, paint);
            });
            wgl.ridges.forEach((rg, ri) => {
              const l = Math.hypot(rg.b[0] - rg.a[0], rg.b[1] - rg.a[1]);
              const h = fin(rg.h) ? Math.max(20, Math.min(500, rg.h)) : rh;
              if (l > 4) add("floor", `roof:${wing.id}:spine:${ri}`, "roof", { type: "prism", base: slab(rg.a, rg.b, 0, l, 8), z0: wh + h - 2, z1: wh + h + 6 }, {}, ridgePaint);
            });
          } else if ((Array.isArray(wr?.topPts) && wr!.topPts!.length === poly.length) || (wr?.ridgePts === undefined && rf.ridgePts === undefined)) {
            const g = wingRoofGeometry(poly, wr, rf);
            if (g.shape === "flat") {
              add("floor", `roof:${wing.id}:flat`, "roof", { type: "prism", base: poly, z0: g.wallH, z1: g.wallH + g.peak }, {}, paint);
            } else {
              add("floor", `roof:${wing.id}:${g.shape}`, "roof", { type: "loft", base: poly, top: g.topPts, z0: g.wallH, z1: g.wallH + g.peak }, {}, paint);
              g.ridges.forEach(([a, b], ri) => {
                const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
                if (l > 4) add("floor", `roof:${wing.id}:ridge:${ri}`, "roof", { type: "prism", base: slab(a, b, 0, l, 8), z0: g.wallH + g.peak - 2, z1: g.wallH + g.peak + 6 }, {}, ridgePaint);
              });
            }
          }
        }
        return;
      }
      if ((gl.ridges.length > 0 || gl.hips.length > 0) && out) {
        const paint: Paint = { role: "roof", ...(baseCol ? { color: baseCol } : {}) };
        const ridgePaint: Paint = { role: "roof", ...(baseCol ? { color: darkHex(baseCol) } : {}) };
        if (wallH > 0) add("wall", "roof:main:wall", "external", { type: "prism", base: out, z0: 0, z1: wallH }, {}, { role: "wall-external" });
        const faces = buildRoofFaces(out, gl.ridges, gl.hips, wallH, ridgeH, [], gl.ridgePts);
        faces.forEach((fc, fi) => {
          const zs = fc.pts.map((q) => q[2]);
          add("floor", `roof:face:${fi}`, "roof", { type: "face", pts: fc.pts, base: fc.pts.map((q) => [q[0], q[1]] as Pt), z0: Math.min(...zs), z1: Math.max(...zs) }, {}, paint);
        });
        gl.ridges.forEach((rg, ri) => {
          const l = Math.hypot(rg.b[0] - rg.a[0], rg.b[1] - rg.a[1]);
          const h = fin(rg.h) ? Math.max(20, Math.min(500, rg.h)) : ridgeH;
          if (l > 4) add("floor", `roof:spine:${ri}`, "roof", { type: "prism", base: slab(rg.a, rg.b, 0, l, 8), z0: wallH + h - 2, z1: wallH + h + 6 }, {}, ridgePaint);
        });
        return;
      }
      if (out && rf.ridgePts === undefined) {
        const g = wingRoofGeometry(out, undefined, rf);
        const paint: Paint = { role: "roof", ...(baseCol ? { color: baseCol } : {}) };
        const ridgePaint: Paint = { role: "roof", ...(baseCol ? { color: darkHex(baseCol) } : {}) };
        if (g.wallH > 0) add("wall", "roof:main:wall", "external", { type: "prism", base: out, z0: 0, z1: g.wallH }, {}, { role: "wall-external" });
        if (g.shape === "flat") {
          add("floor", "roof:main:flat", "roof", { type: "prism", base: out, z0: g.wallH, z1: g.wallH + g.peak }, {}, paint);
        } else {
          add("floor", "roof:main:" + g.shape, "roof", { type: "loft", base: out, top: g.topPts, z0: g.wallH, z1: g.wallH + g.peak }, {}, paint);
          g.ridges.forEach(([a, b], ri) => {
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (l > 4) add("floor", `roof:main:ridge:${ri}`, "roof", { type: "prism", base: slab(a, b, 0, l, 8), z0: g.wallH + g.peak - 2, z1: g.wallH + g.peak + 6 }, {}, ridgePaint);
          });
        }
      }
    });

    // Walls, each cut by the openings that lie in it: a block under the sill, a header over the head, nothing between.
    const spans = spansOf(f), placed = new Set<number>(), apertures: Aperture[] = [];
    piece(() => { const all = collectWalls(f);
      // Wall ends on a grid one tolerance wide: a corner is found by looking at nine cells, not at every wall (near linear, S12 review).
      const ends = new Map<string, number[]>(), cell = (q: Pt) => `${Math.floor(q[0] / JOINT_TOLERANCE)},${Math.floor(q[1] / JOINT_TOLERANCE)}`;
      all.forEach((o, k) => { for (const q of [o.a, o.b]) { const key = cell(q), at = ends.get(key); if (at) { if (at[at.length - 1] !== k) at.push(k); } else ends.set(key, [k]); } });
      const near = (p: Pt): number[] => {
        const cx = Math.floor(p[0] / JOINT_TOLERANCE), cy = Math.floor(p[1] / JOINT_TOLERANCE), hit = new Set<number>();
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const k of ends.get(`${cx + dx},${cy + dy}`) ?? []) hit.add(k);
        return [...hit].sort((x, y) => x - y); // the order of `all`, as before
      };
      all.forEach((w) => piece(() => {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), thick = WALL_THICKNESS[w.kind] ?? 10, ref: SolidRef = { poly: w.poly, index: w.index, faces: w.faces };
      // A corner: two walls end on the same point, so the outer corner would be a notch half a wall thick. An end that meets
      // another wall's end runs on by half of that wall's thickness. Not a corner, and left alone: a T-joint (the end on the
      // middle of another wall, which may itself be drawn as two collinear pieces ending at the joint; running on would poke
      // the end out to that wall's far face, where its colour fights the wall's), and a straight continuation.
      const meet = (p: Pt, far: Pt) => {
        const dir = (q: Pt, r: Pt): Pt => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]); return [(r[0] - q[0]) / l, (r[1] - q[1]) / l]; };
        const dw = dir(p, far), around: { d: Pt; half: number }[] = [];
        for (const k of near(p)) {
          const o = all[k];
          if (o === w) continue;
          const end = [o.a, o.b].find((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= JOINT_TOLERANCE);
          if (end) around.push({ d: dir(end, end === o.a ? o.b : o.a), half: (WALL_THICKNESS[o.kind] ?? 10) / 2 });
        }
        const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1], cross = (a: Pt, b: Pt) => Math.abs(a[0] * b[1] - a[1] * b[0]);
        if (around.some((o) => cross(dw, o.d) < 0.2 && dot(dw, o.d) < 0)) return 0; // this wall runs on through the joint
        const turned = around.filter((o) => cross(dw, o.d) >= 0.2);
        if (turned.some((a) => turned.some((b) => cross(a.d, b.d) < 0.2 && dot(a.d, b.d) < 0))) return 0; // a wall passes through: a T
        return turned.reduce((m, o) => Math.max(m, o.half), 0);
      };
      const ext0 = meet(w.a, w.b), ext1 = meet(w.b, w.a);
      let n = 0;
      const block = (a0: number, a1: number, z0: number, z1: number) => {
        const t0 = a0 <= 0 ? -ext0 : a0, t1 = a1 >= len ? len + ext1 : a1;
        if (a1 > a0 && z1 > z0) add("wall", `wall:${w.poly}:${w.index}:${n++}`, w.kind, { type: "prism", base: slab(w.a, w.b, t0, t1, thick), z0, z1 }, ref, { role: `wall-${w.kind}`, ...(w.color ? { color: w.color } : {}) });
      };
      const here = spans.map((s) => ({ s, r: within(w, s) })).filter((x): x is { s: Span; r: [number, number] } => x.r !== null).sort((p, q) => p.r[0] - q.r[0]);
      let cursor = 0;
      for (const { s, r } of here) {
        const t0 = Math.max(r[0], cursor), t1 = r[1];
        if (t1 <= t0) continue;
        block(cursor, t0, 0, w.h);
        const own = s.at(w.h), sill = Math.min(own.sill, w.h), head = Math.min(own.head, w.h);
        block(t0, t1, 0, sill);
        block(t0, t1, head, w.h);
        // The opening's own infill, once per opening even when two coincident walls both carry it.
        if (!placed.has(s.index + (s.kind === "opening" ? 1e6 : 0))) {
          placed.add(s.index + (s.kind === "opening" ? 1e6 : 0));
          if (s.kind !== "opening") { const at = (t: number): Pt => put([w.a[0] + ((w.b[0] - w.a[0]) * t) / len, w.a[1] + ((w.b[1] - w.a[1]) * t) / len]); apertures.push({ kind: s.kind, a: at(t0), b: at(t1), sill, head, thick, faces: w.faces.map(aim), outer: w.outline || w.kind === "external" }); }
          const fill = has(OPENING_FILL, s.kind) ? OPENING_FILL[s.kind] : "gap", oref: SolidRef = { index: s.index, id: s.id, entity: s.entities[0], entities: s.entities, wall: `${w.poly}:${w.index}` };
          const part = (tag: string, role: string, t: number) => add("opening", `opening:${s.index}:${tag}`, tag, { type: "prism", base: slab(w.a, w.b, t0, t1, t), z0: sill, z1: head }, oref, { role });
          if (fill === "glass") part("glass", `glass-${s.kind}`, PANE_THICKNESS);
          else if (fill === "panel") part("panel", "panel", thick);
          else if (s.kind !== "opening" && fill !== "void") part("door-leaf", "door-leaf", LEAF_THICKNESS);
          // A doorway has no leaf: its live state (open, vibrating, cover open) is a thin alert slab in the gap, shown only then (S14.5).
          else if (s.kind !== "opening") part("band", "door-band", PANE_THICKNESS);
          // S28.10: a door or a window stands in a frame (OPENING_FRAMED: a sealed panel has none): a jamb each side, a head, and a sill when it is raised. The
          // trim lies outside the gap and stands FRAME_PROUD proud of both wall faces. A doorway, a sealed panel or a plain opening is a bare gap.
          if (has(OPENING_FRAMED, s.kind) && OPENING_FRAMED[s.kind] && fill !== "void") {
            const depth = thick + 2 * FRAME_PROUD, bar = (tag: string, u0: number, u1: number, z0: number, z1: number) => {
              if (u1 > u0 && Math.min(z1, w.h) > Math.max(z0, 0)) add("opening", `opening:${s.index}:frame:${tag}`, "frame", { type: "prism", base: slab(w.a, w.b, u0, u1, depth), z0: Math.max(z0, 0), z1: Math.min(z1, w.h) }, oref, { role: "frame" });
            };
            bar("jamb0", t0 - FRAME_WIDTH, t0, sill, head);
            bar("jamb1", t1, t1 + FRAME_WIDTH, sill, head);
            bar("head", t0 - FRAME_WIDTH, t1 + FRAME_WIDTH, head, head + FRAME_WIDTH);
            if (sill > 0) bar("sill", t0 - FRAME_WIDTH, t1 + FRAME_WIDTH, sill - FRAME_WIDTH, sill);
          }
        }
        cursor = t1;
      }
      block(cursor, len, 0, w.h);
    })); });

    // Stairs: one block per step, each as high as the flight has climbed by then. Never drawn on a roof floor (S95).
    if (!isObj(f.roof)) list(f.stairs).forEach((t, i) => piece(() => {
      const blocks = isObj(t) ? stairBlocks(t as never) : null;
      if (!blocks) return;
      const dir = resolveStairDirection(t as never, opts?.around), rise = floorHeight(f), count = blocks.steps.length, paint: Paint = { role: "stair" };
      if (typeof (t as { color?: unknown }).color === "string") paint.color = (t as { color: string }).color;
      if (typeof (t as { texture?: unknown }).texture === "string") paint.texture = (t as { texture: string }).texture;
      for (const k of ["textureRot", "textureScale"] as const) if (typeof (t as Record<string, unknown>)[k] === "number") paint[k] = (t as unknown as Record<string, number>)[k];
      blocks.steps.forEach((base, k) => {
        if (dir === "down") { const z = -WELL_DEPTH + (k * WELL_DEPTH) / count; add("stair", `stair:${i}:${k}`, "stair-down", { type: "prism", base, z0: z - WELL_DEPTH / count, z1: z }, { index: i }, paint); }
        else add("stair", `stair:${i}:${k}`, "stair", { type: "prism", base, z0: 0, z1: ((k + 1) / count) * rise }, { index: i }, paint);
      });
      if (dir === "both") {
        const inner = blocks.foot(0), outer = blocks.foot(KERB_OUT);
        inner.forEach((a, k) => { const j = (k + 1) % inner.length; add("stair", `stair:${i}:kerb${k}`, "kerb", { type: "prism", base: [a, inner[j], outer[j], outer[k]], z0: 0, z1: KERB_HIGH }, { index: i }, { role: "stair" }); });
      }
    }));

    // Furniture: a block, a trunk (a tree: the crown is the viewer's, from `ref.size`) or a flat slab, by FURNITURE_SOLID.
    list(f.furniture).forEach((m0, i) => piece(() => {
      if (!isObj(m0)) return;
      const m = worktopFrame(m0);
      if ( !has(FURNITURE_SOLID, m.symbol) || ![m.x, m.y, m.rot, m.w, m.h].every(fin) || !(m.w > 0) || !(m.h > 0)) return;
      const c: Pt = [m.x, m.y], pole = FURNITURE_SOLID[m.symbol as FurnitureSymbol] === "pole";
      const isRoofFix = m.symbol === "skylight" || m.symbol === "solar-panel" || m.symbol === "chimney" || m.symbol === "roof-vent";
      const roofZ = isObj(f.roof) && isRoofFix && m.z === undefined ? roofElevationAt(f, c) : null;
      const z0 = roofZ !== null ? roofZ : furnitureBottom(m as never);
      // A tree is a trunk to treeShape's trunk top, and a crown (the viewer's) above it; any other piece stands to its height.
      const tree = pole ? treeShape(m as never) : null, h = z0 + (tree ? tree.trunkTop : furnitureHeight(m as never));
      const half = pole ? [TRUNK_SIDE / 2, TRUNK_SIDE / 2] : [m.w / 2, m.h / 2];
      const cyl = m.symbol === "water-tank" ? Array.from({ length: 16 }, (_, k) => { const a = (k * Math.PI * 2) / 16; return turnAbout([c[0] + (m.w / 2) * Math.cos(a), c[1] + (m.h / 2) * Math.sin(a)], m.rot, c); }) : null;
      const base = worktopPts(m) ?? cyl ?? ([[-half[0], -half[1]], [half[0], -half[1]], [half[0], half[1]], [-half[0], half[1]]] as Pt[]).map((q) => turnAbout([c[0] + q[0], c[1] + q[1]], pole ? 0 : m.rot, c));
      // A linked tv, speaker or computer (`pieceDevice`) carries its entity and its own colour: the viewer recolours it by state and hands a tap on it to the gesture code.
      const linked = pieceDevice(m as never);
      if (m.symbol === "car") { carSolids(m, i, z0, linked?.entity, add); return; }
      const entity = linked?.entity ?? (m.symbol === "solar-panel" && typeof m.entity === "string" && m.entity ? m.entity : undefined);
      const ref: SolidRef = { index: i, id: text(m.id), size: [m.w, m.h], ...(tree ? { crown: { z0: z0 + tree.crownBottom, z1: z0 + tree.crownTop, rot: m.rot } } : {}), ...(entity ? { entity } : {}) };
      const role = linked && !(linked as { sym?: unknown }).sym ? "furniture-linked" : `furniture-${m.symbol}`;
      // B53.4: the piece's colour, or its texture's base colour; undefined keeps the palette's role. A dark block takes it 20 % darker.
      const paintHex = furniturePaint(m as never);
      // B53.12: glass (a shower wall) and a mirror have a role of their own and never take paint.
      const look = (tone: BlockTone) => {
        if (tone === "glass" || tone === "mirror") return { role: `furniture-${tone}` };
        const dark = tone === "dark";
        return paintHex ? { role: dark ? `${role}-dark` : role, color: dark ? darkHex(paintHex) : paintHex } : { role: dark ? `${role}-dark` : role };
      };
      // B53.5: the blocks 2.5D draws (`furnitureBlocks`), in the piece's frame, turned about its middle. A dark one (leg, plinth) takes the `-dark` role.
      // B54.2: a worktop with good points stands on exactly those.
      const blocks = pole || cyl || worktopPts(m) ? [] : furnitureBlocks(m as never);
      if (!blocks.length) { add("furniture", `furniture:${i}`, m.symbol, { type: "prism", base, z0, z1: h }, ref, look("body")); return; }
      blocks.forEach((b, k) => add("furniture", k ? `furniture:${i}:b${k}` : `furniture:${i}`, m.symbol, { type: "prism", base: ([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as Pt[]).map((q) => turnAbout([c[0] - m.w / 2 + q[0], c[1] - m.h / 2 + q[1]], m.rot, c)), z0: z0 + b.z0, z1: z0 + b.z1 }, ref, look(b.tone)));
    }));

    // An unlinked appliance: a low block at its own height, 40 cm across times its scale. Its rotation is not drawn, as in 2.5D.
    list(f.unlinked).forEach((u, i) => piece(() => {
      if (!isObj(u) || !fin(u.x) || !fin(u.y)) return;
      const scale = fin(u.scale) && u.scale > 0 ? u.scale : 1, r = (UNLINKED_BASE * scale) / 2, tag = oneOf(DEVICE_TYPES, u.type) ? u.type : "other", paint: Paint = { role: "unlinked" };
      if (typeof u.color === "string") paint.color = u.color;
      add("unlinked", `unlinked:${i}`, tag, { type: "prism", base: [[u.x - r, u.y - r], [u.x + r, u.y - r], [u.x + r, u.y + r], [u.x - r, u.y + r]], z0: 0, z1: unlinkedHeight(u as never) }, { index: i, id: text(u.id) }, paint);
    }));

    // Devices. The radiator, the speaker and the TV have a body (DEVICE_SOLID, the same list 2.5D reads); every other device,
    // and one of those three whose numbers cannot be drawn, is a point at the height of its icon.
    // The highest wall of this floor (its storey when it has none), without the lift: what an icon is held under.
    const wallTop = solids.reduce((m, s) => (s.kind === "wall" && s.shape.type === "prism" ? Math.max(m, s.shape.z1 - lift) : m), 0) || floorHeight(f);
    const attached = attachedTest({ ...f, rooms: list(f.rooms).filter(isObj) } as Floor);
    list(f.devices).forEach((d, i) => piece(() => {
      if (!isObj(d)) return;
      const dev = d as unknown as Device & { x?: number; y?: number; a?: Pt; b?: Pt; rot?: number };
      const type = oneOf(DEVICE_TYPES, d.type) ? d.type : "other", kind = bodyOf(d as unknown as Device);
      const ref: SolidRef = { index: i, id: text(d.id), entity: text(d.entity), ...(kind === "none" ? {} : { body: kind }) }, paint: Paint = { role: `device-${type}` }, id = `device:${i}`;
      if (attached(dev)) ref.hidden = true;
      const has2 = (): boolean => fin(dev.x) && fin(dev.y);
      const before = solids.length;
      if (kind === "radiator" && isPt(dev.a) && isPt(dev.b)) {
        const len = Math.hypot(dev.b[0] - dev.a[0], dev.b[1] - dev.a[1]), { bottom, top } = radiatorSpan(dev);
        if (len > 0 && top > bottom) add("device", id, type, { type: "prism", base: slab(dev.a, dev.b, 0, len, RADIATOR_DEEP), z0: bottom, z1: top }, ref, paint);
      } else if (kind === "speaker" && has2()) {
        const c: Pt = [dev.x as number, dev.y as number], r = SPEAKER_SIDE / 2, rot = fin(dev.rot) ? dev.rot : 0;
        add("device", id, type, { type: "prism", base: ([[-r, -r], [r, -r], [r, r], [-r, r]] as Pt[]).map((q) => turnAbout([c[0] + q[0], c[1] + q[1]], rot, c)), z0: 0, z1: SPEAKER_HEIGHT }, ref, paint);
      } else if (kind === "tv") {
        // A free-standing TV looks toward +y, the way the 2.5D camera looks down the screen.
        const place = tvPlacement(f, dev, [0, 1]);
        if (place) {
          const { c, n, off, z0 } = place, u: Pt = [-n[1], n[0]], at = (t: number, o: number): Pt => [c[0] + u[0] * t + n[0] * o, c[1] + u[1] * t + n[1] * o], w = TV_WIDTH / 2;
          add("device", id, type, { type: "prism", base: [at(-w, off), at(w, off), at(w, off + TV_THICK), at(-w, off + TV_THICK)], z0, z1: z0 + TV_HEIGHT }, ref, paint);
        }
      } else if (kind === "ac-wall" || kind === "ac-floor" || kind === "screen") {
        // B53.6/B53.7: the same box the plan draws (bodyPlacement), tagged "ac" or "screen" for the viewer. 3D has no wind.
        const place = bodyPlacement(f, dev);
        if (place) add("device", id, kind === "screen" ? "screen" : "ac", { type: "prism", base: place.base, z0: place.z0, z1: place.z1 }, ref, paint);
      }
      if (solids.length > before) return;
      const at: Pt | null = has2() ? [dev.x as number, dev.y as number] : isPt(dev.a) && isPt(dev.b) ? [(dev.a[0] + dev.b[0]) / 2, (dev.a[1] + dev.b[1]) / 2] : null;
      if (!at) return;
      if (type === "light" && isObj(dev.lamp)) {
        const lk = dev.lamp as NonNullable<Device["lamp"]>, rot = fin(dev.rot) ? dev.rot : 0;
        const holder = roomAt(f, at), ceilZ = holder >= 0 ? roomHeight(f, f.rooms[holder]) : floorHeight(f);
        const oct = (cx: number, cy: number, r: number): Pt[] => Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
        const box = (w: number, h: number): Pt[] => ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as Pt[]).map((q) => turnAbout([at[0] + q[0], at[1] + q[1]], rot, at));
        const bodyRef: SolidRef = { index: i, id: text(d.id), entity: text(d.entity), body: "lamp" };
        let lampZ = Math.min(deviceZ(dev), Math.max(0, wallTop - ICON_MARGIN));
        if (lk.kind === "floor") {
          const h = fin(lk.height) ? lk.height : 150; lampZ = h;
          add("device", `${id}:base`, type, { type: "prism", base: oct(at[0], at[1], 14), z0: 0, z1: 3 }, bodyRef, paint);
          add("device", `${id}:pole`, type, { type: "prism", base: box(4, 4), z0: 3, z1: Math.max(10, h - 22) }, bodyRef, paint);
          add("device", `${id}:shade`, type, { type: "prism", base: oct(at[0], at[1], 16), z0: Math.max(10, h - 22), z1: h }, bodyRef, paint);
        } else if (lk.kind === "desk") {
          const z0 = fin(dev.z) ? dev.z : 75; lampZ = z0 + 28;
          add("device", `${id}:base`, type, { type: "prism", base: oct(at[0], at[1], 10), z0, z1: z0 + 3 }, bodyRef, paint);
          add("device", `${id}:stem`, type, { type: "prism", base: box(3, 3), z0: z0 + 3, z1: z0 + 20 }, bodyRef, paint);
          add("device", `${id}:shade`, type, { type: "prism", base: oct(at[0], at[1], 9), z0: z0 + 20, z1: z0 + 28 }, bodyRef, paint);
        } else if (lk.kind === "strip") {
          const len = fin(lk.length) ? lk.length : 150, z0 = fin(dev.z) ? dev.z : 0; lampZ = z0 + 4;
          add("device", `${id}:strip`, type, { type: "prism", base: box(len, 6), z0, z1: z0 + 4 }, bodyRef, paint);
        } else if (lk.kind === "ceiling") {
          const r = (fin(lk.diameter) ? lk.diameter : 40) / 2, z1 = fin(dev.z) ? dev.z : ceilZ; lampZ = z1 - 4;
          add("device", `${id}:ceil`, type, { type: "prism", base: oct(at[0], at[1], r), z0: Math.max(0, z1 - 6), z1 }, bodyRef, paint);
        } else if (lk.kind === "spot") {
          const z1 = fin(dev.z) ? dev.z : ceilZ; lampZ = z1 - 4;
          add("device", `${id}:spot`, type, { type: "prism", base: oct(at[0], at[1], 7), z0: Math.max(0, z1 - 8), z1 }, bodyRef, paint);
        } else if (lk.kind === "pole") {
          const h = fin(lk.height) ? lk.height : 80; lampZ = h;
          add("device", `${id}:post`, type, { type: "prism", base: box(6, 6), z0: 0, z1: Math.max(10, h - 10) }, bodyRef, paint);
          add("device", `${id}:head`, type, { type: "prism", base: box(14, 14), z0: Math.max(10, h - 10), z1: h }, bodyRef, paint);
        } else if (lk.kind === "flood") {
          const z0 = fin(dev.z) ? dev.z : 220; lampZ = z0;
          add("device", `${id}:flood`, type, { type: "prism", base: box(14, 10), z0, z1: z0 + 10 }, bodyRef, paint);
        } else if (lk.kind === "street") {
          const h = fin(lk.height) ? lk.height : 420, rad = (rot * Math.PI) / 180, fx = Math.sin(rad), fy = -Math.cos(rad);
          lampZ = h;
          const atOff = (d: number, w: number, l: number): Pt[] =>
            ([[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]] as Pt[]).map((q) => turnAbout([at[0] + fx * d + q[0], at[1] + fy * d + q[1]], rot, [at[0] + fx * d, at[1] + fy * d]));
          add("device", `${id}:post`, type, { type: "prism", base: box(8, 8), z0: 0, z1: Math.max(20, h - 6) }, bodyRef, paint);
          add("device", `${id}:arm`, type, { type: "prism", base: atOff(18, 6, 40), z0: Math.max(16, h - 10), z1: h - 4 }, bodyRef, paint);
          add("device", `${id}:head`, type, { type: "prism", base: atOff(36, 16, 22), z0: Math.max(12, h - 14), z1: h - 4 }, bodyRef, paint);
        }
        add("device", id, type, { type: "point", at, z: lampZ }, ref, paint);
        return;
      }
      if (type === "camera" || type === "server" || type === "ups" || type === "computer" || type === "printer" || type === "power_meter" || type === "battery" || type === "inverter") {
        const rot = fin(dev.rot) ? dev.rot : 0;
        const bodyRef: SolidRef = { index: i, id: text(d.id), entity: text(d.entity), body: type };
        const boxAt = (cx: number, cy: number, w: number, h: number, ang = rot): Pt[] =>
          ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as Pt[]).map((q) => turnAbout([cx + q[0], cy + q[1]], ang, [cx, cy]));
        const oct = (cx: number, cy: number, r: number): Pt[] => Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
        const wallRot = (): number => {
          let bestD = 60, bestA = rot;
          const seg = (a: Pt, b: Pt) => {
            const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
            if (!l2) return;
            const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / l2));
            const qx = a[0] + t * dx, qy = a[1] + t * dy, dd = Math.hypot(at[0] - qx, at[1] - qy);
            if (dd < bestD) { bestD = dd; bestA = (Math.atan2(dy, dx) * 180) / Math.PI; }
          };
          list(f.walls).forEach((w) => { const ww = w as { a?: unknown; b?: unknown }; if (isPt(ww.a) && isPt(ww.b)) seg(ww.a, ww.b); });
          for (const r of list(f.rooms)) {
            const rr = r as { kind?: unknown; pts?: unknown[] };
            if (rr.kind !== "zone" && Array.isArray(rr.pts)) rr.pts.forEach((p, k) => { const q = rr.pts![(k + 1) % rr.pts!.length]; if (isPt(p) && isPt(q)) seg(p, q); });
          }
          return bestD < 60 ? bestA : rot;
        };
        const zIcon = Math.min(deviceZ(dev), Math.max(0, wallTop - ICON_MARGIN));
        add("device", id, type, { type: "point", at, z: zIcon }, ref, paint);
        if (type === "camera") {
          const z = zIcon, rad = (rot * Math.PI) / 180, fx = Math.sin(rad), fy = -Math.cos(rad);
          add("device", `${id}:mount`, type, { type: "prism", base: boxAt(at[0], at[1], 6, 6), z0: z, z1: z + 4 }, bodyRef, paint);
          add("device", `${id}:cam`, type, { type: "prism", base: boxAt(at[0] + fx * 4, at[1] + fy * 4, 10, 16), z0: z - 4, z1: z + 4 }, bodyRef, paint);
          add("device", `${id}:lens`, type, { type: "prism", base: oct(at[0] + fx * 13, at[1] + fy * 13, 3.5), z0: z - 3, z1: z + 3 }, bodyRef, { role: "frame" });
        } else if (type === "server" || type === "ups") {
          const z0 = fin(dev.z) ? dev.z : 0, w = type === "server" ? 34 : 22, dp = type === "server" ? 44 : 34, ht = type === "server" ? 68 : 34;
          add("device", `${id}:rack`, type, { type: "prism", base: boxAt(at[0], at[1], w, dp), z0, z1: z0 + ht }, bodyRef, paint);
          add("device", `${id}:top`, type, { type: "prism", base: boxAt(at[0], at[1], w - 4, dp - 4), z0: z0 + ht, z1: z0 + ht + 2 }, bodyRef, { role: "frame" });
        } else if (type === "computer") {
          const z0 = fin(dev.z) ? dev.z : 75;
          const off = turnAbout([at[0] + 18, at[1]], rot, at);
          add("device", `${id}:tower`, type, { type: "prism", base: boxAt(off[0], off[1], 16, 34), z0, z1: z0 + 36 }, bodyRef, paint);
          add("device", `${id}:stand`, type, { type: "prism", base: boxAt(at[0] - 8, at[1], 8, 8), z0, z1: z0 + 8 }, bodyRef, { role: "frame" });
          add("device", `${id}:mon`, type, { type: "prism", base: boxAt(at[0] - 8, at[1], 36, 4), z0: z0 + 8, z1: z0 + 32 }, bodyRef, paint);
        } else if (type === "printer") {
          const z0 = fin(dev.z) ? dev.z : 75;
          add("device", `${id}:base`, type, { type: "prism", base: boxAt(at[0], at[1], 36, 36), z0, z1: z0 + 6 }, bodyRef, paint);
          add("device", `${id}:bed`, type, { type: "prism", base: boxAt(at[0], at[1], 24, 24), z0: z0 + 6, z1: z0 + 8 }, bodyRef, { role: "frame" });
          const pL = turnAbout([at[0] - 16, at[1]], rot, at), pR = turnAbout([at[0] + 16, at[1]], rot, at);
          add("device", `${id}:gl`, type, { type: "prism", base: boxAt(pL[0], pL[1], 4, 4), z0: z0 + 6, z1: z0 + 44 }, bodyRef, { role: "frame" });
          add("device", `${id}:gr`, type, { type: "prism", base: boxAt(pR[0], pR[1], 4, 4), z0: z0 + 6, z1: z0 + 44 }, bodyRef, { role: "frame" });
          add("device", `${id}:gt`, type, { type: "prism", base: boxAt(at[0], at[1], 36, 4), z0: z0 + 40, z1: z0 + 44 }, bodyRef, paint);
          add("device", `${id}:head`, type, { type: "prism", base: boxAt(at[0], at[1], 6, 6), z0: z0 + 22, z1: z0 + 28 }, bodyRef, paint);
        } else if (type === "power_meter") {
          const z0 = fin(dev.z) ? dev.z : 126, wr = wallRot();
          add("device", `${id}:meter`, type, { type: "prism", base: boxAt(at[0], at[1], 20, 8, wr), z0, z1: z0 + 28 }, bodyRef, paint);
          add("device", `${id}:disp`, type, { type: "prism", base: boxAt(at[0], at[1], 14, 10, wr), z0: z0 + 10, z1: z0 + 22 }, bodyRef, { role: "frame" });
        } else if (type === "battery") {
          const z0 = fin(dev.z) ? dev.z : 0, wr = wallRot();
          add("device", `${id}:bat`, type, { type: "prism", base: boxAt(at[0], at[1], 44, 18, wr), z0, z1: z0 + 64 }, bodyRef, paint);
          add("device", `${id}:cap`, type, { type: "prism", base: boxAt(at[0], at[1], 42, 16, wr), z0: z0 + 64, z1: z0 + 68 }, bodyRef, { role: "frame" });
        } else if (type === "inverter") {
          const z0 = fin(dev.z) ? dev.z : 100, wr = wallRot();
          add("device", `${id}:inv`, type, { type: "prism", base: boxAt(at[0], at[1], 40, 14, wr), z0, z1: z0 + 48 }, bodyRef, paint);
          add("device", `${id}:fin`, type, { type: "prism", base: boxAt(at[0], at[1], 32, 16, wr), z0: z0 + 16, z1: z0 + 36 }, bodyRef, { role: "frame" });
        }
        return;
      }
      add("device", id, type, { type: "point", at, z: Math.min(deviceZ(dev), Math.max(0, wallTop - ICON_MARGIN)) }, ref, paint);
    }));

    const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    const growBox = (tLo: [number, number, number], tHi: [number, number, number], x: number, y: number, z: number) => {
      tLo[0] = Math.min(tLo[0], x); tLo[1] = Math.min(tLo[1], y); tLo[2] = Math.min(tLo[2], z);
      tHi[0] = Math.max(tHi[0], x); tHi[1] = Math.max(tHi[1], y); tHi[2] = Math.max(tHi[2], z);
    };
    const solidPts = (s: Solid): [number, number, number][] => {
      const pts: [number, number, number][] = [];
      if (s.shape.type === "prism") for (const p of s.shape.base) { pts.push([p[0], p[1], s.shape.z0], [p[0], p[1], s.shape.z1]); if (s.ref.crown) pts.push([p[0], p[1], s.ref.crown.z1]); }
      else if (s.shape.type === "loft") for (const p of [...s.shape.base, ...s.shape.top]) pts.push([p[0], p[1], s.shape.z0], [p[0], p[1], s.shape.z1]);
      else if (s.shape.type === "face") for (const p of s.shape.pts) pts.push(p);
      else pts.push([s.shape.at[0], s.shape.at[1], s.shape.z]);
      return pts;
    };
    const bLo: [number, number, number] = [Infinity, Infinity, Infinity], bHi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    const isBld = (s: Solid) => s.kind === "wall" || s.kind === "opening" || s.kind === "stair" || (s.kind === "floor" && (s.tag === "room" || s.tag === "structure" || s.tag === "terrace" || s.tag === "roof" || s.tag === "slab"));
    for (const s of solids) {
      const pts = solidPts(s);
      for (const p of pts) {
        growBox(lo, hi, p[0], p[1], p[2]);
        if (isBld(s)) growBox(bLo, bHi, p[0], p[1], p[2]);
      }
    }
    let focusBounds: Scene["focusBounds"];
    if (Number.isFinite(bLo[0])) {
      const fLo: [number, number, number] = [...bLo], fHi: [number, number, number] = [...bHi];
      const margin = 600;
      for (const s of solids) {
        if (isBld(s)) continue;
        const pts = solidPts(s);
        if (pts.length && pts.every((p) => p[0] >= bLo[0] - margin && p[0] <= bHi[0] + margin && p[1] >= bLo[1] - margin && p[1] <= bHi[1] + margin)) {
          for (const p of pts) growBox(fLo, fHi, p[0], p[1], p[2]);
        }
      }
      focusBounds = { min: fLo, max: fHi };
    }
    return solids.length ? { solids, bounds: { min: lo, max: hi }, ...(focusBounds ? { focusBounds } : {}), apertures } : { solids, bounds: { min: [0, 0, 0], max: [0, 0, 0] }, apertures };
  }
  return buildScene;
}

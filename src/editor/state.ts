import { worktopIndex, worktopPolyPts, alignFloor, floorBelow, floorPlace, floorPose, normaliseTurn, placePoint, poseFromPlace, DETAIL_MODES, parseDetailMode, CAR_SPEC, FURNITURE, MAX_ROOM_SENSORS, DEVICE_TYPES, furnitureForEntity, FLOOR_COLOURS, inside, roomAt, MAX_PALETTE, TEXTURE_IDS, THEMES, contentPoints, findPowerSensor, haFloorIdsForPlanFloor, migrate, parseLayers, placeableDevicesInArea, placedEntities, planPivot, rotateAbout, stairSteps, switchChoicesForLight, typeForEntity, unplacedCatalog, WALL_COLOUR_KEYS, setEdgeColour, type WallColourKey, unplacedHaEntities, validate, viewBoxFor, energyProblems } from "../core";
import { CAR_MODELS, COORD_LIMIT, MAX_CAR_ATTACHED, isLinkable, MAX_VIEWS, MAX_VIEW_ZOOM } from "../core/schema";
import type { HouseEnergy, SavedView } from "../core/schema";
import { compact, rangeProblem, type HouseRange } from "./temp-range-ops";
import { camThumbOf } from "../core/camera-thumb";
import { furniturePaintable } from "../core/furniture-paint";
import type { CamThumb } from "../core/camera-thumb";
import type { DetailMode, Device, HeatKind, CatalogEntry, DeviceType, Floor, Furniture, HaData, LayerId, Layout, Pt, Stairs, SwitchChoice, Theme, Trace, Unlinked } from "../core";
import type { GroupedChoice } from "./sensor-order";
import { setRoomList, type RoomSensorField } from "./ops";
import { normaliseRotation } from "../card/view-state";
import { MAX_ZOOM, MIN_ZOOM } from "../card/viewport";
import type { ViewMemory } from "./view-memory";
import { carAttachGroups, carDeviceEntities, convertedCar } from "./car-ops";

/** localStorage key for the autosaved edit. */
export const STORAGE_KEY = "floorplan-studio:layout";

/** localStorage key for the snap grid. A viewer preference, not part of the layout. */
export const GRID_KEY = "floorplan-studio:grid";
export const GRID_VALUES = [0, 5, 10, 50] as const;
export type Grid = (typeof GRID_VALUES)[number];
export const DEFAULT_GRID: Grid = 10;
/** The stored grid, or 10 when there is none, it is not one of the four, or storage is blocked. */
function readGrid(): Grid {
  try {
    const raw = localStorage.getItem(GRID_KEY);
    const n = raw === null || raw === "" ? NaN : Number(raw);
    return (GRID_VALUES as readonly number[]).includes(n) ? (n as Grid) : DEFAULT_GRID;
  } catch { return DEFAULT_GRID; }
}

/** localStorage key for the measure grid toggle. A viewer preference, not part of the layout, never an undo step. */
export const MEASURE_KEY = "floorplan-studio:measure";
/** The stored choice, or true when there is none, it is not "false", or storage is blocked. */
function readMeasure(): boolean {
  try { return localStorage.getItem(MEASURE_KEY) !== "false"; } catch { return true; }
}

/** localStorage key for the theme choice (S1.53). A viewer preference, not part of the layout, never an undo step. */
export const THEME_KEY = "floorplan-studio:theme";
export const THEME_VALUES = THEMES;
export type ThemeChoice = Theme;
export const DEFAULT_THEME: ThemeChoice = "home";
/** The stored choice, or blueprint when there is none, it is not one of the three (an old "auto" or "dark" lands here), or storage is blocked. */
function readTheme(): ThemeChoice {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return (THEME_VALUES as readonly string[]).includes(raw ?? "") ? (raw as ThemeChoice) : DEFAULT_THEME;
  } catch { return DEFAULT_THEME; }
}

/** S25.7: localStorage key for the detail mode. A viewer preference, not part of the layout, never an undo step. */
export const DETAIL_KEY = "floorplan-studio:detail";
export const DETAIL_VALUES = DETAIL_MODES;
/** While editing the Studio draws everything: a device just placed must not vanish at fit. */
export const DEFAULT_DETAIL: DetailMode = "full";
/** The stored choice, or full when there is none, it is not one of the three names, or storage is blocked. */
function readDetail(): DetailMode {
  try {
    const raw = localStorage.getItem(DETAIL_KEY);
    return raw !== null && (DETAIL_VALUES as readonly string[]).includes(raw) ? parseDetailMode(raw) : DEFAULT_DETAIL;
  } catch { return DEFAULT_DETAIL; }
}

/** S27.11: localStorage key for View, Floor below. A viewer preference, not part of the layout, never an undo step. */
export const GHOST_KEY = "floorplan-studio:ghost-floor";
function readGhost(): boolean {
  try { return localStorage.getItem(GHOST_KEY) === "true"; } catch { return false; }
}

/** S132: localStorage key for View, Floor above. A viewer preference, not part of the layout, never an undo step. */
export const GHOST_ABOVE_KEY = "floorplan-studio:ghost-floor-above";
function readGhostAbove(): boolean {
  try { return localStorage.getItem(GHOST_ABOVE_KEY) === "true"; } catch { return false; }
}

/** localStorage key for the Help panel's open/closed state (S5.5). A viewer preference, not part of the layout, never an undo step. */
export const HELP_KEY = "floorplan-studio:help";
/** The stored choice, or closed when there is none or storage is blocked. */
function readHelp(): boolean {
  try { return localStorage.getItem(HELP_KEY) === "true"; } catch { return false; }
}

/** localStorage key for View, Preview night (S7.6). A viewer preference, not part of the layout, never an undo step. */
export const NIGHT_KEY = "floorplan-studio:night";
/** The stored choice, or day when there is none or storage is blocked. */
function readNight(): boolean {
  try { return localStorage.getItem(NIGHT_KEY) === "true"; } catch { return false; }
}

export interface View { x: number; y: number; w: number; h: number }
/** A point that is not a polygon corner: the end of a wall, an opening or an extra. */
export type LooseRef = { k: "walls" | "openings" | "extras"; i: number; end: "a" | "b" };
export type PtRef = { poly: string; j: number } | LooseRef;
export type Sel =
  | null
  | { t: "v"; ref: PtRef }
  | { t: "edge"; poly: string; i: number }
  | { t: "wall" | "door" | "opening" | "dev" | "room" | "furn" | "stairs" | "extra" | "unl"; i: number }
  /** S4.5: several lights, or several motion sensors, Shift+clicked together, for "Create group". */
  | { t: "devs"; is: number[] };

export function emptyLayout(): Layout {
  const floor: Floor = { title: "Ground", outline: [], rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [] };
  return { version: 2, unit: "cm", north: 0, rotate: 0, floors: { ground: floor }, catalog: [] };
}

/** True when nothing is drawn on any floor: nothing a demo could overwrite. Floor titles and the catalog do not count. */
export function isBlank(l: Layout): boolean {
  return Object.values(l.floors).every((f) => Object.values(f).every((v) => !Array.isArray(v) || v.length === 0));
}

/** Migrates, then validates. Never throws: a bad file gives the list of what is wrong. */
export function loadLayout(x: unknown): { ok: true; layout: Layout } | { ok: false; errors: string[] } {
  try {
    const v = validate(migrate(x));
    if (!v.ok) return v;
    if (!Object.keys(v.layout.floors).length) return { ok: false, errors: ["layout has no floors"] };
    return v;
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : String(e)] };
  }
}

/** The autosaved layout of this browser, or null when there is none or it is unusable. */
export function restoreLayout(): Layout | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const r = loadLayout(JSON.parse(raw));
    return r.ok ? r.layout : null;
  } catch {
    return null;
  }
}

/** When the autosave was last written (ISO), kept beside it so the HA panel can say how old a draft is. */
export const DRAFT_AT_KEY = `${STORAGE_KEY}:at`;

/** The raw autosave, untrusted and unvalidated, with its time; null when there is none. The HA panel validates it before it offers it. */
export function readDraft(): { raw: unknown; at: string } | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return null;
    return { raw: JSON.parse(text), at: localStorage.getItem(DRAFT_AT_KEY) ?? "" };
  } catch {
    return null;
  }
}

export function clearDraft() {
  try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(DRAFT_AT_KEY); } catch { /* blocked: nothing to clear */ }
}

/** The room list a device of `type` moves into (S11.2): temperature, humidity and motion devices only. */
const roomFieldOf = (type: DeviceType | undefined): RoomSensorField | undefined => (type === "temp" ? "temps" : type === "humidity" ? "humidity" : type === "motion" ? "motion" : type === "air_quality" ? "airQuality" : type === "smoke" ? "smoke" : undefined);

export function polyPts(f: Floor, poly: string): Pt[] | undefined {
  if (poly === "o") return f.outline;
  if (worktopIndex(poly) !== null) return worktopPolyPts(f, poly); // B54.3: "w<i>" is a worktop, which the room code then edits like a polygon
  const i = +poly.slice(1);
  return poly[0] === "r" ? f.rooms[i]?.pts : f.stairs[i]?.pts;
}

export function ptOf(f: Floor, ref: PtRef): Pt | null {
  if ("poly" in ref) return polyPts(f, ref.poly)?.[ref.j] ?? null;
  return f[ref.k][ref.i]?.[ref.end] ?? null;
}

const MAX_HISTORY = 100;

/** The stored precision of a pose (S29.6): rotation wrapped into (-180, 180] and rounded to 0.01 degree, offset to 0.1 cm, no -0. */
function roundPose(rot: number, off: Pt): { rot: number; off: Pt } {
  return { rot: normaliseTurn(Math.round(normaliseTurn(rot) * 100) / 100) + 0, off: [Math.round(off[0] * 10) / 10 + 0, Math.round(off[1] * 10) / 10 + 0] };
}
const turnVec = (v: Pt, deg: number): Pt => placePoint({ turn: deg, shift: [0, 0] }, v);
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
export const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** A floors object with no prototype, so a floor called `__proto__` or `constructor` is just a key. */
function floorsOf(entries: [string, Floor][]): Record<string, Floor> {
  const o: Record<string, Floor> = Object.create(null);
  for (const [k, v] of entries) Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
  return o;
}

/** Everything the editor remembers: layout, undo history, selection, view. No DOM. */
export class EditorState {
  layout: Layout;
  /** What Home Assistant has, when the host gives it. Undefined standalone: every name is then free text. */
  ha: HaData | undefined = undefined;
  floor: string;
  private _sel: Sel = null;
  get sel(): Sel { return this._sel; }
  /** Opus review finding 3: selecting anything but the device `pendingMotion` was picked for clears the draft for
   *  good (not merely hides it) — reselecting that same light later starts the Motion pick fresh. */
  set sel(s: Sel) {
    this._sel = s;
    if (this.pendingMotionValue) {
      const stillSameDevice = s?.t === "dev" && this.f.devices[s.i]?.id === this.pendingMotionDevId;
      if (!stillSameDevice) { this.pendingMotionValue = ""; this.pendingMotionDevId = null; }
    }
  }
  views: Record<string, View> = {};
  /** S24.6: the Layers not drawn (`core/layers.ts`). Empty shows everything. View memory, not an edit. */
  hidden: LayerId[] = [];
  showNames = false;
  /** S4.5: the Group menu's chosen HA group entity, dimming every device not among its members. Kept for the session, never the layout. */
  activeGroup: string | null = null;
  /** S4.5: the "Create group" panel's draft name field. Kept for the session, never the layout. */
  groupDraft = "";
  /** S4.6: the switch panel's "Controls..." draft target list. Kept for the session, never the layout. */
  controlsDraft: string[] = [];
  /** S4.6: the "Schedule" panel's draft on/off time fields, "HH:MM". Kept for the session, never the layout. */
  scheduleOn = "";
  scheduleOff = "";
  /** S4.6: the Group menu's "Turns on..." draft — a light group id and the off delay in minutes. Kept for the session, never the layout. */
  motionLightGroup = "";
  motionMinutes = "";
  /** S8.7: the light panel's own motion-link draft — the motion entity a "Motion" option in Controlled by was just
   *  picked to (cleared once linked, or once another value is picked), and the off-delay minutes field. Kept for
   *  the session, never the layout. Opus review finding 3: tied to the device id it was picked for, so selecting a
   *  different light (or anything else) reads back "" instead of leaking the previous light's pending pick. */
  private pendingMotionDevId: string | null = null;
  private pendingMotionValue = "";
  get pendingMotion(): string {
    if (!this.pendingMotionValue) return "";
    const sel = this.sel;
    return sel?.t === "dev" && this.f.devices[sel.i]?.id === this.pendingMotionDevId ? this.pendingMotionValue : "";
  }
  set pendingMotion(v: string) {
    this.pendingMotionValue = v;
    const sel = this.sel;
    this.pendingMotionDevId = v && sel?.t === "dev" ? this.f.devices[sel.i]?.id ?? null : null;
  }
  pendingMotionMinutes = "5";
  /** Snap grid in cm; 0 is none. Kept in localStorage, not in the layout. */
  snapGrid: Grid = readGrid();
  showLen = true;
  /** Whether the measure grid is drawn. Kept in localStorage, not in the layout, never an undo step. */
  measure: boolean = readMeasure();
  /** Blueprint (default), light, or ha (Home Assistant's own theme). Kept in localStorage, not in the layout, never an undo step. */
  theme: ThemeChoice = readTheme();
  /** S25.7: the detail mode (View, Detail). Kept in localStorage, not in the layout, never an undo step. */
  detail: DetailMode = readDetail();
  /** S27.11: whether the floor below is drawn as a ghost under the plan (View, Floor below). Kept in localStorage, not in the layout, never an undo step. */
  ghostFloor: boolean = readGhost();
  /** S132: whether the floor above is drawn as a ghost under the plan (View, Floor above). Kept in localStorage, not in the layout, never an undo step. */
  ghostFloorAbove: boolean = readGhostAbove();
  /** S5.5: whether the Help panel is open. Kept in localStorage, not in the layout, never an undo step. */
  helpOpen: boolean = readHelp();
  /** S7.6: whether the plan is drawn as at night. Kept in localStorage, not in the layout, never an undo step. */
  night: boolean = readNight();
  /** Whether the plan draws names and values. View state: no undo step, never in the layout. */
  labels = true;
  /** S34.10: the heat map (View, Heat map). View state: kept in the view memory, no undo step, never in the layout. */
  heat: HeatKind = "off";
  /** S16.3: the camera thumbnail (View, Camera thumbnail): on or off, its size and its side of the icon. View state like `heat`. */
  cam: CamThumb = camThumbOf({});
  setLabels(on: boolean): void { this.labels = on !== false; }
  /** id of the door drawn open in the preview */
  openDoor: string | null = null;
  /** S8.10: which room-box collapsible groups (the panel's "Home Assistant" device list) are open — keyed
   *  `grp:<label>` for a top heading (Devices, Helpers, Automations, Scripts, Scenes) and `dev:<type>` for one of
   *  the Devices group's own per-type sub-groups. Keyed by the group itself, not by room: the same key stays open
   *  across selecting another room and back, and across a `hass` update, because both leave this same `EditorState`
   *  instance in place. Kept for the session, never the layout or undo history. */
  haGroups = new Set<string>();
  /** S17.1: which panel sections the user folded (`room:scenes`, ...). Kept in the browser, per editor, never in the layout. */
  folded = new Set<string>(((): string[] => { try { const v = JSON.parse(localStorage.getItem("floorplan-studio:folds") ?? "[]"); return Array.isArray(v) ? v.filter((k) => typeof k === "string") : []; } catch { return []; } })());
  setFolded(key: string, fold: boolean): void {
    if (this.folded.has(key) === fold) return;
    if (fold) this.folded.add(key); else this.folded.delete(key);
    try { localStorage.setItem("floorplan-studio:folds", JSON.stringify([...this.folded])); } catch { /* private window: the fold lasts for the session */ }
  }
  setHaGroup(key: string, open: boolean): void { if (open) this.haGroups.add(key); else this.haGroups.delete(key); }
  /** The floor panel is asking "Delete floor ...?". Any change of floor, undo or press on the plan cancels it. */
  /** The direction the rotation buttons turn: 1 clockwise, -1 counter-clockwise. Kept for the session. */
  turnDir: 1 | -1 = 1;
  /** The edge ("poly:i") whose Delete is waiting for a yes because a door or window is on it. */
  confirmEdge: string | null = null;
  confirmDelete = false;
  private hist: string[] = [];
  private fut: string[] = [];

  /** The layout as it was at the last load or successful save, serialised; `dirty` compares against it. */
  private savedSig = "";
  private pendingSig = "";

  constructor(layout: Layout = emptyLayout(), floor?: string) {
    this.layout = layout;
    this.savedSig = JSON.stringify(layout);
    this.floor = floor && hasOwn(layout.floors, floor) ? floor : Object.keys(layout.floors)[0];
  }

  get f(): Floor { return this.layout.floors[this.floor]; }
  get canUndo() { return this.hist.length > 0; }
  /** How many steps Undo has. A panel that must forget what an Undo or Load leaves behind compares this. */
  get undoDepth() { return this.hist.length; }
  get canRedo() { return this.fut.length > 0; }

  /** Replace the whole layout. A host that sets it starts fresh; Open and Reset keep the history so Undo works. */
  setLayout(layout: Layout, floor?: string, keepHistory = false) {
    if (keepHistory) this.snapshot();
    this.layout = layout;
    this.floor = floor && hasOwn(layout.floors, floor) ? floor : hasOwn(layout.floors, this.floor) ? this.floor : Object.keys(layout.floors)[0];
    this.sel = null; this.views = {}; this.openDoor = null; this.confirmDelete = false;
    if (!keepHistory) { this.hist = []; this.fut = []; this.markSaved(); } // a host load is the saved state; Open and Reset are edits
  }

  /** True when the layout is not the one last loaded or saved: undoing back to it makes it clean again. Serialises, so ask on demand, not per frame. */
  get dirty(): boolean { return JSON.stringify(this.layout) !== this.savedSig; }
  /** The layout as it stands now is the saved one. */
  markSaved() { this.savedSig = JSON.stringify(this.layout); }
  /** A save was sent: remember what it carried, so an edit made while it is in flight stays dirty. */
  saveSent() { this.pendingSig = JSON.stringify(this.layout); }
  saveWritten() { if (this.pendingSig) this.savedSig = this.pendingSig; }

  setFloor(name: string) {
    if (!hasOwn(this.layout.floors, name)) return;
    this.floor = name; this.sel = null; this.confirmDelete = false;
  }

  // ---- floors: whole-layout snapshots, one undo step each, nothing recorded when refused ----

  /**
   * "Lock plan" (2026-10-06, named Fix plan until Sprint 26): while on, the plan's geometry holds still; devices, names, colours and links can still be edited. View state, like
   * `viewRot`: not in the layout and not an undo step. Every writer below asks `planOpen()` first; `planBlocked` says the
   * last one was refused, so the editor can tell the person why nothing happened.
   */
  planLocked = false;
  planBlocked = false;
  private planOpen(): boolean { this.planBlocked = this.planLocked; return !this.planLocked; }
  /** A writer that says no for its own reason (an empty title, the last floor) clears the flag first, so an earlier
   *  refusal is never blamed on the lock (Opus re-check of task/s22-fix). */
  private fresh(): true { this.planBlocked = false; return true; }
  /**
   * What a plan lock holds still: the floor's geometry (S26.3, supersedes the 2026-10-06 rule). Points, walls, openings,
   * kinds, heights, stairs, furniture. Left out, so they stay editable: devices and objects, every name and title, colours
   * and textures, the HA area and floor id, and every entity link (a room's sensors, scenes and entity, a door's sensors,
   * locks and cover, a piece of furniture's entity and its Lock, S27.1). Scenes stay out as before (2026-10-07).
   */
  private static plan(f: Floor): string {
    const drop = <T extends object>(o: T, keys: string[]): object => { const c: Record<string, unknown> = { ...(o as Record<string, unknown>) }; for (const k of keys) delete c[k]; return c; };
    const paint = ["name", "color", "texture", "textureRot", "textureScale"];
    return JSON.stringify({
      ...drop(f, ["title", "ha", "devices", "unlinked"]),
      rooms: f.rooms.map((r) => drop(r, [...paint, "area", "entity", "temps", "humidity", "motion", "power", "water", "badges", "scenes", "haScenes", "tempRange"])),
      stairs: f.stairs.map((t) => drop(t, paint)),
      doors: f.doors.map((d) => drop(d, ["name", "sensors", "vibration", "locks", "cover"])),
      extras: f.extras.map((x) => drop(x, ["name"])),
      furniture: f.furniture.map((m) => drop(m, ["name", "entity", "locked", "attached", "color"])), // a car's links and paint are not geometry; its model, which sets the footprint, is
    });
  }

  /** Adds a floor last and selects it, with the outline (and its wall kinds), and the stairs, of the first floor (the lowest) and nothing else, so a house is not traced twice. Deep copies; the stairs get ids of the new floor. The key is the slug of the title, with -2, -3 on a clash. Returns the key, or "" for an empty title. */
  addFloor(title: string): string {
    const t = title.trim();
    if (!this.fresh() || !t || !this.planOpen()) return "";
    const base = slug(t) || "floor";
    let key = base;
    for (let n = 2; hasOwn(this.layout.floors, key); n++) key = `${base}-${n}`;
    this.snapshot();
    const first = Object.values(this.layout.floors)[0];
    const nf: Floor = { title: t, outline: structuredClone(first?.outline ?? []), rooms: [], walls: [], stairs: [], doors: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [] };
    if (typeof first?.rotation === "number" && Number.isFinite(first.rotation) && first.rotation !== 0) nf.rotation = first.rotation; // and the turn it was drawn with (S29.6)
    if (first?.offset) nf.offset = [first.offset[0], first.offset[1]]; // it copies that floor's outline, so it sits where that floor sits (S27.8)
    if (first?.owc) nf.owc = structuredClone(first.owc); // B53.9: and their colours
    if (first?.owk) nf.owk = structuredClone(first.owk); // Opus review: the outline's kinds must follow its points, or a new floor's perimeter drops back to the wk-less default
    for (const s of first?.stairs ?? []) nf.stairs.push({ ...structuredClone(s), id: newId(nf, key, "stairs") });
    Object.defineProperty(this.layout.floors, key, { value: nf, enumerable: true, writable: true, configurable: true });
    this.floor = key; this.sel = null; this.openDoor = null; this.confirmDelete = false;
    return key;
  }

  /**
   * S29.6: sets where a floor sits in the house, its rotation (degrees, normalised to (-180, 180], rounded to 0.01) and
   * its offset (cm, rounded to 0.1); each key is deleted at 0. One undo step; none when the rounded pose is the stored
   * one. False for an unknown floor, a rotation that is not a finite number, an offset that is not two finite numbers
   * within COORD_LIMIT, and under Lock plan (`planBlocked`), where the pose is geometry. Does not move the selection
   * or the current floor. Every other pose writer goes through here.
   */
  setPose(key: string, pose: { rot: number; off: Pt }): boolean {
    return this.writePose(key, pose) === "wrote";
  }

  /**
   * "wrote" a step was recorded; "same" the rounded pose is the stored one (nothing recorded); "refused" nothing
   * written. Rounds rotation to 0.01 and offset to 0.1 cm; this is the only place the stored pose is written.
   */
  private writePose(key: string, pose: { rot: number; off: Pt }): "wrote" | "same" | "refused" {
    return (this.lastPose = this.writePoseNow(key, pose));
  }

  /** What the last pose write came to (review 29): "same" means the rounded pose was the stored one, "refused" that nothing could be written (lock, limit, junk), so a caller can say which. */
  lastPose: "wrote" | "same" | "refused" = "refused";

  private writePoseNow(key: string, pose: { rot: number; off: Pt }): "wrote" | "same" | "refused" {
    if (!this.fresh() || !hasOwn(this.layout.floors, key)) return "refused";
    const rot = pose?.rot, off = pose?.off;
    if (typeof rot !== "number" || !Number.isFinite(rot)) return "refused";
    if (!Array.isArray(off) || off.length !== 2 || !off.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= COORD_LIMIT)) return "refused";
    const r = roundPose(rot, off);
    const fl = this.layout.floors[key];
    const cur = fl.offset, cx = cur?.[0] ?? 0, cy = cur?.[1] ?? 0, cr = fl.rotation === undefined ? 0 : typeof fl.rotation === "number" ? (fl.rotation === -180 ? 180 : fl.rotation) : NaN; // junk is never the same: it is healed. A stored -180 is 180, so a no-op edit does not rewrite it
    if (r.rot === cr && r.off[0] === cx && r.off[1] === cy) return "same";
    if (!this.planOpen()) return "refused";
    this.snapshot();
    if (r.rot === 0) delete fl.rotation; else fl.rotation = r.rot;
    if (r.off[0] === 0 && r.off[1] === 0) delete fl.offset; else fl.offset = r.off;
    return "wrote";
  }

  /** Sets only where a floor sits (S27.8, now to 0.1 cm), keeping its rotation. `[0, 0]` deletes the key. See `setPose`. */
  setOffset(key: string, to: Pt): boolean {
    if (!hasOwn(this.layout.floors, key)) { this.fresh(); return false; }
    return this.setPose(key, { rot: floorPose(this.layout, key).rot, off: to });
  }

  /**
   * S29.6, the session pose. Each press rounds what it stores, and many small rounded steps would add up. So the editor
   * keeps an exact (unrounded) pose for the floor being aligned and applies each press to that; the stored pose is the
   * exact one rounded. The exact pose is trusted only while its rounding equals the stored pose: after anything else
   * writes the pose (a box, Reset, Apply, Align stairs, undo, redo, a load) the two differ, and the next press starts
   * from the stored pose. Not in the layout, not an undo step. A press refused (lock, limit) leaves it alone.
   */
  private exact: { key: string; rot: number; off: Pt } | null = null;

  private exactPose(key: string): { rot: number; off: Pt } {
    const stored = floorPose(this.layout, key), e = this.exact;
    if (e && e.key === key) {
      const r = roundPose(e.rot, e.off);
      if (r.rot === stored.rot && r.off[0] === stored.off[0] && r.off[1] === stored.off[1]) return { rot: e.rot, off: [e.off[0], e.off[1]] };
    }
    return { rot: stored.rot, off: [stored.off[0], stored.off[1]] };
  }

  private press(key: string, rot: number, off: Pt): boolean {
    const r = this.writePose(key, { rot, off });
    if (r === "refused") return false;
    this.exact = { key, rot: normaliseTurn(rot), off };
    return r === "wrote";
  }

  /**
   * Moves floor `key` by `cm` along a direction on screen (`screenDir`, any length; up is [0, -1]). The move in the floor's
   * own frame is that direction turned back by `viewTurn` (degrees, the view's clockwise turn), and the offset changes by
   * that move turned by the floor's rotation. One undo step. False for an unknown floor, no direction, a value that
   * is not finite, a result beyond COORD_LIMIT, and under Lock plan.
   */
  nudgeFloor(key: string, screenDir: Pt, cm: number, viewTurn: number): boolean {
    if (!this.fresh() || !hasOwn(this.layout.floors, key)) return false;
    const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
    if (!Array.isArray(screenDir) || !fin(screenDir[0]) || !fin(screenDir[1]) || !fin(cm) || !fin(viewTurn)) return false;
    const len = Math.hypot(screenDir[0], screenDir[1]);
    if (!len || !cm) return false;
    const e = this.exactPose(key);
    const m = turnVec([screenDir[0] / len * cm, screenDir[1] / len * cm], -viewTurn), h = turnVec(m, e.rot);
    return this.press(key, e.rot, [e.off[0] + h[0], e.off[1] + h[1]]);
  }

  /**
   * Turns floor `key` by `deg` clockwise about `pivot`, a point in the floor's own frame (see `floorPivot`), so that the
   * pivot's place in the house does not change: `rot' = rot + deg`, `off' = off + R(rot)·c - R(rot')·c`. One undo step.
   * False as `nudgeFloor`.
   */
  turnFloor(key: string, deg: number, pivot: Pt): boolean {
    if (!this.fresh() || !hasOwn(this.layout.floors, key)) return false;
    const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
    if (!fin(deg) || !Array.isArray(pivot) || !fin(pivot[0]) || !fin(pivot[1]) || !deg) return false;
    const e = this.exactPose(key), rot = normaliseTurn(e.rot + deg);
    const a = turnVec(pivot, e.rot), b = turnVec(pivot, rot);
    return this.press(key, rot, [e.off[0] + a[0] - b[0], e.off[1] + a[1] - b[1]]);
  }

  /**
   * Review 29: sets the rotation (degrees, clockwise) of floor `key` to `rot` about `pivot` (see `floorPivot`), as the Turn
   * buttons turn it: the pivot's place in the house does not change, the offset follows, one undo step, the same pose
   * rounding. It is `turnFloor` by the difference, so the two cannot disagree. False when the angle is, to 0.01 degree, the
   * stored one (a stored -180 stays -180), for junk, and as `nudgeFloor` for the rest.
   */
  setRotation(key: string, rot: number, pivot: Pt): boolean {
    if (!this.fresh() || !hasOwn(this.layout.floors, key)) return false;
    if (typeof rot !== "number" || !Number.isFinite(rot)) return false;
    const e = this.exactPose(key), want = roundPose(rot, [0, 0]).rot;
    if (roundPose(e.rot, [0, 0]).rot === want) { this.lastPose = "same"; return false; }
    return this.turnFloor(key, normaliseTurn(rot) - e.rot, pivot);
  }

  /**
   * Lays a floor on the floor below it (S27.4, S30.7): searches the turn as well as the shift, preferring a small change
   * from the floor's current turn (`from`), and writes both through `setPose`: one undo step, none when the rounded pose is
   * the stored one, refused under Lock plan. The exact session pose is not touched; it is trusted only while it rounds to
   * the stored pose, so the next press starts from what Apply wrote. False when there is no floor below, nothing to match,
   * or nothing changes.
   */
  alignToBelow(key: string): boolean {
    if (!this.fresh()) return false;
    const below = floorBelow(this.layout, key);
    if (below === null) return false;
    const from = floorPlace(this.layout, key, below).turn;
    const r = alignFloor(this.layout.floors[key], this.layout.floors[below], from);
    if (!r) return false;
    const p = poseFromPlace(this.layout, key, below, { turn: r.turn, shift: r.t });
    return this.setPose(key, p);
  }

  /** Adds the same stairs to every floor, each with an id of its own, as one undo step; selects the one on the current floor. A floor that has stairs gets another: two flights are legitimate. False when the plan is fixed. */
  addStairsEverywhere(t: Omit<Stairs, "id">): boolean {
    if (!this.planOpen()) return false;
    this.snapshot();
    for (const [key, fl] of Object.entries(this.layout.floors)) fl.stairs.push({ ...structuredClone(t), id: newId(fl, key, "stairs") });
    this.sel = { t: "stairs", i: this.f.stairs.length - 1 };
    this.confirmDelete = false;
    return true;
  }

  /** Changes the title only; the key stays. False for an empty title, the same title or an unknown key. */
  renameFloor(key: string, title: string): boolean {
    const t = title.trim();
    if (!this.fresh() || !t || !hasOwn(this.layout.floors, key) || this.layout.floors[key].title === t) return false; // a title is a name: the plan lock lets it through (S26.3)
    this.snapshot();
    this.layout.floors[key].title = t;
    return true;
  }

  /** Removes a floor and its content. False for the last floor or an unknown key. The catalog is left alone. The selection moves to the next floor, else the previous. */
  deleteFloor(key: string): boolean {
    const ks = Object.keys(this.layout.floors), i = ks.indexOf(key);
    if (!this.fresh() || i < 0 || ks.length < 2 || !this.planOpen()) return false;
    this.snapshot();
    this.layout.floors = floorsOf(ks.filter((k) => k !== key).map((k) => [k, this.layout.floors[k]]));
    if (this.layout.views) this.setViews(this.layout.views.filter((v) => v.floor !== key)); // S33.7: a view of a floor that is gone would fail validate; it goes in this same step
    delete this.views[key];
    this.confirmDelete = false;
    if (this.floor === key) { this.floor = ks[i + 1] ?? ks[i - 1]; this.sel = null; this.openDoor = null; }
    return true;
  }

  // ---- S33.7: saved views. A view is a way of looking, kept in the layout so every card offers it. Not geometry: Lock plan lets it through. ----

  /** The views the layout holds, in order. */
  get savedViews(): SavedView[] { return this.layout.views ?? []; }
  /** Writes the list, and leaves no empty `views` key behind. */
  private setViews(vs: SavedView[]): void { if (vs.length) this.layout.views = vs; else delete this.layout.views; }

  /**
   * What the plan on screen says about zoom, in the card's terms, or null when the floor is shown whole.
   * Decision (S33.7): "whole" stores nothing. A card opens with its own window, whose fit differs from the Studio's, so a
   * stored zoom of 1 would not be the card's whole floor; leaving zoom and centre out lets the card fit its own. Whole is:
   * the view at the Studio's fit (as `exportView` judges it), or no tighter than the card's own fit (zoomed out, or panned
   * while zoomed out: a zoom below 1 cannot be stored, and a floor cut off at the edge is not what anyone meant). Zoomed in
   * is the ratio against the card's fit (60 cm margin, as Copy card view) held to 1..MAX_VIEW_ZOOM, with the centre in plan cm.
   */
  private viewPose(): { zoom: number; center: Pt } | null {
    const v = this.views[this.floor];
    if (!v || !(v.w > 0) || !(v.h > 0)) return null;
    const mem = this.exportView().zooms?.some(([k]) => k === this.floor);
    if (!mem) return null; // shown whole, as the memory judges it
    const fit = viewBoxFor(this.f, 60, this.rotation);
    const zoom = Math.min(fit.w / v.w, fit.h / v.h);
    if (!(zoom >= 1)) return null; // NaN too
    const lim = (n: number) => Math.min(COORD_LIMIT, Math.max(-COORD_LIMIT, Math.round(n)));
    return { zoom: Math.round(Math.min(MAX_VIEW_ZOOM, zoom) * 100) / 100, center: [lim(v.x + v.w / 2), lim(v.y + v.h / 2)] };
  }

  /** Saves what is on screen as a view: the floor on show, the user's turn (left out at 0), zoom and centre unless the floor is shown whole, and the mode the viewer should open in (`undefined`: the viewer's choice). One undo step. Returns the new id, or "" for an empty or over-long name or when the layout already holds MAX_VIEWS. */
  saveView(name: string, mode?: "2d" | "2.5d" | "3d"): string {
    const n = name.trim();
    if (!n || n.length > 60 || this.savedViews.length >= MAX_VIEWS) return "";
    const ids = new Set(this.savedViews.map((v) => v.id)), base = `view-${slug(n) || "view"}`.slice(0, 56);
    let id = base;
    for (let i = 2; ids.has(id); i++) id = `${base}-${i}`;
    const sv: SavedView = { id, name: n, floor: this.floor };
    if (mode) sv.mode = mode;
    const rot = normaliseRotation(this.viewRot);
    if (rot) sv.rotation = rot;
    const p = this.viewPose();
    if (p) { sv.zoom = p.zoom; sv.center = p.center; }
    this.fresh(); this.snapshot();
    this.setViews([...this.savedViews, sv]);
    return id;
  }

  /** Renames a view: one undo step, none for the same name (after trim), an empty or over-long one, or an id that is not here. */
  renameView(id: string, name: string): boolean {
    const n = name.trim(), i = this.savedViews.findIndex((v) => v.id === id);
    if (i < 0 || !n || n.length > 60 || this.savedViews[i].name === n) return false;
    this.fresh(); this.snapshot();
    this.setViews(this.savedViews.map((v, j) => (j === i ? { ...v, name: n } : v)));
    return true;
  }

  /** Deletes a view: one undo step. False for an id that is not here. */
  deleteView(id: string): boolean {
    if (!this.savedViews.some((v) => v.id === id)) return false;
    this.fresh(); this.snapshot();
    this.setViews(this.savedViews.filter((v) => v.id !== id));
    return true;
  }

  /** Shows a view: its floor, the turn (none named is 0), and its zoom and centre, or the whole floor. Not an edit: no undo step, the layout is untouched. The mode is the card's; the Studio draws flat only. False for an id that is not here. */
  applyView(id: string): boolean {
    const v = this.savedViews.find((x) => x.id === id);
    if (!v || !hasOwn(this.layout.floors, v.floor)) return false;
    this.floor = v.floor; this.sel = null; this.confirmDelete = false;
    this.viewRot = normaliseRotation(v.rotation ?? 0);
    this.fit();
    if (v.zoom !== undefined && v.center) {
      const fit = viewBoxFor(this.f, 60, this.rotation), w = fit.w / v.zoom, h = fit.h / v.zoom;
      this.views[v.floor] = { x: v.center[0] - w / 2, y: v.center[1] - h / 2, w, h };
    }
    return true;
  }

  /** Moves a floor `delta` places in the key order (-1 earlier, +1 later). False when that would leave the list or nothing moves. */
  moveFloor(key: string, delta: number): boolean {
    const ks = Object.keys(this.layout.floors), i = ks.indexOf(key), j = i + delta;
    if (!this.fresh() || i < 0 || !Number.isInteger(delta) || delta === 0 || j < 0 || j >= ks.length || !this.planOpen()) return false;
    this.snapshot();
    ks.splice(i, 1);
    ks.splice(j, 0, key);
    this.layout.floors = floorsOf(ks.map((k) => [k, this.layout.floors[k]]));
    return true;
  }

  snapshot() {
    this.hist.push(this.pack(this.layout));
    if (this.hist.length > MAX_HISTORY) this.hist.shift();
    this.fut = [];
  }

  /** Takes back the snapshot a drag made on its first move, when the drag is cancelled (Escape): no undo step is left. The redo stack it cleared stays cleared. */
  dropSnapshot() { this.hist.pop(); }

  /** One undoable change to the current floor. `fn` gets a copy and may return a new floor. Returns false, and records nothing, when the floor did not change. */
  edit(fn: (f: Floor) => Floor | void): boolean {
    const g = structuredClone(this.f);
    const next = fn(g) ?? g;
    for (const t of next.stairs) t.steps = stairSteps(t); // steps follow the run (S1.44)
    if (this.planLocked) { this.planBlocked = EditorState.plan(next) !== EditorState.plan(this.f); if (this.planBlocked) return false; } else this.planBlocked = false;
    // Deep compare by serialising: cheap at this size, and it makes a no-op edit leave no undo step.
    if (JSON.stringify(next) === JSON.stringify(this.f)) return false;
    this.snapshot();
    this.layout.floors[this.floor] = next;
    return true;
  }

  /** One undoable change across the whole layout (used for HA sync fixes). */
  editLayout(fn: (next: Layout) => void): boolean {
    const next = structuredClone(this.layout);
    fn(next);
    if (JSON.stringify(next) === JSON.stringify(this.layout)) return false;
    this.snapshot();
    this.layout = next;
    return true;
  }

  /** Swap the current floor without touching history (used while dragging). */
  replaceFloor(f: Floor) {
    if (this.planLocked) f = { ...this.f, devices: f.devices, unlinked: f.unlinked }; // the plan holds still; a device or an object may still follow the pointer
    for (const t of f.stairs) t.steps = stairSteps(t);
    this.layout.floors[this.floor] = f;
  }

  /** Commits a gesture already shown live via `replaceFloor` (a value dragged with an `<input type="range">`, for
   * instance): one undo step from `before` (the layout exactly as it stood when the gesture started) to the current
   * layout, none if the gesture ended back where it started. Returns whether a step was recorded. */
  commitLiveEdit(before: Layout): boolean {
    if (JSON.stringify(before) === JSON.stringify(this.layout)) return false;
    this.hist.push(this.pack(before));
    if (this.hist.length > MAX_HISTORY) this.hist.shift();
    this.fut = [];
    return true;
  }

  undo() { return this.step(this.hist, this.fut); }
  redo() { return this.step(this.fut, this.hist); }
  private step(from: string[], to: string[]): boolean {
    const s = from.pop();
    if (s === undefined) return false;
    to.push(this.pack(this.layout));
    this.layout = this.unpack(s);
    if (!hasOwn(this.layout.floors, this.floor)) this.floor = Object.keys(this.layout.floors)[0];
    this.sel = null; this.confirmDelete = false;
    return true;
  }

  /** The user's turn of the view, a multiple of 45 in 0..315, added to the layout's own `rotate` (the card does the
   * same). View state: not in the layout, not an undo step. The two Rotate view buttons and the arrow keys set it. */
  viewRot = 0;
  /** While a turn is animated: the user's angle drawn this frame, in unwrapped degrees. Otherwise null. */
  turning: number | null = null;

  /** The angle the plan is drawn at: the layout's own `rotate` plus the user's turn (or the frame of one in flight). */
  get turnDeg(): number { return (this.layout.rotate ?? 0) + (this.turning ?? this.viewRot); }

  /** The plan's rotation as renderFloor takes it: none at 0. */
  get rotation(): { deg: number; pivot: Pt } | undefined {
    const deg = this.turnDeg;
    return deg % 360 ? { deg, pivot: planPivot(this.layout) } : undefined;
  }

  /** What to remember of the view (see view-memory.ts). A floor shown whole is left out, so a plan that grows is not
   * clipped by an old fit. Reads the settled turn, never a frame of one in flight. */
  exportView(): ViewMemory {
    const m: ViewMemory = { floor: this.floor, labels: this.labels };
    if (this.viewRot) m.rotation = this.viewRot;
    if (this.hidden.length) m.hidden = [...this.hidden];
    if (this.heat !== "off") m.heat = this.heat;
    if (JSON.stringify(this.cam) !== JSON.stringify(camThumbOf({}))) m.cam = { ...this.cam };
    const deg = (this.layout.rotate ?? 0) + this.viewRot;
    const rot = deg % 360 ? { deg, pivot: planPivot(this.layout) } : undefined;
    const zooms: [string, { zoom: number; focus: Pt }][] = [];
    for (const [key, v] of Object.entries(this.views)) {
      const f = hasOwn(this.layout.floors, key) ? this.layout.floors[key] : undefined;
      if (!f || !(v.w > 0)) continue;
      const fit = viewBoxFor(f, 80, rot);
      const focus: Pt = [v.x + v.w / 2, v.y + v.h / 2];
      const centre = rot ? rotateAbout([fit.x + fit.w / 2, fit.y + fit.h / 2], -rot.deg, rot.pivot) : ([fit.x + fit.w / 2, fit.y + fit.h / 2] as Pt);
      const zoom = fit.w / v.w;
      if (Math.abs(zoom - 1) < 1e-3 && Math.hypot(focus[0] - centre[0], focus[1] - centre[1]) < 1) continue; // shown whole
      zooms.push([key, { zoom, focus }]);
    }
    if (zooms.length) m.zooms = zooms;
    return m;
  }

  /** Applies a remembered view. Not an edit: no undo step, the layout is untouched. A floor the layout does not have
   * is ignored. Call it after the layout is in place, since `setLayout` drops the views. */
  importView(m: ViewMemory): void {
    if (m.labels !== undefined) this.labels = m.labels !== false;
    if (m.rotation !== undefined) this.viewRot = normaliseRotation(m.rotation);
    this.hidden = parseLayers(m.hidden);
    this.heat = m.heat ?? "off";
    this.cam = camThumbOf({}, m.cam);
    if (m.floor !== undefined && hasOwn(this.layout.floors, m.floor)) { this.floor = m.floor; this.sel = null; }
    this.views = {};
    for (const [key, z] of m.zooms ?? []) {
      if (!hasOwn(this.layout.floors, key)) continue;
      const f = this.layout.floors[key];
      const rot = this.rotation;
      const fit = viewBoxFor(f, 80, rot);
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z.zoom));
      const w = fit.w / zoom, h = fit.h / zoom;
      Object.defineProperty(this.views, key, { value: { x: z.focus[0] - w / 2, y: z.focus[1] - h / 2, w, h }, enumerable: true, writable: true, configurable: true });
    }
  }

  /** A view is stored in plan coordinates: its centre is the plan point in the middle of the screen, w and h are what the screen shows. Rotating the plan therefore needs no change to it. */
  fit() {
    const b = viewBoxFor(this.f, 80, this.rotation), r = this.rotation;
    const c = r ? rotateAbout([b.x + b.w / 2, b.y + b.h / 2], -r.deg, r.pivot) : ([b.x + b.w / 2, b.y + b.h / 2] as Pt);
    this.views[this.floor] = { x: c[0] - b.w / 2, y: c[1] - b.h / 2, w: b.w, h: b.h };
  }

  /** Zoom and pan back to the whole floor: everything on it (`contentPoints`), not only the outline, with an 80 cm margin. Writes nothing to the layout; no undo step. */
  recenter() {
    const r = this.rotation, pts = contentPoints(this.f);
    if (!pts.length) { this.fit(); return; }
    const shown = r ? pts.map((p) => rotateAbout(p, r.deg, r.pivot)) : pts;
    const xs = shown.map((p) => p[0]), ys = shown.map((p) => p[1]), M = 80;
    const b = { x: Math.min(...xs) - M, y: Math.min(...ys) - M, w: Math.max(...xs) - Math.min(...xs) + 2 * M, h: Math.max(...ys) - Math.min(...ys) + 2 * M };
    const c = r ? rotateAbout([b.x + b.w / 2, b.y + b.h / 2], -r.deg, r.pivot) : ([b.x + b.w / 2, b.y + b.h / 2] as Pt);
    this.views[this.floor] = { x: c[0] - b.w / 2, y: c[1] - b.h / 2, w: b.w, h: b.h };
  }

  setNorth(deg: number): boolean {
    if (!Number.isFinite(deg) || deg < 0 || deg >= 360 || deg === this.layout.north) return false;
    if (!this.fresh() || !this.planOpen()) return false;
    this.snapshot();
    this.layout.north = deg;
    return true;
  }

  /** Turns the whole plan to `deg` (a multiple of 45, taken modulo 360): one undo step, no step when it is already there. The views are dropped so each floor is fitted again. */
  setRotate(deg: number): boolean {
    const n = ((Math.round(deg / 45) * 45) % 360 + 360) % 360;
    if (!this.fresh() || n === (this.layout.rotate ?? 0) || !this.planOpen()) return false;
    this.snapshot();
    this.layout.rotate = n;
    this.views = {};
    return true;
  }
  /**
   * Paints a room, zone, staircase or piece of furniture (B53.4; not a tree, and a car only takes a colour) of the current floor, one undo step. `{ color }` sets a flat colour (and drops any texture); a
   * colour that is not a built-in swatch joins `layout.palette`, newest last, so the swatches keep every custom colour used.
   * `{ texture, rot, scale }` sets a texture (and drops the colour) and, optionally, the texture's own rotation in
   * whole degrees (S4.22; 0 or omitted is never stored) and scale (S4.19; 1 or omitted is never stored). `null`
   * returns to the theme's default fill. Returns false, recording nothing, when the shape is missing, the value is
   * bad or nothing changes.
   */
  paint(on: "rooms" | "stairs" | "furniture", i: number, paint: { color: string } | { texture: string; rot?: number; scale?: number } | null): boolean {
    this.planBlocked = false; // colour and texture are not geometry: the plan lock lets them through (S26.3)
    const next: Layout = structuredClone(this.layout);
    const shape = next.floors[this.floor][on][i];
    if (!shape) return false;
    // B53.4: a piece of furniture. A car keeps its colour and takes no texture (paintCar is its own door); a tree takes none of either.
    if (on === "furniture") {
      const sym = (shape as { symbol?: string }).symbol;
      // A tree and each mirror take no paint at all (furniturePaintable); a car keeps its colour door. Checked here, not only by the
      // hidden panel controls, so no caller can autosave paint that Save then refuses (finding 12).
      if ((sym !== "car" && !furniturePaintable(sym)) || (sym === "car" && paint && "texture" in paint)) return false;
    }
    delete shape.color; delete shape.texture; delete shape.textureRot; delete shape.textureScale;
    if (paint && "color" in paint) {
      const hex = paint.color.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(hex)) return false;
      shape.color = hex;
      if (!FLOOR_COLOURS.some((k) => k.hex === hex) && !(next.palette ?? []).includes(hex)) next.palette = [...(next.palette ?? []), hex].slice(-MAX_PALETTE);
    } else if (paint) {
      if (!TEXTURE_IDS.includes(paint.texture)) return false;
      shape.texture = paint.texture;
      const rot = ((Math.trunc(paint.rot ?? 0) % 360) + 360) % 360;
      if (rot !== 0) shape.textureRot = rot;
      const scale = Math.min(2, Math.max(0.25, paint.scale ?? 1));
      if (scale !== 1) shape.textureScale = scale;
    }
    if (JSON.stringify(next) === JSON.stringify(this.layout)) return false;
    this.snapshot();
    this.layout.floors[this.floor] = next.floors[this.floor];
    if (next.palette) this.layout.palette = next.palette;
    return true;
  }
  /** A switch or plug that no light is bound to: the ones "Create a light from this switch" is offered on. */
  canMakeLight(devIndex: number): boolean {
    const d = this.f.devices[devIndex];
    if (!d || (d.type !== "switch" && d.type !== "plug")) return false;
    return !Object.values(this.layout.floors).some((f) => f.devices.some((x) => x.bound === d.entity));
  }

  /**
   * After Home Assistant made `entity` (a light wrapping the switch at `devIndex`): the switch leaves the plan, the light takes its place
   * 30 cm to the right, bound to the switch, and joins the catalog. One undo step. False, and nothing recorded, for a device that is not a
   * switch or plug, or an entity that is already on the plan or in the catalog.
   */
  lightFromSwitch(devIndex: number, entity: string, name: string): boolean {
    const sw = this.f.devices[devIndex];
    if (!sw || !this.canMakeLight(devIndex) || "a" in sw) return false;
    if (Object.values(this.layout.floors).some((f) => f.devices.some((d) => d.entity === entity)) || this.layout.catalog.some((c) => c.entity === entity)) return false;
    const next = structuredClone(this.layout);
    const f = next.floors[this.floor];
    const id = newId(f, this.floor, "light", next);
    const room = f.rooms.find((r) => (r.kind === "room" || r.kind === "structure") && inside([sw.x, sw.y], r.pts));
    f.devices.splice(devIndex, 1, { id, name, type: "light", entity, x: sw.x + 30, y: sw.y, bound: sw.entity });
    next.catalog.push({ id, floor: this.floor, room: room?.name ?? "", type: "light", name, entity });
    this.snapshot();
    this.layout = next;
    this.sel = { t: "dev", i: devIndex };
    return true;
  }

  /**
   * Places `e` as a new device at `ctr` — both a new `layout.catalog` entry (`room`, when known, for its labels in the
   * Device menu) and a new device on the current floor, one undo step. `typeForEntity` guesses the device type; the
   * device panel's own type field corrects it afterward. False, and nothing recorded, for an entity already placed
   * or already in the catalog. Shared by `addFromArea` (S4.18, one room's area) and `addEntity` (S4.14, the general palette).
   */
  /**
   * The `power` a newly placed plug starts with: its HA device's one power sensor (`findPowerSensor`), so the card
   * needs no registry to know it. Spread into the new device; nothing for any other type, no HA data, or no single match.
   */
  powerFor(type: DeviceType, entity: string): { power?: string } {
    const power = type === "plug" ? findPowerSensor(this.ha?.entities, entity) : undefined;
    return power ? { power } : {};
  }

  private addHaEntity(e: HaData["entities"][number], ctr: Pt, room?: string): boolean {
    if (placedEntities(this.layout).has(e.id) || this.layout.catalog.some((c) => c.entity === e.id)) return false;
    const next = structuredClone(this.layout);
    const f = next.floors[this.floor];
    const symbol = furnitureForEntity(e);
    if (symbol) {
      // S18.11: a tv or speaker player is a piece that tracks it. The catalog entry keeps it re-placeable after a delete, as for a device.
      const id = newId(f, this.floor, "furniture", next);
      f.furniture.push({ id, symbol, x: ctr[0], y: ctr[1], rot: 0, w: FURNITURE[symbol].w, h: FURNITURE[symbol].h, name: e.name, entity: e.id });
      next.catalog.push({ id, floor: this.floor, room: room ?? "", type: symbol, name: e.name, entity: e.id });
      this.snapshot();
      this.layout = next;
      this.sel = { t: "furn", i: f.furniture.length - 1 };
      return true;
    }
    const id = newId(f, this.floor, "device", next);
    const type = typeForEntity(e, this.ha);
    f.devices.push({ id, name: e.name, type, entity: e.id, x: ctr[0], y: ctr[1], ...this.powerFor(type, e.id) });
    next.catalog.push({ id, floor: this.floor, room: room ?? "", type, name: e.name, entity: e.id });
    this.snapshot();
    this.layout = next;
    this.sel = { t: "dev", i: f.devices.length - 1 };
    return true;
  }

  /**
   * S4.18: places `e`, an entity from the current floor's `roomIndex` room's linked HA area, at `at` — the point the
   * user right-clicked to open the menu (S4.26), or that room's centre when no point is given. False for an unknown room.
   */
  addFromArea(roomIndex: number, e: HaData["entities"][number], at?: Pt): boolean {
    const room = this.f.rooms[roomIndex];
    if (!room) return false;
    const ctr: Pt = at ?? [Math.round(room.pts.reduce((s, p) => s + p[0], 0) / room.pts.length), Math.round(room.pts.reduce((s, p) => s + p[1], 0) / room.pts.length)];
    return this.addHaEntity(e, ctr, room.name);
  }

  /** S4.15: entities of room `roomIndex`'s HA area that are neither drawn nor catalogued, one row per device (S8.6). Empty with no HA, no area or no such room. */
  areaToPlace(roomIndex: number): HaData["entities"] {
    const room = this.f.rooms[roomIndex];
    if (!room?.area || !this.ha || room.pts.length < 3) return [];
    return placeableDevicesInArea(this.layout, this.ha, room.area); // S8.1/S8.6: only what the plan has an icon for, devices not entities
  }

  /**
   * S4.15: places every entity `areaToPlace` returns (S8.1: those in `only`, when given), one undo step, and returns how many. They take the free cells
   * of a 60 cm grid about the room's centre, nearest first: inside the room, not the centre itself (the room's label
   * is there), not next to a device already on the floor. A room too small for that shrinks the grid; one too small
   * even then stacks the rest on the centre. None to place records no step.
   */
  placeArea(roomIndex: number, only?: ReadonlySet<string>): number {
    const todo = only ? this.areaToPlace(roomIndex).filter((e) => only.has(e.id)) : this.areaToPlace(roomIndex); // S8.1: the popup's ticked rows
    if (!todo.length) return 0;
    const room = this.f.rooms[roomIndex];
    const xs = room.pts.map((p) => p[0]), ys = room.pts.map((p) => p[1]);
    const ctr: Pt = [xs.reduce((s, v) => s + v, 0) / xs.length, ys.reduce((s, v) => s + v, 0) / ys.length];
    const reach = Math.max(...xs.map((x) => Math.abs(x - ctr[0])), ...ys.map((y) => Math.abs(y - ctr[1])));
    const taken = this.f.devices.flatMap((d) => ("x" in d ? [[d.x, d.y] as Pt] : []));
    const cells = (step: number): Pt[] => {
      const r = Math.ceil(reach / step), out: [number, Pt][] = [];
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const p: Pt = [Math.round(ctr[0] + i * step), Math.round(ctr[1] + j * step)];
        if ((i || j) && inside(p, room.pts) && taken.every((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) >= step * 0.7)) out.push([Math.hypot(i, j), p]);
      }
      return out.sort((a, b) => a[0] - b[0]).map((c) => c[1]); // stable: equal distances keep row order
    };
    let spots = cells(60);
    for (let step = 48; spots.length < todo.length && step >= 10; step *= 0.8) spots = cells(step);
    const next = structuredClone(this.layout);
    const f = next.floors[this.floor];
    todo.forEach((e, k) => {
      const at = spots[k] ?? (ctr.map(Math.round) as Pt);
      // Opus review, S8.9 defect 1: S8.8 offers a catalogued-but-unplaced device here too (a gang entity grouped by
      // an HA device id, `placeableDevicesInArea`'s `deviceRows`); reuse its existing catalog entry — id, type and
      // room — instead of pushing a second one for the same entity (`addHaEntity` never faces this because it only
      // ever offers entities with no catalog entry at all).
      const existing = next.catalog.find((c) => c.entity === e.id);
      // Opus re-check of S8.9: the catalog entry's id survives a delete from the plan, and `newId` could since have
      // handed that same id to an unrelated device (the bug this defect is against). Reusing it here regardless
      // would duplicate it a second time. Reuse only when no floor's device currently carries it; otherwise mint a
      // fresh id and update the catalog entry to match, in this same undo step.
      const claimed = existing && Object.values(next.floors).some((fl) => fl.devices.some((d) => d.id === existing.id));
      const id = existing && !claimed ? existing.id : newId(f, this.floor, "device", next), type = existing?.type ?? typeForEntity(e, this.ha);
      if (existing && claimed) existing.id = id;
      f.devices.push({ id, name: existing?.name ?? e.name, type, entity: e.id, x: at[0], y: at[1], ...this.powerFor(type, e.id) });
      if (!existing) next.catalog.push({ id, floor: this.floor, room: room.name, type, name: e.name, entity: e.id });
    });
    this.snapshot();
    this.layout = next;
    this.sel = { t: "room", i: roomIndex };
    return todo.length;
  }

  /**
   * S4.14: places `e` from the general "Add > Entities" palette. When `e`'s HA area matches a room on the current
   * floor, it lands at that room's centre and the catalog records the room, exactly like `addFromArea` — a room the
   * user already drew is a better guess than the caller's `fallback` spawn point. Otherwise it lands at `fallback`.
   */
  addEntity(e: HaData["entities"][number], fallback: Pt): boolean {
    const room = e.area ? this.f.rooms.find((r) => r.area === e.area) : undefined;
    if (!room) return this.addHaEntity(e, fallback);
    const ctr: Pt = [Math.round(room.pts.reduce((s, p) => s + p[0], 0) / room.pts.length), Math.round(room.pts.reduce((s, p) => s + p[1], 0) / room.pts.length)];
    return this.addHaEntity(e, ctr, room.name);
  }

  /** Sets (`hex`) or removes (null) the colour of one device type in `layout.colors`: one undo step, none when nothing changes. `colors` is removed when it empties, so an untouched layout stays as it was. */
  setColour(type: DeviceType, hex: string | null): boolean {
    const cur = this.layout.colors ?? {};
    if (hex === null ? !(type in cur) : !((DEVICE_TYPES as readonly string[]).includes(type) && /^#[0-9a-fA-F]{6}$/.test(hex) && cur[type] !== hex)) return false;
    this.snapshot();
    const next = { ...cur };
    if (hex === null) delete next[type]; else next[type] = hex;
    if (Object.keys(next).length) this.layout.colors = next; else delete this.layout.colors;
    return true;
  }
  /**
   * S42.5: sets the house temperature range (°C, `hold` in minutes). `patch` names the fields that change; a key whose value is undefined clears it,
   * a key left out stays. One undo step; none when nothing changes. `tempRange` is removed when it empties. A result `validate` would refuse is
   * not written (this is the one guard, since `edit` does not validate): false, nothing recorded.
   */
  setHouseRange(patch: HouseRange): boolean {
    this.fresh();
    const next = compact({ ...(this.layout.tempRange ?? {}), ...patch });
    if (rangeProblem(next, true)) return false;
    if (JSON.stringify(next) === JSON.stringify(this.layout.tempRange ?? {})) return false;
    this.snapshot();
    if (Object.keys(next).length) this.layout.tempRange = next; else delete this.layout.tempRange;
    return true;
  }
  /** B56.4: sets the replay bar's energy counter preferences (`hide`, `show`, `spark`). Defaults vanish cleanly; one undo step, none when invalid or unchanged. */
  setHouseEnergy(patch: HouseEnergy): boolean {
    this.fresh();
    const raw: Record<string, unknown> = { ...(this.layout.energy ?? {}), ...patch };
    if (energyProblems(raw).length) return false;
    const next: HouseEnergy = {};
    if (Array.isArray(raw.hide) && raw.hide.length) next.hide = [...raw.hide];
    if (raw.show !== undefined && raw.show !== "both") next.show = raw.show as HouseEnergy["show"];
    if (raw.spark === false) next.spark = false;
    if (JSON.stringify(next) === JSON.stringify(this.layout.energy ?? {})) return false;
    this.snapshot();
    if (Object.keys(next).length) this.layout.energy = next; else delete this.layout.energy;
    return true;
  }
  /**
   * S42.5: a room's own range. `null` returns the room to the house range (removes the key); `{}` is "never warns"; `{ min, max }` is its own.
   * One undo step, none when unchanged, nothing written when `validate` would refuse it. A setting, not geometry, so the plan lock lets it through.
   */
  setRoomRange(i: number, range: { min?: number; max?: number } | null): boolean {
    this.fresh();
    const room = this.f.rooms[i];
    const next = range === null ? null : compact(range);
    if (!room || (next && rangeProblem(next, false))) return false;
    if (JSON.stringify(next) === JSON.stringify(room.tempRange ?? null)) return false;
    this.snapshot();
    if (next) room.tempRange = next; else delete room.tempRange;
    return true;
  }
  /**
   * B53.9: the layout's default colour of one wall kind (`wall`, `external` or `fence`): lower-cased `#rrggbb`, and a colour that is
   * not a built-in swatch joins `layout.palette` in the same undo step, as `paintCar` does. `null` is the theme's colour (the key goes,
   * and `wallColors` with it when it empties). False, nothing recorded, for junk, another key or no change.
   */
  setWallColour(key: WallColourKey, colour: string | null): boolean {
    this.planBlocked = false; // a colour is not geometry: the plan lock lets it through
    if (!(WALL_COLOUR_KEYS as readonly string[]).includes(key)) return false;
    const next: Layout = structuredClone(this.layout), cur = { ...(next.wallColors ?? {}) };
    if (colour === null) delete cur[key];
    else {
      const hex = colour.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(hex)) return false;
      cur[key] = hex;
      this.joinPalette(next, hex);
    }
    if (Object.keys(cur).length) next.wallColors = cur; else delete next.wallColors;
    if (JSON.stringify(next) === JSON.stringify(this.layout)) return false;
    this.snapshot();
    this.layout = next;
    return true;
  }
  /**
   * B53.9: the colour of one wall of the current floor (`poly` and `i` as `edgeKindAt` reads them; "w" a free wall), through
   * `setEdgeColour`, so a shared edge changes on both sides. Palette, one step, junk and no-change as `setWallColour`.
   */
  paintEdge(poly: string, i: number, colour: string | null): boolean {
    this.planBlocked = false;
    const hex = colour === null ? null : colour.toLowerCase();
    if (hex !== null && !/^#[0-9a-f]{6}$/.test(hex)) return false;
    const next: Layout = structuredClone(this.layout), f = next.floors[this.floor], g = setEdgeColour(f, poly, i, hex);
    if (g === f) return false;
    next.floors[this.floor] = g;
    if (hex !== null) this.joinPalette(next, hex);
    this.snapshot();
    this.layout = next;
    return true;
  }
  /** Paints every non-"none" wall edge of room `roomIndex` in one undo step; single edges can still be repainted via `paintEdge`. */
  paintRoomWalls(roomIndex: number, colour: string | null): boolean {
    this.planBlocked = false;
    const hex = colour === null ? null : colour.toLowerCase();
    if (hex !== null && !/^#[0-9a-f]{6}$/.test(hex)) return false;
    const next: Layout = structuredClone(this.layout), f0 = next.floors[this.floor], room = f0?.rooms[roomIndex];
    if (!room || room.kind === "zone") return false;
    let g = f0;
    for (let j = 0; j < room.pts.length; j++) {
      if (room.wk[j] !== "none") g = setEdgeColour(g, `r${roomIndex}`, j, hex);
    }
    if (g === f0) return false;
    next.floors[this.floor] = g;
    if (hex !== null) this.joinPalette(next, hex);
    this.snapshot();
    this.layout = next;
    return true;
  }
  /** In-editor clipboard for Cmd/Ctrl+C, Cmd/Ctrl+X, Cmd/Ctrl+V on furniture, devices, and unlinked appliances. */
  clip: { t: "furn"; item: Furniture } | { t: "dev"; items: Device[] } | { t: "unl"; item: Unlinked } | null = null;
  get furnClip(): Furniture | null { return this.clip?.t === "furn" ? this.clip.item : null; }
  set furnClip(v: Furniture | null) { this.clip = v ? { t: "furn", item: v } : null; }
  /** Copies the currently selected furniture, device(s), or unlinked appliance into `clip`. */
  copySelection(): boolean {
    const s = this.sel;
    if (!s) return false;
    if (s.t === "furn" && this.f.furniture[s.i]) { this.clip = { t: "furn", item: structuredClone(this.f.furniture[s.i]) }; return true; }
    if (s.t === "dev" && this.f.devices[s.i]) { this.clip = { t: "dev", items: [structuredClone(this.f.devices[s.i])] }; return true; }
    if (s.t === "devs") {
      const items = s.is.map((i) => this.f.devices[i]).filter(Boolean).map((d) => structuredClone(d));
      if (!items.length) return false;
      this.clip = { t: "dev", items };
      return true;
    }
    if (s.t === "unl" && this.f.unlinked[s.i]) { this.clip = { t: "unl", item: structuredClone(this.f.unlinked[s.i]) }; return true; }
    return false;
  }
  /** Cuts the currently selected furniture, device(s), or unlinked appliance into `clip` in one undo step. */
  cutSelection(): boolean {
    this.planBlocked = false;
    const s = this.sel;
    if (!s || (s.t !== "furn" && s.t !== "dev" && s.t !== "devs" && s.t !== "unl")) return false;
    if (this.planLocked) { this.planBlocked = true; return false; }
    if (!this.copySelection()) return false;
    const ok = this.edit((f) => {
      if (s.t === "furn") f.furniture.splice(s.i, 1);
      else if (s.t === "dev") f.devices.splice(s.i, 1);
      else if (s.t === "unl") f.unlinked.splice(s.i, 1);
      else if (s.t === "devs") {
        const drop = new Set(s.is);
        f.devices = f.devices.filter((_, i) => !drop.has(i));
      }
    });
    if (!ok) return false;
    this.sel = null;
    return true;
  }
  /** Pastes `clip` into the current floor (at the selected room's interior centre, or +20 cm offset). */
  pasteSelection(fallbackCenter?: Pt): { kind: "furn" | "dev" | "unl"; count: number; roomName?: string } | null {
    this.planBlocked = false;
    if (!this.clip) return null;
    if (this.planLocked) { this.planBlocked = true; return null; }
    const targetFor = (srcX: number, srcY: number): [number, number, string | undefined] => {
      if (this.sel?.t === "room" && this.f.rooms[this.sel.i]) {
        const r = this.f.rooms[this.sel.i], [cx, cy] = roomInteriorCenter(r.pts);
        return [cx, cy, r.name || undefined];
      }
      if (this.sel?.t === "furn" && this.f.furniture[this.sel.i]) {
        const cur = this.f.furniture[this.sel.i], tx = Math.round(cur.x + 20), ty = Math.round(cur.y + 20);
        const ri = roomAt(this.f, [tx, ty]);
        return [tx, ty, ri >= 0 ? this.f.rooms[ri]?.name || undefined : undefined];
      }
      if (fallbackCenter) {
        const tx = Math.round(fallbackCenter[0]), ty = Math.round(fallbackCenter[1]);
        const ri = roomAt(this.f, [tx, ty]);
        return [tx, ty, ri >= 0 ? this.f.rooms[ri]?.name || undefined : undefined];
      }
      return [Math.round(srcX + 20), Math.round(srcY + 20), undefined];
    };
    if (this.clip.t === "furn") {
      const m = structuredClone(this.clip.item);
      const [tx, ty, roomName] = targetFor(m.x, m.y), dx = tx - m.x, dy = ty - m.y;
      m.id = newId(this.f, this.floor, "furniture", this.layout);
      m.x = tx; m.y = ty;
      if (Array.isArray(m.pts)) m.pts = m.pts.map(([px, py]) => [Math.round(px + dx), Math.round(py + dy)] as Pt);
      delete m.locked;
      if (!this.edit((f) => { f.furniture.push(m); })) return null;
      this.sel = { t: "furn", i: this.f.furniture.length - 1 };
      return { kind: "furn", count: 1, roomName };
    }
    if (this.clip.t === "unl") {
      const u = structuredClone(this.clip.item);
      const [tx, ty, roomName] = targetFor(u.x, u.y);
      u.id = newId(this.f, this.floor, "unl", this.layout);
      u.x = tx; u.y = ty;
      delete u.locked;
      if (!this.edit((f) => { f.unlinked.push(u); })) return null;
      this.sel = { t: "unl", i: this.f.unlinked.length - 1 };
      return { kind: "unl", count: 1, roomName };
    }
    const items = this.clip.items.map((d) => structuredClone(d));
    const center = (d: Device): Pt => ("a" in d ? [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2] : [d.x, d.y]);
    const c0 = center(items[0]);
    const [tx, ty, roomName] = targetFor(c0[0], c0[1]), dx = tx - c0[0], dy = ty - c0[1];
    const startIdx = this.f.devices.length;
    if (!this.edit((f) => {
      for (const d of items) {
        d.id = newId(f, this.floor, "device", this.layout);
        if ("a" in d) { d.a = [Math.round(d.a[0] + dx), Math.round(d.a[1] + dy)]; d.b = [Math.round(d.b[0] + dx), Math.round(d.b[1] + dy)]; }
        else { d.x = Math.round(d.x + dx); d.y = Math.round(d.y + dy); }
        delete d.locked;
        f.devices.push(d);
      }
    })) return null;
    this.sel = items.length === 1 ? { t: "dev", i: startIdx } : { t: "devs", is: items.map((_, k) => startIdx + k) };
    return { kind: "dev", count: items.length, roomName };
  }
  get hasClip(): boolean { return this.clip !== null; }
  copyFurniture(): boolean { return this.sel?.t === "furn" && this.copySelection(); }
  cutFurniture(): boolean { return this.sel?.t === "furn" && this.cutSelection(); }
  pasteFurniture(fallbackCenter?: Pt): { index: number; roomName?: string } | null {
    if (this.clip?.t !== "furn") return null;
    const res = this.pasteSelection(fallbackCenter);
    return res && this.sel?.t === "furn" ? { index: this.sel.i, roomName: res.roomName } : null;
  }
  /** A colour that is not a built-in swatch joins the palette, once, within its cap. */
  private joinPalette(next: Layout, hex: string) {
    if (!FLOOR_COLOURS.some((k) => k.hex === hex) && !(next.palette ?? []).includes(hex)) next.palette = [...(next.palette ?? []), hex].slice(-MAX_PALETTE);
  }
  /** Removes every device colour and every wall kind colour: one undo step, none when there are none. */
  resetColours(): boolean {
    if (!this.layout.colors && !this.layout.wallColors) return false; // B53.9: Reset all clears the wall colours too
    this.snapshot();
    delete this.layout.colors;
    delete this.layout.wallColors;
    return true;
  }
  get view(): View {
    if (!this.views[this.floor]) this.fit();
    return this.views[this.floor];
  }

  /** Catalog entries not on the plan. A switch that only a light names (`bound`) is still on the list. */
  unplaced(): CatalogEntry[] { return unplacedCatalog(this.layout); }

  /** S8.7: `switchChoicesForLight` for the light at `devIndex` of the current floor, with the current floor and HA data already bound in. Empty for anything that is not a light. */
  switchChoicesForLight(devIndex: number): SwitchChoice[] {
    const d = this.f.devices[devIndex];
    if (!d || d.type !== "light") return [];
    return switchChoicesForLight(this.layout, this.ha ?? null, this.floor, d);
  }

  /**
   * S8.7: the Motion optgroup's own source list for the light at `devIndex` — binary_sensor entities whose device
   * class is motion, occupancy or presence and are "on this floor", same area as the light first, plus every
   * `group.*` entity whose members are ALL such sensors and at least one member is on this floor. Empty without HA
   * data or for anything that is not a light.
   *
   * Opus review finding 12: "on this floor" is scoped the same way `switchChoicesForLight` scopes switches — by
   * the HA floor(s) this plan floor's rooms map to (`haFloorIdsForPlanFloor`), so an area on that HA floor counts
   * even with no room drawn for it yet. A plan floor with no HA floor mapping at all (no room's area is on any HA
   * floor) falls back to this floor's own drawn-room areas, the previous behaviour, rather than offering nothing.
   */
  motionChoices(devIndex: number): { entity: string; name: string }[] {
    const d = this.f.devices[devIndex];
    if (!d || d.type !== "light" || !this.ha) return [];
    const ha = this.ha;
    const floorIds = haFloorIdsForPlanFloor(this.layout, ha, this.floor);
    const floorIdOfArea = new Map((ha.areas ?? []).map((a) => [a.id, a.floor_id]));
    const floorAreas = new Set(this.f.rooms.map((r) => r.area).filter(Boolean));
    const lightArea = ha.entities.find((e) => e.id === d.entity)?.area;
    const isMotion = (e: HaData["entities"][number]) => e.domain === "binary_sensor" && (e.dc === "motion" || e.dc === "occupancy" || e.dc === "presence");
    const onFloor = (e: HaData["entities"][number]) => {
      if (!e.area) return false;
      if (floorIds.size) { const fid = floorIdOfArea.get(e.area); return !!fid && floorIds.has(fid); }
      return floorAreas.has(e.area); // no HA floor mapping for this plan floor: fall back to drawn rooms
    };
    const sensors = ha.entities.filter((e) => isMotion(e) && onFloor(e));
    const groups = ha.entities.filter((e) =>
      e.domain === "group" && Array.isArray(e.members) && e.members.length > 0 &&
      e.members.every((m) => { const x = ha.entities.find((y) => y.id === m); return x && isMotion(x); }) &&
      e.members.some((m) => { const x = ha.entities.find((y) => y.id === m); return x && onFloor(x); }));
    return [...sensors, ...groups]
      .map((e) => ({ entity: e.id, name: e.name || e.id, area: e.area }))
      .sort((a, b) => Number(b.area === lightArea) - Number(a.area === lightArea)); // same area as the light first, else stable
  }

  /**
   * S8.7: links every unbound light on floor `floorKey` to its uniquely suggested switch (same rule
   * `switchChoicesForLight` scores by), one undo step for every light linked. Never touches a light that already
   * has `bound`, never touches `motion`. Returns how many were linked; 0 records no step (mirrors `resetColours`).
   */
  autoLinkLights(floorKey: string): number {
    const f = this.layout.floors[floorKey];
    if (!f) return 0;
    // Opus review, finding 6: a switch_as_x light is a switch HA wrapped as a light entity, not a light with a
    // switch of its own to find — linking it would try to bind a switch to itself in spirit. Skipped here, same as
    // the light panel's own Controlled by field never offers switch_as_x lights as anything but a light.
    const switchAsX = new Set((this.ha?.entities ?? []).filter((e) => e.domain === "light" && e.platform === "switch_as_x").map((e) => e.id));
    const links: { i: number; entity: string }[] = [];
    f.devices.forEach((d, i) => {
      if (d.type !== "light" || d.bound || switchAsX.has(d.entity)) return;
      const choice = switchChoicesForLight(this.layout, this.ha ?? null, floorKey, d).find((s) => s.suggested);
      if (choice) links.push({ i, entity: choice.entity });
    });
    if (!links.length) return 0;
    this.snapshot();
    for (const { i, entity } of links) this.layout.floors[floorKey].devices[i].bound = entity;
    return links.length;
  }

  /**
   * S11.2: catalog entries and unplaced HA entities a room's `field` list may take: temperature, humidity or motion
   * only (the same type rules the Add panel uses), minus anything another room already owns — one room per sensor,
   * as one door per contact sensor. Entities already on this room's own list stay in, like `doorAttachChoices`;
   * the panel filters them out of the picker itself. Empty once the list is full.
   */
  roomSensorChoices(roomIndex: number, field: RoomSensorField): CatalogEntry[] {
    const r = this.f.rooms[roomIndex];
    if (!r || (r[field]?.length ?? 0) >= MAX_ROOM_SENSORS) return [];
    const used = new Set<string>();
    for (const fl of Object.values(this.layout.floors)) for (const o of fl.rooms) if (o.id !== r.id) for (const e of o[field] ?? []) used.add(e);
    if (field === "power" || field === "water") return this.withPlanRoom(this.meterChoices(field).filter((c) => !used.has(c.entity)));
    const type: DeviceType = field === "temps" ? "temp" : field === "airQuality" ? "air_quality" : field;
    return [...this.layout.catalog.filter((c) => c.type === type && !used.has(c.entity)), ...this.withPlanRoom(this.unattachedHaChoices(type).filter((c) => !used.has(c.entity)))];
  }

  /**
   * B55.1: the sensors an energy badge may read, by device class: power in watts for `power`; a flow, a volume or a water total
   * for `water`. They have no device type of their own (HA types them `other`), so the picker reads the class, not the type.
   * Empty without Home Assistant.
   */
  private meterChoices(field: "power" | "water"): CatalogEntry[] {
    const classes = field === "power" ? ["power"] : ["water", "volume_flow_rate", "volume"];
    return (this.ha?.entities ?? [])
      .filter((e) => e.domain === "sensor" && e.dc !== undefined && e.dc !== null && classes.includes(e.dc))
      .map((e): CatalogEntry => ({ id: e.id, floor: "", room: "", type: "other", name: e.name || e.id, entity: e.id }));
  }

  /**
   * Gives an uncatalogued HA entity the floor and room its HA area is drawn as, first match wins (the rule `availableEntities`
   * uses), so a picker can file it under its room like a catalogued one. An entity with no area, or an area with no drawn room, stays loose.
   */
  private withPlanRoom(choices: CatalogEntry[]): CatalogEntry[] {
    const areaOf = new Map((this.ha?.entities ?? []).map((e) => [e.id, e.area]));
    const where = new Map<string, { floor: string; room: string }>();
    for (const [key, fl] of Object.entries(this.layout.floors)) for (const r of fl.rooms) if (r.area && !where.has(r.area)) where.set(r.area, { floor: key, room: r.name });
    return choices.map((c) => { const w = where.get(areaOf.get(c.entity) ?? ""); return w ? { ...c, ...w } : c; });
  }

  /** The room device `i` belongs to on the current floor, or -1: `roomAt`, the rule the aura clip, the readout and the Sensors section share. */
  private roomIndexAt(i: number): number {
    const d = this.f.devices[i];
    return d && "x" in d ? roomAt(this.f, [d.x, d.y]) : -1;
  }

  /**
   * S11.2: can the loose temp, humidity or motion device `i` move into the room it sits in? `ok: false` carries the
   * reason the panel shows next to the disabled button. Never throws.
   */
  roomAttach(i: number): { ok: true; room: number; field: RoomSensorField } | { ok: false; reason: string } {
    const d = this.f.devices[i];
    const field = roomFieldOf(d?.type);
    if (!d || !field) return { ok: false, reason: "Only a temperature, humidity or motion sensor can join a room." };
    if (!d.entity) return { ok: false, reason: "This sensor has no Home Assistant entity yet. Pick one above first." };
    const room = this.roomIndexAt(i);
    if (room < 0) return { ok: false, reason: "It is not inside a room. Move it into one first." };
    const list = this.f.rooms[room][field] ?? [];
    if (list.includes(d.entity)) return { ok: false, reason: `Already on ${this.f.rooms[room].name || "this room"}.` };
    if (list.length >= MAX_ROOM_SENSORS) return { ok: false, reason: `${this.f.rooms[room].name || "This room"} already has ${MAX_ROOM_SENSORS} of these. Remove one first.` };
    return { ok: true, room, field };
  }

  /** S11.2: "Attach to room": adds the device's entity to its room's list and deletes the icon, one undo step. False (no step) when `roomAttach` says no. */
  attachToRoom(i: number): boolean {
    const a = this.roomAttach(i);
    if (!a.ok) return false;
    const entity = this.f.devices[i].entity, id = this.f.rooms[a.room].id;
    return this.attachEntity(entity, (f) => {
      const r = f.rooms.find((x) => x.id === id);
      if (r) setRoomList(r, a.field, [...(r[a.field] ?? []), entity]);
    }).changed;
  }

  /** S11.2: the name of the room whose list already holds device `i`'s entity (any floor), for the "Attached to" line; null when none. */
  roomOwning(i: number): string | null {
    const d = this.f.devices[i];
    const field = roomFieldOf(d?.type);
    if (!d || !field || !d.entity) return null;
    for (const fl of Object.values(this.layout.floors)) for (const r of fl.rooms) if (r[field]?.includes(d.entity)) return r.name || r.id;
    return null;
  }

  /**
   * S4.24: catalog entries of `type` not already on this door's own `field` list (those stay offered, so a
   * current pick still shows) and not on any *other* door's `field` list — several sensors per door, but one
   * door per sensor, matching the single-sensor behaviour this replaces.
   * S10.6: also offers HA entities of `type` that were never placed or catalogued at all — a sensor or lock
   * otherwise required a round trip through Add (drag it onto the plan as its own icon) before it could show up
   * here; `attachEntity` catalogues it for real the moment it is actually picked, so this is a preview list, not
   * a promise the entry already exists.
   */
  doorAttachChoices(doorId: string, field: "sensors" | "vibration" | "locks"): CatalogEntry[] {
    const type: DeviceType = field === "sensors" ? "contact" : field === "vibration" ? "vibration" : "lock";
    const used = new Set<string>();
    for (const f of Object.values(this.layout.floors)) for (const d of f.doors) if (d.id !== doorId) for (const e of d[field] ?? []) used.add(e);
    const catalogued = this.layout.catalog.filter((c) => c.type === type && !used.has(c.entity));
    return [...catalogued, ...this.unattachedHaChoices(type)];
  }

  /**
   * S10.6: HA entities of `type` this plan has never placed, catalogued or attached — offered alongside the
   * catalog so a door/heater/ac/unlinked-item picker can attach one straight from Add, no standalone icon first.
   * Shaped as a `CatalogEntry` so callers need only one list; `id`/`floor`/`room` are placeholders, the same
   * trick `controlsChoices` already uses for HA groups, since these have no device of their own until attached.
   */
  private unattachedHaChoices(type: DeviceType): CatalogEntry[] {
    if (!this.ha) return [];
    return unplacedHaEntities(this.layout, this.ha)
      .filter((e) => typeForEntity(e, this.ha) === type)
      .map((e): CatalogEntry => ({ id: e.id, floor: "", room: "", type, name: e.name || e.id, entity: e.id }));
  }

  /**
   * Curtain/blind entities from the catalog not already on another door's `cover`. Offered on every door kind —
   * a plain door's garage opener is a cover entity too — the panel just labels it "electric curtain" on a
   * glass door or window.
   */
  coverChoices(doorId: string): CatalogEntry[] {
    const used = new Set<string>();
    for (const f of Object.values(this.layout.floors)) for (const d of f.doors) if (d.id !== doorId && d.cover) used.add(d.cover);
    return this.layout.catalog.filter((c) => c.type === "cover" && !used.has(c.entity));
  }

  /**
   * S4.24: catalog entries a heater's `trvs`/`tempSensors` or an ac's `linked` list may attach, minus the
   * device's own entity. Unlike a door's sensors, these are not excluded elsewhere on the plan — the same
   * temperature sensor, say, may reasonably feed more than one heater, the same way a switch can power several
   * lights.
   */
  deviceAttachChoices(devIndex: number, field: "trvs" | "tempSensors" | "linked"): CatalogEntry[] {
    const d = this.f.devices[devIndex];
    if (!d) return [];
    if (field === "tempSensors") return this.layout.catalog.filter((c) => c.type === "temp" && c.entity !== d.entity);
    return this.layout.catalog.filter((c) => (c.type === "climate" || c.type === "ac") && c.entity !== d.entity);
  }

  /**
   * S4.25: catalog entries an unlinked item's `attached` list may offer. Unlike a heater's trvs or an ac's
   * linked climates, an unlinked item has no fixed HA domain (a "car" or "server" type has no natural one), so
   * every placed entity is a candidate; `multiAttachField` already excludes what is attached to this item.
   */
  unlinkedAttachChoices(type?: DeviceType): CatalogEntry[] {
    if (type !== "speaker" && type !== "tv") return this.layout.catalog;
    // A speaker or TV is linked to a media player: those come first, the ones the plan has not met yet included.
    const isPlayer = (c: CatalogEntry) => c.entity.startsWith("media_player.");
    const players = [...this.layout.catalog.filter(isPlayer), ...this.unattachedHaChoices("media").filter((c) => !this.layout.catalog.some((k) => k.entity === c.entity))];
    return [...players, ...this.layout.catalog.filter((c) => !isPlayer(c))];
  }

  /**
   * S10.2: attaches `entity` to a door, heater, ac or unlinked item (`apply` writes the attachment into the current
   * floor) and, in the same undo step, pulls its device icon off every floor — a manually placed sensor that is now
   * attached to what it senses no longer needs its own icon. `keepDeviceId` spares one device (the heater/ac's own),
   * belt-and-suspenders alongside `deviceAttachChoices` already excluding a device's own entity from its choices.
   * A catalog entry already there is untouched either way, so the entity still shows in Add once detached (S10.2
   * decision, `docs/DECISIONS.md`). S10.6: an entity with no catalog entry yet (picked via `unattachedHaChoices`)
   * gets one created here, in the same undo step, so it has a name to show instead of falling back to its raw
   * entity id — undoing the attach removes that entry again, along with the attachment. Returns `changed: false`
   * when `apply` wrote nothing (an empty entity, or a no-op); `pulled: true` when an icon was actually removed,
   * so the caller can tell the difference in its status line.
   */
  attachEntity(entity: string | string[], apply: (f: Floor) => void, keepDeviceId?: string): { changed: boolean; pulled: boolean } {
    const entities = (Array.isArray(entity) ? entity : [entity]).filter(Boolean);
    if (!entities.length) return { changed: false, pulled: false };
    const next = structuredClone(this.layout);
    apply(next.floors[this.floor]);
    for (const id of entities) {
      if (next.catalog.some((c) => c.entity === id)) continue;
      const e = this.ha?.entities.find((x) => x.id === id);
      if (e) next.catalog.push({ id: e.id, floor: this.floor, room: "", type: typeForEntity(e, this.ha), name: e.name || e.id, entity: e.id });
    }
    const selDevId = this.sel?.t === "dev" ? this.f.devices[this.sel.i]?.id : undefined;
    let pulled = false;
    for (const fl of Object.values(next.floors)) {
      const before = fl.devices.length;
      fl.devices = fl.devices.filter((d) => d.id === keepDeviceId || !entities.includes(d.entity));
      if (fl.devices.length !== before) pulled = true;
    }
    if (JSON.stringify(next) === JSON.stringify(this.layout)) return { changed: false, pulled: false };
    this.snapshot();
    this.layout = next;
    if (selDevId !== undefined) {
      const ni = this.f.devices.findIndex((d) => d.id === selDevId);
      this.sel = ni >= 0 ? { t: "dev", i: ni } : null;
    }
    return { changed: true, pulled };
  }

  /**
   * S35.7 (spec C9): picks a car model: `model`, `w` and `h` follow it and a typed `height` goes, one undo step. A sedan is the
   * absent model (C2), so its key is deleted. False, nothing recorded, for a piece that is not a car, a model that is not
   * one (`includes`, so `__proto__` never matches) or a car that already is that model at that size.
   */
  setCarModel(i: number, model: string): boolean {
    const m = this.f.furniture[i];
    if (m?.symbol !== "car" || !(CAR_MODELS as readonly string[]).includes(model)) return false;
    const spec = CAR_SPEC[model as keyof typeof CAR_SPEC];
    return this.edit((f) => {
      const c = f.furniture[i];
      if (model === "sedan") delete c.model; else c.model = model as typeof c.model;
      c.w = spec.w; c.h = spec.h; delete c.height;
    });
  }

  /**
   * S35.7: the car's body colour, as `paint` does for a room: lower-cased `#rrggbb`, and a colour that is not a built-in swatch
   * joins `layout.palette` in the same undo step. `null` is Theme colour (the key goes). False, nothing recorded, for junk,
   * a piece that is not a car, or no change.
   */
  paintCar(i: number, colour: string | null): boolean {
    this.planBlocked = false; // a colour is not geometry: the plan lock lets it through
    if (this.f.furniture[i]?.symbol !== "car") return false;
    const next: Layout = structuredClone(this.layout);
    const car = next.floors[this.floor].furniture[i];
    if (colour === null) delete car.color;
    else {
      const hex = colour.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(hex)) return false;
      car.color = hex;
      if (!FLOOR_COLOURS.some((k) => k.hex === hex) && !(next.palette ?? []).includes(hex)) next.palette = [...(next.palette ?? []), hex].slice(-MAX_PALETTE);
    }
    if (JSON.stringify(next) === JSON.stringify(this.layout)) return false;
    this.snapshot();
    this.layout = next;
    return true;
  }

  /** S35.7: the "Attached" picker of car `i`, ordered and headed as `carAttachGroups` says. Empty when the car already holds 24. */
  carAttachChoices(i: number): GroupedChoice[] {
    const m = this.f.furniture[i];
    return m && isLinkable(m.symbol) && (m.attached?.length ?? 0) < MAX_CAR_ATTACHED ? carAttachGroups(m, this.ha, this.layout.catalog) : [];
  }

  /** S35.7: what "Add all from this car" would attach: the main entity's device, minus what is attached, up to 24 in all. Empty hides the button. */
  carDeviceEntities(i: number): string[] {
    const m = this.f.furniture[i];
    return m && isLinkable(m.symbol) ? carDeviceEntities(m, this.ha) : [];
  }

  /**
   * S35.7: replaces the device or unlinked appliance of type `car` at `i` with a car piece (a sedan) at the same point and turn,
   * one undo step, and selects it. False, nothing recorded, for anything else.
   */
  convertToCar(on: "dev" | "unl", i: number): boolean {
    const old = on === "dev" ? this.f.devices[i] : this.f.unlinked[i];
    if (old?.type !== "car") return false;
    const done = this.edit((f) => {
      const piece = convertedCar(on === "dev" ? f.devices[i] : f.unlinked[i], newId(f, this.floor, "furniture", this.layout));
      if (on === "dev") f.devices.splice(i, 1); else f.unlinked.splice(i, 1);
      f.furniture.push(piece);
    });
    if (done) this.sel = { t: "furn", i: this.f.furniture.length - 1 };
    return done;
  }

  /**
   * S4.6: what a switch's "Controls..." automation may target — every placed light, switch or plug except the
   * switch's own entity, plus every Home Assistant group (light or motion groups both list here; a group is not
   * a plan device, so it is not in `layout.catalog` and carries no room).
   */
  controlsChoices(devIndex: number): CatalogEntry[] {
    const d = this.f.devices[devIndex];
    if (!d) return [];
    const placed: CatalogEntry[] = this.layout.catalog.filter((c) => (c.type === "light" || c.type === "switch" || c.type === "plug") && c.entity !== d.entity);
    const groups = (this.ha?.entities ?? []).filter((e) => e.domain === "group" && e.id !== d.entity);
    return [...placed, ...groups.map((g): CatalogEntry => ({ id: g.id, floor: "", room: "", type: "light", name: g.name, entity: g.id }))];
  }

  /** Writes the autosave. Storage may be blocked or full; the edit then simply is not remembered. */
  setGrid(g: Grid) {
    if (!(GRID_VALUES as readonly number[]).includes(g)) return;
    this.snapGrid = g;
    try { localStorage.setItem(GRID_KEY, String(g)); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** Toggles the measure grid. A viewer preference: no undo step, never written to the layout. */
  setMeasure(v: boolean) {
    this.measure = v;
    try { localStorage.setItem(MEASURE_KEY, String(v)); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** Sets the theme choice (S1.53). A viewer preference: no undo step, never written to the layout. */
  setTheme(t: ThemeChoice) {
    if (!(THEME_VALUES as readonly string[]).includes(t)) return;
    this.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** Sets the detail mode (S25.7). A viewer preference: no undo step, never written to the layout. */
  setDetail(m: DetailMode) {
    if (!(DETAIL_VALUES as readonly string[]).includes(m)) return;
    this.detail = m;
    try { localStorage.setItem(DETAIL_KEY, m); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** View, Floor below (S27.11). A viewer preference: no undo step, never written to the layout. */
  setGhostFloor(v: boolean) {
    this.ghostFloor = v === true;
    try { localStorage.setItem(GHOST_KEY, String(this.ghostFloor)); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** View, Floor above (S132). A viewer preference: no undo step, never written to the layout. */
  setGhostFloorAbove(v: boolean) {
    this.ghostFloorAbove = v === true;
    try { localStorage.setItem(GHOST_ABOVE_KEY, String(this.ghostFloorAbove)); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** Opens or closes the Help panel (S5.5). A viewer preference: no undo step, never written to the layout. */
  setHelp(v: boolean) {
    this.helpOpen = v;
    try { localStorage.setItem(HELP_KEY, String(v)); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** View, Preview night (S7.6). A viewer preference: no undo step, never written to the layout. */
  setNight(v: boolean) {
    this.night = v;
    try { localStorage.setItem(NIGHT_KEY, String(v)); } catch { /* private mode: the choice lasts until reload */ }
  }
  /** Writes the autosave. S7.11: a trace image can fill the few MB a browser gives a site; the plan is then saved
   *  without its images rather than not at all, and this returns false. Blocked storage also returns false. */
  persist(): boolean {
    try { localStorage.setItem(DRAFT_AT_KEY, new Date().toISOString()); } catch { /* the draft then has no time */ }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.layout)); return true; } catch { /* private mode, quota */ }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.layout, (k, v) => (k === "trace" ? undefined : v))); } catch { /* blocked */ }
    return false;
  }

  /** S7.11 / S49: sets (or, with null, removes) the current floor's trace image: one undo step, none when nothing changes. */
  setTrace(t: Trace | null): boolean {
    return this.edit((f) => { if (t) f.trace = { src: t.src, x: t.x, y: t.y, w: t.w, rot: t.rot, alpha: t.alpha, on: t.on, ...(t.card === true ? { card: true } : {}) }; else delete f.trace; });
  }

  // S7.11: undo steps are whole-layout JSON, and a trace image is up to 4 MB. Each distinct image is kept once, here,
  // and a step holds a short token in its place, so a hundred steps do not hold a hundred copies of the same scan.
  private srcToken = new Map<string, string>();
  private tokenSrc = new Map<string, string>();
  private pack(l: Layout): string {
    return JSON.stringify(l, (k, v) => {
      if (k !== "src" || typeof v !== "string" || !v.startsWith("data:")) return v;
      let t = this.srcToken.get(v);
      if (!t) { t = `\u0000trace:${this.srcToken.size}`; this.srcToken.set(v, t); this.tokenSrc.set(t, v); }
      return t;
    });
  }
  private unpack(s: string): Layout {
    return JSON.parse(s, (k, v) => (k === "src" && typeof v === "string" && this.tokenSrc.has(v) ? this.tokenSrc.get(v) : v)) as Layout;
  }
}

/**
 * An id that no object of the floor uses yet: `<prefix>-<floor>-<n>`. `layout`, when given, also avoids every
 * `layout.catalog` id and every device id on every floor — a device's id survives a delete-from-plan in its (still
 * catalogued) entry, and a device can be moved to another floor keeping its id, so the current floor's own lists
 * are not enough to keep a freshly minted id unique (Opus re-check of S8.9: `newId` handed out a deleted device's
 * still-catalogued id to an unrelated device).
 */
/** Interior centre of a room polygon: its centroid when inside, else the closest interior sample (for L-shaped rooms). */
function roomInteriorCenter(pts: Pt[]): Pt {
  const n = pts.length;
  if (!n) return [0, 0];
  const cx = Math.round(pts.reduce((s, p) => s + p[0], 0) / n);
  const cy = Math.round(pts.reduce((s, p) => s + p[1], 0) / n);
  if (inside([cx, cy], pts)) return [cx, cy];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best: Pt = [cx, cy], bestD = Infinity;
  for (let gx = 1; gx <= 7; gx++) {
    for (let gy = 1; gy <= 7; gy++) {
      const p: Pt = [Math.round(x0 + ((x1 - x0) * gx) / 8), Math.round(y0 + ((y1 - y0) * gy) / 8)];
      if (!inside(p, pts)) continue;
      const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
  }
  return best;
}

export function newId(f: Floor, floor: string, prefix: string, layout?: Layout): string {
  const used = new Set<string>();
  for (const list of [f.rooms, f.walls, f.stairs, f.doors, f.openings, f.extras, f.devices, f.furniture, f.unlinked]) for (const o of list) used.add(o.id);
  if (layout) {
    for (const c of layout.catalog) used.add(c.id);
    for (const fl of Object.values(layout.floors)) for (const d of fl.devices) used.add(d.id);
  }
  let n = 1;
  while (used.has(`${prefix}-${floor}-${n}`)) n++;
  return `${prefix}-${floor}-${n}`;
}

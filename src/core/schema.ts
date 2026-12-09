import { TEXTURE_IDS } from "./textures";
import { WALL_COLOUR_KEYS } from "./wall-colour";
import { worktopPtsProblem } from "./polygon";
export type Pt = [number, number];
export type RoomKind = "room" | "garden" | "pavement" | "road" | "fill" | "terrace" | "structure" | "zone" | "water";
export type DoorKind = "door" | "glass" | "window" | "sealed" | "slit" | "fullwindow" | "open";
export type DeviceType =
  | "heater" | "light" | "switch" | "plug" | "temp" | "humidity" | "motion"
  | "contact" | "camera" | "climate" | "ac" | "tv" | "computer" | "media" | "cover"
  | "battery" | "inverter" | "server" | "access_point" | "lock" | "vibration" | "other"
  | "boiler" | "car" | "ups" | "printer" | "speaker" | "person" | "radar" | "vacuum" | "siren" | "alarm" | "fan" | "screen" | "power_meter" | "air_quality" | "smoke";
export type FurnitureSymbol =
  | "table" | "sofa" | "bed" | "cabinet" | "chair" | "sink" | "toilet" | "shower"
  | "bathtub" | "sofa-l" | "coffee-table" | "bookcase" | "buffet" | "wardrobe" | "dresser" | "nightstand" | "desk" | "armchair" | "counter" | "stove" | "fridge" | "dishwasher" | "washer" | "dryer" | "rug" | "plant" | "treadmill" | "barbell-rack" | "weight-rack" | "chaise-longue" | "cube-shelf" | "mirror" | "mirror-stand" | "robot-vacuum" | "robot-dock" | "tv" | "computer" | "speaker" | "tree" | "patio-wood" | "patio-concrete" | "car" | "worktop"
  | "metal-shelf" | "worktable" | "wash-basin" | "boiler" | "water-tank" | "carport" | "awning" | "garden-house"
  | "skylight" | "chimney" | "solar-panel" | "roof-vent";

/** The twelve floor materials offered as swatches in the room panel (S1.35). Any #rrggbb is still valid on a room. */
export const FLOOR_COLOURS: { name: string; hex: string }[] = [
  { name: "White ceramic", hex: "#f4f4f0" }, { name: "Marble", hex: "#e2dfda" }, { name: "Sand", hex: "#e6d5b8" },
  { name: "Terracotta", hex: "#c98a63" }, { name: "Light oak", hex: "#d8bd94" }, { name: "Warm wood", hex: "#b98b5c" },
  { name: "Dark oak", hex: "#86643f" }, { name: "Walnut", hex: "#5b4130" }, { name: "Light grey", hex: "#b4b6b8" },
  { name: "Grey floor", hex: "#8b8e91" }, { name: "Belgian stone", hex: "#4d4e50" }, { name: "Lava", hex: "#38393b" },
];

/** Most extra colours a layout keeps in `palette`. */
export const MAX_PALETTE = 24;
/** Most temperature, humidity or motion sensors one room may list. */
export const MAX_ROOM_SENSORS = 20;

/** B55.1: where a room's badges sit in its bounding box; S98 adds air/smoke kinds and 4-quadrant slot picks. */
export const ROOM_CORNERS = ["nw", "ne", "sw", "se"] as const;
export type RoomCorner = (typeof ROOM_CORNERS)[number];
export const BADGE_KINDS = ["lights", "climate", "motion", "energy", "air", "smoke"] as const;
export type BadgeKind = (typeof BADGE_KINDS)[number];
export type BadgeSlot = BadgeKind | null;
export interface RoomBadges { corner: RoomCorner; /** S98: 4-quadrant slot picks [TL, TR, BL, BR]; omit for auto. */ slots?: BadgeSlot[] }
/** Why a room's `badges` is not good, or null. `validate` and `migrate` both use it, so migrate keeps nothing validate refuses. Never throws. */
export function roomBadgesProblem(v: unknown): string | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return 'must be an object like { "corner": "nw" }';
  const o = v as { corner?: unknown; slots?: unknown };
  if (typeof o.corner !== "string" || !(ROOM_CORNERS as readonly string[]).includes(o.corner)) return `corner must be one of ${ROOM_CORNERS.join(", ")}`;
  if (o.slots !== undefined) {
    if (!Array.isArray(o.slots) || o.slots.length === 0 || o.slots.length > 4) return "slots must be an array of 1 to 4 entries";
    if (!o.slots.every((s) => s === null || (typeof s === "string" && (BADGE_KINDS as readonly string[]).includes(s)))) return `each slot must be null or one of ${BADGE_KINDS.join(", ")}`;
  }
  return null;
}

/** `area` is the HA area id, or empty for a custom shape. `entity` (custom shapes only) is the HA entity whose state the shape shows.
 *  `temps`/`humidity`/`motion` (S11.1): the sensors that belong to this room, the way a door owns its contact sensors. The
 *  plan shows no icon for them; the room shows the mean temperature and humidity under its name, and a red pulsing border
 *  while any `motion` entity is on. At most `MAX_ROOM_SENSORS` each. */
export interface RoomRoof {
  shape: RoofShape;
  pitch?: number;
  height?: number;
  ridge?: 0 | 90;
  color?: string;
  wallHeight?: number;
  /** S101: editable top-edge/ridge coordinates, 1:1 parallel to `room.pts`. */
  topPts?: Pt[];
  /** S124: per-section interactive ridge & hip graph (independent of other sections). */
  ridgeHeight?: number;
  ridgePts?: Pt[];
  ridgeEdges?: [number, number][];
  hipPts?: Pt[];
}
export function roomRoofProblem(v: unknown, nPts?: number): string | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "must be an object";
  const rf = v as Record<string, unknown>;
  if (!(ROOF_SHAPES as readonly unknown[]).includes(rf.shape)) return `shape must be one of ${ROOF_SHAPES.join(", ")}`;
  if (rf.pitch !== undefined && !(typeof rf.pitch === "number" && Number.isFinite(rf.pitch) && rf.pitch >= 0 && rf.pitch <= 60)) return "pitch must be 0..60";
  if (rf.height !== undefined && !(typeof rf.height === "number" && Number.isFinite(rf.height) && rf.height >= 10 && rf.height <= 400)) return "height must be 10..400";
  if (rf.ridge !== undefined && rf.ridge !== 0 && rf.ridge !== 90) return "ridge must be 0 or 90";
  if (rf.color !== undefined && !(typeof rf.color === "string" && /^#[0-9a-fA-F]{6}$/.test(rf.color))) return "color must be #rrggbb";
  if (rf.wallHeight !== undefined && !(typeof rf.wallHeight === "number" && Number.isFinite(rf.wallHeight) && rf.wallHeight >= 0 && rf.wallHeight <= 250)) return "wallHeight must be 0..250";
  if (rf.ridgeHeight !== undefined && !(typeof rf.ridgeHeight === "number" && Number.isFinite(rf.ridgeHeight) && rf.ridgeHeight >= 20 && rf.ridgeHeight <= 500)) return "ridgeHeight must be 20..500";
  if (rf.topPts !== undefined) {
    if (!Array.isArray(rf.topPts) || rf.topPts.length < 3 || (nPts !== undefined && rf.topPts.length !== nPts)) return "topPts must match room pts length";
    if (!rf.topPts.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && Number.isFinite(p[0]) && typeof p[1] === "number" && Number.isFinite(p[1]))) return "topPts must contain finite [x, y] pairs";
  }
  if (rf.ridgePts !== undefined) {
    if (!Array.isArray(rf.ridgePts) || rf.ridgePts.length > 100 || !rf.ridgePts.every(isPt)) return "ridgePts must be at most 100 [x, y] points";
  }
  if (rf.ridgeEdges !== undefined) {
    const n = Array.isArray(rf.ridgePts) ? rf.ridgePts.length : 0;
    if (!Array.isArray(rf.ridgeEdges) || rf.ridgeEdges.length > 150 || !rf.ridgeEdges.every((e) => Array.isArray(e) && e.length === 2 && Number.isInteger(e[0]) && Number.isInteger(e[1]) && e[0] >= 0 && e[0] < n && e[1] >= 0 && e[1] < n && e[0] !== e[1]))
      return "ridgeEdges must be [i, j] index pairs into ridgePts";
  }
  if (rf.hipPts !== undefined) {
    if (!Array.isArray(rf.hipPts) || rf.hipPts.length > 200 || !rf.hipPts.every(isPt)) return "hipPts must be at most 200 [x, y] points";
  }
  return null;
}

export interface Room { id: string; name: string; area: string; kind: RoomKind; pts: Pt[]; wk: EdgeKind[]; /** B53.9: a colour per edge, parallel to `wk`; null is the layout's or the theme's. Absent: none set. */ wc?: (string | null)[]; color?: string; texture?: string; textureRot?: number; textureScale?: number; free?: boolean; entity?: string; height?: number; temps?: string[]; humidity?: string[]; motion?: string[]; /** S94: room-attached air-quality sensors (CO2/VOC/PM/formaldehyde/CO/gas) and smoke detectors. */ airQuality?: string[]; smoke?: string[]; /** B55.1: the room's badges (a corner of its box) and the power and water sensors its energy badge reads. */ badges?: RoomBadges; power?: string[]; water?: string[]; scenes?: RoomScene[]; haScenes?: string[]; tempRange?: { min?: number; max?: number }; /** S101: per-wing roof profile on a roof floor. */ roof?: RoomRoof }
/** Most custom scenes one room may keep, and most lights or switches one scene may set. */
export const MAX_ROOM_SCENES = 12;
export const MAX_SCENE_ITEMS = 40;
/**
 * S14.7: one light or switch of a custom scene. `on` false turns it off; `brightness` (1-100 %), `kelvin` and `hs` ([hue 0-360,
 * saturation 0-100]) only mean something for a light that is on, and a field left out leaves that setting as it is.
 */
export interface SceneItem {
  entity: string; on: boolean; brightness?: number; kelvin?: number; hs?: [number, number];
  /** S50 / S51: light transition duration in seconds (0-300) and native light effect name */ transition?: number; effect?: string;
  /** fan speed, 0-100 % */ percentage?: number;
  /** cover position, 0 closed to 100 open, and S50 tilt position 0-100 */ position?: number; tilt?: number;
  /** climate: mode (`heat`, `cool`, ...), target temperature in degrees C, and S50 fan_mode */ hvac?: string; temperature?: number; fan_mode?: string;
  /** media_player: volume 0-100 % and source name */ volume?: number; source?: string;
}
/** S17.2: the device types a scene may set. A type outside this list is ignored by the card and refused by `validate`. */
export const SCENE_DOMAINS = ["light", "switch", "fan", "cover", "climate", "media_player"] as const;
/** What each type may set besides `on` (see `SceneItem`). The editor and `validate` read this one list. */
export const SCENE_FIELDS: Record<(typeof SCENE_DOMAINS)[number], readonly string[]> = {
  light: ["brightness", "kelvin", "hs", "transition", "effect"], switch: [], fan: ["percentage"], cover: ["position", "tilt"], climate: ["hvac", "temperature", "fan_mode"], media_player: ["volume", "source"],
};
/**
 * S14.7: a custom scene, stored on the room (optional, no schema bump: an older card ignores the field). The card applies it
 * through the plain light and switch services, one call per item. `haScenes` on a room lists Home Assistant `scene.*` entities
 * to offer for the room besides the ones whose area is the room's own.
 */
export interface SceneAnimation {
  enabled: boolean;
  /** Rotate colours clockwise (forward) or counter-clockwise (reverse) through the scene's light list. */
  direction: "cw" | "ccw";
  /** Seconds between colour rotation steps (1..120). */
  interval: number;
  /** Optional smooth fade transition in seconds (0..60). */
  transition?: number;
}
export interface RoomScene { id: string; name: string; items: SceneItem[]; animation?: SceneAnimation }
export type WallKind = "wall" | "boundary" | "external" | "fence" | "hedge" | "edge" | "parapet";
/** A room edge is a wall kind, or "none": not drawn. The room stays closed for area and snapping. */
export type EdgeKind = WallKind | "none";
/** `locked` (S4.9): the segment's length is fixed. Dragging an endpoint then only pivots it, on an arc around the other endpoint. */
export interface Wall { id: string; a: Pt; b: Pt; kind: WallKind; locked?: boolean; height?: number; /** B53.9: `#rrggbb`; absent is the layout's or the theme's. */ color?: string }
export type StairShape = "straight" | "round";
/** Where a flight goes from this floor. Optional: absent reads from the floors around it (see `stairDirection` in stairs.ts). "both" is stacked stairs. */
export type StairDirection = "up" | "down" | "both";
/** `dia` (outer) and `inner` (the empty well) exist on a round stair only; `pts` is its outer circle as a polygon. `rot` turns it about the centre of its box. */
export interface Stairs { id: string; name: string; pts: Pt[]; shape: StairShape; steps: number; rot: number; dia?: number; inner?: number; direction?: StairDirection; color?: string; texture?: string; textureRot?: number; textureScale?: number }
/**
 * `sensors`/`vibration`/`locks` (S4.24): every contact sensor, vibration sensor and smart lock attached to
 * this door or window — several of each allowed. An unlocked lock reads the opening as open, same as a
 * triggered contact sensor (Diego, 2026-09-28). `cover` (a curtain/blind entity) is not restricted by
 * kind — a plain door's garage opener is a cover too — it just doubles as the electric-curtain field on a
 * glass door or window. render.ts only colours the opening from `cover` on a plain `door` or `sealed` kind;
 * on `window`/`glass` it is curtains, not a security state, and opening them never colours the window
 * (Diego, 2026-09-28 — the office window's curtains were flipping it orange).
 * `fullwindow` (2026-10-09, S25.D3; shown as "Full-height window") is a window from the floor: sill 0, its head as far under the ceiling of its wall as a window's and a glass door's (40 cm; 210 on 250). A window in every other respect.
 * `slit` (2026-10-05) is a window 60 cm high whose head ends 40 cm under the ceiling of its wall, as a window's does (2026-10-06); its width is the length a to b.
 * It reads and behaves as a `window` in every other respect. Its default sill is read from the wall, never stored.
 * `open` (2026-10-05) is a doorway: the wall is cut as for a door (210 high from 0), but nothing is drawn in the gap. It is a
 * real Door, so it keeps a name, sensors, vibration, locks and a cover; unlike an `Opening` it can carry them. Closed and
 * unselected it draws nothing; open, it shows the same alert as any door.
 */
export interface Door { id: string; name: string; kind: DoorKind; a: Pt; b: Pt; sensors?: string[]; vibration?: string[]; locks?: string[]; cover?: string; locked?: boolean; height?: number; sill?: number }
export interface Opening { id: string; a: Pt; b: Pt; locked?: boolean; height?: number; sill?: number }
export interface Extra { id: string; name: string; a: Pt; b: Pt }
/**
 * B53.8: the solid a device draws in 2.5D and 3D, chosen on the device (the "Body" select). Absent is the type's own
 * default (`DEVICE_SOLID`). "none" draws no solid; "radiator" is a heater drawn as a bar; "ac-wall", "ac-floor" and
 * "screen" are placed on the nearest wall (`bodyPlacement`). A heater bar takes only "radiator" or "none", a device
 * with a point takes anything but "radiator" (a radiator needs the bar's length).
 */
export const DEVICE_BODIES = ["none", "radiator", "speaker", "tv", "ac-wall", "ac-floor", "screen"] as const;
export type DeviceBody = (typeof DEVICE_BODIES)[number];
/**
 * `bound` (lights only): the switch or plug that powers the same lamp. One icon on the plan, two entities in
 * HA. Several lights may share one switch, and the switch may be an icon too.
 * `trvs`/`tempSensors` (heater only) and `linked` (ac only), S4.24: every climate/TRV or temperature-sensor
 * entity attached to this device — several allowed, unlike `bound`.
 * `room` (person only), S7.8: an entity whose state, `area_id` or `area` attribute names the room the person is
 * in (a Bermuda or ESPresense area sensor, say). The card moves the icon to that room; no match keeps the
 * placed spot. The person's own `entity` is `person.*` or `device_tracker.*`.
 * `targets` (radar only), S7.9: up to any number of x/y sensor-entity pairs from an mmWave presence sensor (an
 * ESPHome LD2450, say), each pair's two entities reporting one target's position in millimetres, x to the
 * sensor's right and y ahead of it. `entity` is the radar's own presence entity (typically a
 * `binary_sensor.*occupancy`), which colours the icon; `rot` is which way the sensor points (`0` = ahead is
 * screen-up), the same field a camera already uses for its cone.
 * `motion` (lights only), S8.7: the motion sensor or motion-group entity that this light was linked to through the
 * editor's "Turn on with... Create automation" flow — the automation the editor created, not this field, is what
 * actually drives the light. Unlinking removes only this field; the automation itself stays in Home Assistant,
 * untouched. Must differ from `entity`, same rule as `bound`.
 * `power` (plugs only): the `sensor.*` (device class `power`) that measures the plug. A plug is active only while
 * that sensor reads at least 2 W (the card's `plug_watts` changes the 2); switched on and drawing nothing is idle.
 * Unset, the editor links the plug's sibling power sensor when it finds exactly one, and the card does the same at
 * runtime; with no sensor at all a plug is active whenever its switch is on. Must differ from `entity`. S14.8: the same
 * reading also tints the plug cool, warm or hot by how much it draws (the card's `plug_heat_from` and `plug_heat_to`); no sensor, no tint.
 * `fx` (S14.3): the size of the effect the device draws, in percent of its type's own size, 25 to 300; absent is 100. It scales a
 * lit lamp's aura (and its floor pool and wall light in 3D), a playing speaker's or media device's waves, a triggered motion or
 * contact sensor's ring and a siren's rings (`FX_TYPES`, `isSiren`); on a device that draws none it is ignored. Not a schema bump:
 * an old card ignores the field, and a layout without it draws as before.
 * `locked` (S26.1): the device does not move when dragged, alone or in a group; it can still be edited and deleted. Absent is false.
 * `view` (S40.3): a path inside Home Assistant, such as `/lovelace/terrace` (`isViewPath`). A tap on the icon opens that dashboard view, whatever the
 * card's `tap_action`; hold keeps its own action. An older card ignores it.
 * `underfloor` (B54.4, climate and heater only): the device heats the floor of the room that holds its icon. While its `hvac_action` is
 * `heating` that room is washed and patterned in 2D and warmed in 3D. Absent is false; an older card ignores it.
 * `lamp` (S62, lights only): optional lamp shape and emission profile (`floor`, `desk`, `strip`, `ceiling`, `spot`, `pole`, `flood`). Absent keeps the plain light icon and soft aura.
 */
export const LAMP_KINDS = ["floor", "desk", "strip", "ceiling", "spot", "pole", "flood", "street"] as const;
export type LampKind = (typeof LAMP_KINDS)[number];
export interface LampSpec {
  kind: LampKind;
  /** `floor` (40–300 cm, default 150), `pole` (20–300 cm, default 80), and `street` (150–800 cm, default 420). */
  height?: number;
  /** `strip` length in cm (20–1000, default 150). Oriented by `Device.rot`. */
  length?: number;
  /** `ceiling` diameter in cm (10–200, default 40). */
  diameter?: number;
  /** `flood` beam angle in degrees (15–160, default 60). Oriented by `Device.rot`. */
  angle?: number;
  /** `flood` (50–1000 cm, default 300) and `street` (100–1200 cm, default 450) reach in cm. */
  reach?: number;
  /** S88: fixed light colour (`#rrggbb`) for city/street lights (sodium, LED, neon, custom) or fixed-colour lamps. */
  color?: string;
  /** S88: when true and `entity` is empty, the light turns on automatically at night (`o.night`). */
  autoNight?: true;
}
export const LAMP_BOUNDS = {
  floor: { height: [40, 300] as const },
  desk: {},
  strip: { length: [20, 1000] as const },
  ceiling: { diameter: [10, 200] as const },
  spot: {},
  pole: { height: [20, 300] as const },
  flood: { angle: [15, 160] as const, reach: [50, 1000] as const },
  street: { height: [150, 800] as const, reach: [100, 1200] as const },
} as const;

export const OTHER_ICONS = ["value"] as const;
export type OtherIcon = (typeof OTHER_ICONS)[number];

/** S103: Dreame / Xiaomi vacuum live position and cleaning trail from `camera.*_map` via 2-point calibration. */
export interface VacuumMapCal {
  camera: string;
  mapId?: string;
  cal?: { m1: Pt; p1: Pt; m2: Pt; p2: Pt };
  showTrail?: boolean;
}
export function vacuumMapProblem(v: unknown): string | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "must be an object";
  const o = v as Record<string, unknown>;
  if (typeof o.camera !== "string" || !isEntityId(o.camera)) return "camera must be an entity id like camera.dreame_map";
  if (o.mapId !== undefined && typeof o.mapId !== "string") return "mapId must be text";
  if (o.showTrail !== undefined && typeof o.showTrail !== "boolean") return "showTrail must be true or false";
  if (o.cal !== undefined) {
    if (typeof o.cal !== "object" || o.cal === null || Array.isArray(o.cal)) return "cal must be an object with m1, p1, m2, p2";
    const c = o.cal as Record<string, unknown>;
    const okPt = (p: unknown) => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && Number.isFinite(p[0]) && typeof p[1] === "number" && Number.isFinite(p[1]);
    if (!okPt(c.m1) || !okPt(c.p1) || !okPt(c.m2) || !okPt(c.p2)) return "cal.m1, p1, m2, p2 must be finite [x, y] pairs";
  }
  return null;
}

export type Device = { id: string; type: DeviceType; entity: string; name?: string; view?: string; bound?: string; trvs?: string[]; tempSensors?: string[]; linked?: string[]; airSensors?: string[]; room?: string; targets?: { x: string; y: string }[]; rot?: number; motion?: string; power?: string; z?: number; fx?: number; locked?: boolean; underfloor?: true; whiteOnly?: true; body?: DeviceBody; lamp?: LampSpec; icon?: OtherIcon; vacuumMap?: VacuumMapCal } & ({ x: number; y: number } | { a: Pt; b: Pt });
/**
 * S35.1: the car models, in the order the Studio lists them. `model`, `color` (`#rrggbb`) and `attached` (at most
 * `MAX_CAR_ATTACHED` entity ids) exist on a furniture piece with symbol `car` only; `entity` is then the car's main
 * entity (a tap opens it). An older card ignores the three keys.
 */
export type CarModel = "sedan" | "wagon" | "suv" | "offroad" | "truck" | "van" | "utility" | "citycar" | "electric";
export const CAR_MODELS: readonly CarModel[] = ["sedan", "wagon", "suv", "offroad", "truck", "van", "utility", "citycar", "electric"];
/** B53.11: the kitchen and laundry appliances. A test iterates this list, so a new appliance must be decided. */
export const APPLIANCES = ["washer", "dryer", "dishwasher", "fridge", "stove", "boiler", "water-tank"] as const;
/**
 * B53.13: the pieces that run on mains power, so a smart plug can stand behind them. A desk or a counter has no socket of its own;
 * a lamp is a device already. The tv, speaker and computer keep their device rules and take the plug's readings as extra lines.
 * `tests/core/link-electric.test.ts` lists every symbol, so a new one must be decided.
 */
export const ELECTRIC: readonly FurnitureSymbol[] = ["tv", "speaker", "computer", ...APPLIANCES, "treadmill", "robot-vacuum", "robot-dock"];
/** Pieces that take `entity` and `attached` (more entity ids), checked with `isEntityId`; any other piece refuses `attached`. A test iterates every symbol against this. */
export const LINKABLE: readonly FurnitureSymbol[] = ["car", ...ELECTRIC, "plant"];
/** The linkable pieces that share one status and one popup line (`linkStatus`, link.ts): everything but the car and the three that are device types of their own. */
export const LINKED: readonly FurnitureSymbol[] = LINKABLE.filter((s) => s !== "car" && s !== "tv" && s !== "speaker" && s !== "computer");
/** The tv, speaker and computer took any `entity` with a dot before they could link more; they keep that, a layout from before still opens. */
export const strictEntity = (s: unknown): boolean => isLinkable(s) && s !== "tv" && s !== "speaker" && s !== "computer";
export const isLinkable = (s: unknown): boolean => typeof s === "string" && LINKABLE.includes(s as FurnitureSymbol);
export const isLinked = (s: unknown): boolean => typeof s === "string" && LINKED.includes(s as FurnitureSymbol);
/** A plant is thirsty below this moisture (percent) when it sets no `minMoisture`; `minMoisture` is a whole percent from 1 to 99. */
export const MIN_MOISTURE = 20;
export const validMinMoisture = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 99;
export const MAX_CAR_ATTACHED = 24;
/** `name` is a plan name; `entity` is an HA entity whose state the piece shows. Both optional. `locked` (fixed):
 *  a right-click "Fix" on the plan stops it being dragged or resized until "Unfix"; panel edits still apply. `height` is the size of the piece, `z` its bottom above the floor
 *  (a wall TV, a speaker): the top is z + height. */
export interface Furniture { id: string; symbol: FurnitureSymbol; x: number; y: number; rot: number; w: number; h: number; name?: string; entity?: string; locked?: boolean; height?: number; z?: number; model?: CarModel; color?: string; /** B53.4: with `color`, the paint of any piece but a car (whose `color` is its body) and a tree; `texture` is a room texture. */ texture?: string; textureRot?: number; textureScale?: number; attached?: string[]; /** B53.11: a plant's moisture threshold, a whole percent from 1 to 99; absent means `MIN_MOISTURE`. */ minMoisture?: number; /** B53.2: a `sofa-l` with its chaise on the right. Only `true`, only on a `sofa-l`; absent means the chaise is on the left as the symbol is drawn. */ mirror?: true; /** B54.1: a `worktop` only, and required there: its outline in plan cm, 3 to 64 points, a simple polygon. `x`, `y`, `w` and `h` stay the bounding box (centre and size), `rot` 0; `pts` is the truth. */ pts?: Pt[] }
/**
 * S4.25: an appliance placed on the plan with a fixed icon (by `type`, from `UNLINKED_TYPES`), not tied to a
 * single entity's state. `attached` is zero or more HA entities linked to it for reference only — it never
 * drives the icon's colour or the card's tap behaviour, unlike a `Device`. `color` overrides the idle grey;
 * `scale` (0.25-4) resizes the icon, `rot` turns it. Furniture reused a swappable symbol; this reuses the
 * device icon set instead because the point is "this is a heater", not "this is shaped like one".
 */
export interface Unlinked { id: string; type: DeviceType; name?: string; x: number; y: number; rot: number; scale: number; color?: string; attached?: string[]; locked?: boolean; height?: number }
/**
 * S7.11 / S49: a scanned plan drawn under this floor in the editor, and on the card only when `card` is true (off by
 * default; left out of File, Export unless "Include trace image" is ticked). `src` is a `data:image/png|jpeg|webp;base64,`
 * URL of at most `MAX_TRACE_BYTES`; the editor downscales to 2000 px on the long side before storing it. `x`/`y` is
 * the image's top-left corner in cm, `w` its width in cm (the height follows the image's own aspect ratio), `rot`
 * turns it about `x`/`y` in degrees, `alpha` is its opacity from 0 to 1, `on` false hides it and keeps it, `card`
 * true also serves and draws it on dashboard cards. An assistant never writes one.
 */
export interface Trace { src: string; x: number; y: number; w: number; rot: number; alpha: number; on: boolean; card?: boolean }
/** `ha` is the HA floor id this floor is; when set, `title` is the name HA gave it. Heights, all optional, in cm, 0 to 1000
 *  (`src/core/heights.ts` holds the defaults, which are read and never stored): `height` is the storey's wall and ceiling
 *  height (250), `slab` the floor slab under the next storey (25). The same `height` on a Room (its ceiling), Wall, Furniture
 *  and Unlinked; `height` and `sill` on a Door or Opening (a window defaults to 120 high from 90, a slit window to 60 high, its head 40 under the ceiling of its wall); `z` on a Device is its mount height. `offset` (S27.2, cm, x right and y down) is where the floor sits in the house: a point's place in the house is its stored point plus the offset. Stored coordinates never change; absent means [0, 0], and writers delete the key at [0, 0]. `rotation` (S29.1, degrees, clockwise on screen with y pointing down, from -180 to 180) turns the floor about its stored origin [0, 0] before the offset: a stored point p sits in the house at R(rotation) · p + offset. Absent means 0, and writers delete the key at 0. */
export const ROOF_SHAPES = ["gable", "hip", "shed", "flat"] as const;
export type RoofShape = (typeof ROOF_SHAPES)[number];
export interface RoofRidge { a: Pt; b: Pt; /** Optional per-spine ridge height above eaves in cm (20..500). */ h?: number }
/** S92 / S95 / S104: optional roof floor definition. Supports auto shape, per-wing Room.roof, and freehand ridge/hip planar graph. */
export interface RoofSpec {
  shape: RoofShape;
  pitch?: number;
  ridge?: 0 | 90;
  color?: string;
  overhang?: number;
  /** S95: optional knee-wall height under the roof eaves in cm (0..250, default 0 = no wall). */
  wallHeight?: number;
  /** S104: explicit spine/ridge height above eaves in cm (20..500, default 180). */
  ridgeHeight?: number;
  /** S104: freehand spine/ridge line segments. */
  ridges?: RoofRidge[];
  /** S104: freehand hip/valley/corner line segments connecting ridge to outer corners. */
  hips?: { a: Pt; b: Pt }[];
  /** S106: interactive red ridge points (open graph connected by `ridgeEdges`). */
  ridgePts?: Pt[];
  /** S106: index pairs into `ridgePts` forming the ridge polyline/tree. */
  ridgeEdges?: [number, number][];
  /** S106: interactive orange hip edge points on the roof border (auto-connected to nearest ridge point). */
  hipPts?: Pt[];
  /** S104: whether the 3D roof shell covers the floor (default true; false exposes attic/storage rooms). */
  showCover?: boolean;
}

export interface Floor {
  ha?: string; height?: number; slab?: number; offset?: [number, number]; rotation?: number; roof?: RoofSpec; title: string; outline: Pt[]; owk?: EdgeKind[]; /** B53.9: a colour per outline edge, parallel to `owk`; null is the layout's or the theme's. */ owc?: (string | null)[]; rooms: Room[]; walls: Wall[]; stairs: Stairs[]; doors: Door[];
  openings: Opening[]; extras: Extra[]; devices: Device[]; furniture: Furniture[]; unlinked: Unlinked[]; trace?: Trace; scenes?: RoomScene[];
}
export interface CatalogEntry { id: string; floor: string; room: string; type: DeviceType; name: string; entity: string }
/**
 * S6.7: one HA entity as it stood the moment the editor wrote `Layout.available` — File, Export's own snapshot,
 * so an agent working from the downloaded file can add and position devices with no HA connection of its own.
 * `area`/`areaName` are this entity's HA area, when it has one; `room` is this plan's own room name, only when
 * that area already has a drawn room. `placed` is whether the entity already has its own device icon on some
 * floor (`placedEntities`) — an agent should not place it a second time.
 */
export interface AvailableEntity { entity: string; name: string; domain: string; area?: string; areaName?: string; room?: string; dc?: string; placed: boolean }
/** Most saved views a layout keeps. */
export const MAX_VIEWS = 24;
/** The most a saved view may zoom in. The card's own `MAX_ZOOM` (`viewport.ts`) is the same number; a test holds them together. */
export const MAX_VIEW_ZOOM = 8;
/** A named way of looking at the plan, saved in the Studio and offered by every card. `floor` is a key of `floors`; `mode` is how it opens (left out: the viewer's choice); `rotation` is the turn in degrees, a multiple of 45 from 0 to 315; `zoom` (1 to 8) and `center` (cm) come together or not at all. No 3D camera. */
export interface SavedView { id: string; name: string; floor: string; mode?: "2d" | "2.5d" | "3d"; rotation?: number; zoom?: number; center?: Pt }
/** B56.4: the house energy sources offered on the replay bar (`electricity`, `solar`, `gas`, `water`). Battery is not shown. */
export const ENERGY_KINDS = ["electricity", "solar", "gas", "water"] as const;
export type EnergyKind = (typeof ENERGY_KINDS)[number];
/** B56.4: what each energy chip prints: usage, cost, or both (the default). */
export const ENERGY_SHOWS = ["use", "cost", "both"] as const;
export type EnergyShow = (typeof ENERGY_SHOWS)[number];
/** B56.4: house energy counter settings for the replay bar (`hide`, `show`, `spark`), set in the Studio. */
export interface HouseEnergy { hide?: EnergyKind[]; show?: EnergyShow; spark?: boolean }
/** `rotate`: the whole plan turned on screen, clockwise, in steps of 45 degrees. The stored coordinates are never turned. */
export interface Layout { version: 2; unit: "cm"; north: number; rotate?: number; colors?: Partial<Record<DeviceType, string>>; /** B53.9: the colour of every wall of a kind, `#rrggbb`; absent is the theme's. `parapet` follows `external`. */ wallColors?: { wall?: string; external?: string; fence?: string }; palette?: string[]; views?: SavedView[]; tempRange?: { min?: number; max?: number; hold?: number }; energy?: HouseEnergy; scenes?: RoomScene[]; floors: Record<string, Floor>; catalog: CatalogEntry[]; available?: AvailableEntity[] }

/** S7.11: the most characters a floor's `trace.src` may hold, the whole data URL: 4 MB. */
export const MAX_TRACE_BYTES = 4 * 1024 * 1024;
/** Opus review 2026-09-25: Home Assistant's websocket takes 4 MiB in one message, and `floorplan_studio/save` sends the
 *  whole layout in one. Save refuses a plan whose JSON is longer than this, and says which floors carry a trace image. */
export const MAX_LAYOUT_BYTES = 3_500_000;
/** S7.11: a raster data URL and nothing else. SVG is left out (it is a document), and the base64 alphabet has no quote,
 *  so a src that passes can go into an attribute as it is. Linear: no nested quantifier. */
export const TRACE_SRC = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]*={0,2}$/;

const isObj = (x: unknown): x is Record<string, any> => typeof x === "object" && x !== null && !Array.isArray(x);
const isEntity = (x: unknown) => typeof x === "string" && x.includes(".");
/** A strict Home Assistant entity id (`domain.object_id`, letters, digits and underscores). The car reads its entities with this one check in `validate`, `migrate` and `carEntities`, so none of them keeps an id the others ignore. */
export const isEntityId = (x: unknown): x is string => typeof x === "string" && /^[a-z0-9_]+\.[a-z0-9_]+$/i.test(x);
/** S40.3: the longest `view` path. */
export const VIEW_MAX = 200;
/** S40.3: a `view` is a path inside Home Assistant: one leading `/` and not `//` (or `/\`, which a browser reads as `//`), no scheme, no whitespace or control character, at most `VIEW_MAX`, and no `.` or `..` segment (a browser folds `/..//evil.com` into `//evil.com`; `%2e` counts as a dot). The card checks it again at tap time. */
export const isViewPath = (x: unknown): x is string => typeof x === "string" && x.length <= VIEW_MAX && /^(?![^?#]*\/(?:\.|%2e){1,2}(?:[/?#]|$))\/(?![/\\])[^\s\\\0-\x1f\x7f-\x9f]*$/i.test(x);
const isPt = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n));

/** cm. No coordinate of a plan lies further than this from the origin (100 km). Past it, a finite number such as 1.7e308 overflows the maths of the 3D camera and draws nothing (S12 review). */
export const COORD_LIMIT = 1e7;
const near = (n: unknown): boolean => typeof n === "number" && Number.isFinite(n) && Math.abs(n) > COORD_LIMIT;
/** Whether any coordinate of a floor lies beyond `COORD_LIMIT`: the outline, every room's and stair's points, wall, door, opening and extra ends, the x and y of a device, furniture or unlinked appliance. Never throws. */
function farCoordinate(f: Record<string, any>): boolean {
  const pt = (p: unknown) => Array.isArray(p) && p.some(near);
  const pts = (l: unknown) => Array.isArray(l) && l.some(pt);
  const list = (k: string): any[] => (Array.isArray(f[k]) ? f[k] : []);
  const at = (o: any) => isObj(o) && (near(o.x) || near(o.y) || pt(o.a) || pt(o.b));
  return pts(f.outline) || list("rooms").some((r) => isObj(r) && pts(r.pts)) || list("stairs").some((s) => isObj(s) && pts(s.pts))
    || ["walls", "doors", "openings", "extras", "devices", "furniture", "unlinked"].some((k) => list(k).some(at));
}

export const ROOM_KINDS: readonly RoomKind[] = ["room", "garden", "pavement", "road", "fill", "terrace", "structure", "zone", "water"];
export const WALL_KINDS: readonly WallKind[] = ["wall", "boundary", "external", "fence", "hedge", "edge", "parapet"];
export const EDGE_KINDS: readonly EdgeKind[] = [...WALL_KINDS, "none"];
export const STAIR_SHAPES: readonly StairShape[] = ["straight", "round"];
export const STAIR_DIRECTIONS: readonly StairDirection[] = ["up", "down", "both"];
export const DOOR_KINDS: readonly DoorKind[] = ["door", "glass", "window", "sealed", "slit", "fullwindow", "open"];
/** S14.3: the least and most a device's effect size (`fx`, percent) may be. Absent reads as 100. */
export const FX_MIN = 25, FX_MAX = 300;
/** S14.3: the types that draw an effect the size scales: a lit lamp's aura, a playing speaker's or media device's waves, a triggered motion or contact sensor's ring. A siren draws rings by its entity's domain (`isSiren`), not by the `siren` type; see there. */
export const FX_TYPES: readonly DeviceType[] = ["light", "speaker", "media", "motion", "contact"];
/** S14.3 (spec item 6): a siren is any device whose entity is in HA's `siren` domain, whatever type the user gave it; while it is on it sends out the loudest rings. */
export const isSiren = (d: { entity?: unknown }): boolean => typeof d.entity === "string" && d.entity.startsWith("siren.");
/** Whether the device draws an effect `fx` can size: the editor offers the field exactly then. */
export const drawsEffect = (d: { type?: unknown; entity?: unknown }): boolean => (FX_TYPES as readonly unknown[]).includes(d.type) || isSiren(d);
/** The effect size as a fraction (1 = the type's own size). A missing or invalid `fx` reads as 1. */
export const fxScale = (d: { fx?: unknown }): number => (typeof d.fx === "number" && Number.isFinite(d.fx) && d.fx >= FX_MIN && d.fx <= FX_MAX ? d.fx / 100 : 1);
export const DEVICE_TYPES: readonly DeviceType[] = ["heater", "light", "switch", "plug", "temp", "humidity", "motion", "contact", "camera", "climate", "ac", "tv", "computer", "media", "cover", "battery", "inverter", "server", "access_point", "lock", "vibration", "other", "boiler", "car", "ups", "printer", "speaker", "person", "radar", "vacuum", "siren", "alarm", "fan", "screen", "power_meter", "air_quality", "smoke"];
/** The types that mean "something moved here": the room's motion border, the icon fade and the card's fade timer all read this one list. A plain occupancy or presence sensor is typed `motion` (ha.ts), so it is in. `person` is not: it says who is home, not that a room is in use. */
export const MOTION_TYPES: readonly DeviceType[] = ["motion", "radar"];
export const FURNITURE_SYMBOLS: readonly FurnitureSymbol[] = ["table", "sofa", "bed", "cabinet", "chair", "sink", "toilet", "shower", "bathtub", "sofa-l", "coffee-table", "bookcase", "buffet", "wardrobe", "dresser", "nightstand", "desk", "armchair", "counter", "stove", "fridge", "dishwasher", "washer", "dryer", "rug", "plant", "treadmill", "barbell-rack", "weight-rack", "chaise-longue", "cube-shelf", "mirror", "mirror-stand", "robot-vacuum", "robot-dock", "tv", "computer", "speaker", "tree", "patio-wood", "patio-concrete", "car", "worktop", "metal-shelf", "worktable", "wash-basin", "boiler", "water-tank", "carport", "awning", "garden-house", "skylight", "chimney", "solar-panel", "roof-vent"];
/** S4.25: the appliance types offered in the Add > Unlinked device menu — a curated subset of DEVICE_TYPES, each with a fixed icon and no linked-entity state. "heatpump" reuses the "ac" icon and colour; there is no separate type for it. */
export const UNLINKED_TYPES: readonly DeviceType[] = ["heater", "ac", "boiler", "battery", "computer", "tv", "car", "server", "ups", "inverter", "speaker", "printer", "light", "fan", "power_meter"];

/** What is wrong with one saved view, as short phrases; empty when it is good. Never throws. `floors` is the layout's floors: a view must name one of its own keys (not `__proto__`, not `constructor`). Shared by `validate` and `migrate`, so a view that migrate keeps is a view validate accepts. */
export function viewProblems(v: unknown, floors: unknown): string[] {
  if (!isObj(v)) return ["is not an object"];
  const out: string[] = [];
  if (!(typeof v.id === "string" && v.id.length >= 1 && v.id.length <= 64)) out.push("id must be text of 1 to 64 characters");
  else if (v.id === "2d" || v.id === "2.5d" || v.id === "3d") out.push("id must not be a view mode (2d, 2.5d, 3d): the card's menu uses those values");
  if (!(typeof v.name === "string" && v.name.length >= 1 && v.name.length <= 60)) out.push("name must be text of 1 to 60 characters");
  if (!(typeof v.floor === "string" && isObj(floors) && Object.prototype.hasOwnProperty.call(floors, v.floor))) out.push("floor must be the key of a floor");
  if (v.mode !== undefined && !(v.mode === "2d" || v.mode === "2.5d" || v.mode === "3d")) out.push("mode must be 2d, 2.5d or 3d");
  if (v.rotation !== undefined && !(typeof v.rotation === "number" && Number.isInteger(v.rotation) && v.rotation >= 0 && v.rotation < 360 && v.rotation % 45 === 0)) out.push("rotation must be a multiple of 45 in [0, 360)");
  if (v.zoom !== undefined && !(typeof v.zoom === "number" && Number.isFinite(v.zoom) && v.zoom >= 1 && v.zoom <= MAX_VIEW_ZOOM)) out.push(`zoom must be a number from 1 to ${MAX_VIEW_ZOOM}`);
  if (v.center !== undefined && !(isPt(v.center) && (v.center as number[]).every((n) => Math.abs(n) <= COORD_LIMIT))) out.push(`center must be two numbers [x, y] within +-${COORD_LIMIT} cm`);
  if ((v.zoom === undefined) !== (v.center === undefined)) out.push("zoom and center come together or not at all");
  return out;
}

/** S42.1: what is wrong with a `tempRange`, as short phrases; empty when it is good. Never throws. `house` is the layout's own (it may carry `hold`); a room's is only `min` and `max`, and `{}` is allowed: it turns the warning off for that room. All in °C, `hold` in minutes. Shared by `validate` and `migrate`, so a range that migrate keeps is a range validate accepts. */
export function tempRangeProblems(v: unknown, house: boolean): string[] {
  if (!isObj(v)) return ["must be an object like { min: 17, max: 26 } (°C)"];
  const out: string[] = [], keys = house ? ["min", "max", "hold"] : ["min", "max"];
  for (const k of Object.keys(v)) if (!keys.includes(k)) out.push(`has an unknown key ${JSON.stringify(k)}; allowed: ${keys.join(", ")}`);
  const get = (k: string) => (Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined);
  const bound = (k: "min" | "max") => {
    const n = get(k);
    if (n === undefined) return;
    if (!(typeof n === "number" && Number.isFinite(n) && n >= -50 && n <= 100)) out.push(`${k} must be a number from -50 to 100 (°C)`);
  };
  bound("min"); bound("max");
  const lo = get("min"), hi = get("max");
  if (typeof lo === "number" && typeof hi === "number" && Number.isFinite(lo) && Number.isFinite(hi) && hi - lo < 1) out.push("max must be at least 1 °C above min");
  const hold = get("hold");
  if (house && hold !== undefined && !(typeof hold === "number" && Number.isInteger(hold) && hold >= 0 && hold <= 120)) out.push("hold must be a whole number of minutes from 0 to 120");
  return out;
}

/** B56.4: what is wrong with `layout.energy`, as short phrases; empty when good. Shared by `validate` and `migrate`. Never throws. */
export function energyProblems(v: unknown): string[] {
  if (!isObj(v)) return ["must be an object like { hide: [\"gas\"], show: \"both\", spark: true }"];
  const out: string[] = [], keys = ["hide", "show", "spark"];
  for (const k of Object.keys(v)) if (!keys.includes(k)) out.push(`has an unknown key ${JSON.stringify(k)}; allowed: ${keys.join(", ")}`);
  const get = (k: string) => (Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined);
  const hide = get("hide");
  if (hide !== undefined) {
    if (!Array.isArray(hide)) out.push("hide must be a list of energy sources");
    else if (hide.some((s) => typeof s !== "string" || !(ENERGY_KINDS as readonly string[]).includes(s)))
      out.push(`hide entries must be one of ${ENERGY_KINDS.join(", ")}`);
    else if (new Set(hide).size !== hide.length) out.push("hide must not repeat a source");
  }
  const show = get("show");
  if (show !== undefined && (typeof show !== "string" || !(ENERGY_SHOWS as readonly string[]).includes(show)))
    out.push(`show must be one of ${ENERGY_SHOWS.join(", ")}`);
  const spark = get("spark");
  if (spark !== undefined && typeof spark !== "boolean") out.push("spark must be true or false");
  return out;
}

/** Checks a v2 layout. Never throws; returns every problem it finds. */
export function validate(x: unknown): { ok: true; layout: Layout } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isObj(x)) return { ok: false, errors: ["layout must be an object"] };
  if (x.version !== 2) errors.push(`version must be 2, got ${String(x.version)}`);
  if (typeof x.north !== "number" || !Number.isFinite(x.north) || x.north < 0 || x.north >= 360) errors.push("north must be a number in [0, 360)");
  if (x.rotate !== undefined && !(typeof x.rotate === "number" && Number.isInteger(x.rotate) && x.rotate >= 0 && x.rotate < 360 && x.rotate % 45 === 0))
    errors.push("rotate must be a multiple of 45 in [0, 360)");
  if (x.palette !== undefined) {
    if (!Array.isArray(x.palette)) errors.push("palette must be a list of colours");
    else if (x.palette.length > MAX_PALETTE) errors.push(`palette holds at most ${MAX_PALETTE} colours`);
    else x.palette.forEach((v: unknown, i: number) => { if (!(typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v))) errors.push(`palette[${i}] must be a colour like #aabbcc`); });
  }
  if (x.colors !== undefined) {
    if (!isObj(x.colors)) errors.push("colors must be an object");
    else for (const [t, v] of Object.entries(x.colors)) {
      if (!(DEVICE_TYPES as readonly string[]).includes(t)) errors.push(`colors.${t}: not a device type`);
      else if (!(typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v))) errors.push(`colors.${t} must be a colour like #aabbcc`);
    }
  }
  if (x.wallColors !== undefined) {
    if (!isObj(x.wallColors)) errors.push("wallColors must be an object");
    else for (const [t, v] of Object.entries(x.wallColors)) {
      if (!(WALL_COLOUR_KEYS as readonly string[]).includes(t)) errors.push(`wallColors.${t}: not one of ${WALL_COLOUR_KEYS.join(", ")}`);
      else if (!(typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v))) errors.push(`wallColors.${t} must be a colour like #aabbcc`);
    }
  }
  if (!isObj(x.floors)) errors.push("floors must be an object");
  if (x.tempRange !== undefined) for (const p of tempRangeProblems(x.tempRange, true)) errors.push(`tempRange ${p}`);
  if (x.energy !== undefined) for (const p of energyProblems(x.energy)) errors.push(`energy ${p}`);
  if (x.views !== undefined) {
    if (!Array.isArray(x.views)) errors.push("views must be a list");
    else if (x.views.length > MAX_VIEWS) errors.push(`views holds at most ${MAX_VIEWS}, found ${x.views.length}; delete some`);
    else {
      const vids = new Set<string>();
      x.views.forEach((v: unknown, i: number) => {
        for (const p of viewProblems(v, x.floors)) errors.push(`views[${i}] ${p}`);
        const id = isObj(v) ? v.id : undefined;
        if (typeof id === "string") { if (vids.has(id)) errors.push(`views[${i}] duplicate id ${id}`); vids.add(id); }
      });
    }
  }
  const validateScenesList = (ownerLabel: string, list: unknown) => {
    const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
    if (!Array.isArray(list)) { errors.push(`${ownerLabel} scenes must be a list`); return; }
    if (list.length > MAX_ROOM_SCENES) { errors.push(`${ownerLabel} scenes holds at most ${MAX_ROOM_SCENES}, found ${list.length}; remove the extra ones`); return; }
    const ids = new Set<string>();
    list.forEach((sc: unknown, k: number) => {
      const w = `${ownerLabel} scenes[${k}]`;
      if (!isObj(sc)) { errors.push(`${w} must be an object`); return; }
      if (typeof sc.id !== "string" || !sc.id) errors.push(`${w} id must be text`);
      else if (ids.has(sc.id)) errors.push(`${w} duplicate id ${sc.id}`);
      else ids.add(sc.id);
      if (typeof sc.name !== "string" || !sc.name.trim()) errors.push(`${w} name must be text`);
      if (sc.animation !== undefined) {
        if (!isObj(sc.animation)) errors.push(`${w} animation must be an object`);
        else {
          if (typeof sc.animation.enabled !== "boolean") errors.push(`${w} animation.enabled must be true or false`);
          if (sc.animation.direction !== "cw" && sc.animation.direction !== "ccw") errors.push(`${w} animation.direction must be cw or ccw`);
          if (!(fin(sc.animation.interval) && sc.animation.interval >= 1 && sc.animation.interval <= 120)) errors.push(`${w} animation.interval must be 1..120`);
          if (sc.animation.transition !== undefined && !(fin(sc.animation.transition) && sc.animation.transition >= 0 && sc.animation.transition <= 60)) errors.push(`${w} animation.transition must be 0..60`);
        }
      }
      if (!Array.isArray(sc.items)) { errors.push(`${w} items must be a list`); return; }
      if (sc.items.length > MAX_SCENE_ITEMS) { errors.push(`${w} items holds at most ${MAX_SCENE_ITEMS}, found ${sc.items.length}`); return; }
      sc.items.forEach((it: unknown, j: number) => {
        const x = `${w} items[${j}]`;
        if (!isObj(it)) { errors.push(`${x} must be an object`); return; }
        if (typeof it.entity !== "string" || !new RegExp(`^(${SCENE_DOMAINS.join("|")})\\.`).test(it.entity)) errors.push(`${x} entity must be a ${SCENE_DOMAINS.join(", ")} id like light.name`);
        if (typeof it.on !== "boolean") errors.push(`${x} on must be true or false`);
        if (it.brightness !== undefined && !(fin(it.brightness) && it.brightness >= 1 && it.brightness <= 100)) errors.push(`${x} brightness must be a number from 1 to 100`);
        if (it.kelvin !== undefined && !(fin(it.kelvin) && it.kelvin >= 1000 && it.kelvin <= 10000)) errors.push(`${x} kelvin must be a number from 1000 to 10000`);
        if (it.hs !== undefined && !(Array.isArray(it.hs) && it.hs.length === 2 && fin(it.hs[0]) && fin(it.hs[1]) && it.hs[0] >= 0 && it.hs[0] <= 360 && it.hs[1] >= 0 && it.hs[1] <= 100)) errors.push(`${x} hs must be [hue 0-360, saturation 0-100]`);
        for (const [f, lo, hi] of [["percentage", 0, 100], ["position", 0, 100], ["tilt", 0, 100], ["transition", 0, 300], ["temperature", 5, 35], ["volume", 0, 100]] as const)
          if (it[f] !== undefined && !(fin(it[f]) && (it[f] as number) >= lo && (it[f] as number) <= hi)) errors.push(`${x} ${f} must be a number from ${lo} to ${hi}`);
        for (const f of ["hvac", "source", "fan_mode", "effect"]) if (it[f] !== undefined && !(typeof it[f] === "string" && it[f] && (it[f] as string).length <= 80)) errors.push(`${x} ${f} must be text of 1 to 80 characters`);
      });
    });
  };
  if (x.scenes !== undefined) validateScenesList("layout", x.scenes);
  const deviceIds = new Set<string>();
  for (const [fname, f] of Object.entries<any>(isObj(x.floors) ? x.floors : {})) {
    if (!isObj(f)) { errors.push(`floor ${fname} must be an object`); continue; }
    const at = `floor ${fname}:`;
    if (f.scenes !== undefined) validateScenesList(at, f.scenes);
    const ids = new Set<string>();
    const seen = (o: any) => {
      if (typeof o.id !== "string" || !o.id) { errors.push(`${at} an object has no id`); return; }
      if (ids.has(o.id)) errors.push(`${at} duplicate id ${o.id}`);
      ids.add(o.id);
    };
    const poly = (label: string, pts: unknown) => {
      if (!Array.isArray(pts) || pts.length < 3) errors.push(`${at} ${label} needs at least 3 points`);
      else if (!pts.every(isPt)) errors.push(`${at} ${label} has a point that is not [x, y] numbers`);
    };
    const oneOf = (label: string, v: unknown, allowed: readonly string[]) => {
      if (typeof v !== "string" || !allowed.includes(v)) errors.push(`${at} ${label} must be one of ${allowed.join(", ")}`);
    };
    const name = (o: any) => { if (typeof o.name !== "string") errors.push(`${at} ${o.id} needs a name (text)`); };
    const optText = (o: any, k: string) => { if (o[k] !== undefined && typeof o[k] !== "string") errors.push(`${at} ${o.id} ${k} must be text`); };
    // Heights: optional, finite, 0 to 1000 cm. `o` is a floor or an item of it; a floor has no id of its own.
    /** B53.9: `wc`/`owc`, a list as long as the polygon, each entry null or a strict #rrggbb. */
    const edgeColours = (label: string, v: unknown, pts: unknown) => {
      if (!Array.isArray(v)) { errors.push(`${label} must be a list of colours or null`); return; }
      const n = Array.isArray(pts) ? pts.length : 0;
      if (v.length !== n) { errors.push(`${label} must have ${n} entries, one per edge`); return; }
      v.forEach((c: unknown, i: number) => { if (c !== null && !(typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c))) errors.push(`${label}[${i}] must be a colour like #aabbcc, or null`); });
    };
    const optHeight = (o: any, k: string) => {
      if (o[k] !== undefined && !(typeof o[k] === "number" && Number.isFinite(o[k]) && o[k] >= 0 && o[k] <= 1000))
        errors.push(`${at} ${o === f ? "" : `${o.id} `}${k} must be a number from 0 to 1000 (cm); leave it out for the default`);
    };
    const each = (k: string, fn: (o: any) => void) => {
      if (!Array.isArray(f[k])) { errors.push(`${at} ${k} must be an array`); return; }
      for (const o of f[k]) {
        if (!isObj(o)) { errors.push(`${at} ${k} has an entry that is not an object`); continue; }
        seen(o);
        fn(o);
      }
    };
    if (f.ha !== undefined && !(typeof f.ha === "string" && f.ha)) errors.push(`${at} ha must be a non-empty text (the HA floor id)`);
    if (f.trace !== undefined) {
      const t = f.trace;
      const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
      if (!isObj(t)) errors.push(`${at} trace must be an object`);
      else {
        // Size first, so a huge string never reaches the pattern.
        if (typeof t.src === "string" && t.src.length > MAX_TRACE_BYTES) errors.push(`${at} trace src is ${(t.src.length / 1048576).toFixed(1)} MB; the limit is 4 MB`);
        else if (typeof t.src !== "string" || !TRACE_SRC.test(t.src)) errors.push(`${at} trace src must be a data:image/png, jpeg or webp URL`);
        for (const k of ["x", "y"]) if (!fin(t[k])) errors.push(`${at} trace ${k} must be a number`);
        if (!(fin(t.w) && t.w > 0)) errors.push(`${at} trace w must be a number above 0`);
        if (!(fin(t.rot) && t.rot >= 0 && t.rot < 360)) errors.push(`${at} trace rot must be a number in [0, 360)`);
        if (!(fin(t.alpha) && t.alpha >= 0 && t.alpha <= 1)) errors.push(`${at} trace alpha must be a number from 0 to 1`);
        if (typeof t.on !== "boolean") errors.push(`${at} trace on must be true or false`);
        if (t.card !== undefined && typeof t.card !== "boolean") errors.push(`${at} trace card must be true or false`);
      }
    }
    optHeight(f, "height"); optHeight(f, "slab");
    if (f.offset !== undefined && !(isPt(f.offset) && f.offset.every((n: number) => Math.abs(n) <= COORD_LIMIT)))
      errors.push(`${at} offset must be two finite numbers [x, y] within +-${COORD_LIMIT} cm; leave it out for [0, 0]`);
    if (f.rotation !== undefined && !(typeof f.rotation === "number" && Number.isFinite(f.rotation) && f.rotation >= -180 && f.rotation <= 180))
      errors.push(`${at} rotation must be a finite number of degrees from -180 to 180; leave it out for 0`);
    if (f.roof !== undefined) {
      const rf = f.roof;
      const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
      if (!isObj(rf) || !(ROOF_SHAPES as readonly unknown[]).includes(rf.shape)) errors.push(`${at} roof.shape must be one of ${ROOF_SHAPES.join(", ")}`);
      else {
        if (rf.pitch !== undefined && !(fin(rf.pitch) && rf.pitch >= 0 && rf.pitch <= 60)) errors.push(`${at} roof.pitch must be 0..60`);
        if (rf.ridge !== undefined && rf.ridge !== 0 && rf.ridge !== 90) errors.push(`${at} roof.ridge must be 0 or 90`);
        if (rf.color !== undefined && !(typeof rf.color === "string" && /^#[0-9a-fA-F]{6}$/.test(rf.color))) errors.push(`${at} roof.color must be #rrggbb`);
        if (rf.overhang !== undefined && !(fin(rf.overhang) && rf.overhang >= 0 && rf.overhang <= 150)) errors.push(`${at} roof.overhang must be 0..150`);
        if (rf.wallHeight !== undefined && !(fin(rf.wallHeight) && rf.wallHeight >= 0 && rf.wallHeight <= 250)) errors.push(`${at} roof.wallHeight must be 0..250`);
        if (rf.ridgeHeight !== undefined && !(fin(rf.ridgeHeight) && rf.ridgeHeight >= 20 && rf.ridgeHeight <= 500)) errors.push(`${at} roof.ridgeHeight must be 20..500`);
        if (rf.showCover !== undefined && typeof rf.showCover !== "boolean") errors.push(`${at} roof.showCover must be true or false`);
        if (rf.ridges !== undefined) {
          if (!Array.isArray(rf.ridges) || rf.ridges.length > 100) errors.push(`${at} roof.ridges must be an array of at most 100 segments`);
          else if (!rf.ridges.every((s) => isObj(s) && isPt(s.a) && isPt(s.b) && (s.h === undefined || (fin(s.h) && s.h >= 20 && s.h <= 500)))) errors.push(`${at} roof.ridges entries need a, b points and optional h (20..500)`);
        }
        if (rf.hips !== undefined) {
          if (!Array.isArray(rf.hips) || rf.hips.length > 200) errors.push(`${at} roof.hips must be an array of at most 200 segments`);
          else if (!rf.hips.every((s) => isObj(s) && isPt(s.a) && isPt(s.b))) errors.push(`${at} roof.hips entries need a, b points`);
        }
        if (rf.ridgePts !== undefined) {
          if (!Array.isArray(rf.ridgePts) || rf.ridgePts.length > 100 || !rf.ridgePts.every(isPt)) errors.push(`${at} roof.ridgePts must be an array of at most 100 [x, y] points`);
        }
        if (rf.ridgeEdges !== undefined) {
          const n = Array.isArray(rf.ridgePts) ? rf.ridgePts.length : 0;
          if (!Array.isArray(rf.ridgeEdges) || rf.ridgeEdges.length > 150 || !rf.ridgeEdges.every((e) => Array.isArray(e) && e.length === 2 && Number.isInteger(e[0]) && Number.isInteger(e[1]) && e[0] >= 0 && e[0] < n && e[1] >= 0 && e[1] < n && e[0] !== e[1]))
            errors.push(`${at} roof.ridgeEdges must be [i, j] index pairs into roof.ridgePts`);
        }
        if (rf.hipPts !== undefined) {
          if (!Array.isArray(rf.hipPts) || rf.hipPts.length > 200 || !rf.hipPts.every(isPt)) errors.push(`${at} roof.hipPts must be an array of at most 200 [x, y] points`);
        }
      }
    }
    if (farCoordinate(f)) errors.push(`${at} a coordinate lies further than ${COORD_LIMIT} cm (100 km) from the origin; keep every point within +-${COORD_LIMIT} cm`);
    poly("outline", f.outline);
    // S1.52: owk is optional (migrate fills it), but once present it must match the outline point by point.
    if (f.owk !== undefined) {
      if (!Array.isArray(f.outline) || !Array.isArray(f.owk) || f.owk.length !== f.outline.length) errors.push(`${at} owk must have ${Array.isArray(f.outline) ? f.outline.length : 0} entries`);
      else if (f.owk.some((k: unknown) => typeof k !== "string" || !EDGE_KINDS.includes(k as EdgeKind))) errors.push(`${at} owk entries must be one of ${EDGE_KINDS.join(", ")}`);
    }
    if (f.owc !== undefined) edgeColours(`${at} owc`, f.owc, f.outline);
    // `domains` (S11.1): when given, the id must also start with one of them; `max`: a count cap.
    const entityList = (o: any, k: string, label: string, domains?: string[], max?: number, strict = false) => {
      if (o[k] === undefined) return;
      if (!Array.isArray(o[k])) { errors.push(`${at} ${o.id} ${k} must be a list of entity ids`); return; }
      if (max !== undefined && o[k].length > max) { errors.push(`${at} ${o.id} ${k} holds at most ${max} entities, found ${o[k].length}; remove the extra ones`); return; }
      o[k].forEach((v: unknown, i: number) => { if (!(strict ? isEntityId(v) : isEntity(v)) || (domains && !domains.some((d) => (v as string).startsWith(`${d}.`)))) errors.push(`${at} ${o.id} ${k}[${i}] must be an entity id like ${label}`); });
    };
    each("rooms", (r) => {
      poly(`${r.id} pts`, r.pts);
      name(r); // migrate turns a missing name into "", so a name that is still not text is a bad file
      oneOf(`${r.id} kind`, r.kind, ROOM_KINDS);
      optHeight(r, "height");
      if (r.tempRange !== undefined) for (const p of tempRangeProblems(r.tempRange, false)) errors.push(`${at} ${r.id}${typeof r.name === "string" && r.name ? ` (${r.name})` : ""} tempRange ${p}`);
      if (r.color !== undefined && !(typeof r.color === "string" && /^#[0-9a-fA-F]{6}$/.test(r.color)))
        errors.push(`${at} ${r.id} color must be a colour like #aabbcc`);
      if (r.texture !== undefined && !TEXTURE_IDS.includes(r.texture as string)) errors.push(`${at} ${r.id} texture must be one of ${TEXTURE_IDS.join(", ")}`);
      if (r.textureRot !== undefined && !(typeof r.textureRot === "number" && Number.isFinite(r.textureRot) && r.textureRot >= 0 && r.textureRot < 360))
        errors.push(`${at} ${r.id} textureRot must be a number in [0, 360)`);
      if (r.textureScale !== undefined && !(typeof r.textureScale === "number" && Number.isFinite(r.textureScale) && r.textureScale >= 0.25 && r.textureScale <= 2))
        errors.push(`${at} ${r.id} textureScale must be a number from 0.25 to 2`);
      if (typeof r.area !== "string") errors.push(`${at} ${r.id} area must be text (empty for a custom shape)`);
      if (r.entity !== undefined && !isEntity(r.entity)) errors.push(`${at} ${r.id} entity must be an entity id like sensor.name`);
      if (r.free !== undefined && typeof r.free !== "boolean") errors.push(`${at} ${r.id} free must be true or false`);
      entityList(r, "temps", "sensor.name", ["sensor"], MAX_ROOM_SENSORS);
      entityList(r, "humidity", "sensor.name", ["sensor"], MAX_ROOM_SENSORS);
      entityList(r, "motion", "binary_sensor.name", ["binary_sensor", "group"], MAX_ROOM_SENSORS); // a group is a motion group (ha.ts isMotionGroup)
      entityList(r, "power", "sensor.name", ["sensor"], MAX_ROOM_SENSORS);
      entityList(r, "water", "sensor.name", ["sensor"], MAX_ROOM_SENSORS);
      entityList(r, "airQuality", "sensor.name", ["sensor", "binary_sensor"], MAX_ROOM_SENSORS);
      entityList(r, "smoke", "binary_sensor.name", ["binary_sensor", "sensor"], MAX_ROOM_SENSORS);
      if (r.badges !== undefined) { const why = roomBadgesProblem(r.badges); if (why) errors.push(`${at} ${r.id} badges ${why}`); }
      if (r.roof !== undefined) { const why = roomRoofProblem(r.roof, Array.isArray(r.pts) ? r.pts.length : undefined); if (why) errors.push(`${at} ${r.id} roof ${why}`); }
      entityList(r, "haScenes", "scene.name", ["scene"], MAX_ROOM_SCENES * 4);
      if (r.scenes !== undefined) validateScenesList(`${at} ${r.id}`, r.scenes);
      if (Array.isArray(r.pts) && r.pts.length >= 3 && (!Array.isArray(r.wk) || r.wk.length !== r.pts.length))
        errors.push(`${at} ${r.id} wk must have ${r.pts.length} entries`);
      else if (Array.isArray(r.wk)) {
        if (r.wk.some((k: unknown) => typeof k !== "string" || !EDGE_KINDS.includes(k as EdgeKind)))
          errors.push(`${at} ${r.id} wk entries must be one of ${EDGE_KINDS.join(", ")}`);
        else if (r.kind === "zone" && r.wk.some((k: unknown) => k !== "boundary"))
          errors.push(`${at} ${r.id} is a zone and cannot have a wall edge: every wk entry must be boundary`);
      }
      if (r.wc !== undefined) edgeColours(`${at} ${r.id} wc`, r.wc, r.pts);
    });
    each("walls", (w) => {
      oneOf(`${w.id} kind`, w.kind, WALL_KINDS);
      optHeight(w, "height");
      if (w.color !== undefined && !(typeof w.color === "string" && /^#[0-9a-fA-F]{6}$/.test(w.color))) errors.push(`${at} ${w.id} color must be a colour like #aabbcc`);
      if (!isPt(w.a) || !isPt(w.b)) errors.push(`${at} ${w.id} needs points a and b`);
      if (w.locked !== undefined && typeof w.locked !== "boolean") errors.push(`${at} ${w.id} locked must be true or false`);
    });
    each("stairs", (s) => {
      name(s); poly(`${s.id} pts`, s.pts);
      if (s.color !== undefined && !(typeof s.color === "string" && /^#[0-9a-fA-F]{6}$/.test(s.color))) errors.push(`${at} ${s.id} color must be a colour like #aabbcc`);
      if (s.texture !== undefined && !TEXTURE_IDS.includes(s.texture as string)) errors.push(`${at} ${s.id} texture must be one of ${TEXTURE_IDS.join(", ")}`);
      if (s.textureRot !== undefined && !(typeof s.textureRot === "number" && Number.isFinite(s.textureRot) && s.textureRot >= 0 && s.textureRot < 360))
        errors.push(`${at} ${s.id} textureRot must be a number in [0, 360)`);
      if (s.textureScale !== undefined && !(typeof s.textureScale === "number" && Number.isFinite(s.textureScale) && s.textureScale >= 0.25 && s.textureScale <= 2))
        errors.push(`${at} ${s.id} textureScale must be a number from 0.25 to 2`);
      oneOf(`${s.id} shape`, s.shape, STAIR_SHAPES);
      if (s.direction !== undefined && !STAIR_DIRECTIONS.includes(s.direction)) errors.push(`${at} ${s.id} direction must be one of ${STAIR_DIRECTIONS.join(", ")}; leave it out for Auto`);
      if (!Number.isInteger(s.steps) || s.steps < 2 || s.steps > 40) errors.push(`${at} ${s.id} steps must be a whole number from 2 to 40`);
      if (!(typeof s.rot === "number" && Number.isFinite(s.rot) && s.rot >= 0 && s.rot < 360)) errors.push(`${at} ${s.id} rot must be a number in [0, 360)`);
      const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
      if (s.shape === "round") {
        if (!fin(s.dia) || s.dia < 40) errors.push(`${at} ${s.id} dia must be a number of at least 40`);
        else if (!fin(s.inner) || s.inner < 0 || s.inner > s.dia - 40) errors.push(`${at} ${s.id} inner must be a number from 0 to dia - 40`);
      } else if (s.shape === "straight") {
        if (s.dia !== undefined) errors.push(`${at} ${s.id} dia is only for a round stair`);
        if (s.inner !== undefined) errors.push(`${at} ${s.id} inner is only for a round stair`);
      }
    });
    each("doors", (d) => {
      name(d);
      oneOf(`${d.id} kind`, d.kind, DOOR_KINDS);
      optHeight(d, "height"); optHeight(d, "sill");
      if (!isPt(d.a) || !isPt(d.b)) errors.push(`${at} ${d.id} needs points a and b`);
      entityList(d, "sensors", "binary_sensor.name");
      entityList(d, "vibration", "binary_sensor.name");
      entityList(d, "locks", "lock.name");
      // `cover` is not restricted to a glass door or a window: a plain door's roller shutter or garage opener is
      // a cover entity too (the demo's "Garage door" is `kind: "door"` with a `cover`). S4.24's electric curtain
      // dropdown reuses this same field, just offered on every door kind, same as before.
      if (d.cover !== undefined && !isEntity(d.cover)) errors.push(`${at} ${d.id} cover must be an entity id like cover.name`);
      if (d.locked !== undefined && typeof d.locked !== "boolean") errors.push(`${at} ${d.id} locked must be true or false`);
    });
    each("openings", (o) => {
      optHeight(o, "height"); optHeight(o, "sill");
      if (!isPt(o.a) || !isPt(o.b)) errors.push(`${at} ${o.id} needs points a and b`);
      if (o.locked !== undefined && typeof o.locked !== "boolean") errors.push(`${at} ${o.id} locked must be true or false`);
    });
    each("extras", (o) => { name(o); if (!isPt(o.a) || !isPt(o.b)) errors.push(`${at} ${o.id} needs points a and b`); });
    each("devices", (d) => {
      oneOf(`${d.id} type`, d.type, DEVICE_TYPES);
      optText(d, "name");
      optHeight(d, "z");
      if (d.locked !== undefined && typeof d.locked !== "boolean") errors.push(`${at} ${d.id} locked must be true or false`);
      // B53.8: the solid it draws. A getter that throws is a bad body, not a crash. A bar (a heater drawn from a to b) has a length and
      // no point: it can be a radiator or nothing. A point has no length to give a radiator.
      let body: unknown;
      try { body = d.body; } catch { body = null; }
      if (body !== undefined) {
        if (typeof body !== "string" || !(DEVICE_BODIES as readonly string[]).includes(body)) errors.push(`${at} ${d.id} body must be one of ${DEVICE_BODIES.join(", ")}; leave it out for the type's own`);
        else if (isPt(d.a) && isPt(d.b) && body !== "radiator" && body !== "none") errors.push(`${at} ${d.id} is drawn as a bar, so its body must be radiator or none`);
        else if (body === "radiator" && !(isPt(d.a) && isPt(d.b))) errors.push(`${at} ${d.id} body radiator needs a device drawn as a bar (a and b); this one is a point`);
      }
      let view: unknown;
      try { view = d.view; } catch { view = null; } // a getter that throws is a bad view, not a crash
      if (view !== undefined && !isViewPath(view)) errors.push(`${at} ${d.id} view must be a path inside Home Assistant that starts with one /, like /lovelace/terrace (no //, no spaces, 200 at most)`);
      if (d.entity !== "" && !isEntity(d.entity)) errors.push(`${at} ${d.id} entity must be an entity id like light.name`);
      if (!(typeof d.x === "number" && Number.isFinite(d.x) && typeof d.y === "number" && Number.isFinite(d.y)) && !(isPt(d.a) && isPt(d.b)))
        errors.push(`${at} ${d.id} needs x and y, or a and b`);
      if (d.rot !== undefined && !(typeof d.rot === "number" && Number.isFinite(d.rot) && d.rot >= 0 && d.rot < 360))
        errors.push(`${at} ${d.id} rot must be a number in [0, 360)`);
      if (typeof d.id === "string") {
        if (deviceIds.has(d.id)) errors.push(`duplicate device id ${d.id}`);
        deviceIds.add(d.id);
      }
      if (d.bound !== undefined) {
        if (!isEntity(d.bound)) errors.push(`${at} ${d.id} bound must be an entity id like switch.name`);
        else {
          if (d.type !== "light") errors.push(`${at} ${d.id} bound is only allowed on a light`);
          if (d.bound === d.entity) errors.push(`${at} ${d.id} bound must differ from entity`);
        }
      }
      if (d.vacuumMap !== undefined) {
        if (d.type !== "vacuum") errors.push(`${at} ${d.id} vacuumMap is only allowed on a vacuum`);
        else { const why = vacuumMapProblem(d.vacuumMap); if (why) errors.push(`${at} ${d.id} vacuumMap ${why}`); }
      }
      for (const [k, ok, msg] of [["underfloor", d.type === "climate" || d.type === "heater", "climate or heater"], ["whiteOnly", d.type === "light", "light"]] as const) {
        const v = (d as Record<string, unknown>)[k];
        if (v !== undefined) {
          if (v !== true) errors.push(`${at} ${d.id} ${k} must be true`);
          else if (!ok) errors.push(`${at} ${d.id} ${k} is only allowed on a ${msg}`);
        }
      }
      if (d.lamp !== undefined) {
        if (d.type !== "light") errors.push(`${at} ${d.id} lamp is only allowed on a light`);
        else if (!isObj(d.lamp) || !(LAMP_KINDS as readonly unknown[]).includes(d.lamp.kind)) errors.push(`${at} ${d.id} lamp.kind must be one of ${LAMP_KINDS.join(",")}`);
        else {
          const b = LAMP_BOUNDS[d.lamp.kind as LampKind] as Record<string, readonly [number, number] | undefined>;
          for (const [k, v] of Object.entries(d.lamp)) {
            if (k === "kind" || v === undefined) continue;
            if (k === "color") { if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) errors.push(`${at} ${d.id} lamp.color must be #rrggbb`); continue; }
            if (k === "autoNight") { if (v !== true) errors.push(`${at} ${d.id} lamp.autoNight must be true`); continue; }
            const r = b[k];
            if (!r) errors.push(`${at} ${d.id} lamp.${k} invalid for ${d.lamp.kind}`);
            else if (typeof v !== "number" || !Number.isFinite(v) || v < r[0] || v > r[1]) errors.push(`${at} ${d.id} lamp.${k} must be ${r[0]}..${r[1]}`);
          }
        }
      }
      let icon: unknown;
      try { icon = d.icon; } catch { icon = null; }
      if (icon !== undefined) {
        if (d.type !== "other" || typeof icon !== "string" || !(OTHER_ICONS as readonly string[]).includes(icon))
          errors.push(`${at} ${d.id} icon must be "value" and is only allowed on type "other"`);
      }
      // S14.3: the effect size, a percent of the type's own ring, aura or wave. Optional; absent is 100.
      if (d.fx !== undefined && !(typeof d.fx === "number" && Number.isFinite(d.fx) && d.fx >= FX_MIN && d.fx <= FX_MAX))
        errors.push(`${at} ${d.id} fx must be a number from ${FX_MIN} to ${FX_MAX} (percent); leave it out for 100`);
      if (d.motion !== undefined) {
        if (!isEntity(d.motion)) errors.push(`${at} ${d.id} motion must be an entity id like binary_sensor.name`);
        else {
          if (d.type !== "light") errors.push(`${at} ${d.id} motion is only allowed on a light`);
          if (d.motion === d.entity) errors.push(`${at} ${d.id} motion must differ from entity`);
        }
      }
      if (d.power !== undefined) {
        if (!isEntity(d.power)) errors.push(`${at} ${d.id} power must be an entity id like sensor.name`);
        else {
          if (d.type !== "plug") errors.push(`${at} ${d.id} power is only allowed on a plug`);
          if (d.power === d.entity) errors.push(`${at} ${d.id} power must differ from entity`);
        }
      }
      if (d.trvs !== undefined || d.tempSensors !== undefined) {
        entityList(d, "trvs", "climate.name");
        entityList(d, "tempSensors", "sensor.name");
        if (d.type !== "heater") errors.push(`${at} ${d.id} trvs/tempSensors are only allowed on a heater`);
      }
      if (d.linked !== undefined) {
        entityList(d, "linked", "climate.name");
        if (d.type !== "ac") errors.push(`${at} ${d.id} linked is only allowed on an ac`);
      }
      if (d.airSensors !== undefined) {
        entityList(d, "airSensors", "sensor.name", ["sensor", "binary_sensor"], MAX_ROOM_SENSORS);
        if (d.type !== "air_quality") errors.push(`${at} ${d.id} airSensors is only allowed on an air_quality sensor`);
      }
      if (d.room !== undefined) {
        if (!isEntity(d.room)) errors.push(`${at} ${d.id} room must be an entity id like sensor.name`);
        else {
          if (d.type !== "person") errors.push(`${at} ${d.id} room is only allowed on a person`);
          if (d.room === d.entity) errors.push(`${at} ${d.id} room must differ from entity: it names the sensor that says which room the person is in`);
        }
      }
      if (d.targets !== undefined) {
        if (!Array.isArray(d.targets)) errors.push(`${at} ${d.id} targets must be a list of {x, y} entity pairs`);
        else d.targets.forEach((tg: unknown, i: number) => {
          if (!tg || typeof tg !== "object" || !isEntity((tg as any).x) || !isEntity((tg as any).y))
            errors.push(`${at} ${d.id} targets[${i}] must be {x, y}, each an entity id like sensor.name`);
        });
        if (d.type !== "radar") errors.push(`${at} ${d.id} targets is only allowed on a radar`);
      }
    });
    each("furniture", (m) => {
      oneOf(`${m.id} symbol`, m.symbol, FURNITURE_SYMBOLS);
      optHeight(m, "height");
      optHeight(m, "z");
      optText(m, "name");
      if (m.entity !== undefined && !(strictEntity(m.symbol) ? isEntityId(m.entity) : isEntity(m.entity))) errors.push(`${at} ${m.id} entity must be an entity id like sensor.name${strictEntity(m.symbol) ? " (letters, digits and underscores, one dot)" : ""}`);
      for (const k of ["x", "y", "rot", "w", "h"]) if (typeof m[k] !== "number" || !Number.isFinite(m[k])) errors.push(`${at} ${m.id} ${k} must be a number`);
      // S1.51: a piece of furniture is never smaller than 5 cm or bigger than 2000 cm on a side.
      for (const k of ["w", "h"] as const) if (typeof m[k] === "number" && Number.isFinite(m[k]) && (m[k] < 5 || m[k] > 2000)) errors.push(`${at} ${m.id} ${k} must be between 5 and 2000`);
      if (m.locked !== undefined && typeof m.locked !== "boolean") errors.push(`${at} ${m.id} locked must be true or false`);
      // B53.2: `mirror` flips the L sofa and nothing else.
      if (m.mirror !== undefined) {
        if (m.symbol !== "sofa-l") errors.push(`${at} ${m.id} mirror is only allowed on a sofa-l`);
        else if (m.mirror !== true) errors.push(`${at} ${m.id} mirror must be true; leave it out for the chaise on the left`);
      }
      // B54.1: a worktop is its `pts`; nothing else carries them.
      if (m.symbol === "worktop") { const why = worktopPtsProblem(m.pts); if (why) errors.push(`${at} ${m.id} pts ${why}`); }
      else if (m.pts !== undefined) errors.push(`${at} ${m.id} pts is only allowed on a worktop`);
      // S35.1: the car keys. `includes` on a list, so `__proto__` or `constructor` never match.
      if (m.model !== undefined && m.symbol !== "car") errors.push(`${at} ${m.id} model is only allowed on a car`);
      if (m.attached !== undefined && !isLinkable(m.symbol)) errors.push(`${at} ${m.id} attached is only allowed on a linked piece (a car, a plant, a tv, a speaker, a computer, an appliance, a treadmill or a robot)`);
      // B53.11: a plant's threshold.
      if (m.minMoisture !== undefined && (m.symbol !== "plant" ? (errors.push(`${at} ${m.id} minMoisture is only allowed on a plant`), false) : !validMinMoisture(m.minMoisture))) errors.push(`${at} ${m.id} minMoisture must be a whole percent from 1 to 99`);
      // B53.4: paint. A car keeps its own `color` (checked below) and takes no texture; a tree is not a block to paint.
      for (const k of ["texture", "textureRot", "textureScale"]) if (m[k] !== undefined && m.symbol === "car") errors.push(`${at} ${m.id} ${k} is not allowed on a car; its colour is its body paint`);
      if (m.symbol === "tree" || m.symbol === "mirror" || m.symbol === "mirror-stand") { for (const k of ["color", "texture", "textureRot", "textureScale"]) if (m[k] !== undefined) errors.push(`${at} ${m.id} ${k} is not allowed on a ${m.symbol === "tree" ? "tree; a tree" : "mirror; a mirror"} takes no paint`); }
      else if (m.symbol !== "car") {
        if (m.color !== undefined && !(typeof m.color === "string" && /^#[0-9a-fA-F]{6}$/.test(m.color))) errors.push(`${at} ${m.id} color must be a colour like #aabbcc`);
        if (m.texture !== undefined && !TEXTURE_IDS.includes(m.texture as string)) errors.push(`${at} ${m.id} texture must be one of ${TEXTURE_IDS.join(", ")}`);
        if (m.textureRot !== undefined && !(typeof m.textureRot === "number" && Number.isFinite(m.textureRot) && m.textureRot >= 0 && m.textureRot < 360)) errors.push(`${at} ${m.id} textureRot must be a number in [0, 360)`);
        if (m.textureScale !== undefined && !(typeof m.textureScale === "number" && Number.isFinite(m.textureScale) && m.textureScale >= 0.25 && m.textureScale <= 2)) errors.push(`${at} ${m.id} textureScale must be a number from 0.25 to 2`);
        for (const k of ["textureRot", "textureScale"]) if (m[k] !== undefined && m.texture === undefined) errors.push(`${at} ${m.id} ${k} needs a texture`);
      }
      if (isLinkable(m.symbol)) {
        if (m.symbol === "car" && m.model !== undefined && !CAR_MODELS.includes(m.model)) errors.push(`${at} ${m.id} model must be one of ${CAR_MODELS.join(", ")}; leave it out for a sedan`);
        if (m.symbol === "car" && m.color !== undefined && !(typeof m.color === "string" && /^#[0-9a-fA-F]{6}$/.test(m.color))) errors.push(`${at} ${m.id} color must be a colour like #aabbcc`);
        entityList(m, "attached", "sensor.name", undefined, MAX_CAR_ATTACHED, true);
        if (Array.isArray(m.attached) && new Set(m.attached).size !== m.attached.length) errors.push(`${at} ${m.id} attached lists an entity twice; remove the repeat`);
      }
    });
    each("unlinked", (u) => {
      oneOf(`${u.id} type`, u.type, DEVICE_TYPES);
      optText(u, "name");
      optHeight(u, "height");
      if (!(typeof u.x === "number" && Number.isFinite(u.x)) || !(typeof u.y === "number" && Number.isFinite(u.y))) errors.push(`${at} ${u.id} needs x and y`);
      if (!(typeof u.rot === "number" && Number.isFinite(u.rot) && u.rot >= 0 && u.rot < 360)) errors.push(`${at} ${u.id} rot must be a number in [0, 360)`);
      if (!(typeof u.scale === "number" && Number.isFinite(u.scale) && u.scale >= 0.25 && u.scale <= 4)) errors.push(`${at} ${u.id} scale must be a number from 0.25 to 4`);
      if (u.color !== undefined && !(typeof u.color === "string" && /^#[0-9a-fA-F]{6}$/.test(u.color))) errors.push(`${at} ${u.id} color must be a colour like #aabbcc`);
      entityList(u, "attached", "light.name");
      if (u.locked !== undefined && typeof u.locked !== "boolean") errors.push(`${at} ${u.id} locked must be true or false`);
    });
  }
  return errors.length ? { ok: false, errors } : { ok: true, layout: x as unknown as Layout };
}

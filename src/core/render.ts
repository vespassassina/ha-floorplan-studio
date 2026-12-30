import { DEVICE_ICONS, DEVICE_TYPE_LABELS, FURNITURE, VALUE_ICON } from "./icons";
import { dist, edgeKindsNear, stairSteps } from "./geometry";
import { stairMarks } from "./stair-marks";
import { playerOf } from "./attachments";
import { resolveStairDirection, type FloorsAround } from "./stairs";
import { COORD_LIMIT, DEVICE_TYPES, drawsEffect, fxScale, isSiren, MAX_TRACE_BYTES, MOTION_TYPES, TRACE_SRC } from "./schema";
import { furniturePaintLook, furniturePatterns } from "./furniture-paint";
import { TEXTURE_IDS, texturePatterns, texturePatternId, normTextureRot, normTextureScale } from "./textures";
import { rolesToTokens } from "./theme-roles";
import { heatColour, inkFor, mixSrgb, themeExtras } from "./ink";
import { esc, num, pts, tag } from "./fmt";
import { placePoint } from "./floor-stack";
import { treeShadeSvg } from "./tree";
import { coverActive } from "./cover";
import { doorStateOf } from "./door-state";
import { heatRange, plugThreshold, powerHeat, wattsOf } from "./power";
import { meanReading } from "./readings";
import { roomHeat, type HeatKind } from "./heat";
import { thumbBox, thumbUrl, type CamThumbOpts } from "./camera-thumb";
import { badges } from "./rollup";
import { roomBadges } from "./room-badges";
import { carStatus } from "./car-status";
import { linkedStatus, linkLook, linkOn, type LinkLook } from "./link";
import { carLook, carTop, type CarLook } from "./car";
import { attentionDevices, type AttentionSource } from "./attention";
import { isAirQualityBad, isSmokeDetected, roomHazards } from "./air-quality";
import { wingRoofGeometry } from "./roof-wing";
import { resolvedRoofLines } from "./roof-graph";
import { vacuumLiveAt } from "./vacuum-map";
// S24.R: the one rule for what Layers leaves out; the Studio's pick asks it too.
import { devsHave, layerHides, type LayerId, type PlanSel } from "./layers";
import type { DetailLevel } from "./detail";
import { wallColourMap, wallColourVars, wallEdgeKey } from "./wall-colour";
import { DARKEN_PCT, mirrored } from "./furniture-blocks";
import { symbolOf, worktopFrame, worktopPts } from "./polygon";
import { bodyOf, bodyAir, bodyFlat, bodyWind, STEM_MIN_Z, turnAbout, furnitureLinked, furnitureCls, furnitureMode, pieceDevice, deviceSolid, furnitureSolid, stairSolids, tallestDrawn, unlinkedSolid, wallSolids, wallsModeOf, collectWalls, shadeMarkup, type Proj, type Solid, type WallsMode } from "./solids";
import { deviceZ, edgeHeight, floorHeight, roomHeight, wallHeight } from "./heights";
import type { Device, DeviceType, EdgeKind, Floor, Furniture, LampKind, LampSpec, Layout, Pt, RoomKind, Stairs } from "./schema";
export type { LampKind, LampSpec };

export interface LampRenderer {
  aura(ctx: { kind: LampKind; c: readonly [number, number]; rot: number; scale: number; reach: number; lamp: LampSpec; style: string; clip: string; defs: Set<string>; out: string[] }): void;
  icon(ctx: { kind: LampKind; k: number; lamp: LampSpec }): string;
}

export interface StateOverlay { [entityId: string]: { state: string; attributes: Record<string, unknown>; last_changed: string } }
/** S38.8: the type in a device's `<title>`: its id, or, when the host translates, the label's translation (`DEVICE_TYPE_LABELS`, whose
 *  texts are catalogue keys). A type that is not one of ours, from a layout we did not write, stays as it is. Escaped by the caller. */
function typeName(type: unknown, tr?: (en: string) => string): string {
  const id = String(type);
  return tr && Object.hasOwn(DEVICE_TYPE_LABELS, id) ? tr(DEVICE_TYPE_LABELS[id as DeviceType]) : id;
}
export interface RenderOpts {
  /** G9: the host's text for a sensor reading (display precision and unit). Omitted, or returning nothing, the plan prints the raw state and its unit. A non-number still reads "–". */
  formatState?: (entity: string) => string | undefined;
  /** S11.3: the room the card has picked (its left panel shows it); drawn with an outline, class `picked`. The editor draws its own selection in an overlay and never passes this. */
  selectedRoom?: number;
  scale: number; selection?: PlanSel | null; showNames?: boolean;
  /** S38.8: the host's translator for the type names in a device's `<title>` (`t` in the card). Omitted (the Studio), the title keeps the type id, in English. */
  tr?: (en: string) => string;
  /** S24.6: the families not drawn (`layers.ts`): their devices, unlinked appliances and, for "furniture", every piece.
   *  What `selection` or `keep` names is drawn anyway. Omitted or empty, everything is drawn, byte for byte as before. */
  hiddenLayers?: readonly LayerId[];
  /** S25.2: how much of the plan the viewer's zoom shows (`detailLevel`). Written as `data-detail` on the plan root; the stylesheet does the hiding. Omitted, nothing is written and the plan is whole, as before; anything but the three names is omitted. */
  detail?: DetailLevel;
  /** The card's `attention()` result (run with HA's entity registry) and the key of this floor. The needs-attention dots and the room badges read it, so they match the Overview; omitted (the editor), they run the rule on this floor without a registry. */
  attention?: AttentionSource;
  /** S24.6: one more thing drawn even when its layer is hidden: the editor's selection, which it does not pass as `selection` for furniture and unlinked items. */
  keep?: { t: string; i: number } | null;
  /** S23.2: screen pixels per plan unit, when the host knows it (the card measures its own plan). Then no name draws
   *  under `NAME_MIN_PX` and, with it, no device disc under 28 px. Omitted (the editor, whose `scale` is already its
   *  zoom), nothing changes. */
  px?: number;
  /** S25.4: the view's zoom over the whole floor at fit (1 = fit; the card's fit width over the width on show). A label
   *  keeps the on-screen size and offset it has at fit, so its plan size is divided by this; icons and discs keep
   *  growing with the view. Omitted, 1, or not a finite number above 0: nothing changes, byte for byte. The editor
   *  never passes it: its `scale` is already the live view scale. */
  zoom?: number;
  /** S23 review S3: the part of the drawing, in its on-screen frame (the view box's own units), a room name, its tag and
   *  its leader may use: the card passes its fit box less the strip its controls cover. A candidate that leaves it is
   *  rejected. Omitted (the editor), nothing changes. */
  bounds?: { x: number; y: number; w: number; h: number };
  state?: StateOverlay; now?: number; fade?: number; roomGlow?: boolean; editor?: boolean; /** S29.9: false leaves out the editor's corner handles (Align mode is read-only); absent is as before. */ handles?: boolean;
  /** S27.5: the floor below, drawn over the room fills and stairs and under walls, names and devices as faint lines (`g.ghost`: the outline, room edges, walls and stairs; no fill, text, device or hit target), every point placed by `placePoint({ turn, shift })` (`floorPlace`; `turn` in degrees clockwise, absent is 0, so a ghost without a turn is drawn exactly as before; a `turn` that is not a finite number within -360..360 draws nothing). Omitted, or junk (not a floor, a shift that is not two finite numbers within `COORD_LIMIT`), nothing is drawn and the markup is byte for byte as before. */
  ghost?: { floor: Floor; shift: Pt; turn?: number };
  /** S133: when true, hides 2D device icons/labels while keeping device meshes and effects (cones, room glow) visible. */
  hideDeviceIcons?: boolean;
  /** S142: optional in-memory live trail cache for vacuums whose camera entity exposes no `path` array. */
  vacTrails?: Map<string, Pt[]>;
  /** S132: the floor above, drawn as faint ghost lines under the current floor's walls, names, and devices. */
  ghostAbove?: { floor: Floor; shift: Pt; turn?: number };
  /** S62: optional lazy-loaded lamp renderer for devices with `d.lamp`. */
  lampLib?: LampRenderer;
  /** Turns the whole drawing by `deg` (clockwise) about `pivot`; names, values and icons are turned back so they stay upright. */
  rotate?: { deg: number; pivot: Pt };
  /** `layout.colors`: a colour per device type, set as `--fp-dev-<type>` on a group round the drawing. */
  colors?: Layout["colors"];
  /** B53.9 `layout.wallColors`: the colour of every wall of a kind, set on the same group as `--fp-wall`, `--fp-wall-external` and `--fp-wall-fence`. Omitted: the theme's. */
  wallColors?: Layout["wallColors"];
  /** Names this plan's theme, regardless of its host's; omitted inherits the host's, and with no host theme at all the plan is blueprint. Nothing else in core reads it. */
  theme?: Theme;
  /** With `theme: "ha"`: true when Home Assistant itself is in dark mode, so the tokens HA's CSS variables do not cover (device colours, glow, the on-room stroke) are the dark ones. */
  dark?: boolean;
  /** S4.5: entity ids to draw faded (class `dim`) — every device not in the Group menu's chosen group. */
  dimmed?: ReadonlySet<string>;
  /** S7.11 / S49: draw the floor's trace image under everything. Passed by the editor, and by the card when `f.trace?.card === true`. */
  trace?: boolean;
  /** S7.6: after sunset. Every room gets a `room-night` overlay, `lit` when a light inside it is on; the root carries class `night`. */
  night?: boolean;
  /** Daytime shade of the outdoor rooms (garden, terrace, pavement, pond), 0..0.35, from the weather and the hour (see daylight.ts). Ignored at night and in a heat mode; 0, junk or omitted draws nothing. */
  daylight?: number;
  /** S38.3: the sun's `azimuth` and `elevation` (degrees, from the `sun` entity) and the layout's `north`, for the 3D view only; the 2D plan never reads it. Omitted or junk: today's fixed light. */
  /** S38.2: live sun angles (`azimuth`, `elevation`, `north`) for the 3D directional light and 2D sun wedge/shadows. */
  sun?: { azimuth: number; elevation: number; north?: number } | null;
  /** S82: live weather condition string (from `weather.*`) passed into 3D atmosphere. */
  weather?: string;
  /** "2d" (default, also when omitted) is the flat plan, byte for byte as ever; "2.5d" adds depth (see OBLIQUE). */
  view?: PlanView;
  /** `false` draws no text at all: room, zone, extra and device names, sensor values and the leader lines. Icons, tap targets and state stay. Default `true`; absent output is byte for byte as before. */
  labels?: boolean;
  /** 0..1, how steeply the 2.5D view looks down: 0 is top-down (no lift), 1 is side-on. Only read with `view: "2.5d"`; see `obliqueFor`. Default `DEFAULT_TILT`, today's look. */
  tilt?: number;
  /** 2.5D wall heights: "full" every wall at its model height, "cut" (default, also for junk) the doll's house cutaway, "low" every wall at the cutaway height. See `WALLS_MODES`. 2D ignores it. */
  walls?: WallsMode;
  /** A plug is active from this many watts (default 2, `PLUG_ACTIVE_WATTS`). Junk is the default; see power.ts. */
  plugWatts?: number;
  /** Plug entity -> power sensor entity, found at runtime by the card for plugs with no `power` of their own. An explicit `power` wins. */
  powerLinks?: Record<string, string>;
  /** S14.8: draw range [from, to] in watts. A plug that is on and has a readable power sensor then carries `--fp-heat` (0 idle .. 1 hot) and the stylesheet tints it. Absent, nothing is written and the markup is as before. Junk is the default range; see `heatRange`. */
  plugHeat?: [number, number];
  /** S34.7: the heat map. `temperature` or `humidity` fills every room that reads that kind (`roomHeat`) by its place on the fixed scale: class `heat heat-<kind>` and `--fp-heat` (0..1) on the polygon, the value in the room's readout line (also under `labels: false`), and no night veil. Omitted, `off` or junk, the markup is byte for byte as before. */
  heat?: HeatKind;
  /** S77: precomputed per-room heat overrides (used by `heat: "presence"` from 24 h history). */
  heatValues?: Record<number, { text: string; t: number }>;
  /** S42 (docs/specs/temp-range.md): rooms that warn, by room id, as `tempWarn` decided. The plan tints them (S42.2); Attention lists them
   *  (S42.3). The card and the studio compute it; omitted, the markup is byte for byte as before. */
  tempWarn?: Readonly<Record<string, "hot" | "cold">>;
  /** S16.3: the camera thumbnail. With `on`, a camera whose state has an `entity_picture` draws that picture beside its icon (`size`, `pos`), in class `fp-cam-thumb` (a tap target `data-cam`, not in the editor); `bust` is the cache buster, `failed` the cameras whose picture did not load. A camera that is unavailable, has no picture or failed draws nothing. Omitted, off or junk, the markup is byte for byte as before. */
  camThumb?: CamThumbOpts;
  /** S25.5: a stack of devices fanned out. Each entry moves device `i`'s icon to `at` (plan units), with a leader line to its true
   *  spot, a pin there and its name beside it. The card computes the spots (`spiderLayout`) and passes them while a ring is open.
   *  Junk entries (an unknown index, a point that is not finite), a hidden device and a device with no spot are skipped.
   *  Omitted, nothing changes, byte for byte. */
  spider?: ReadonlyArray<{ i: number; at: Pt }>;
  /** S24.5: the thing a search or the Outline just went to. It carries a ring (class `locate`) that pulses out from it a
   *  few times, or stands still under reduced motion; the host drops the option after a moment. Omitted, nothing is drawn. */
  locate?: { t: "dev" | "furn"; i: number } | null;
  /** Whether the house has a floor over this one and under it, for the direction a stair with no `direction` of its own takes (stairs.ts). Omitted, the neighbours are unknown and such a stair reads up, as ever. */
  around?: FloorsAround;
}
/** How the plan is drawn. "3d" will be a different renderer (docs/DECISIONS.md), so it is not a member yet. */
export type PlanView = "2d" | "2.5d";
/**
 * The 2.5D projection, the one place to tune it. A vertical oblique: the floor stays true to the plan and a point at
 * plan (x, y) and height h cm is drawn at (x + h*skew*rise, y - h*rise). `rise` is how far up one cm of height goes on
 * screen, `skew` how far right per cm of that rise. `cutaway` is the height in cm a wall that would hide a room's
 * interior is drawn at, like a doll's house with the front taken off (see `solids.ts`).
 */
export const OBLIQUE = { rise: 0.55, skew: 0.3, cutaway: 90 };
/** The tilt at which `obliqueFor` gives exactly `OBLIQUE`. */
export const DEFAULT_TILT = 0.5;
/** A tilt from untrusted input: finite numbers clamp to 0..1, anything else is the default. */
export const clampTilt = (t: unknown): number => (typeof t === "number" && Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : DEFAULT_TILT);
/** Rise at tilt 1: steep side-on. Rise is linear in tilt, so the default (0.5) lands on OBLIQUE.rise, 0.55. */
const MAX_RISE = 1.1;
/** What a cutaway front wall may hide on screen (OBLIQUE.cutaway * OBLIQUE.rise). Held constant so interiors stay as
 * visible at a steep tilt as at the default; the cm height falls as the lift grows. */
const HIDDEN_BY_FRONT_WALL = 49.5;
/** The tilt slider mapped to the projection: one function, so the card, the editor, `viewBoxFor` and the solids agree.
 * Skew stays put (it fixes which side faces show, not how tall they are). At tilt 0 there is no lift, so no front wall
 * hides anything and the cutaway is capped at 200 cm to stay finite. */
export function obliqueFor(tilt: unknown): { rise: number; skew: number; cutaway: number } {
  const rise = clampTilt(tilt) * MAX_RISE;
  if (rise === OBLIQUE.rise) return { ...OBLIQUE };
  return { rise, skew: OBLIQUE.skew, cutaway: Math.min(200, Math.round(HIDDEN_BY_FRONT_WALL / Math.max(rise, 1e-9))) };
}
/** blueprint is the default and the look of the project; midnight is the project's first dark theme (2026-09-21), kept under
 * its own name once blueprint moved on to a new palette; light is the same plan on paper; slate and terminal are the other two
 * role-generated presets; solarized is the bespoke Solarized palette; ha takes its neutrals straight from Home Assistant's own
 * CSS variables; coffee, a-team, space, cyberpunk, carpenter-brut and beach-house (2026-09-28, Diego's picks) are six more
 * role-generated presets, the same `rolesToTokens` four-colour system as blueprint/slate/terminal. */
export const THEMES = ["home", "blueprint", "midnight", "light", "slate", "terminal", "solarized", "ha", "coffee", "a-team", "space", "cyberpunk", "carpenter-brut", "beach-house"] as const;
export type Theme = (typeof THEMES)[number];

/** The `fill` attribute for a room or staircase that carries its own paint: a texture wins over a colour. Both are checked against a fixed list or a strict pattern, because the value goes into an attribute. */
const paintAttr = (r: { color?: string; texture?: string; textureRot?: number; textureScale?: number }) =>
  typeof r.texture === "string" && TEXTURE_IDS.includes(r.texture) ? ` fill="url(#${texturePatternId(r.texture, normTextureRot(r.textureRot), normTextureScale(r.textureScale))})"` : typeof r.color === "string" && COLOR.test(r.color) ? ` fill="${r.color}"` : "";

/** S23.1: the surface each kind paints when it has no paint of its own, the colour a name on it mixes into. A zone and a
 *  fill draw no surface of their own; a zone's name takes the room under it. A new kind fails a test until it is decided. */
const SURFACE: Record<RoomKind, string> = { room: "--fp-room-empty", structure: "--fp-room-empty", garden: "--fp-garden", terrace: "--fp-terrace", pavement: "--fp-pavement", road: "--fp-road", water: "--fp-water", fill: "--fp-fill", zone: "--fp-room-empty" };
/** The ` style` that tells a name's `--fp-label` what it sits on: the room's own colour when it has a valid one, else its kind's token. */
const underOf = (r: { kind: RoomKind; color?: unknown; texture?: unknown }): string => {
  const own = !(typeof r.texture === "string" && TEXTURE_IDS.includes(r.texture)) && typeof r.color === "string" && COLOR.test(r.color);
  return ` style="--fp-under:${own ? String(r.color) : `var(${SURFACE[r.kind] ?? "--fp-room-empty"})`}"`;
};

/** The colour each device type has when `layout.colors` says nothing: the `--fp-dev-*` defaults below; types with none of their own use the idle grey. */
export const DEVICE_COLOURS: Record<DeviceType, string> = {
  heater: "#e8801a", light: "#e0a800", switch: "#8b8578", plug: "#2c7fb8", temp: "#8b8578", humidity: "#8b8578", motion: "#d64545",
  contact: "#d64545", camera: "#4a4a48", climate: "#e8801a", ac: "#2c7fb8", tv: "#2c7fb8", computer: "#2c7fb8", media: "#2c7fb8",
  cover: "#f28c28", battery: "#8b8578", inverter: "#8b8578", server: "#8b8578", access_point: "#2c7fb8",
  lock: "#d64545", vibration: "#d64545", other: "#8b8578",
  boiler: "#8b8578", car: "#2e9e4f", ups: "#8b8578", printer: "#8b8578", speaker: "#2c7fb8",
  person: "#1b9e77", radar: "#6a3fbf", vacuum: "#2f8f8f", siren: "#b02a2a", alarm: "#b02a2a", fan: "#1f9ec4", screen: "#2c7fb8", power_meter: "#8b8578", air_quality: "#e0a800", smoke: "#b02a2a",
};

// S1.53: the light and dark (now blueprint) token sets, each written once and interpolated wherever CSS needs it, so a new
// token can never be added to one selector and forgotten in another. The "ha" theme is built from the same two.
const BASE_DEV_TOKENS = `--fp-on:#e0a800;--fp-open:#f28c28;--fp-motion:#d64545;--fp-heater:#e8801a;--fp-door:#a5601c;--fp-sealed:#9a8f80;--fp-dev-light:#e0a800;--fp-dev-motion:#d64545;--fp-dev-contact:#d64545;--fp-dev-heater:#e8801a;--fp-dev-climate:#e8801a;--fp-dev-ac-cool:#2c7fb8;--fp-dev-ac-heat:#e8801a;--fp-dev-tv:#2c7fb8;--fp-dev-media:#2c7fb8;--fp-dev-cover:#f28c28;--fp-dev-plug:#2c7fb8;--fp-dev-computer:#2c7fb8;--fp-dev-access_point:#2c7fb8;--fp-dev-garden:#3f8f4f;--fp-dev-person:#1b9e77;--fp-dev-speaker:#2c7fb8;--fp-dev-screen:#2c7fb8;--fp-alpha:.25;--fp-disc-alpha:.5;--fp-wall-edge:#a29e94;--fp-aura:#f0c419;--fp-open-door:var(--fp-dev-contact)`;
const LIGHT_TOKENS = `${BASE_DEV_TOKENS};--fp-ink:#2b2a27;--fp-bg:#f4f0e6;--fp-room:#e9e3d3;--fp-room-empty:#d6d6d2;--fp-garden:#9db98a;--fp-terrace:#cdb094;--fp-pavement:#c9c6bf;--fp-road:#4b4e54;--fp-wall:#2b2a27;--fp-idle:#8b8578;--fp-glass:#2c7fb8;--fp-mirror:#b9d3de;--fp-window:#2c7fb8;--fp-water:#a9cfe3;--fp-fill:#c4c0b8;--fp-fill-line:#9a958b;--fp-tread:#8b8578;--fp-dev-camera:#4a4a48;--fp-dev-radar:#6a3fbf;--fp-dev-vacuum:#2f8f8f;--fp-dev-fan:#1f9ec4;--fp-dev-car:#2e9e4f;--fp-plant-thirsty:#1e88d8;--fp-halo:#8b8578;--fp-disc:#fff;--fp-outline:#fff;--fp-text:#3a3a3a;--fp-furniture:#79766e;--fp-paint-dim:none;--fp-crown-lift:0%;--fp-wall-external:#1a1917;--fp-wall-fence:#7a5c3a;--fp-measure:#3a3a3a;--fp-glow:#f5e2a0;--fp-active:#8a5117;--fp-floor-heat:#e8641a`;
/* Midnight (Diego's call, 2026-09-21, ex-"blueprint"): a deep navy ground, blue linework for walls, cool-white text, from the
   reference screenshot he supplied. It replaced HA's night-blue; light is unchanged. Every accent that carries meaning (device colours, the warn/danger/primary
   buttons) keeps the same hex as light: each already clears 4.5:1 against its fixed on-dark/on-light text token, so
   none needed lightening. Only the neutrals (ink, bg, room, wall, disc, halo, tread, outline, measure,
   wall-external/-fence) change, because those are the tokens a dark background actually breaks. Renamed to "midnight" on
   2026-09-22 when "blueprint" moved on to the role-generated palette below (Diego's brief: four roles - a blue base, a white
   foreground, a terminal-green line colour and a saturated orange accent). S23 review S6: water and the stair fill were
   still light's pale #a9cfe3 and #c4c0b8, a light name on light water (1.2:1) and a pale block on a navy plan. Both now
   come from the navy ramp: water a deeper blue, the fill a step above the room with a hatch the wall blue would draw.
   Glass and window are a lighter blue, #5fa8e8: light's #2c7fb8 was 2.8:1 on the dark window pane, under the 3:1 a
   line on the plan needs. The TV keeps #2c7fb8 (S9.3). */
const MIDNIGHT_TOKENS = `${BASE_DEV_TOKENS};--fp-ink:#d8e2f2;--fp-bg:#0d1522;--fp-room:#14213a;--fp-room-empty:var(--fp-room);--fp-garden:#1d2a42;--fp-terrace:#21304c;--fp-pavement:#233352;--fp-road:#272c36;--fp-wall:#8fb4f0;--fp-idle:#8b8578;--fp-glass:#5fa8e8;--fp-mirror:#86a8c4;--fp-window:#5fa8e8;--fp-water:#1f4a78;--fp-fill:#1a2a46;--fp-fill-line:#3a5684;--fp-tread:#6f93c9;--fp-dev-camera:#8a8a86;--fp-dev-radar:#8f6fd6;--fp-dev-vacuum:#35b0b0;--fp-dev-fan:#4cc3e8;--fp-dev-car:#4fd17a;--fp-plant-thirsty:#5bb8ff;--fp-halo:#6f8fbf;--fp-disc:#14213a;--fp-outline:#0d1522;--fp-text:#d8e2f2;--fp-furniture:#3f66b0;--fp-paint-dim:brightness(.76) saturate(.92);--fp-crown-lift:45%;--fp-wall-external:#b4cdf7;--fp-wall-fence:#a67c52;--fp-measure:#8fb4f0;--fp-glow:#4a3f22;--fp-active:#e0a800;--fp-floor-heat:#ff7a2e`;

// The three role-generated themes (2026-09-22, Diego's brief): each is one base hue shaded into every structural token, one
// foreground colour for text/icons/detail, one line colour for the measurement grid, and one accent for anything "on" or
// "live". Device colours default to the accent (Diego: "collapse to one accent"); a theme can override specific types via
// `devices` when it wants them to stay distinct instead (see ThemeRoles in theme-roles.ts) - none of these three do.
const BLUEPRINT_TOKENS = rolesToTokens({ base: "#1c3f73", fg: "#eef3fb", fgAlpha: .5, line: "#35d47a", accent: "#ff8a1f", dark: true });
const SLATE_TOKENS = rolesToTokens({ base: "#9a9a96", fg: "#2b2a27", fgAlpha: .5, line: "#2f7a4a", accent: "#cc5500", dark: false });
const TERMINAL_TOKENS = rolesToTokens({ base: "#0c1512", fg: "#35d47a", fgAlpha: .5, line: "#35d47a", accent: "#ffb000", dark: true });

// Five more role-generated presets (2026-09-28, Diego's picks), the same four-colour system as the three above.
// S23.6: like every dark generated theme, their empty room is their own room shade (rolesToTokens).
const COFFEE_TOKENS = rolesToTokens({ base: "#2b1d14", fg: "#f3e5d0", fgAlpha: .5, line: "#a9713c", accent: "#f2a134", dark: true });
const A_TEAM_TOKENS = rolesToTokens({ base: "#141414", fg: "#e8e8e8", fgAlpha: .5, line: "#cc1f1f", accent: "#d4af37", dark: true });
const SPACE_TOKENS = rolesToTokens({ base: "#050814", fg: "#eaf2ff", fgAlpha: .5, line: "#4fd8ff", accent: "#b14aff", dark: true });
const CYBERPUNK_TOKENS = rolesToTokens({ base: "#0b0014", fg: "#00e5ff", fgAlpha: .5, line: "#ff2bd6", accent: "#f9f002", dark: true });
const CARPENTER_BRUT_TOKENS = rolesToTokens({ base: "#170406", fg: "#ffd9e8", fgAlpha: .5, line: "#8f1022", accent: "#ff2f6e", dark: true });

// beach-house (2026-09-28, Diego's pick): a light theme, sand for the base (bg through walls), sea teal for the
// measurement line, palm-green as the one accent for anything "on". fg is a driftwood-dark brown-grey, enough
// contrast on sand without going as stark as pure black ink.
const BEACH_HOUSE_TOKENS = rolesToTokens({ base: "#e3cd9c", fg: "#3a3226", fgAlpha: .5, line: "#1a7a8a", accent: "#2f9e44", dark: false });

/* Solarized (bespoke, not role-generated - Diego's call, 2026-09-22: real Solarized fidelity matters more here than reuse).
   The dark variant, base03 background, base1 body text; each device type keeps its own Solarized hue rather than collapsing
   to one accent, demonstrating the per-type override the theme format supports. S9.3: --fp-dev-tv was #6c71c4 (Solarized
   violet), which read as blue-ish but was not blue; it is now #268bd2, Solarized's own blue (the same hex as --fp-window
   and --fp-dev-ac-cool here) — TV is the one exception to "each type keeps its own hue" too. S23 review S6: base1 is
   near 3.2:1 on the outdoor shades and 1.3:1 on the blue, so outdoor names take base2 (--fp-text-out) and water is
   Solarized blue 55 % over base03, #15608c; windows keep the full blue. */
const SOLARIZED_TOKENS = `--fp-ink:#93a1a1;--fp-bg:#002b36;--fp-room:#073642;--fp-room-empty:#06323d;--fp-garden:#11424f;--fp-terrace:#124c5b;--fp-pavement:#135161;--fp-road:#0e3440;--fp-wall:#93a1a1;--fp-idle:#586e75;
--fp-on:#b58900;--fp-open:#cb4b16;--fp-motion:#dc322f;--fp-heater:#cb4b16;--fp-door:#cb4b16;--fp-glass:#268bd2;--fp-mirror:#7fb2b0;--fp-window:#268bd2;--fp-sealed:#586e75;--fp-water:#15608c;--fp-fill:#073642;--fp-fill-line:#586e75;
--fp-tread:#93a1a1;--fp-dev-light:#b58900;--fp-dev-motion:#dc322f;--fp-dev-contact:#dc322f;--fp-dev-heater:#cb4b16;--fp-dev-climate:#cb4b16;--fp-dev-ac-cool:#268bd2;--fp-dev-ac-heat:#cb4b16;--fp-dev-tv:#268bd2;--fp-dev-media:#d33682;--fp-dev-cover:#cb4b16;--fp-dev-plug:#268bd2;--fp-dev-computer:#268bd2;--fp-dev-access_point:#268bd2;--fp-dev-camera:#586e75;--fp-dev-garden:#859900;--fp-dev-person:#2aa198;--fp-dev-radar:#6c71c4;--fp-dev-vacuum:#859900;--fp-dev-fan:#2aa198;--fp-dev-car:#859900;--fp-plant-thirsty:#268bd2;--fp-dev-speaker:#268bd2;--fp-dev-screen:#268bd2;--fp-halo:#93a1a1;--fp-alpha:.25;--fp-disc:#073642;--fp-disc-alpha:.5;--fp-outline:#002b36;--fp-text:#93a1a1;--fp-warn:#b58900;--fp-danger:#dc322f;--fp-primary:#268bd2;--fp-furniture:#586e75;--fp-paint-dim:brightness(.76) saturate(.92);--fp-crown-lift:45%;--fp-wall-external:#fdf6e3;--fp-wall-fence:#cb4b16;--fp-wall-edge:#586e75;--fp-measure:#859900;--fp-glow:#657b83;--fp-aura:#b58900;--fp-active:#b58900;--fp-floor-heat:#cb4b16;
--fp-on-dark:#fdf6e3;--fp-on-light:#002b36;--fp-open-door:var(--fp-dev-contact);--fp-text-out:#eee8d5`;
/* "ha": the neutrals come from Home Assistant's own variables, so the plan is the colour of the user's dashboard whatever theme they run. The
   fallback of each is the hex the plain theme would have had, so outside Home Assistant (no variable defined) it degrades to that theme, not to
   nothing. Not mapped, on purpose: primary, danger, warn. HA's error and warning colours fail 4.5:1 against the fixed white or dark text on our
   buttons in some themes, and the device colours carry meaning that must not move with a theme. */
const haTokens = (base: string, fb: Record<string, string>) => `${base};
--fp-ink:var(--primary-text-color,${fb.ink});--fp-text:var(--primary-text-color,${fb.text});--fp-bg:var(--card-background-color,${fb.bg});--fp-room:var(--secondary-background-color,${fb.room});--fp-wall:var(--primary-text-color,${fb.wall});--fp-wall-external:var(--primary-text-color,${fb.wallExternal});--fp-outline:var(--card-background-color,${fb.outline});--fp-disc:var(--card-background-color,${fb.disc});--fp-measure:var(--secondary-text-color,${fb.measure})`;
const HA_LIGHT = haTokens(LIGHT_TOKENS, { ink: "#2b2a27", text: "#3a3a3a", bg: "#f4f0e6", room: "#e9e3d3", wall: "#2b2a27", wallExternal: "#1a1917", outline: "#fff", disc: "#fff", measure: "#3a3a3a" });
const HA_DARK = haTokens(MIDNIGHT_TOKENS, { ink: "#d8e2f2", text: "#d8e2f2", bg: "#0d1522", room: "#14213a", wall: "#8fb4f0", wallExternal: "#b4cdf7", outline: "#0d1522", disc: "#14213a", measure: "#8fb4f0" });
const HOME_LIGHT = `${LIGHT_TOKENS};--fp-bg:#e5ebe1;--fp-room:#d9d0c1;--fp-room-empty:#d4cbb9;--fp-garden:#a5c48b;--fp-terrace:#cfa980;--fp-pavement:#cbc7be;--fp-road:#4a4c50;--fp-wall:#3a3733;--fp-wall-external:#262421;--fp-wall-fence:#8c6a43;--fp-furniture:#8c7b68`;
const HOME_DARK = `${MIDNIGHT_TOKENS};--fp-ink:#eef2f7;--fp-text:#eef2f7;--fp-bg:#1c2434;--fp-room:#262e3d;--fp-garden:#283d33;--fp-terrace:#3d332a;--fp-pavement:#313845;--fp-road:#2b313c;--fp-wall:#bcc8dc;--fp-wall-external:#dbe4f2;--fp-wall-fence:#b38b5d;--fp-furniture:#6f7c94;--fp-paint-dim:brightness(.82) saturate(.94);--fp-crown-lift:35%`;


/* S23.4 and S23.8: what each theme adds on top of its tokens (ink.ts `themeExtras`): a glyph ink per disc colour, picked for
   4.5:1 on that solid disc, and the glow's blend (screen on a dark theme, multiply on a light one). Written once here, after
   the token constants, so no theme constant had to change. Blueprint's idle is the one token it replaces (V11): shade .42 of
   its base was a saturated mid-blue that made "off" read as active; 55 % of its foreground into its background is a quiet
   blue-grey, and every token that was the old idle (the camera and garden-sensor tints) follows it. */
const tokenOf = (t: string, k: string) => new RegExp(`(?:^|;)\\s*${k}:([^;]+)`).exec(t)?.[1].trim() ?? "";
const BLUEPRINT_IDLE = mixSrgb(tokenOf(BLUEPRINT_TOKENS, "--fp-ink"), tokenOf(BLUEPRINT_TOKENS, "--fp-bg"), 0.55);
const themeSel = (n: string, extra = "") => `:host([data-theme="${n}"]${extra}),:host([data-theme="${n}"]${extra}) .fp,[data-theme="${n}"]${extra}`;
const THEME_RULES = [
  `:host,.fp{${HOME_LIGHT};${themeExtras(HOME_LIGHT, false)}}`,
  `:host,.fp,[data-theme]{--fp-pure-black:#000;--fp-pure-white:#fff;--fp-wall-side-share:62%;--fp-heat-cool:#2f86c9;--fp-heat-mid:#f0a020;--fp-heat-hot:#d63a2a;--fp-hum-dry:#d8b36a;--fp-hum-mid:#7fc79a;--fp-hum-wet:#2b6fcf;--fp-pres-low:#6b7280;--fp-pres-mid:#f59e0b;--fp-pres-high:#e11d48;--fp-sun-wedge:#ffd98a;--fp-text-out:var(--fp-text);--fp-warn:#f28c28;--fp-warn-ink:#000;--fp-danger:#b02a2a;--fp-primary:#1f6699;--fp-on-dark:#fff;--fp-on-light:#2b2a27;--fp-open-door:var(--fp-dev-contact);--fp-night:rgba(14,22,46,.3);--fp-moon:rgba(165,195,255,.22)}`,
  ...([["home", HOME_LIGHT, false], ["blueprint", BLUEPRINT_TOKENS, true, BLUEPRINT_IDLE], ["midnight", MIDNIGHT_TOKENS, true], ["light", LIGHT_TOKENS, false], ["slate", SLATE_TOKENS, false],
    ["terminal", TERMINAL_TOKENS, true], ["solarized", SOLARIZED_TOKENS, true], ["ha", HA_LIGHT, false], ["coffee", COFFEE_TOKENS, true], ["a-team", A_TEAM_TOKENS, true],
    ["space", SPACE_TOKENS, true], ["cyberpunk", CYBERPUNK_TOKENS, true], ["carpenter-brut", CARPENTER_BRUT_TOKENS, true], ["beach-house", BEACH_HOUSE_TOKENS, false]] as const)
    .map(([n, t, dark, idle]) => `${themeSel(n)}{${t};${themeExtras(t, dark, idle)}${n === "solarized" ? ";--fp-wall-side-share:55%" : ""}}`),
  `${themeSel("home", '[data-mode="dark"]')}{${HOME_DARK};${themeExtras(HOME_DARK, true)};--fp-wall-side-share:42%}`,
  `${themeSel("ha", '[data-mode="dark"]')}{${HA_DARK};${themeExtras(HA_DARK, true)};--fp-wall-side-share:38%}`,
].join("");
/** The ink for a colour only the state or the layout knows (a lamp's rgb, a plug's heat, `layout.colors`): black or white, through a token, so the markup carries no literal colour. */
const inkVar = (c: string) => (inkFor(c) === "#000" ? "var(--fp-pure-black)" : "var(--fp-pure-white)");


/**
 * S8.9 (Diego, 2026-09-26): internal walls thicker than before, external walls thicker still, in plan cm. Named
 * once so the stylesheet below, a door or window's own stroke (`wallWidthAt`) and the unit test that pins every
 * `WallKind`'s thickness can never drift apart. Fence, edge, the dashed no-wall ("boundary") and "none" edges are
 * unaffected — only a plain wall and an external wall changed.
 */
export const WALL_WIDTH = 10;
export const WALL_WIDTH_EXTERNAL = 20;
export const WALL_WIDTH_HEDGE = 45;
/** Each wall's white halo (`.eh`) stays this many cm wider than the wall it outlines, both kinds, same as before. */
const WALL_HALO_EXTRA = 2;

/** Default colours. Hosts (card, editor) override the --fp-* variables. Kept out of the markup on purpose. */
/** A room's motion border pulses this many times, each this many seconds, when its sensor trips. */
export const MOTION_PULSES = 3, MOTION_PULSE_S = 1.4;

/** S2.9: --fp-dev per type when on. A constant so S23.4 can derive the matching ink rule from the same list. */
const DEV_ON_RULES = `.dev.on{--fp-dev:var(--fp-idle)} .dev-light.on{--fp-dev:var(--fp-dev-light)} .dev-motion.on{--fp-dev:var(--fp-dev-motion)} .dev-contact.on{--fp-dev:var(--fp-dev-contact)} .dev-heater.on{--fp-dev:var(--fp-dev-heater)} .dev-climate.on{--fp-dev:var(--fp-dev-climate)} .dev.siren.on{--fp-dev:var(--fp-danger)} .dev-siren.on{--fp-dev:var(--fp-danger)} .dev-alarm.on{--fp-dev:var(--fp-danger)} .dev-fan.on{--fp-dev:var(--fp-dev-fan)} .dev-ac.cool.on{--fp-dev:var(--fp-dev-ac-cool)} .dev-ac.heat.on{--fp-dev:var(--fp-dev-ac-heat)} .dev-tv.on{--fp-dev:var(--fp-dev-tv)} .dev-plug.on{--fp-dev:var(--fp-dev-plug)} .dev-computer.on{--fp-dev:var(--fp-dev-computer)} .dev-access_point.on{--fp-dev:var(--fp-dev-access_point)} .dev-media.on{--fp-dev:var(--fp-dev-media)} .dev-switch.on{--fp-dev:var(--fp-idle)} .dev-humidity.on{--fp-dev:var(--fp-idle)} .dev-lock.on{--fp-dev:var(--fp-dev-contact)} .dev-vibration.on{--fp-dev:var(--fp-dev-contact)} .dev-person.on{--fp-dev:var(--fp-dev-person)} .dev-radar.on{--fp-dev:var(--fp-dev-radar)} .dev-vacuum.on{--fp-dev:var(--fp-dev-vacuum)} .dev-speaker.on{--fp-dev:var(--fp-dev-speaker)} .dev-cover.on{--fp-dev:var(--fp-dev-cover)} .dev-screen.on{--fp-dev:var(--fp-dev-screen)} .dev-air_quality.on{--fp-dev:var(--fp-warn)} .dev-smoke.on{--fp-dev:var(--fp-danger)} .dev-smoke.danger{--fp-dev:var(--fp-danger)}`;

export const FLOORPLAN_CSS = `${THEME_RULES}/* 2.5D shades, derived from the theme's own wall colour so every theme has them with no per-theme edit. A custom propertythat reads var() is resolved on the element that declares it, so each plan, host and nested theme group derives its own.The side is 55% wall unless the theme sets --fp-wall-side-share (HA dark, whose wall is its light text colour). The shareis its own variable, never a second --fp-wall-side, so this rule, later and as specific as THEME_EXTRAS, cannot beat it. */:host,.fp,[data-theme]{--fp-car-glass:#1e242b;--fp-car-tyre:#0e1013;--fp-ghost:color-mix(in srgb,var(--fp-wall) 35%,var(--fp-bg));--fp-wall-top:var(--fp-wall);--fp-wall-side:color-mix(in srgb,var(--fp-wall) var(--fp-wall-side-share,55%),var(--fp-bg));--fp-box-top:color-mix(in srgb,var(--fp-furniture) 35%,var(--fp-bg));--fp-box-side:color-mix(in srgb,var(--fp-furniture) 60%,var(--fp-bg));--fp-box-side-w:color-mix(in srgb,var(--fp-furniture) 75%,var(--fp-bg));--fp-tree:color-mix(in srgb,var(--fp-dev-garden) 70%,var(--fp-garden));--fp-tree-edge:color-mix(in srgb,var(--fp-dev-garden) 55%,var(--fp-ink));--fp-trunk:color-mix(in srgb,color-mix(in srgb,var(--fp-tree) 35%,var(--fp-garden)) calc(var(--fp-crown-lift,0%) * 2.2),var(--fp-tree-edge));--fp-frame:color-mix(in srgb,var(--fp-door) 40%,var(--fp-ink));--fp-shade:color-mix(in srgb,var(--fp-on-light) 35%,black)}/* A room with its own colour carries a fill attribute; the :not([fill]) rules let it show. The fill room keeps its hatch.Each kind also names its own fill as --fp-room-fill, so a later rule can tint the room without ever having to know,or replace, the colour underneath (Opus review: the glow and on rules below used to read straight from --fp-glow,which outranks every rule here on specificity and so blanked out the kind colour entirely — a glowing water roomwent plain yellow, not a tinted blue). *//* --fp-room-empty: a plain "room" or "structure" with no colour or texture of its own reads as not-yet-painted. A lighttheme keeps the light grey (Diego, 2026-09-21); a dark theme uses its own room shade (S23.6), so ha in dark mode followsHA's --secondary-background-color again. Garden, terrace, pavement, water and zone keep their own kind colour. */.room:not([fill]){--fp-room-fill:var(--fp-room-empty);fill:var(--fp-room-fill)}.room-garden:not([fill]){--fp-room-fill:var(--fp-garden);fill:var(--fp-room-fill)}.room-terrace:not([fill]){--fp-room-fill:var(--fp-terrace);fill:var(--fp-room-fill)}.room-pavement:not([fill]){--fp-room-fill:var(--fp-pavement);fill:var(--fp-room-fill)}.room-road:not([fill]){--fp-room-fill:var(--fp-road);fill:var(--fp-room-fill)}/* S23.6: a room or stair with its own paint is dimmed on a dark theme (--fp-paint-dim), never recoloured. The on ring carries fill="none" and is left alone. */.room[fill]:not([fill="none"]){filter:var(--fp-paint-dim)}.room.room-fill{--fp-room-fill:var(--fp-fill);fill:url(#fp-hatch)}.room-zone:not([fill]){--fp-room-fill:transparent;fill:none}.room-water:not([fill]){--fp-room-fill:var(--fp-water);fill:var(--fp-room-fill)}/* S49: see-through rooms while a trace underlay is active, shared by editor and card; the image itself never catches hits. */image.trace{pointer-events:none}svg.tracing .room{fill-opacity:.4}/* S2.6: room_glow. Three classes (.room.glow:not([fill])) outrank every rule above (two classes each), so whichwins is settled by specificity, not source order (CLAUDE.md finding 10: a [fill] attribute beat a class oncebefore). A room with its own colour (own[fill] attribute) is the user's choice and keeps it, glowing or not.The fill mixes into --fp-room-fill (the kind's own colour) instead of overwriting it, so a glowing water roomstays blue, just brighter. 25%, the same fraction as --fp-alpha elsewhere, keeps the kind colour recognisable(a lit water room reads pale teal, not pale yellow); 50% washed it out almost to the glow colour alone. */.room.glow:not([fill]){fill:color-mix(in srgb,var(--fp-glow) 25%,var(--fp-room-fill))}/* S34.7: the heat map. renderFloor writes classes heat and heat-<kind> and --fp-heat (0..1) on a room that reads. The ramp's three coloursare mixed in oklch like the plug's (cool, mid, hot over --fp-heat), then 55% of it into the KIND's colour, never the paint's, sowater stays water and a dark theme gets a darker version of the same hue. Three classes plus an attribute, after the glow andpaint rules above and equal to them, so the heat wins on source order: over the glow, over a painted colour or texture (a classrule beats the fill attribute), over the dim a dark theme gives paint, over water's own rule. */.room.heat[data-r]{--fp-ramp-a:var(--fp-heat-cool);--fp-ramp-b:var(--fp-heat-mid);--fp-ramp-c:var(--fp-heat-hot);--fp-heat-base:var(--fp-room-empty)}.room.heat-humidity[data-r]{--fp-ramp-a:var(--fp-hum-dry);--fp-ramp-b:var(--fp-hum-mid);--fp-ramp-c:var(--fp-hum-wet)}.room.heat-presence[data-r]{--fp-ramp-a:var(--fp-pres-low);--fp-ramp-b:var(--fp-pres-mid);--fp-ramp-c:var(--fp-pres-high)}.room-garden.heat[data-r]{--fp-heat-base:var(--fp-garden)}.room-terrace.heat[data-r]{--fp-heat-base:var(--fp-terrace)}.room-pavement.heat[data-r]{--fp-heat-base:var(--fp-pavement)}.room-road.heat[data-r]{--fp-heat-base:var(--fp-road)}.room-water.heat[data-r]{--fp-heat-base:var(--fp-water)}.room.heat[data-r]{fill:color-mix(in oklch,color-mix(in oklch,color-mix(in oklch,var(--fp-ramp-a) calc((1 - min(var(--fp-heat) * 2,1)) * 100%),var(--fp-ramp-b)) calc((1 - max(var(--fp-heat) * 2 - 1,0)) * 100%),var(--fp-ramp-c)) 55%,var(--fp-heat-base));filter:none}/* S7.6: night. The overlay is its own polygon over the room, so it darkens a room's own colour or texture too, and nevercompetes with the room's fill rules above. Unlit by default (one class), dark under .night (two), clear again whena light in the room is on (three): specificity decides, not source order. Never a pick target (finding 18). */.room-night{fill:none;pointer-events:none}.night .room-night{fill:var(--fp-night)}.night .room-night.out:not(.lit){fill:var(--fp-moon)}.night .room-night.lit{fill:none}.night .room[fill]:not([fill="none"]),.night .furn.fpaint:is(.ff,.bt,.bs){filter:brightness(.58) saturate(.82)}.room-day{fill:var(--fp-night);pointer-events:none}.furn-canopy{fill-opacity:.28}.furn.solar-live .ff{fill:color-mix(in srgb,var(--fp-dev-light) 35%,var(--fp-room-empty))}.solar-val{pointer-events:none;font-weight:600}.room-warn-air,.room-warn-smoke{pointer-events:none}.room-warn-air .rw-bg{fill:var(--fp-warn);stroke:var(--fp-outline);stroke-width:1.4}.room-warn-air .rw-mk{fill:var(--fp-on-light)}.room-warn-smoke .rw-bg{fill:var(--fp-danger);stroke:var(--fp-outline);stroke-width:1.6}.room-warn-smoke .rw-mk{fill:var(--fp-on-dark)}.roof-surf{fill:var(--fp-wall-fence);fill-opacity:.32;pointer-events:none}.roof-ridge{fill:none;stroke:var(--fp-ink);stroke-width:2;stroke-opacity:.55;vector-effect:non-scaling-stroke;pointer-events:none}.sun-sh{fill:var(--fp-shade);fill-opacity:.2;pointer-events:none}.sun-w{fill:url(#fp-sun-g);pointer-events:none}/* Outdoors at night (Diego, 2026-11-06): a garden, terrace, pavement or pond is lit by faint moonlight instead of the dark veil, so its detail can still be read. *//* S1.37: a room with an entity (never one with an area) gets an outline when that entity is on, open or playing.This used to be the same fill tint as room_glow above, but a fill has to compete with a colour that alreadycarries meaning: --fp-glow is a pale warm yellow, --fp-water is a pale cool blue at nearly the same lightness,so mixing them desaturated instead of brightened — an ON pond read as a duller, greyer blue than an OFF one,confidently wrong rather than obviously wrong (Opus review, rendered and looked at). A stroke never fights thefill, reads on every kind including zone (fill:none, so a fill tint there was a silent no-op), and reuses--fp-active, the same token furniture already wears when on, so "on" is one colour across the whole plan.No :not([fill]) guard: a stroke doesn't touch fill, so a room's own colour is untouched either way. */.room.on{stroke:var(--fp-active);stroke-width:3;vector-effect:non-scaling-stroke}/* The ring pass below carries a pointer-events="none" attribute, and the editor overrides rooms with.room{pointer-events:all} — a presentation attribute loses to any author rule, so the attribute alone wouldmake the ring a click target with no data-r the day the editor renders live state. Two classes beat one. */.room.ring{pointer-events:none}/* S42.2: a room out of its temperature range. The wash is a second polygon over the room's fill (a texture or a colour cannot betinted from the room itself), at low opacity, in the theme's --fp-hot or --fp-cold. Under the temperature heat map the room isalready coloured by its reading, so the wash is not drawn; a steady 2 px border is, after the walls (a stroke on the room itselfsits under the wall halo, finding 16). Not the motion border: that one is red and pulses. Both take pointer-events from a classrule (finding 18): an attribute would lose to any author rule. Not .tw: the studio's outline twisty owns thatname in the same shadow root (finding 8). */.floor-heat{fill:var(--fp-floor-heat);fill-opacity:.24;stroke:none;pointer-events:none}.floor-pipes{fill:url(#fp-pipes);stroke:none;pointer-events:none}.temp-wash{pointer-events:none;stroke:none;fill-opacity:.3}.temp-wash-hot{fill:var(--fp-hot)}.temp-wash-cold{fill:var(--fp-cold)}.temp-edge{pointer-events:none;fill:none;stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round}.temp-edge-hot{stroke:var(--fp-hot)}.temp-edge-cold{stroke:var(--fp-cold)}/* A room with a triggered motion sensor in it: one thin line inside its walls, in the sensor's own colour (a radar inthe radar colour), for as long as the sensor is on. renderFloor masks the wide stroke down to the line; the editor's.room{pointer-events:all} does not touch it, being a different class, and a class rule beats the attribute (finding 18). */.motion-perimeter{fill:none;stroke:var(--fp-dev-motion);stroke-linejoin:round;pointer-events:none;opacity:var(--fp-fade,1)}.motion-perimeter.radar{stroke:var(--fp-dev-radar)}/* S11.1: a room's own motion sensor trips: the same border pulses ${MOTION_PULSES} times, then holds steady while the sensor is on, and fades with--fp-fade once it is off. Never an endless blink. A redraw restarts a CSS animation, so renderFloor puts the trip's age in--fp-pulse-age (and the class only while the pulses last) and the negative delay starts it that far in: a redraw in themiddle of the pulses carries on, it does not replay them. Reduced motion: no pulse, the steady edge only. *//* S27.5: the floor below, as faint lines. A class rule, never a presentation attribute (finding 18): the editor's own .room{pointer-events:all} would outrank an attribute. */.ghost,.ghost *{pointer-events:none}.ghost .gl{fill:none;stroke:var(--fp-ghost);stroke-width:1.5;stroke-linejoin:round;vector-effect:non-scaling-stroke}/* S27.6: the plan of a floor just switched to comes in from 16 px away, the way the floor travels (up: from above), over 220 ms. The host sets data-switch on the plan root from floorSwitch(); nothing of the old floor is kept. Reduced motion: no animation, the floor is simply there. */@keyframes fp-floor-in-up{from{opacity:0;transform:translateY(-16px)}to{opacity:1;transform:none}}@keyframes fp-floor-in-down{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}[data-switch="up"]{animation:fp-floor-in-up 220ms ease-out}[data-switch="down"]{animation:fp-floor-in-down 220ms ease-out}@media (prefers-reduced-motion:reduce){[data-switch]{animation:none}}.motion-perimeter.motion-pulse{animation:fp-motion-pulse ${MOTION_PULSE_S}s ease-in-out ${MOTION_PULSES};animation-delay:calc(var(--fp-pulse-age,0s) * -1)}@keyframes fp-motion-pulse{0%,100%{opacity:1}50%{opacity:.35}}@media (prefers-reduced-motion:reduce){.motion-perimeter.motion-pulse{animation:none}}/* .sel is one class (0,1,0); .room.on is two (0,2,0) and would always outrank it on specificity, so a selectedroom that is also on would stop showing its ink selection outline. This three-class override (0,3,0) winsregardless of source order and keeps selection on top (Opus review). */.room.on.sel{stroke:var(--fp-ink)}/* S11.3: the room picked in the card: the motion perimeter's inset band, dashed, in the ink colour. Dashes run along the wide band'spath, so the mask leaves a dashed line. A class rule, not an attribute, for pointer-events (finding 18). */.room-picked{fill:none;stroke:var(--fp-ink);stroke-linejoin:round;stroke-dasharray:20 12;pointer-events:none}/* S2.9: furniture with an entity turns present, not paler, when it is on. --fp-glow is a fill tint built to sitclose to a room's own colour, so reusing it as a stroke colour here made a sofa nearly vanish against the roomunder it in either theme (Opus review). --fp-active is its own token, amber like --fp-on, chosen per theme forat least 3:1 contrast against both --fp-room and --fp-bg (measured: light 5.0:1 / 5.6:1, dark 6.8:1 / 8.0:1). *//* S18.12: a tv, speaker or computer piece with an entity is tracking that device, so idle it wears the tv's own colour and not theplain furniture grey. Before .furn.on, same specificity, so on still wins. */.furn[data-linked=""]{color:var(--fp-dev-tv)}.furn.on{color:var(--fp-active);--fp-box-top:color-mix(in srgb,var(--fp-active) 55%,var(--fp-bg));--fp-box-side:color-mix(in srgb,var(--fp-active) 70%,black);--fp-box-side-w:color-mix(in srgb,var(--fp-active) 82%,black)}/* S18.8: furniture is filled, not an outline. The body takes the piece's own colour (currentColor: --fp-furniture, or --fp-activewhen on) thinned into --fp-room-empty (the plain room, what most furniture stands on; --fp-room is dark in the dark themes and made dark blobs), so every theme and dark mode keep their hue and the stroke stays the edge..ff is on bodies only; lines in a symbol (a bed's pillow line) keep fill:none. */.furn .ff{fill:color-mix(in srgb,currentColor 45%,var(--fp-room-empty))}/* B53.10: a plant is green: its leaves in 2D, its pot and foliage in 2.5D (--fp-box-* are what .bt and .bs read; a painted piece's inline style outranks this). */.furn-plant .ff{fill:color-mix(in srgb,var(--fp-tree) 45%,var(--fp-room-empty))}.furn-plant{--fp-box-top:color-mix(in srgb,var(--fp-tree) 60%,var(--fp-bg));--fp-box-side:color-mix(in srgb,var(--fp-tree) 75%,black);--fp-box-side-w:color-mix(in srgb,var(--fp-tree) 85%,black)}/* B53.4: a painted piece. The group carries --fp-furn-fill (a colour, or a pattern made for this piece) and the class; this rule is asspecific as .furn .ff and comes after it, so the paint wins by order. The outline and the symbol's lines keep their stroke. Dark themes dim paint as on a room. */.furn.fpaint .ff{fill:var(--fp-furn-fill)}.furn.on.fpaint .ff{fill:color-mix(in srgb,var(--fp-active) 45%,var(--fp-furn-fill))}.furn.fpaint:is(.ff,.bt,.bs){filter:var(--fp-paint-dim)}/* S28.3: a tree is a crown (--fp-tree at .35, a 1 px --fp-tree-edge line), a trunk dot and a soft shade patch under it (--fp-shade at--fp-shade-alpha). Classes carry every colour; the patch takes no click. */.tree-crown{fill:var(--fp-tree);fill-opacity:.35;stroke:var(--fp-tree-edge);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.tree-trunk{fill:var(--fp-tree-edge);stroke:none}.tree-shade{fill:var(--fp-shade);fill-opacity:var(--fp-shade-alpha);pointer-events:none}/* S18.9: the two waves of a playing tv or speaker piece. They sit beside the scaled symbol group (a non-uniform scale wouldsquash the circles), take --fp-dev from the on colour, and reuse .wave for shape, motion and reduced motion. */.furn-waves{--fp-dev:var(--fp-active)}/* S35.4: the car. Body paint is --fp-car-body (the piece's own colour, set on its group) or the furniture colour; glass and tyres are near-black in every theme. Charging(the green) is declared after alert (the red) at the same specificity, so a charging car wears green. Classes, not attributes (finding 18). */.car-body{fill:var(--fp-car-body,var(--fp-furniture));stroke:var(--fp-ink);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.car-bed{fill:color-mix(in srgb,var(--fp-car-body,var(--fp-furniture)) 55%,black)}.car-roof{fill:color-mix(in srgb,var(--fp-car-body,var(--fp-furniture)) 82%,black)}.car-mirror{fill:var(--fp-car-body,var(--fp-furniture))}.car-glass{fill:var(--fp-car-glass)}.car-tyre,.car-grille{fill:var(--fp-car-tyre)}.furn-car.alert .car-body{stroke:var(--fp-open-door);stroke-width:3}.furn-car.charging .car-body{stroke:var(--fp-dev-car);stroke-width:3}.furn.away{opacity:.35}/* B53.3: a charging car breathes. The glow is a blurred copy of the outline in --fp-dev-car under the body, 35 % to 80 % over 2.4 s; reduced motion holds it at 60 %. */.car-glow{fill:none;stroke:var(--fp-dev-car);stroke-width:8;stroke-linejoin:round;vector-effect:non-scaling-stroke;filter:blur(3px);pointer-events:none}.furn-car.charging .car-glow,.furn-plant.thirsty .plant-glow{animation:fp-car-breath 2.4s ease-in-out infinite}.plant-glow{fill:none;stroke:var(--fp-plant-thirsty);stroke-width:8;stroke-linejoin:round;vector-effect:non-scaling-stroke;filter:blur(3px);pointer-events:none}.furn.alert:not(.furn-car){color:var(--fp-open-door)}@keyframes fp-car-breath{0%,100%{opacity:.35}50%{opacity:.8}}@media (prefers-reduced-motion:reduce){.furn-car.charging .car-glow,.furn-plant.thirsty .plant-glow{animation:none;opacity:.6}}.furn-car .bs{fill:color-mix(in srgb,var(--fp-car-body,var(--fp-furniture)) 60%,var(--fp-bg))}.furn-car .bs.w{fill:color-mix(in srgb,var(--fp-car-body,var(--fp-furniture)) 75%,var(--fp-bg))}.furn-car .car-cabin .bs{fill:var(--fp-car-glass)}.furn-car .car-cabin .bt{fill:color-mix(in srgb,var(--fp-car-body,var(--fp-furniture)) 82%,black)}.car-marks{pointer-events:none}.car-marks .away-mark{fill:var(--fp-idle);stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke}.car-bolt circle{fill:var(--fp-dev-car);stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke}.car-bolt path{fill:var(--fp-on-dark)}/* S8.9: internal corners and T-joins at the new 10-20 cm thickness are kept gap-free by the round linecap alreadyhere (each segment's rounded end overlaps its neighbour's whatever the angle between them); only the numberschanged. External walls keep the square cap they always had (a mitred, not rounded, look for the house perimeter). *//* A boundary between rooms (an open plan) is a 1.5 cm dash. A zone (zn) is fainter: a 1 px non-scaling dash at 35 %with no halo (S23.7); the Opus review of Sprint 23 (S4) scoped that to zones. */.e{stroke:var(--fp-wall);stroke-width:${WALL_WIDTH};stroke-linecap:round}.e.nw{stroke-dasharray:8 6;stroke-width:1.5}.e.nw.zn{stroke-dasharray:4 3;stroke-width:1;vector-effect:non-scaling-stroke;stroke-opacity:.35}/* 2.5D: the top of a wall. Same stroke as the flat wall, from its own token, and before the .external and .fence rulesbelow so an equal-specificity kind rule still wins. */.e.top{stroke:var(--fp-wall-top)}.e.external{stroke:var(--fp-wall-external);stroke-width:${WALL_WIDTH_EXTERNAL};stroke-linecap:square}.e.parapet{stroke:var(--fp-wall-external);stroke-width:${WALL_WIDTH_EXTERNAL};stroke-linecap:square}.e.fence{stroke:var(--fp-wall-fence);stroke-width:1.5;stroke-dasharray:10 4 2 4;stroke-linecap:butt}.e.hedge{stroke:var(--fp-tree);stroke-width:${WALL_WIDTH_HEDGE};stroke-linecap:round}.e.edge{stroke:var(--fp-wall-edge);stroke-width:1.5}.eh{stroke:var(--fp-outline);stroke-width:${WALL_WIDTH + WALL_HALO_EXTRA};stroke-linecap:round;pointer-events:none}.eh.nw{stroke-dasharray:8 6;stroke-width:3.5}.eh.nw.zn{display:none}.eh.external{stroke-width:${WALL_WIDTH_EXTERNAL + WALL_HALO_EXTRA};stroke-linecap:square}.eh.hedge{stroke:var(--fp-tree-edge);stroke-width:${WALL_WIDTH_HEDGE + 4};stroke-linecap:round}.eh.parapet{stroke-width:${WALL_WIDTH_EXTERNAL + WALL_HALO_EXTRA};stroke-linecap:square}.eh.fence{stroke-dasharray:10 4 2 4;stroke-width:3.5;stroke-linecap:butt}.eh.edge{stroke-width:3.5}/* 2.5D solids take no clicks: a tap or a pick goes through to the floor-level shape under them, as in 2D. Furniture is theexception: its group is data-f, so a tap on the block reaches it as it reaches the flat symbol. */.ws,.glass,.frame,.eh.top,.e.top,.obj,.stem,.stem-top,.trunk,.wfoot,.wl,.door-leaf,.opn{pointer-events:none}.bs,.bt{stroke:var(--fp-furniture);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.bt{fill:var(--fp-box-top)}.bs{fill:var(--fp-box-side)}.bs.w{fill:var(--fp-box-side-w)}/* B53.5: a leg or a plinth, the piece's own faces ${DARKEN_PCT} % darker. Two classes beat .bt/.bs, and they read the same variables, so paint on the piece reaches them. */.blk-dark .bt{fill:color-mix(in srgb,var(--fp-box-top) ${100 - DARKEN_PCT}%,black)}.blk-dark .bs{fill:color-mix(in srgb,var(--fp-box-side) ${100 - DARKEN_PCT}%,black)}.blk-dark .bs.w{fill:color-mix(in srgb,var(--fp-box-side-w) ${100 - DARKEN_PCT}%,black)}/* B53.12: a shower wall is theme glass and a mirror its own theme colour; neither takes the piece's paint (the rules read --fp-glass / --fp-mirror, not --fp-box-*). The top face is the lighter, a mirror's tilted tops catch the light. */.blk-glass .bt{fill:var(--fp-glass);fill-opacity:.28}.blk-glass .bs{fill:var(--fp-glass);fill-opacity:.14}.blk-glass .bs.w{fill:var(--fp-glass);fill-opacity:.2}.blk-mirror .bt{fill:color-mix(in srgb,var(--fp-mirror) 70%,white)}.blk-mirror .bs{fill:var(--fp-mirror)}.blk-mirror .bs.w{fill:color-mix(in srgb,var(--fp-mirror) 85%,black)}.shade{fill:var(--fp-shade);fill-opacity:var(--fp-shade-alpha);pointer-events:none}.shade .s2{fill-opacity:calc(var(--fp-shade-alpha) / 2)}.trunk{stroke:var(--fp-trunk);stroke-width:12;stroke-linecap:round}.dsolid .bs,.dsolid .bt{stroke:color-mix(in srgb,var(--fp-body) 60%,var(--fp-on-light))}.dsolid .bt{fill:color-mix(in srgb,var(--fp-body) 70%,var(--fp-on-dark))}.dsolid .bs{fill:var(--fp-body)}.dsolid .bs.w{fill:color-mix(in srgb,var(--fp-body) 80%,var(--fp-on-light))}.dsolid.radiator{--fp-body:color-mix(in srgb,var(--fp-idle) 55%,var(--fp-bg))}.dsolid.radiator.on{--fp-body:color-mix(in srgb,var(--fp-heater) 75%,var(--fp-bg))}.dsolid.speaker,.dsolid.tv{--fp-body:color-mix(in srgb,var(--fp-on-light) 62%,var(--fp-furniture))}.drv{fill:color-mix(in srgb,var(--fp-on-light) 55%,var(--fp-bg));stroke:var(--fp-on-dark);stroke-opacity:.45;stroke-width:1;vector-effect:non-scaling-stroke}.dsolid.speaker.on .drv{fill:var(--fp-dev-speaker)}.dsolid.speaker.media.on .drv{fill:var(--fp-dev-media)}.tv-screen{fill:color-mix(in srgb,var(--fp-on-light) 92%,var(--fp-bg));stroke:none}.dsolid.tv.on .tv-screen{fill:color-mix(in srgb,var(--fp-dev-tv) 80%,var(--fp-on-dark))}/* B53.6/B53.7: an AC unit and a control screen. The flat bodies and the wind take no clicks, by a class rule (an attribute would lose to author CSS). */.ac-body,.screen-body,.ac-wind{pointer-events:none}.ac-body{fill:color-mix(in srgb,var(--fp-idle) 30%,var(--fp-bg));stroke:var(--fp-idle);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.ac-body.cool{fill:color-mix(in srgb,var(--fp-dev-ac-cool) 40%,var(--fp-bg));stroke:var(--fp-dev-ac-cool)}.ac-body.heat{fill:color-mix(in srgb,var(--fp-dev-ac-heat) 40%,var(--fp-bg));stroke:var(--fp-dev-ac-heat)}.screen-body{fill:color-mix(in srgb,var(--fp-on-light) 85%,var(--fp-bg));stroke:var(--fp-idle);stroke-width:1;vector-effect:non-scaling-stroke}.screen-body.on{stroke:var(--fp-dev-screen)}.dsolid.ac{--fp-body:color-mix(in srgb,var(--fp-idle) 30%,var(--fp-bg))}.dsolid.ac.cool{--fp-body:color-mix(in srgb,var(--fp-dev-ac-cool) 40%,var(--fp-bg))}.dsolid.ac.heat{--fp-body:color-mix(in srgb,var(--fp-dev-ac-heat) 40%,var(--fp-bg))}.dsolid.screen{--fp-body:color-mix(in srgb,var(--fp-on-light) 62%,var(--fp-furniture))}.ac-vent{fill:color-mix(in srgb,var(--fp-on-light) 55%,var(--fp-bg));stroke:none}.dsolid.ac.cool .ac-vent{fill:var(--fp-dev-ac-cool)}.dsolid.ac.heat .ac-vent{fill:var(--fp-dev-ac-heat)}.screen-glass{fill:color-mix(in srgb,var(--fp-on-light) 92%,var(--fp-bg));stroke:none}.dsolid.screen.on .screen-glass{fill:color-mix(in srgb,var(--fp-dev-screen) 80%,var(--fp-on-dark))}.ac-wind path{fill:none;stroke:var(--fp-idle);stroke-width:3;stroke-linecap:round;opacity:.65;stroke-dasharray:.3 .7;animation:fp-wind 1.6s linear infinite}.ac-wind path:nth-child(2){animation-delay:-.5s}.ac-wind path:nth-child(3){animation-delay:-1s}.ac-wind.cool path{stroke:var(--fp-dev-ac-cool)}.ac-wind.heat path{stroke:var(--fp-dev-ac-heat)}@keyframes fp-wind{from{stroke-dashoffset:0}to{stroke-dashoffset:-1}}@media (prefers-reduced-motion:reduce){.ac-wind path{animation:none;stroke-dasharray:none;opacity:.45}}.stem{stroke:var(--fp-idle);stroke-width:1;stroke-opacity:.7;vector-effect:non-scaling-stroke}.stem-top{fill:var(--fp-idle);fill-opacity:.7}.ws{fill:var(--fp-wall-side);stroke:var(--fp-wall-top);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}/* A wall face is lit like a solid: a fixed light from the upper left. Faces turned to it are lighter, faces turned awaydarker, both by mixing the plain side with the theme's own light and dark text colours, so every theme and dark modekeep their hue. The foot is a darker band where the wall meets the floor; the highlight is a thin line on the near edge of the cap. */.ws.lit{fill:color-mix(in srgb,var(--fp-wall-side) 80%,var(--fp-on-dark))}.ws.dim{fill:color-mix(in srgb,var(--fp-wall-side) 78%,var(--fp-on-light))}.wfoot{fill:var(--fp-on-light);fill-opacity:.16;stroke:none}.wl{stroke:var(--fp-on-dark);stroke-opacity:.55;stroke-width:1;stroke-linecap:round;vector-effect:non-scaling-stroke}.ws.fence{fill:var(--fp-wall-fence);fill-opacity:.4;stroke:var(--fp-wall-fence)}.ws.hedge{fill:var(--fp-tree);stroke:var(--fp-tree-edge)}.ws.sealed{fill:var(--fp-sealed);stroke:var(--fp-sealed)}/* B53.9, wall colours. A wall piece with its own colour is class wc with --fp-wall-c in its style (a class rule, never apresentation attribute, which any author rule outranks). These sit after every kind rule above and carry [style], so aper-wall colour beats the layout's default (a group variable, or the wcx rule) and the default beats the theme's token.A face reads --fp-wall-side and --fp-wall-top, so they are redeclared on the element itself from the same colour: lit anddim faces keep their shading. The layout's external colour reaches the external faces through .wcx, set on its group. */.e.wc[style]{stroke:var(--fp-wall-c)}.wcx .ws.external,.wcx .ws.parapet{--fp-wall-top:var(--fp-wall-external);--fp-wall-side:color-mix(in srgb,var(--fp-wall-external) calc(var(--fp-wall-side-share,55%) + 5%),var(--fp-bg))}.ws.wc[style]{--fp-wall-top:var(--fp-wall-c);--fp-wall-side:color-mix(in srgb,var(--fp-wall-c) var(--fp-wall-side-share,55%),var(--fp-bg))}.ws.fence.wc[style]{fill:var(--fp-wall-c);stroke:var(--fp-wall-c)}.frame{fill:var(--fp-frame);stroke:var(--fp-frame);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.glass{fill:var(--fp-window);fill-opacity:.35;stroke:var(--fp-window);stroke-width:1;vector-effect:non-scaling-stroke}.glass.g-glass{fill:var(--fp-glass);stroke:var(--fp-glass)}/* An opening that is open (a contact sensor on, a lock left unlocked) is red on the wall face as it is in 2D, an alarm thesame; an open cover keeps its own orange. Unavailable and unknown are none of these. A closed door is a painted leaf. */.door-leaf{fill:var(--fp-door);fill-opacity:.85;stroke:var(--fp-on-light);stroke-opacity:.6;stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.opn{fill:var(--fp-open-door);fill-opacity:.3;stroke:var(--fp-open-door);stroke-width:2;stroke-linejoin:round;vector-effect:non-scaling-stroke}.opn.cover-open{fill:var(--fp-open-door);stroke:var(--fp-open-door)}.opn.band{fill-opacity:1}.glass.open,.glass.alarm,.ws.sealed.open,.ws.sealed.alarm{fill:var(--fp-open-door);stroke:var(--fp-open-door)}.glass.open,.glass.alarm{fill-opacity:.55}.glass.cover-open,.ws.sealed.cover-open{fill:var(--fp-open-door);stroke:var(--fp-open-door)}.e.none{stroke:var(--fp-idle);stroke-width:1;stroke-dasharray:2 5;opacity:.6}.e.se{stroke-width:1.5}.tread{stroke:var(--fp-tread);stroke-width:1.5;fill:none}/* A stair that goes down or both ways (stairs.ts): an arrow on its axis, and going down the steps darkened toward the low end.Both take no click (finding 18): the flight underneath is the target. --fp-night is the one dark veil every theme has. */.stair-dir{fill:none;stroke:var(--fp-wall);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}.stair-shade{fill:var(--fp-night);pointer-events:none}/* The same stairs in 2.5D, going down: a well in the floor. Walls and treads take .stair-shade as a veil, darker with depth. */.well-wall,.well-floor{fill:var(--fp-wall-side)}.well-tread{fill:var(--fp-box-top)}.well-riser{fill:var(--fp-box-side)}.well-edge{fill:none;stroke:var(--fp-wall-top);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}.well-rim{fill:var(--fp-box-side);stroke:var(--fp-wall-top);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}/* S8.11 (Diego's field report: "openings must be transparent and make the wall under them transparent too"): anopening no longer paints a band over the wall — renderFloor cuts a real hole in the wall layer with an SVGmask, so whatever is under it (a room's own fill, its texture, the background) shows through. This line stillexists in the markup, at the same place in the DOM it always was, because the editor's own hit order relies onit: its .opening rule (pointer-events:stroke, editor-app.ts's stylesheet) and hitOf()'s closest("line.opening")both need a real, hit-testable shape at the gap. It just paints nothing any more. */.opening{stroke:transparent;pointer-events:none}/* S4.13 (Opus review): was pointer-events:none, so a click on "tech area" or any other structure line always fellthrough to the room under it - the line rendered but took no clicks of its own, ever, on any floor. "all" matches.room{pointer-events:all} just above: a fill:none shape still needs the flag or its interior (a rect's, here) andits zero-area line never receive a hit at all. */.extra{fill:none;stroke:var(--fp-idle);stroke-dasharray:6 4;stroke-width:1.2;vector-effect:non-scaling-stroke;pointer-events:all}.door{stroke:var(--fp-door)}.door-glass{stroke:var(--fp-glass)}.door-window{stroke:var(--fp-window)}.door-sealed{stroke:var(--fp-sealed);stroke-dasharray:10 6}/* S10.3: a triggered vibration sensor gives the door the same red as an open contact, but solid - dashed keepsmeaning "open" alone. This rule comes before .door.open in source order and sets no dasharray of its own, so adoor that is both open and vibrating still ends up dashed: .open's dasharray, asserted after this one, wins onthat property (both selectors are two classes each, equal specificity), while the shared stroke colour agreeseither way. */.door.alarm{stroke:var(--fp-open-door)}/* S9.1: an open contact door or window (or one left unlocked, S4.24/2026-09-28) is dashed, in --fp-open-door(default --fp-dev-contact; the card's open_color option overrides it — a class rule, not a presentationattribute, per finding 18). A cover door's own open state (.cover-open) is unrelated to contact and keeps itsplain orange, undashed; it comes after .open in source order and both selectors are two classes each, so on adoor that somehow carries both, .cover-open wins on every property it sets, including the dasharray itexplicitly clears back to none. render.ts never sets .cover-open on a window or glass door at all — therecover is curtains, not a security state (Diego, 2026-09-28). */.door.open{stroke:var(--fp-open-door);stroke-dasharray:10 6}.door.cover-open{stroke:var(--fp-open-door);stroke-dasharray:none}/* S14.5: a tripped open doorway is a solid band in the alert colour, whatever tripped it (open, vibrating, cover open), at full strength evenwhile selected. Three classes, so it outranks .door.open's dash and the selected-faint rule below without depending on source order. */.door.door-open.band{stroke:var(--fp-open-door);stroke-dasharray:none;stroke-opacity:1}/* S8.9 finding 3: a door's own stroke is now as thin as the internal wall it sits on, so this invisible twin(drawn first, same data-d, at the old fixed 22 cm) keeps the click target exactly as wide as it always was. */.door-hit{stroke:transparent;pointer-events:stroke;cursor:move}/* S23.7: plan symbols. A window's own line is quiet while it is not selected; its symbol is three hairlines (window, slit), red onlywhile open, alarmed or its cover is open. S25.D1: a door or glass door has no symbol and no leaf. Open or with no sensor it is a hole(its own line is quiet); closed (a sensor says off, or a lock says locked, and none is open, unlocked or jammed) its own line is the thick line across the gap (CLOSED_DOOR_BAND), in --fp-door / --fp-glass. */.door.quiet{stroke:transparent}/* Studio only (2026-10-12): the editor has no live state, so every sensorless door is a hole and was invisible. It draws a faint dashed guide in thedoor colour instead, thin whatever the zoom, like .e.none. Two classes plus the kind class, so it outranks .door and .door-glass whatever the source order. */.door.guide{stroke:var(--fp-door);stroke-width:1.5px;stroke-dasharray:4 4;stroke-opacity:.55;vector-effect:non-scaling-stroke;stroke-linecap:butt}.door.guide.door-glass{stroke:var(--fp-glass)}.door-sym{fill:none;stroke:var(--fp-door);stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none}.door-sym.k-window,.door-sym.k-slit,.door-sym.k-fullwindow{stroke:var(--fp-window)}.door-sym.open,.door-sym.alarm,.door-sym.cover-open{stroke:var(--fp-open-door)}/* S1 (Opus review of S23): a window's pane fills the whole cut, so the outer half of the gap on an outer wall is glass, not theboard; opaque, a glass tint mixed into the bare room. Its jambs are window hairlines, red with the state like the symbol. */.win-pane{fill:color-mix(in srgb,var(--fp-window) 15%,var(--fp-bg));stroke:none;pointer-events:none}.win-pane.open,.win-pane.alarm{fill:color-mix(in srgb,var(--fp-open-door) 15%,var(--fp-bg))}.win-jamb{fill:none;stroke:var(--fp-window);stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none}.win-jamb.open,.win-jamb.alarm,.win-jamb.cover-open{stroke:var(--fp-open-door)}.dev.unbound path{stroke:var(--fp-warn);stroke-width:1.5;stroke-dasharray:3 2}.dev path{fill:var(--fp-idle);fill-opacity:.7}.dev-light .lamp-stroke{fill:none;stroke:var(--fp-idle);stroke-opacity:.7}/* S23.4 (V10): an on glyph is ink on its solid disc, 4.5:1 in every theme. g.dev.on path (0,2,2) on purpose: it must beat.dev.dev-motion path's fade, .dev.outdoor path and .dev-camera path, and still lose to the camera cone (0,3,1). */g.dev.on path{fill:var(--fp-dev-ink,var(--fp-on-dark));fill-opacity:1}g.dev.on .lamp-stroke{fill:none;stroke:var(--fp-dev-ink,var(--fp-on-dark));stroke-opacity:1}.dev-camera path{fill:var(--fp-dev-camera)}.dev.dev-camera path.cone{fill:var(--fp-dev-camera);fill-opacity:var(--fp-alpha);pointer-events:none}.dev.outdoor path{fill:var(--fp-dev-garden)}/* S2.9: --fp-dev names the active colour per type; switch and humidity fall back to idle grey (on and off look the same). */${DEV_ON_RULES}/* S23.4: the glyph ink that goes with each --fp-dev above, the same rules with -ink appended to the token (themeExtras writes one per colour). */${DEV_ON_RULES.replace(/\{--fp-dev:var\((--fp-[a-z_-]+)\)\}/g,"{--fp-dev-ink:var($1-ink)}")}/* S14.8: a plug with a readable draw (renderFloor wrote --fp-heat, 0..1) runs cool -> mid -> hot. Same specificity class as .dev-plug.on plus an attribute, so it wins; a plug with noreading has no --fp-heat and keeps --fp-dev-plug, exactly as before. */.dev-plug.on[style*="--fp-heat"]{--fp-dev:color-mix(in oklch,color-mix(in oklch,var(--fp-heat-cool) calc((1 - min(var(--fp-heat) * 2,1)) * 100%),var(--fp-heat-mid)) calc((1 - max(var(--fp-heat) * 2 - 1,0)) * 100%),var(--fp-heat-hot))}/* S7.10: an error vacuum wears --fp-danger on its icon, two classes ahead of the plain idle-grey .dev path rule above. */.dev.danger path{fill:var(--fp-danger)}.dev.danger .halo{fill:var(--fp-danger);fill-opacity:1;stroke:none}g.dev.danger path{fill:var(--fp-danger-ink);fill-opacity:1}/* S4.25: an unlinked item has no on/off state of its own, so it never carries .on — it stays at the plain .devpath idle-grey rule above unless the instance has its own --fp-dev-fill colour override, which this rule(three classes, out-specifies the two-class .dev path default) lets through. */.dev.unl path{fill:var(--fp-dev-fill,var(--fp-idle))}/* S23.4 (V9): off is quiet, the glyph alone. The disc stays painted at fill-opacity 0, not fill:none, so it still takes the click. On is a solid disc. */.dev .halo{fill:var(--fp-disc);fill-opacity:0;stroke:none;stroke-width:1;vector-effect:non-scaling-stroke}.dev.on .halo{fill:var(--fp-dev-fill,var(--fp-dev));fill-opacity:1;stroke:none}.dev-light:not(.on):not(.unavailable) .halo{fill:var(--fp-disc);fill-opacity:.72;stroke:var(--fp-idle);stroke-opacity:.32;stroke-width:1}.dev-light.on .halo{filter:drop-shadow(0 0 9px var(--fp-dev-fill,var(--fp-dev)))}/* S23.8 (V13): a lamp's light falls off from the lamp (the shared #fp-lamp-falloff mask, alpha 1 at the lamp, .33 at 60 %, 0 atthe reach) and blends like light: screen over a dark theme, multiply over a light one (--fp-glow-blend, ink.ts themeExtras). */.aura{fill:var(--fp-aura);fill-opacity:calc(.55 * var(--fp-dev-opacity,1));mix-blend-mode:var(--fp-glow-blend,normal);pointer-events:none}mask.fp-falloff{mask-type:alpha}/* S8.13: a triggered motion or contact sensor. Its disc is filled harder than any other on disc and ringed in its owncolour, and a ring pulses out from under it. An open contact door gets a wide pulsing line under its own. */.dev-motion.on .halo,.dev-contact.on .halo{stroke:var(--fp-outline);stroke-width:2}.ping{fill:none;stroke:var(--fp-dev);stroke-width:3;vector-effect:non-scaling-stroke;pointer-events:none;transform-box:fill-box;transform-origin:center;animation:fp-ping 1.6s ease-out infinite}@keyframes fp-ping{from{transform:scale(1);opacity:.9}to{transform:scale(calc(1 + 1.2*var(--fp-fx,1)));opacity:0}}.door-alert{stroke:var(--fp-open-door);stroke-opacity:.45;stroke-linecap:butt;pointer-events:none;animation:fp-door 1.6s ease-in-out infinite alternate}@keyframes fp-door{from{stroke-opacity:.2}to{stroke-opacity:.6}}/* S9.4: a playing speaker or media device sends out two arcs from under its disc, the same pattern as the ping above(a shape in the group, transform-box:fill-box so it scales from its own centre, held still under reduced motion) —staggered by animation-delay instead of drawn one on top of the other, so they read as a sound radiating outward.Opus review finding 8: the wave used to be two <path> semicircles, each scaling about its own bbox centre — asemicircle's bbox sits off the disc's own centre, so the two arcs visibly grew from different points, not thehalo's. It is a <circle> now, like .ping: a circle's bbox is always the square centred on (cx,cy), so scaling itabout "center" is automatically concentric with the halo, whatever arc stroke-dasharray leaves visible — and,like .ping, it needs no tag-qualified specificity repeat any more (CLAUDE.md finding 10's own guard from S9.4,dropped below): the ".dev.on path{fill:...}" rule above only ever matches a <path>, never a <circle>. */.wave{fill:none;stroke:var(--fp-dev);stroke-width:2;vector-effect:non-scaling-stroke;pointer-events:none;transform-box:fill-box;transform-origin:center;animation:fp-wave 1.6s ease-out infinite}.wave.w2{animation-delay:.8s}@keyframes fp-wave{from{transform:scale(1);opacity:.8}to{transform:scale(calc(1 + 1.4*var(--fp-fx,1)));opacity:0}}/* S14.3 (spec item 6): a siren's rings are the speaker's again, twice the radius at the end (4.8 against 2.4), a thicker line, a faster beat. */.siren-ring{fill:none;stroke:var(--fp-dev);stroke-width:3.5;vector-effect:non-scaling-stroke;pointer-events:none;transform-box:fill-box;transform-origin:center;animation:fp-siren 1s ease-out infinite}.siren-ring.w2{animation-delay:.5s}@keyframes fp-siren{from{transform:scale(1);opacity:1}to{transform:scale(calc(1 + 3.8*var(--fp-fx,1)));opacity:0}}/* S24.5: the ring round what a search or the Outline went to. Three beats, then the host drops it. Under reduced motion itstands still, a plain ring for the same moment (the rule below). */.locate{fill:none;stroke:var(--fp-ink);stroke-width:3;vector-effect:non-scaling-stroke;pointer-events:none;transform-box:fill-box;transform-origin:center;animation:fp-locate .8s ease-out 3}@keyframes fp-locate{from{transform:scale(.6);opacity:1}to{transform:scale(1.6);opacity:0}}@media (prefers-reduced-motion:reduce){.ping,.door-alert,.wave,.siren-ring{animation:none}.ping,.wave{transform:scale(calc(1 + .5*var(--fp-fx,1)));opacity:.6}.siren-ring{transform:scale(calc(1 + 2*var(--fp-fx,1)));opacity:.8}}@media (prefers-reduced-motion:reduce){.locate{animation:none;opacity:1}}/* S23.5 (V12): unavailable is its own mark, not a faded off: no disc, a dashed warn ring, the glyph at idle and a slash badge(.gone-mark, a circle and a line, so no path rule paints it). g.dev.unavailable path (0,2,2) outranks the per-type tints. */.dev.unavailable .halo{fill-opacity:0;stroke:var(--fp-warn);stroke-width:1.5;stroke-dasharray:3 2}g.dev.unavailable path{fill:var(--fp-idle);fill-opacity:.7}.gone-mark{pointer-events:none}.gone-mark circle{fill:var(--fp-bg);stroke:var(--fp-warn);stroke-width:1.5;vector-effect:non-scaling-stroke}.gone-mark line{stroke:var(--fp-warn);stroke-width:1.5;stroke-linecap:round;vector-effect:non-scaling-stroke}.dev.dim{opacity:.3}/* S7.8: a person glides to the room its room sensor names. The position is an inline CSS transform, not an attribute, sothis rule can animate it; the card replays the old position before the new one (a FLIP), because each render builds newnodes. Away is a person at 35 %, with the away mark in the group; unavailable wears the gone mark like every device. */.dev-person{transition:transform .6s ease}.dev-person.away{opacity:.35}.dev-person .away-mark{fill:var(--fp-idle);stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke}.dev-car.away{opacity:.35}.dev-car .away-mark{fill:var(--fp-idle);stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke}@media (prefers-reduced-motion:reduce){.dev-person{transition:none}}/* S7.9: a radar target dot, one per tracked person, in the radar's own colour, taking no clicks. */.target{fill:var(--fp-dev-radar);stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none}/* S7.10: a cleaning vacuum's icon spins slowly; docked, paused, returning and error do not (the .spin class is onlyever added while state is "cleaning" — see vacuumSpinClass). transform-box/-origin keep the spin about theglyph's own centre instead of the SVG viewport's corner, the default CSS transform origin on an SVG shape. */.dev-vacuum.spin path{transform-box:fill-box;transform-origin:center;animation:fp-spin 4s linear infinite}@keyframes fp-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.dev-vacuum.spin path{animation:none}}.vac-trail{fill:none;stroke:var(--fp-dev-vacuum);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:5 4;stroke-opacity:.75;vector-effect:non-scaling-stroke;pointer-events:none}.dev-motion{--fp-fade:0}.dev.dev-motion path{fill:color-mix(in srgb,var(--fp-motion) calc(var(--fp-fade) * 100%),var(--fp-idle))}.fp-cam-bg{fill:var(--fp-room);stroke:var(--fp-idle);stroke-width:1}.fp-cam-thumb{cursor:pointer}.fp-cam-thumb.fp-cam-ed{pointer-events:none;cursor:auto}.heater{stroke:var(--fp-idle)}.heater.on{stroke:var(--fp-heater)}.val,.lbl{fill:var(--fp-text);paint-order:stroke;stroke:var(--fp-outline);stroke-width:3;stroke-linejoin:round}.lbl-leader{stroke:var(--fp-text);opacity:.5;pointer-events:none}.lbl-tag{fill:var(--fp-outline);stroke:none;pointer-events:none}.lbl-on{pointer-events:none}/* S25.5: a fanned stack. Leader, pin and name never take a click (finding 18: class rules); a member stays drawn at far. */.spider-leader{stroke:var(--fp-text);stroke-opacity:.6;stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none}.spider-pin{fill:var(--fp-text);fill-opacity:.8;pointer-events:none}.spider-lbl{fill:var(--fp-text);paint-order:stroke;stroke:var(--fp-outline);stroke-width:3;stroke-linejoin:round;font-family:var(--fp-font);font-weight:500;pointer-events:none}/* S25.3: room badges. Hidden unless the plan root says far or mid (data-detail); never a click target (finding 18: a class rule, not an attribute). */.room-badge{display:none;pointer-events:none}[data-detail="far"] .room-badge,[data-detail="mid"] .room-badge{display:inline}[data-ed] .room-badge{display:inline}.room-badge *{pointer-events:none}.rb-plate{fill:var(--fp-outline);fill-opacity:.85;stroke:none}.rb-t{fill:var(--fp-text);font-family:var(--fp-font);font-weight:500;font-variant-numeric:tabular-nums}.rb-light{fill:var(--fp-dev-light)}.rb-motion{fill:var(--fp-dev-motion)}.rb-alert{fill:var(--fp-danger)}.rb-open{fill:var(--fp-open-door)}/* S55: a room's corner badges. The card's take hover and tap for the bubble; the editor's take nothing (finding 18: class rules, not attributes). Lit colours are the plan's own device colours. */.cb{pointer-events:all;cursor:default}.cb.cb-ed{pointer-events:none}.cb-bg{fill:var(--fp-outline);fill-opacity:.85;stroke:var(--fp-idle);stroke-width:1;vector-effect:non-scaling-stroke}.cb.on .cb-bg{fill-opacity:.96;stroke-width:1.6}.cb-i{fill:var(--fp-idle)}.cb-lights.on .cb-i{fill:var(--fp-dev-light)}.cb-lights.on .cb-bg{stroke:var(--fp-dev-light)}.cb-motion.on .cb-i{fill:var(--fp-dev-motion)}.cb-motion.on .cb-bg{stroke:var(--fp-dev-motion)}.cb-energy.on .cb-i{fill:var(--fp-on)}.cb-energy.on .cb-bg{stroke:var(--fp-on)}.cb-climate.cb-heat .cb-i{fill:var(--fp-dev-ac-heat)}.cb-climate.cb-heat .cb-bg{stroke:var(--fp-dev-ac-heat)}.cb-climate.cb-cool .cb-i{fill:var(--fp-dev-ac-cool)}.cb-climate.cb-cool .cb-bg{stroke:var(--fp-dev-ac-cool)}.cb-air.on .cb-i{fill:var(--fp-warn)}.cb-air.on .cb-bg{stroke:var(--fp-warn)}.cb-smoke.on .cb-i{fill:var(--fp-danger)}.cb-smoke.on .cb-bg{stroke:var(--fp-danger)}/* S23.1: one label style. A name is never faded: it is the text colour mixed into the surface it sits on (--fp-under,set per name by renderFloor), solid, so it reads as part of the room yet clears 4.5:1 on it. 92% is the least textthat passes on every theme's surface (light garden 4.56, terminal pavement 4.67). A device's or an extra's name sits onno one surface and keeps the plain text colour. One font, Home Assistant's own. */:host,svg{--fp-font:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,system-ui,sans-serif))}.lbl,.val{font-family:var(--fp-font)}.lbl{font-weight:500}.lbl[data-rl]{--fp-label:color-mix(in srgb,var(--fp-text) 92%,var(--fp-under,var(--fp-room-empty)));fill:var(--fp-label)}.lbl.out{font-style:italic}.lbl[data-rl].out{--fp-label:color-mix(in srgb,var(--fp-text-out,var(--fp-text)) 92%,var(--fp-under,var(--fp-room-empty)))}.val{font-variant-numeric:tabular-nums}.mg{stroke:var(--fp-measure);stroke-width:.5;vector-effect:non-scaling-stroke}.mg.m{stroke-width:1}.sel{stroke:var(--fp-ink)}.door-open.sel:not(.open):not(.alarm):not(.cover-open){stroke-opacity:.35}.h{fill:var(--fp-bg);stroke:var(--fp-ink);stroke-width:1.5}/* S25.2: semantic zoom. renderFloor writes data-detail on the plan root (far, mid or near; none is near); every level rule is here, so the editor andthe card cannot differ. Far: a device that is off or idle is not drawn; one that is on, alerting (class danger, or needs-attention: what the Overview lists) or unavailable keeps its disc as a half-size dot(the glyph and the badges go). Far and mid: a device's name and reading go; a room's name and reading (data-rl, data-rv) and an extra's name stay.The selected device is always whole. */[data-detail="far"] .dev:not(.on):not(.danger):not(.unavailable):not(.needs-attention):not(.sel):not(.spider),[data-detail="far"] .heater.off,[data-detail="far"] .stem,[data-detail="far"] .stem-top{display:none}[data-detail="far"] .dev:not(.sel):not(.spider) path:not(.cone),[data-detail="far"] .dev:not(.sel):not(.spider) .gone-mark,[data-detail="far"] .dev:not(.sel):not(.spider) .away-mark{display:none}[data-detail="far"] .dev:not(.sel):not(.spider) .halo{transform-box:fill-box;transform-origin:center;transform:scale(.5)}[data-detail="far"] .dev.needs-attention:not(.on):not(.danger):not(.unavailable):not(.sel):not(.spider) .halo{fill:var(--fp-warn);fill-opacity:1;stroke:var(--fp-ink);stroke-opacity:1;stroke-width:1.5px;vector-effect:non-scaling-stroke}[data-detail="far"] text.lbl:not([data-rl]):not(.extra + .lbl),[data-detail="mid"] text.lbl:not([data-rl]):not(.extra + .lbl),[data-detail="far"] text.val:not([data-rv]),[data-detail="mid"] text.val:not([data-rv]){display:none}[data-hide-dev-icons] .dev > :not(.cone){display:none}.vac-dock{fill:none;stroke:var(--fp-dev-vacuum);stroke-opacity:.5;stroke-width:1.4;stroke-dasharray:3 2;vector-effect:non-scaling-stroke;pointer-events:none}.vac-dir{fill:var(--fp-dev-vacuum);fill-opacity:.9;stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none}.furn:not(.away){filter:drop-shadow(0 1.5px 2px rgba(0,0,0,.2))}.dev .halo,.dev path,.aura,.room,.door{transition:fill .2s ease,fill-opacity .2s ease,stroke .2s ease,opacity .22s ease,filter .22s ease}@media (prefers-reduced-motion:reduce){.dev .halo,.dev path,.aura,.room,.door{transition:none}}`;

const COLOR = /^#[0-9a-fA-F]{6}$/;
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** x, y, w, h. */
/** Fixed regardless of a door's own visible stroke (S8.9): the box a door blocks room/zone names from (S7.15) and
 *  its invisible click target below, so a thinner internal door stays exactly as easy to hit and as good an
 *  obstacle as it always was. The label placer widens the door's line by half of it. */
const DOOR_HIT_WIDTH = 22;
/**
 * S8.9 part 2: a door or window's own stroke takes the thickness of the wall segment it lies on. Reuses the same
 * `nearestEdge` lookup the editor already snaps a door to when it is placed or dragged (editor-app.ts's `HOST`,
 * `{ walls: true }`), so rendering and snapping can never disagree about which wall a door is on. A door's
 * midpoint sits right on the wall line once snapped, so `DOOR_WALL_TOL` covers rounding plus real coincident edges
 * (two rooms sharing a wall, or a room wall drawn over the outline) — never a real search radius beyond that. Off
 * every wall, or on a zone/boundary edge, a door is a plain internal one.
 *
 * Opus review, defect 4: several edges can coincide at a door (an outline edge under a room edge, two rooms sharing
 * one edge with different kinds each), and every one of them is drawn — so the widest kind among all of them is
 * what actually shows, not whichever `nearestEdge` kept on a tie. `edgeKindsNear` collects every non-zone room
 * edge, outline edge and free wall within `DOOR_WALL_TOL` of the door's midpoint that runs parallel to it; "external"
 * wins if present anywhere in that set (the only two door widths are "external" and everything else).
 */
const DOOR_WALL_TOL = 10; // cm
export function wallWidthAt(f: Floor, a: Pt, b: Pt): number {
  const len = dist(a, b) || 1;
  const dir: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const kinds = edgeKindsNear(f, mid(a, b), dir, DOOR_WALL_TOL);
  return kinds.includes("hedge") ? WALL_WIDTH_HEDGE : kinds.includes("external") || kinds.includes("parapet") ? WALL_WIDTH_EXTERNAL : WALL_WIDTH;
}
/** cm wide a door's floor line is drawn in 2.5D (see the doors loop in renderFloor). */
const DOOR_THRESHOLD_25D = 4;
/** The thickness of a slit window's line, as a share of the wall it sits in. */
const SLIT_BAND = 0.4;
/** A closed door or glass door (2D) is drawn this many times as thick as the wall it sits in, centred on it (Diego, 2026-10-09: "a closed door is a thick line"),
 *  but never thicker than an external wall: on one, 1.6x stuck 6 cm out each side and covered the room's border. */
const CLOSED_DOOR_BAND = 1.6;
/** A selected door or window is always 8 cm wider than its own thickness, whichever wall it sits on. */
const DOOR_SELECT_EXTRA = 8;
/** An opening's stroke must fully erase the (possibly thicker) wall under it: the wall's own thickness, plus enough
 *  margin so no sliver of it shows at the edges (S8.9 part 3) — and, since S8.11, strictly more than the wall's own
 *  halo margin (`WALL_HALO_EXTRA`), for internal walls same as external. Opus review (2026-09-26): this used to be
 *  a flat 2cm, exactly equal to WALL_HALO_EXTRA, so the cut's own edge landed exactly on the halo's edge — two
 *  independently antialiased edges on the same line do not reliably cancel, leaving a faint blended line along the
 *  hole (`renderFloor` test "S8.11 fix (halo seam...)" in card.spec.ts). One more cm of margin than the halo's own
 *  puts the cut's edge a clean centimetre past the halo's, with room to spare. */
const OPENING_EXTRA = WALL_HALO_EXTRA + 2;
/** A short, deterministic tag for a string (FNV-1a, 32-bit, base36). Not security-sensitive: only used to keep a
 *  generated id short while still varying with its content. Exported (S9.5): the active-devices list panel keys
 *  its localStorage entry off a hash of the card's own config, the same idea as the mask and pattern ids below. */
export { tag }; // lives in fmt.ts now, so solids.ts can mint a clip id without importing this file
type Box = [number, number, number, number];
/** Does the segment p-q touch the box (Liang-Barsky clip)? A leader is a thin line: its bounding box would claim a whole diagonal of space. */
const segHitsBox = (p: Pt, q: Pt, [x, y, w, h]: Box): boolean => {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (const [d, lo] of [[-dx, p[0] - x], [dx, x + w - p[0]], [-dy, p[1] - y], [dy, y + h - p[1]]] as const) {
    if (d === 0) { if (lo < 0) return false; continue; }
    const t = lo / d;
    if (d < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
};
const meets = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** `p` turned clockwise by `deg` degrees about `pivot` (y points down, so this is the direction SVG's rotate() turns). */
export function rotateAbout(p: Pt, deg: number, pivot: Pt): Pt {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = p[0] - pivot[0], dy = p[1] - pivot[1];
  return [pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c];
}

/** The one point every floor turns about: the centre of the box round all outlines together. With no outline anywhere, the origin. */
export function planPivot(l: Layout): Pt {
  const all = Object.values(l.floors).flatMap((f) => f.outline);
  if (!all.length) return [0, 0];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** cm a camera's cone reaches from its own centre (read by the cone radius below and by `viewBoxFor`). */
export const DEVICE_REACH = 100;
/** cm a lit lamp's aura reaches from its own centre. S8.13: 1.5x the camera's, at Diego's request (2026-09-26). */
export const LIGHT_REACH = 150;
/** cm an open door's alert line is wider than the door's own line (S8.13). */
export const DOOR_ALERT_EXTRA = 16;

/** The box that fits every structural point on the floor plus `pad`, in what the screen shows: turned by `rotate`
 * when there is one. Bounds on `structuralPoints` (outline, rooms, stairs, walls, furniture, unlinked), not just
 * the outline (Diego field report, 0.12.14: a garden shed drawn outside the house outline was clipped by the
 * card's default view with no way to zoom out to it), so anything drawn on the plan — a garden, a shed, a
 * structure outside the walls — is always in the default view. Devices are not in that unconditional set: only a
 * lit lamp or a camera widens the box, by its own reach, and only when it is near the rest of the plan already
 * (S5.7, S8.13) — a device dragged or imported far outside the house must not balloon the view the way a real
 * garden structure should, so it stays off view exactly as before this fix. In "2.5d" the tallest drawn height widens the box
 * up and to the right too (heights count: a wall drawn 250 cm up must not be clipped). */
export function viewBoxFor(f: Floor, pad = 60, rotate?: { deg: number; pivot: Pt }, view: PlanView = "2d", tilt?: number): { x: number; y: number; w: number; h: number } {
  const content = buildingFocusPoints(f);
  if (!content.length) return { x: -pad, y: -pad, w: 1000 + 2 * pad, h: 1000 + 2 * pad };
  const turn = (p: Pt) => (rotate && rotate.deg % 360 ? rotateAbout(p, rotate.deg, rotate.pivot) : p);
  const boxes = content.map((p) => [turn(p), pad] as const);
  // Only a lamp or camera on or near the plan counts: one far outside it (a stray drag, a layout in mm) stays off
  // view, as before, instead of shrinking the house to a speck. Its centre is the one the aura is drawn at.
  const cx = content.map((p) => p[0]), cy = content.map((p) => p[1]);
  const near = (c: Pt, r: number) => c[0] >= Math.min(...cx) - r && c[0] <= Math.max(...cx) + r && c[1] >= Math.min(...cy) - r && c[1] <= Math.max(...cy) + r;
  for (const d of f.devices) {
    const r = d.type === "light" ? LIGHT_REACH * fxScale(d) : d.type === "camera" ? DEVICE_REACH : 0;
    const c = "a" in d ? mid(d.a, d.b) : ([d.x, d.y] as Pt);
    if (r && c.every(Number.isFinite) && near(c, r)) boxes.push([turn(c), r]);
  }
  // 2.5D: heights draw up and to the right on the screen, whatever the plan's own turn, so the box grows in the screen frame.
  const ob = obliqueFor(tilt), tall = view === "2.5d" ? tallestDrawn(f) * ob.rise : 0;
  const x0 = Math.min(...boxes.map(([p, r]) => p[0] - r)), y0 = Math.min(...boxes.map(([p, r]) => p[1] - r)) - tall;
  const x1 = Math.max(...boxes.map(([p, r]) => p[0] + r)) + tall * ob.skew, y1 = Math.max(...boxes.map(([p, r]) => p[1] + r));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** S136: Focuses framing on the building (outline, indoor rooms, structures, terraces, walls, stairs, doors) plus nearby outdoor items within 600 cm, ignoring huge garden/land/road lots so the house stays framed. Falls back to `structuralPoints` when no building is present. */
const LAND_KINDS = new Set<RoomKind>(["garden", "pavement", "road", "water", "fill", "zone"]);
const LAND_MARGIN_CM = 600;
function buildingFocusPoints(f: Floor): Pt[] {
  const bld: Pt[] = [];
  const addBld = (p: unknown) => { if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) bld.push([p[0], p[1]]); };
  for (const p of f.outline ?? []) addBld(p);
  for (const r of f.rooms ?? []) if (!LAND_KINDS.has(r.kind)) for (const p of r.pts ?? []) addBld(p);
  for (const t of f.stairs ?? []) for (const p of t.pts ?? []) addBld(p);
  for (const k of ["walls", "doors", "openings"] as const) for (const o of f[k] ?? []) { addBld(o.a); addBld(o.b); }
  if (!bld.length) return structuralPoints(f);
  const bx0 = Math.min(...bld.map((p) => p[0])) - LAND_MARGIN_CM;
  const bx1 = Math.max(...bld.map((p) => p[0])) + LAND_MARGIN_CM;
  const by0 = Math.min(...bld.map((p) => p[1])) - LAND_MARGIN_CM;
  const by1 = Math.max(...bld.map((p) => p[1])) + LAND_MARGIN_CM;
  const withinLotMargin = (p: Pt) => p[0] >= bx0 && p[0] <= bx1 && p[1] >= by0 && p[1] <= by1;
  const out = [...bld];
  const addNear = (p: unknown) => { if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && withinLotMargin([p[0], p[1]])) out.push([p[0], p[1]]); };
  for (const r of f.rooms ?? []) {
    if (!LAND_KINDS.has(r.kind) || !Array.isArray(r.pts) || !r.pts.length) continue;
    const pts = r.pts.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (pts.length && pts.every(withinLotMargin)) pts.forEach((p) => out.push([p[0], p[1]]));
  }
  for (const o of f.extras ?? []) { addNear(o.a); addNear(o.b); }
  for (const m of f.furniture ?? []) {
    const wp = worktopPts(m);
    if (wp) { wp.forEach(addNear); continue; }
    if (m.symbol !== "car" || ![m.x, m.y, m.w, m.h, m.rot].every(Number.isFinite)) addNear([m.x, m.y]);
    else for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) addNear(turnAbout([m.x + (dx * m.w) / 2, m.y + (dy * m.h) / 2], m.rot, [m.x, m.y]).map((v) => Math.round(v * 1e6) / 1e6));
  }
  for (const u of f.unlinked ?? []) addNear([u.x, u.y]);
  return out;
}

/** Every drawn structural point on the floor: outline, rooms, stairs, walls, doors, openings, extras, furniture
 * (its centre) and unlinked sensors. Devices are deliberately excluded — `viewBoxFor` bounds on their reach, not
 * their raw position (see its own comment); `contentPoints` below is the wider set that does include them. */
function structuralPoints(f: Floor): Pt[] {
  const out: Pt[] = [];
  const add = (p: unknown) => { if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) out.push([p[0], p[1]]); };
  for (const p of f.outline ?? []) add(p);
  for (const r of f.rooms ?? []) for (const p of r.pts ?? []) add(p);
  for (const t of f.stairs ?? []) for (const p of t.pts ?? []) add(p);
  for (const k of ["walls", "doors", "openings", "extras"] as const) for (const o of f[k] ?? []) { add(o.a); add(o.b); }
  // S35.4: a car is 470 cm long, so its centre does not say where it ends; the frame holds its four turned corners. Other pieces count by their centre, as ever.
  for (const m of f.furniture ?? []) {
    const wp = worktopPts(m); // B54.2: a worktop is its points
    if (wp) { wp.forEach(add); continue; }
    if (m.symbol !== "car" || ![m.x, m.y, m.w, m.h, m.rot].every(Number.isFinite)) add([m.x, m.y]);
    else for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(turnAbout([m.x + (dx * m.w) / 2, m.y + (dy * m.h) / 2], m.rot, [m.x, m.y]).map((v) => Math.round(v * 1e6) / 1e6)); // rounded: cos 90 is not exactly 0
  }
  for (const u of f.unlinked ?? []) add([u.x, u.y]);
  return out;
}

/** Every point that makes up the floor: `structuralPoints` plus devices (a heater's two ends, else the centre).
 * Only finite points; the editor's Re-center fits them all. */
export function contentPoints(f: Floor): Pt[] {
  const out = structuralPoints(f);
  const add = (p: unknown) => { if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) out.push([p[0], p[1]]); };
  for (const d of f.devices ?? []) { if ("a" in d) { add(d.a); add(d.b); } else add([d.x, d.y]); }
  return out;
}

/** Class of a room edge or free wall: wall is plain, boundary is dotted, the rest carry their kind. */
const edgeClass = (kind: unknown) => `e${kind === "boundary" ? " nw" : kind === "wall" || kind === undefined ? "" : ` ${esc(String(kind))}`}`;
const at = (p: Pt) => `${num(p[0])} ${num(p[1])}`;
type Cls = "on" | "off" | "unavailable" | "danger";

/** B54.4: a serpentine pipe run, 60 by 40 cm: two runs 20 cm apart, a bend at each end, the left bend carrying on into the next tile. */
const PIPE_PATTERN = '<pattern id="fp-pipes" width="60" height="40" patternUnits="userSpaceOnUse"><path d="M10 10H50A10 10 0 0 1 50 30H10A10 10 0 0 0 10 50M10 -10A10 10 0 0 0 10 10" style="fill:none;stroke:var(--fp-floor-heat);stroke-width:3;stroke-linecap:round;stroke-opacity:.32"/></pattern>';
const dead = (s: string) => s === "unavailable" || s === "unknown";

/** A bound light is one lamp: on if either entity is on, unavailable only if every known state is dead. */
function boundClassOf(d: Device, o: RenderOpts): Cls {
  const seen = [o.state?.[d.entity], d.bound ? o.state?.[d.bound] : undefined].filter((s) => s !== undefined);
  if (seen.some((s) => s.state === "on")) return "on";
  // S23.5: dead only when nothing we heard says otherwise; a relay that reports off still tells us the lamp is off
  return seen.length > 0 && seen.every((s) => dead(s.state)) ? "unavailable" : "off";
}

export const LIGHT_COLOUR_MODES = ["hs", "xy", "rgb", "rgbw", "rgbww"];

/** A light that is on takes its icon fill from `attributes.rgb_color` when it supports colour; `whiteOnly` forces pure white; unset otherwise so `--fp-on` / `--fp-aura` applies. */
export function lightFill(s: StateOverlay[string] | undefined, d?: { whiteOnly?: true; lamp?: LampSpec }): string | null {
  if (d?.whiteOnly) return "#fff";
  if (typeof d?.lamp?.color === "string" && COLOR.test(d.lamp.color)) return d.lamp.color;
  const a = s?.attributes, m = a?.supported_color_modes, cm = a?.color_mode, rgb = a?.rgb_color;
  if (Array.isArray(m) && m.length && !m.some((x) => LIGHT_COLOUR_MODES.includes(x as string))) return null;
  if (cm === "onoff" || cm === "brightness" || cm === "white") return null;
  return Array.isArray(rgb) && rgb.length === 3 && rgb.every((n) => typeof n === "number" && Number.isFinite(n)) ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` : null;
}

/** `attributes.brightness / 255`, floored at 0.35 so a dimmed lamp's icon never goes near-invisible; unset (full opacity through the cascade) with no `brightness` attribute. */
export function lightOpacity(s: StateOverlay[string] | undefined): number | null {
  const b = s?.attributes.brightness;
  if (typeof b !== "number" || !Number.isFinite(b)) return null;
  return Math.max(0.35, Math.min(1, b / 255));
}

/** Whether a point lies inside a polygon; also used by the editor to find the room a device stands in. */
export function inside(p: Pt, poly: Pt[]): boolean {
  let in_ = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if ((poly[i][1] > p[1]) !== (poly[j][1] > p[1]) && p[0] < ((poly[j][0] - poly[i][0]) * (p[1] - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) in_ = !in_;
  return in_;
}

/** Which kinds of room can own a point: hold a lamp's light, take a sensor, show a readout. A zone is an overlay, a structure
 *  a building drawn on the plan, a fill a hatched patch; none of them is a room a person stands in. Every kind is a decision (finding 17). */
export const ROOM_OWNS: Record<RoomKind, boolean> = { room: true, garden: true, pavement: true, road: true, terrace: true, water: true, fill: false, structure: false, zone: false };

/** The index of the smallest room that may own point `p` (`ROOM_OWNS`), or -1; equal areas go to the highest index. The one rule behind a lamp's aura clip, the
 *  editor's Attach, a room's readout and Sensors section, and the card's room summary, so they cannot disagree about
 *  which room a thing is in. Layout is untrusted: a room with no usable ring is skipped, never a throw. */
export function roomAt(f: Floor, p: Pt): number {
  if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return -1;
  let best = -1, bestArea = Infinity;
  (Array.isArray(f.rooms) ? f.rooms : []).forEach((r, j) => {
    const g = r?.pts;
    if (!r || !ROOM_OWNS[r.kind] || !Array.isArray(g) || g.length < 3 || !g.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) || !inside(p, g)) return;
    const a = Math.abs(g.reduce((n, q, k) => n + q[0] * g[(k + 1) % g.length][1] - g[(k + 1) % g.length][0] * q[1], 0)) / 2;
    if (a <= bestArea) { best = j; bestArea = a; } // a tie goes to the later room: it is drawn on top, the one a tap reaches
  });
  return best;
}

/** B54.4: the rooms warmed from below right now: those holding the icon of a climate or heater with `underfloor` whose `hvac_action` is `heating`.
 *  The room is `roomAt` of the icon (a bar counts by its middle), the rule that gives every other device its room. Off, unavailable, unknown, idle,
 *  a missing entity or a missing attribute heat nothing. Layout and state are untrusted: a bad slot is skipped, never a throw. The one rule behind the
 *  2D wash and pipes and the 3D floor, so they cannot disagree. */
export function heatedRooms(f: Floor, state: StateOverlay | undefined): Set<number> {
  const out = new Set<number>();
  for (const d of Array.isArray(f.devices) ? f.devices : []) {
    if (!d || d.underfloor !== true || (d.type !== "climate" && d.type !== "heater")) continue;
    const s = state?.[d.entity];
    if (!s || dead(s.state) || s.state === "off" || s.attributes?.hvac_action !== "heating") continue;
    const c = "a" in d && Array.isArray(d.a) && Array.isArray(d.b) ? mid(d.a, d.b) : ([(d as { x: number }).x, (d as { y: number }).y] as Pt);
    const room = roomAt(f, c);
    if (room >= 0) out.add(room);
  }
  return out;
}

/** S23.7: the kinds cut out of the wall like an opening. SWING_KINDS (door, glass door) draw no symbol: S25.D1 a hole, or a thick line when closed.
 *  Sealed keeps its dashed line; an open doorway is already cut and draws nothing. */
const SWING_KINDS: readonly string[] = ["door", "glass"], PANE_KINDS: readonly string[] = ["window", "slit", "fullwindow"];
const OUTDOOR_KINDS: readonly RoomKind[] = ["garden", "terrace", "pavement", "road", "water"];

/** S23.7: the `d` of a window's plan symbol: three hairlines along the opening, at the wall's two faces and its middle; a
 *  slit's span its narrower band (SLIT_BAND). "" for every other kind and for a zero-length or broken door. A door and a glass
 *  door have none (S25.D1, Diego 2026-10-09): no swing arc since S23.F6, no leaf either; open they are a hole, closed a thick line. */
function doorSymbol(f: Floor, kind: unknown, a: Pt, b: Pt): string {
  const len = dist(a, b);
  if (!(len > 0) || ![a[0], a[1], b[0], b[1]].every(Number.isFinite) || !PANE_KINDS.includes(kind as string)) return "";
  const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], left: Pt = [u[1], -u[0]];
  const half = (wallWidthAt(f, a, b) * (kind === "slit" ? SLIT_BAND : 1)) / 2;
  return [-half, 0, half].map((t) => `M${num(a[0] + left[0] * t)} ${num(a[1] + left[1] * t)}L${num(b[0] + left[0] * t)} ${num(b[1] + left[1] * t)}`).join("");
}

/** S1 (Opus review of S23): a window's pane and jambs, or null for any other kind. The wall is cut wider than the room
 *  polygon, which stops at the wall's centre line, so on an outer wall the outer half of the gap showed the board and the
 *  window read as a hole. The pane fills the whole cut (the same width as the mask line), the jambs close its two ends. */
function windowPane(f: Floor, kind: unknown, a: Pt, b: Pt): { pane: string; jambs: string } | null {
  const len = dist(a, b);
  if (!PANE_KINDS.includes(kind as string) || !(len > 0) || ![a[0], a[1], b[0], b[1]].every(Number.isFinite)) return null;
  const h = (wallWidthAt(f, a, b) + OPENING_EXTRA) / 2, n: Pt = [((b[1] - a[1]) / len) * h, (-(b[0] - a[0]) / len) * h];
  const p = (q: Pt, s: number) => `${num(q[0] + n[0] * s)} ${num(q[1] + n[1] * s)}`;
  return { pane: `M${p(a, 1)}L${p(b, 1)}L${p(b, -1)}L${p(a, -1)}Z`, jambs: `M${p(a, 1)}L${p(a, -1)}M${p(b, 1)}L${p(b, -1)}` };
}

/** S2.10: what an air conditioner is doing, read from the entity at render time and never stored. `off`, `unavailable` and `unknown` win over everything; otherwise `hvac_action` decides, and `state` stands in when the attribute is missing. */
export function acMode(d: Device, o: RenderOpts): "cool" | "heat" | null {
  const s = o.state?.[d.entity];
  if (!s || s.state === "off" || s.state === "unavailable" || s.state === "unknown") return null;
  const a = s.attributes?.hvac_action;
  const v = typeof a === "string" ? a : s.state === "cool" ? "cooling" : s.state === "heat" ? "heating" : "";
  return v === "cooling" ? "cool" : v === "heating" ? "heat" : null;
}

/** An AC unit is running when it cools or heats, or blows with its fan alone (`fan_only`): the wind and the icon read this one answer. */
export const acRuns = (d: Device, o: RenderOpts): boolean => acMode(d, o) !== null || o.state?.[d.entity]?.state === "fan_only";

/** The sensor that measures plug `d`: its own `power`, else the one the card linked at runtime. Own `power` wins. */
function powerEntity(d: Device, o: RenderOpts): string | undefined {
  if (typeof d.power === "string" && d.power) return d.power;
  const linked = o.powerLinks?.[d.entity];
  return typeof linked === "string" && linked ? linked : undefined;
}

/** The watts a plug is drawing right now, or null when no sensor is known or it cannot be read (see `wattsOf`). */
function plugWatts(d: Device, o: RenderOpts): number | null {
  const e = powerEntity(d, o);
  return e ? wattsOf(o.state?.[e]) : null;
}

/**
 * The one rule for a plug (Diego, 2026-10): active only while it draws `plugWatts` or more, not merely switched on.
 * Switch off: off. Switch on and a readable sensor: watts >= threshold. Switch on and no sensor, or one that is
 * unavailable, unknown or in another unit: on, as before. We cannot know, and a flaky sensor must not hide a plug.
 */
function plugOn(d: Device, o: RenderOpts, sw: StateOverlay[string]): boolean {
  if (sw.state !== "on" && sw.state !== "open") return false;
  const w = plugWatts(d, o);
  return w === null || w >= plugThreshold(o.plugWatts);
}

/** Exported (S9.5): the active-devices list panel reuses this same function so the list and the plan can never
 *  disagree about which devices are "on" (CLAUDE.md finding 17). */
export function classOf(d: Device, o: RenderOpts): Cls {
  if (d.type === "light" && d.bound) return boundClassOf(d, o);
  if (d.type === "light" && d.lamp?.autoNight && !d.entity) return o.night ? "on" : "off";
  // S35.3: a car is on while it charges, even when its tracker is dead: the charging sensor is another entity (review finding 5).
  if (d.type === "car" && carStatus(d, o.state).charging) return "on";
  // B53.11: a linked appliance runs, a linked plant is thirsty; whatever the main entity's own state word is, a plug switch "on" is not "running".
  const lk = linkedStatus(d, o.state);
  if (lk) {
    if (linkOn(lk.sym, lk.status)) return "on";
    return lk.status.dead ? "unavailable" : "off"; // the same test the popup text uses: every entity of the piece is unavailable
  }
  const s = o.state?.[d.entity];
  if (!s) return "off";
  if (dead(s.state)) return "unavailable"; // S23.5: every type, a light, switch or plug too: "I don't know" is not "off"
  if (d.type === "ac" || (bodyAir(d) && typeof d.entity === "string" && d.entity.startsWith("climate."))) return acRuns(d, o) ? "on" : "off";
  if (d.type === "plug") return plugOn(d, o, s) ? "on" : "off";
  if (d.type === "climate" || d.type === "heater") return s.attributes.hvac_action === "heating" ? "on" : "off";
  // S9.4: a speaker is a media_player like any other — playing is the only "on", same as media.
  if (d.type === "media" || d.type === "speaker") return s.state === "playing" ? "on" : "off";
  // Opus review finding 1: a TV is a media_player too, but Cast/Android TV/webOS report "playing", "paused" and
  // "idle" while genuinely on, not only the plain "on" a demo switch would use. Anything other than off/standby
  // (unavailable/unknown are already handled above) counts.
  if (d.type === "tv") return s.state === "off" || s.state === "standby" ? "off" : "on";
  if (d.type === "person") return s.state === "home" ? "on" : "off";
  // S35.3: a car is on while it charges (a charging car is something running in the house); where it is shows as home or away.
  if (d.type === "car") return carStatus(d, o.state).charging ? "on" : "off";
  // S18.14: an alarm panel is on in every state but disarmed: armed_*, arming, pending, triggered.
  if (d.type === "alarm") return s.state === "disarmed" ? "off" : "on";
  // S7.10: docked/idle/paused read idle grey like an off device; cleaning and returning are both active (the
  // spin class, from vacuumSpinClass below, is what tells them apart); error is its own danger class, not on/off.
  if (d.type === "vacuum") {
    if (s.state === "error") return "danger";
    if (s.state === "cleaning" || s.state === "returning") return "on";
    return "off";
  }
  // Diego, 2026-10-03: a cover is active only while a garage door, a gate or a door stands open; a curtain, blind or
  // shutter draws idle in every state. `coverActive` reads the entity's device_class and decides (cover.ts).
  if (d.type === "cover") return coverActive(s) ? "on" : "off";
  if (d.type === "smoke") return isSmokeDetected(s) ? "danger" : "off";
  if (d.type === "air_quality") return isAirQualityBad(s, d.entity) || (Array.isArray(d.airSensors) && d.airSensors.some((e) => typeof e === "string" && isAirQualityBad(o.state?.[e], e))) ? "on" : "off";
  if (d.type === "access_point") return s.state === "on" || s.state === "home" || s.state === "connected" ? "on" : "off";
  return s.state === "on" || s.state === "open" ? "on" : "off";
}

/** S7.10: the extra class a vacuum wears while actually cleaning — a slow spin on its icon, dropped the moment it
 *  starts returning (still active, just not moving in place) or its state is anything else. */
function vacuumSpinClass(d: Device, o: RenderOpts): string {
  return d.type === "vacuum" && o.state?.[d.entity]?.state === "cleaning" ? " spin" : "";
}

/** S7.8: the extra class a person wears. `home` when home; `away` for any other live state (not_home, a zone's name);
 *  nothing with no state or a dead one, which reads like every other device. */
function personClass(d: Device, o: RenderOpts, cls: Cls): string {
  if (d.type === "car") { const p = cls === "unavailable" ? "none" : carStatus(d, o.state).place; return p === "home" || p === "away" ? ` ${p}` : ""; } // S35.3
  if (d.type !== "person" || !o.state?.[d.entity] || cls === "unavailable") return "";
  return cls === "on" ? " home" : " away";
}

/** Room-sensor states that say nothing about a room: the placed spot is kept. */
const NO_ROOM = new Set(["", "unknown", "unavailable", "not_home"]);

/**
 * S7.8: the room a person's room sensor names, as an index into `rooms`, or -1. The sensor's state is tried first, then
 * its `area_id` and `area` attributes; each is matched, ignoring case, against every room's `area` before any room's
 * `name`. Untrusted state: anything that is not text is skipped, never thrown on.
 */
export function personRoom(d: Device, rooms: Floor["rooms"], o: RenderOpts): number {
  if (d.type !== "person" || typeof d.room !== "string") return -1;
  const s = o.state?.[d.room];
  if (!s) return -1;
  const said = [s.state, s.attributes?.area_id, s.attributes?.area].filter((v): v is string => typeof v === "string").map((v) => v.trim().toLowerCase()).filter((v) => !NO_ROOM.has(v));
  const usable = (r: Floor["rooms"][number]) => Array.isArray(r.pts) && r.pts.length >= 3;
  for (const v of said) {
    let i = rooms.findIndex((r) => usable(r) && typeof r.area === "string" && r.area.toLowerCase() === v);
    if (i < 0) i = rooms.findIndex((r) => usable(r) && typeof r.name === "string" && r.name.toLowerCase() === v);
    if (i >= 0) return i;
  }
  return -1;
}

/** S1.37: a room or a piece of furniture with an entity carries "on" when that entity is on, open or playing. */
const ON_STATES = new Set(["on", "open", "playing"]);
function entityOn(o: RenderOpts, entity: string | undefined, plugs?: ReadonlyMap<string, Device>): boolean {
  if (!entity) return false;
  const s = o.state?.[entity];
  if (!s) return false;
  // A room or piece of furniture that shows a plug's switch follows the plug's own rule, not the bare switch state.
  const plug = plugs?.get(entity);
  if (plug) return classOf(plug, o) === "on";
  if (entity.startsWith("cover.")) return coverActive(s); // a curtain behind a room does not light it either
  return ON_STATES.has(s.state);
}

/**
 * Whether a piece of furniture reads "on". A linked tv, speaker or computer piece (`pieceDevice`) follows the rule of the device of
 * its type (`classOf`: a paused tv is on, a speaker only while playing); the card's Active list, room rows and 3D view call this
 * too, so none of them can disagree with the plan. Any other piece keeps `entityOn`: on, open or playing. A plug's switch keeps
 * the plug's rule (`entityOn`) whatever the piece is.
 */
export function pieceOn(o: RenderOpts, m: Furniture, plugs?: ReadonlyMap<string, Device>): boolean {
  const d = pieceDevice(m);
  if (d && !plugs?.has(d.entity)) return classOf(d, o) === "on";
  return entityOn(o, m.entity, plugs);
}

/** B53.11: what a linked appliance or plant wears (state classes, a thirsty plant's glow), or null for any other piece. */
function linkOf(o: RenderOpts, m: Furniture): LinkLook | null {
  const d = pieceDevice(m), lk = d && linkedStatus(d, o.state);
  return lk ? linkLook(lk.sym, lk.status) : null;
}

/** S35.4: what a car piece wears (class, body colour, badges), or null for any other piece. */
function carOf(o: RenderOpts, m: Furniture): CarLook | null {
  const d = pieceDevice(m);
  return m.symbol === "car" ? carLook(m, carStatus(m, o.state), !!d && classOf(d, o) === "unavailable") : null;
}

/**
 * S18.9: the two waves of a tv or speaker piece whose entity is playing, as markup with `%AT%` where the centre goes (the 2D
 * path puts the plan position there, 2.5D the lid's). Exactly "playing", as a speaker device: "on" is lit but silent. The
 * radius is a quarter of the piece's longer side (the ring grows to 2.4 times that), at least 15 cm, so a 10 cm deep tv still sends out a visible ring.
 */
function furnitureWaves(o: RenderOpts, m: Furniture): string | null {
  if ((m.symbol !== "tv" && m.symbol !== "speaker") || !m.entity || o.state?.[m.entity]?.state !== "playing") return null;
  const r = num(Math.max(15, Math.max(m.w, m.h) / 4));
  return `<g class="furn-waves" transform="translate(%AT%)">` +
    `<circle class="wave" r="${r}" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="0"/>` +
    `<circle class="wave w2" r="${r}" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="50"/></g>`;
}

/**
 * One stairs object: the polygon (or, round, an even-odd path with the well cut out), its treads and its edges, turned
 * together by `rot` about the centre of the polygon's box. Only an unturned straight flight has edge lines a click can
 * pick (`data-e`): the stored corners are those of the unturned polygon, so for any other stairs they are not where the
 * lines are drawn. The whole group is `data-s`.
 */
function stairsGroup(t: Stairs, i: number, around?: FloorsAround): string {
  const xs = t.pts.map((p) => p[0]), ys = t.pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const rot = typeof t.rot === "number" && Number.isFinite(t.rot) ? t.rot : 0;
  const steps = stairSteps(t);
  const round = t.shape === "round" && typeof t.dia === "number" && t.dia > 0;
  const inner = round && typeof t.inner === "number" && t.inner > 0 ? t.inner / 2 : 0;
  const g: string[] = [];
  const dir = resolveStairDirection(t, around), treads: string[] = [];
  let outline = "";
  if (round) {
    const R = t.dia! / 2;
    const hole = inner ? ` M${num(cx + inner)} ${num(cy)}A${num(inner)} ${num(inner)} 0 1 0 ${num(cx - inner)} ${num(cy)}A${num(inner)} ${num(inner)} 0 1 0 ${num(cx + inner)} ${num(cy)}Z` : "";
    outline = `d="M${t.pts.map((p) => `${num(p[0])} ${num(p[1])}`).join("L")}Z${hole}"`;
    g.push(`<path class="stairs room"${paintAttr(t)} fill-rule="evenodd" ${outline}/>`);
    for (let n = 1; n < steps; n++) {
      const a = (n * 2 * Math.PI) / steps;
      treads.push(`<line class="tread" x1="${num(cx + inner * Math.cos(a))}" y1="${num(cy + inner * Math.sin(a))}" x2="${num(cx + R * Math.cos(a))}" y2="${num(cy + R * Math.sin(a))}"/>`);
    }
  } else {
    g.push(`<polygon class="stairs room"${paintAttr(t)} points="${pts(t.pts)}"/>`);
    // Treads run across the short side of the box, one every (long side / steps).
    const along = x1 - x0 > y1 - y0;
    for (let n = 1; n < steps; n++) {
      if (along) { const x = x0 + ((x1 - x0) * n) / steps; treads.push(`<line class="tread" x1="${num(x)}" y1="${num(y0)}" x2="${num(x)}" y2="${num(y1)}"/>`); }
      else { const y = y0 + ((y1 - y0) * n) / steps; treads.push(`<line class="tread" x1="${num(x0)}" y1="${num(y)}" x2="${num(x1)}" y2="${num(y)}"/>`); }
    }
  }
  const marks = stairMarks({ x0, x1, y0, y1, steps, round: round ? { R: t.dia! / 2, r: inner } : undefined }, dir, outline);
  g.push(marks.shade, ...treads, marks.arrow);
  t.pts.forEach((a, j) => {
    const b = t.pts[(j + 1) % t.pts.length], e = !round && !rot ? ` data-e="s${i}:${j}"` : "";
    g.push(`<line class="e se"${e} x1="${num(a[0])}" y1="${num(a[1])}" x2="${num(b[0])}" y2="${num(b[1])}"/>`);
  });
  return `<g data-s="${i}" transform="rotate(${num(rot)} ${num(cx)} ${num(cy)})">${g.join("")}</g>`;
}

/** cm of floor between the outer edge of the widest wall (halo included) of a room and its motion line. */
const MOTION_GAP = 2;
/** cm wide the motion line is drawn. */
const MOTION_LINE = 2.5;

/** cm a motion sensor may sit outside a room's outline and still count for it: half the thickest wall plus its halo, so one screwed into the wall line is the room's. */
const MOTION_WALL_REACH = WALL_WIDTH_EXTERNAL / 2 + WALL_HALO_EXTRA;

/** cm from `p` to the nearest edge of the ring. */
function ringGap(p: Pt, ring: Pt[]): number {
  let best = Infinity;
  ring.forEach((a, j) => {
    const b = ring[(j + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
  });
  return best;
}

/** The default motion fade, seconds: a motion sensor is red while on and fades to nothing this long after it goes off. */
export const DEFAULT_MOTION_FADE_S = 120;

/** 0..1 from `fade` seconds (default 120) since `lastChanged`; 1 at that moment, 0 once they have passed. Unreadable time: just changed. */
function fadeSince(lastChanged: string, fade: number, now: number): number {
  const t = Date.parse(lastChanged), age = Number.isNaN(t) ? 0 : now - t;
  return Math.max(0, Math.min(1, 1 - age / (fade * 1000)));
}

/** 0..1, how red a motion icon still is: 1 at the moment of motion, 0 once `fade` seconds (default 120) have passed since the sensor went off. Fade 0 turns the fade off. */
function motionFade(d: Device, o: RenderOpts, now: number): number {
  const s = o.state?.[d.entity];
  if (!s || d.type !== "motion") return 0; // a radar's icon does not fade, so neither does its border
  const fade = o.fade ?? DEFAULT_MOTION_FADE_S;
  return fade > 0 ? fadeSince(s.last_changed, fade, now) : classOf(d, o) === "on" ? 1 : 0;
}

/**
 * The room's motion perimeter: one solid line, `MOTION_LINE` wide, just inside the walls. It is the room's outline
 * stroked wide and masked to a band: white room shape (nothing outside the room shows, whatever the shape) minus a
 * black stroke twice the wall reach (nothing near the walls shows). What is left is the ring between the two, an exact
 * inset of the outline, round at a concave corner, so an L or a U needs no offset-polygon arithmetic. The mask id is
 * a hash of the geometry (like the opening mask) so two cards drawing one floor mint the same id. Colour and
 * pointer-events come from the class (findings 9, 18); `radar` takes the radar colour.
 */
function motionPerimeter(f: Floor, ring: Pt[], i: number, radar: boolean, strength: number, pulseAge: number | null = null, as?: { cls: string; data: string }): string {
  const reach = Math.max(...ring.map((a, j) => wallWidthAt(f, a, ring[(j + 1) % ring.length]))) + WALL_HALO_EXTRA;
  const hide = reach + 2 * MOTION_GAP, band = hide + 2 * MOTION_LINE;
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const x = Math.min(...xs) - band, y = Math.min(...ys) - band;
  const id = `fp-mp-${tag(`${pts(ring)}|${hide}${as ? `|${as.cls}` : ""}`)}`, points = pts(ring); // S11.3: the picked-room line is the same band under its own class and its own mask id
  const mask = `<mask id="${id}" maskUnits="userSpaceOnUse" x="${num(x)}" y="${num(y)}" width="${num(Math.max(...xs) + band - x)}" height="${num(Math.max(...ys) + band - y)}"><polygon points="${points}" fill="white"/><polygon points="${points}" fill="none" stroke="black" stroke-width="${num(hide)}" stroke-linejoin="round"/></mask>`;
  const style = [strength < 1 ? `--fp-fade:${num(strength)}` : "", pulseAge !== null ? `--fp-pulse-age:${num(pulseAge)}s` : ""].filter(Boolean).join(";");
  return `${mask}<polygon class="${as?.cls ?? "motion-perimeter"}${radar ? " radar" : ""}${pulseAge !== null ? " motion-pulse" : ""}" ${as?.data ?? "data-m"}="${i}" mask="url(#${id})" stroke-width="${num(band)}"${style ? ` style="${style}"` : ""} points="${points}"/>`;
}

/** The vertex mean, or when that falls outside the room (an L, a U) the middle of the widest stretch of the room along the mean's own row. */
export function polyCentre(p: Pt[]): Pt {
  const m: Pt = [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  if (!m.every(Number.isFinite) || inside(m, p)) return m;
  const xs: number[] = [];
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > m[1]) !== (p[j][1] > m[1])) xs.push(p[i][0] + ((m[1] - p[i][1]) * (p[j][0] - p[i][0])) / (p[j][1] - p[i][1]));
  xs.sort((a, b) => a - b);
  let best: Pt = m, w = 0;
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > w) { w = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, m[1]]; }
  return best;
}

// ---- What the plan decides from the live state, as functions. renderFloor reads them, and so does the card's 3D view
// (live.ts), so the two views cannot disagree about which room has motion, which sensor is attached or what an icon wears.

export type SensorList = "temps" | "humidity" | "motion" | "airQuality" | "smoke";
/** The entity ids of a room's own sensor list. Layout is untrusted: a list that is not a list is empty, a non-text entry is dropped. */
export const roomList = (r: Floor["rooms"][number], k: SensorList): string[] => (Array.isArray(r[k]) ? (r[k] as unknown[]).filter((e): e is string => typeof e === "string") : []);
const ATTACH_LIST: Partial<Record<DeviceType, SensorList>> = { temp: "temps", humidity: "humidity", motion: "motion", air_quality: "airQuality", smoke: "smoke" };
/** S11.1 / S94: whether a device is a room's own sensor (in the room's temps, humidity, motion, airQuality or smoke list). Such a sensor draws no icon (DECISIONS, S11.1). */
export function attachedTest(f: Floor): (d: Device) => boolean {
  const attached: Record<SensorList, Set<string>> = { temps: new Set(), humidity: new Set(), motion: new Set(), airQuality: new Set(), smoke: new Set() };
  for (const r of f.rooms) for (const k of ["temps", "humidity", "motion", "airQuality", "smoke"] as const) for (const e of roomList(r, k)) attached[k].add(e);
  return (d) => { const k = ATTACH_LIST[d.type]; return !!k && attached[k].has(d.entity); };
}
/** S11.1: the readout of a room's own sensors: the mean temperature and humidity, as the plan prints them under the room's name. "" when nothing is readable. */
export function roomReadout(r: Floor["rooms"][number], state: StateOverlay | undefined): string {
  return [meanReading(roomList(r, "temps"), state), meanReading(roomList(r, "humidity"), state)].filter(Boolean).join(" · ");
}
/** `layout.colors` as the custom properties the plan sets on a group (known types, strict colours only), so a device keeps its own colour. */
export function deviceColourVars(colors: RenderOpts["colors"]): string[] {
  return Object.entries(colors ?? {}).filter(([t, v]) => (DEVICE_TYPES as readonly string[]).includes(t) && typeof v === "string" && COLOR.test(v)).flatMap(([t, v]) => [`--fp-dev-${t}:${v}`, `--fp-dev-${t}-ink:${inkVar(v as string)}`]);
}

export interface RoomMotion { radar: boolean; on: boolean; v: number }
/**
 * The rooms with motion: room index to how it reads (radar colour, a sensor is on, strength 0..1). `pulsing` holds the
 * rooms whose own sensor tripped less than `MOTION_PULSES` pulses ago, with the age in seconds. The rule behind the
 * plan's red border and the 3D view's: a sensor goes to a room by its FLOOR point, never the lifted icon: the smallest
 * room that holds it; one screwed into the wall line goes to the nearest room. The first sensor that is on in a room
 * names the colour, a fading one only lends strength. A room's own `motion` list joins the icon-made ring of the same room.
 */
export function motionRooms(f: Floor, o: RenderOpts, now: number): { triggered: Map<number, RoomMotion>; pulsing: Map<number, number> } {
  const isAttached = attachedTest(f), stateOf = (e: string) => (o.state && Object.prototype.hasOwnProperty.call(o.state, e) && typeof o.state[e]?.state === "string" ? o.state[e] : undefined);
  const listOf = roomList;
  const ring = (r: { pts?: unknown }): Pt[] | null => Array.isArray(r.pts) && r.pts.length >= 3 && r.pts.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) ? (r.pts as Pt[]) : null;
  const ringArea = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const rings = f.rooms.map(ring), areas = rings.map((p) => (p ? ringArea(p) : 0));
  const triggered = new Map<number, RoomMotion>();
  f.devices.forEach((d, i) => {
    if (!MOTION_TYPES.includes(d.type) || "a" in d || isAttached(d)) return; // an attached sensor lights its room through the room's own list, below
    const cls = classOf(d, o), on = cls === "on", v = on ? 1 : motionFade(d, o, now);
    if (v <= 0 || cls === "unavailable") return;
    if (layerHides(o.hiddenLayers, "dev", i, d.type, o.selection, o.keep)) return;
    const c: Pt = [d.x, d.y];
    if (!c.every(Number.isFinite)) return;
    let at = -1, best = Infinity;
    f.rooms.forEach((r, j) => {
      const p = rings[j];
      if (!p || r.kind === "zone" || r.kind === "structure" || (r.kind === "fill" && !r.name)) return;
      const gap = inside(c, p) ? 0 : ringGap(c, p);
      if (gap > MOTION_WALL_REACH) return;
      const rank = (gap === 0 ? 0 : 1e9) + areas[j] + gap; // inside beats near; then the smaller room
      if (rank < best) { best = rank; at = j; }
    });
    if (at < 0) return;
    const t = triggered.get(at), mine = { radar: d.type === "radar", on, v };
    if (!t || (on && !t.on)) triggered.set(at, mine);
    else if (on === t.on) t.v = Math.max(t.v, v);
  });
  // S11.1: a room's own `motion` list. On means 1 and pulses; off fades from last_changed like an icon does; unavailable
  // or unknown says nothing. It joins the icon-made ring of the same room, so a room never draws two.
  const pulsing = new Map<number, number>(); // room index to the age of its trip in seconds, only while the pulses last
  f.rooms.forEach((r, j) => {
    const p = rings[j];
    if (!p || !ROOM_OWNS[r.kind]) return;
    let on = false, v = 0, tripped = -Infinity;
    for (const e of listOf(r, "motion")) {
      const s = stateOf(e);
      if (!s) continue;
      if (s.state === "on") { on = true; tripped = Math.max(tripped, Date.parse(s.last_changed)); }
      else if (s.state !== "unavailable" && s.state !== "unknown" && (o.fade ?? DEFAULT_MOTION_FADE_S) > 0) v = Math.max(v, fadeSince(s.last_changed, o.fade ?? DEFAULT_MOTION_FADE_S, now));
    }
    if (!on && v <= 0) return;
    // The age is of the newest sensor that is on. An unreadable time pulses nothing: it could not be told from a fresh trip on every redraw.
    const age = Math.max(0, (now - tripped) / 1000);
    if (on && age < MOTION_PULSES * MOTION_PULSE_S) pulsing.set(j, Math.round(age * 100) / 100);
    const t = triggered.get(j);
    if (!t) triggered.set(j, { radar: false, on, v: on ? 1 : v });
    else if (on && !t.on) triggered.set(j, { radar: false, on: true, v: 1 });
    else if (on === t.on) t.v = Math.max(t.v, on ? 1 : v);
  });
  return { triggered, pulsing };
}

export interface DeviceMarkup {
  /** `on`, `off`, `unavailable` or `danger`, then what the type adds (`outdoor`, `home`/`away`, `spin`): the classes of the icon group after `dev dev-<type>`. */
  cls: string;
  base: Cls;
  /** Custom properties the icon's rules read: motion fade, a lit lamp's own colour and brightness. */
  style: string[];
  /** The inner markup of the icon: rings, halo, glyph, the away mark. */
  icon: string;
  s: StateOverlay[string] | undefined;
}
/** What a device icon wears, from the live state: the one place the plan (renderFloor) and the 3D overlay read it. `floorAt` is the device's floor point. */
export function deviceMarkup(f: Floor, d: Device, o: RenderOpts, now: number, floorAt: Pt): DeviceMarkup {
    // Value sensors in a garden room are outdoor sensors. Motion and contact keep their own state colours.
    const outdoor = (d.type === "temp" || d.type === "humidity") && f.rooms.some((r) => r.kind === "garden" && inside(floorAt, r.pts));
    const base = classOf(d, o), person = d.type === "person" || d.type === "car";
    const cls = base + (outdoor ? " outdoor" : "") + personClass(d, o, base) + vacuumSpinClass(d, o) + (isSiren(d) && base === "on" ? " siren" : "");
    const s = o.state?.[d.entity];
    const style: string[] = [];
    if (d.type === "motion" && s) {
      style.push(`--fp-fade:${num(motionFade(d, o, now))}`);
    }
    // S2.2: a lit lamp's own colour and brightness, read from its own state (not the bound switch's) and set as
    // custom properties the stylesheet consumes (`.dev.on path`), not literal fill/opacity attributes — so a
    // future rule (S2.9's aura) can read the same `--fp-dev-fill` instead of a second, possibly different, source.
    if (d.type === "light" && cls === "on") {
      const fill = lightFill(s, d);
      if (fill) style.push(`--fp-dev-fill:${fill}`, `--fp-dev-ink:${inkVar(fill)}`);
      const opacity = lightOpacity(s);
      if (opacity !== null) style.push(`--fp-dev-opacity:${num(opacity)}`);
    }
    // S14.8: a plug's draw as a fraction of the card's range; the stylesheet's `.dev-plug.on` rule turns it into a colour. Only with a readable sensor.
    if (d.type === "plug" && base === "on" && o.plugHeat !== undefined) {
      const w = plugWatts(d, o);
      if (w !== null) { const [from, to] = heatRange(o.plugHeat), heat = Math.round(powerHeat(w, from, to) * 100) / 100; style.push(`--fp-heat:${num(heat)}`, `--fp-dev-ink:${inkVar(heatColour(heat))}`); }
    }
    // S14.3: the effect size, a fraction the rings and waves read (`--fp-fx`, default 1 in the stylesheet). Written only when it
    // changes something, so a layout that never sets it is drawn byte for byte as before.
    if (drawsEffect(d) && fxScale(d) !== 1) style.push(`--fp-fx:${num(fxScale(d))}`);
    // S7.8: an away person carries a small grey dot on the disc's edge, so away reads without relying on the fade alone.
    const mark = person && cls.endsWith(" away") ? `<circle class="away-mark" cx="23" cy="1" r="4.5"/>` : "";
    // S23.5: an unavailable device carries a slashed badge on the disc's edge, so dead reads without relying on colour.
    const gone = base === "unavailable" ? `<g class="gone-mark"><circle cx="23" cy="1" r="5"/><line x1="19.8" y1="4.2" x2="26.2" y2="-2.2"/></g>` : "";
    // S8.13: a triggered motion or contact sensor sends out a ring from under its disc, so it reads at a glance.
    const ping = (d.type === "motion" || d.type === "contact") && base === "on" ? `<circle class="ping" cx="12" cy="12" r="16"/>` : "";
    // S9.4: a speaker or media device playing sends out two arcs, staggered — exactly "playing", not the generic
    // .on class (a media_player can be "on" without playing, and that reads active but silent, not radiating).
    // r=16, the halo's own radius (like .ping): a smaller arc sat entirely inside the halo's fill and never showed
    // even at rest under reduced motion (Opus review, S9.4 shots) — the two together read as one ring, split so
    // each can carry its own animation-delay and pulse out a beat apart.
    // Opus review finding 8: two <circle> elements, not <path> semicircles — a circle's bounding box is always the
    // square centred on (cx,cy), so transform-box:fill-box scales it about the halo's own centre, whatever it did
    // for two independent semicircle paths (each one's bbox sits off to one side). pathLength="100" makes
    // stroke-dasharray's numbers mean "percent of the circumference" regardless of r; "50 50" is half drawn, half
    // gap, and the second arc's dashoffset of 50 puts its visible half opposite the first's, so the two read as
    // two arcs on either side of the ring rather than one drawn twice in the same place.
    const wave = (d.type === "speaker" || d.type === "media") && s?.state === "playing"
      ? `<circle class="wave" cx="12" cy="12" r="16" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="0"/>` +
        `<circle class="wave w2" cx="12" cy="12" r="16" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="50"/>`
      : "";
    // S14.3 (spec item 6): a siren that is on sends out two rings, twice the radius of a speaker's and a harder pulse; same circle trick as the waves.
    const siren = isSiren(d) && base === "on"
      ? `<circle class="siren-ring" cx="12" cy="12" r="16" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="0"/>` +
        `<circle class="siren-ring w2" cx="12" cy="12" r="16" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="50"/>`
      : "";
    const pathD = d.type === "other" && d.icon === "value" ? VALUE_ICON : DEVICE_ICONS[d.type] ?? DEVICE_ICONS.other;
    const icon = `${ping}${wave}${siren}<circle class="halo" cx="12" cy="12" r="16"/><path d="${pathD}"/>${mark}${gone}`;
  return { cls, base, style, icon, s };
}

/** S23.2 (V1): the smallest a room name may render, in CSS px, on a card that knows its size. */
export const NAME_MIN_PX = 11;


/**
 * S27.6: which way the plan comes in when the viewer changes floor. `keys` is the floors in stacking order, lowest first
 * (the order `floorElevation` stacks); a higher new floor is "up". Null: no animation, for the same floor, a key not in
 * the list, junk, or `reduced` (prefers-reduced-motion), so a caller sets `data-switch` only when this returns a result.
 */
export function floorSwitch(keys: readonly string[], from: string, to: string, reduced: boolean): { dir: "up" | "down" } | null {
  if (reduced === true || !Array.isArray(keys) || typeof from !== "string" || typeof to !== "string") return null;
  const a = keys.indexOf(from), b = keys.indexOf(to);
  return a < 0 || b < 0 || a === b ? null : { dir: b > a ? "up" : "down" };
}

/** S27.5: the markup of the floor below, or "" when there is nothing valid to draw. Untrusted input: a ring or a wall that is not made of finite numbers is skipped, a shift that is not two finite numbers within `COORD_LIMIT` draws nothing, no string of the floor is read and nothing throws. */
function ghostMarkup(g: RenderOpts["ghost"]): string {
  const sh = g?.shift as unknown;
  if (!Array.isArray(sh) || sh.length !== 2 || !sh.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= COORD_LIMIT)) return "";
  const turn = (g as { turn?: unknown } | undefined)?.turn;
  if (turn !== undefined && !(typeof turn === "number" && Number.isFinite(turn) && Math.abs(turn) <= 360)) return "";
  const place = { turn: turn ?? 0, shift: [sh[0], sh[1]] as Pt };
  const f = g?.floor as unknown as Record<string, unknown> | null | undefined;
  if (typeof f !== "object" || f === null) return "";
  const at = (p: unknown): string | null => {
    if (!(Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number" && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
    const q = placePoint(place, [p[0], p[1]]);
    return Math.abs(q[0]) <= COORD_LIMIT && Math.abs(q[1]) <= COORD_LIMIT ? `${num(q[0])} ${num(q[1])}` : null;
  };
  const ringD = (r: unknown): string | null => {
    if (!Array.isArray(r) || r.length < 3 || r.length > 100_000) return null;
    const q = r.map(at);
    return q.every((s) => s !== null) ? `M${q.join("L")}Z` : null;
  };
  const list = (k: string): unknown[] => (Array.isArray(f[k]) ? (f[k] as unknown[]) : []);
  const own = (x: unknown, k: string) => (typeof x === "object" && x !== null ? (x as Record<string, unknown>)[k] : undefined);
  const d = [ringD(f.outline), ...list("rooms").map((r) => ringD(own(r, "pts"))), ...list("stairs").map((t) => ringD(own(t, "pts")))].filter((x): x is string => x !== null);
  const wall = list("walls").map((w) => { const a = at(own(w, "a")), b = at(own(w, "b")); return a && b ? `M${a}L${b}` : null; }).filter((x): x is string => x !== null);
  const all = [...d, ...(wall.length ? [wall.join("")] : [])];
  return all.length ? `<g class="ghost">${all.map((x) => `<path class="gl" d="${x}"/>`).join("")}</g>` : "";
}

export function renderFloor(f: Floor, o: RenderOpts): string {
  // S23.2: a floor in screen space. k never lets a 12k name fall under 11 px, so a 32k disc never falls under 29 px.
  // One factor for text and discs keeps the plan's proportions; full CSS-px placement is sprint 25.
  const screenPx = typeof o.px === "number" && Number.isFinite(o.px) && o.px > 0 ? o.px : 0;
  const k = Math.max(1 / (o.scale || 1), screenPx ? NAME_MIN_PX / (12 * screenPx) : 0);
  // S25.4: `kt` is k for text: sizes and offsets of a label, divided by the view's zoom so they stay put on screen.
  const zoomV = typeof o.zoom === "number" && Number.isFinite(o.zoom) && o.zoom > 0 ? o.zoom : 1, kt = k / zoomV;
  const nameMin = screenPx ? NAME_MIN_PX / (screenPx * zoomV) : 0;
  const turn = o.rotate && o.rotate.deg % 360 ? o.rotate : null, planDeg = turn ? turn.deg : 0;
  /** Attribute that keeps a text upright in a turned plan: turns it back about its own anchor. */
  const up = (x: number, y: number) => (turn ? ` transform="rotate(${num(-planDeg)} ${num(x)} ${num(y)})"` : "");
  const out: string[] = [];
  const now = o.now ?? Date.now();
  // S11.1: sensors that belong to a room. Layout and state are untrusted: a list that is not a list is empty, a state is
  // read only if it is the overlay's own, and a reading counts only if it is a plain finite number.
  const listOf = roomList, isAttached = attachedTest(f);
  /** An attached sensor draws no icon; the editor keeps it, so it can still be selected and moved (DECISIONS, S11.1). */
  const iconHidden = (d: Device) => !o.editor && isAttached(d);
  // 2.5D: the projection in the frame of the plan group. The screen-up lift is turned back by the plan's own turn, so
  // a rotated plan still lifts toward the top of the screen.
  const x25 = o.view === "2.5d";
  const scr = (p: Pt): Pt => (turn ? rotateAbout(p, turn.deg, turn.pivot) : p);
  const ob = obliqueFor(o.tilt);
  const lean = rotateAbout([ob.rise * ob.skew, -ob.rise], -planDeg, [0, 0]);
  const px: Proj = { lift: (p, h) => [p[0] + h * lean[0], p[1] + h * lean[1]], scr, rise: ob.rise, skew: ob.skew, cutaway: ob.cutaway };
  /** Where a device's icon, and everything it carries, is drawn. 2.5D lifts a high mount (a ceiling light, a camera) to
   * where the real thing hangs; a person, a heater bar, a low device and all of 2D stay at `c`. The pin and stem stay
   * at `c`, on the floor. */
  const lampLiftZ = (d: Device, c: Pt): number => {
    const lk = d.type === "light" ? d.lamp : undefined;
    if (!lk) return deviceZ(d);
    if (typeof d.z === "number" && Number.isFinite(d.z)) return d.z;
    if (lk.kind === "ceiling" || lk.kind === "spot") {
      const h = roomAt(f, c);
      return h >= 0 ? roomHeight(f, f.rooms[h]) : floorHeight(f);
    }
    if (lk.kind === "floor") return lk.height ?? 150;
    if (lk.kind === "pole") return lk.height ?? 80;
    if (lk.kind === "street") return lk.height ?? 420;
    if (lk.kind === "desk") return 75;
    if (lk.kind === "flood") return 220;
    return 0;
  };
  const iconAt = (d: Device, c: Pt): Pt => {
    if (!x25 || d.type === "person" || "a" in d) return c;
    const z = lampLiftZ(d, c);
    // A speaker's default is the top of its cabinet, 30 cm, and a floor console's is 60: below the stem threshold, but still lifted onto the box they stand on.
    const body = bodyOf(d);
    return z >= STEM_MIN_Z || ((body === "speaker" || body === "ac-floor") && z > 0) ? px.lift(c, z) : c;
  };
  const showText = o.labels !== false; // false skips every <text> and leader below; placement still runs, so nothing else moves
  const solids: Solid[] = [];
  // S7.11: the scan to trace over, first so everything draws on top of it. Checked again here: the layout is untrusted.
  const tr = f.trace;
  if (o.trace && tr?.on === true && typeof tr.src === "string" && tr.src.length <= MAX_TRACE_BYTES && TRACE_SRC.test(tr.src) && [tr.x, tr.y, tr.w, tr.rot, tr.alpha].every(Number.isFinite) && tr.w > 0)
    out.push(`<image class="trace" href="${tr.src}" x="${num(tr.x)}" y="${num(tr.y)}" width="${num(tr.w)}" opacity="${num(Math.min(1, Math.max(0, tr.alpha)))}" transform="rotate(${num(tr.rot)} ${num(tr.x)} ${num(tr.y)})"/>`);

  // One fixed id: two cards on a page declare the same pattern twice, and both are identical (see DECISIONS).
  const textured = [...f.rooms, ...(f.stairs ?? [])]
    .filter((r): r is typeof r & { texture: string } => typeof r.texture === "string" && TEXTURE_IDS.includes(r.texture))
    .map((r) => ({ id: r.texture, rot: normTextureRot(r.textureRot), scale: normTextureScale(r.textureScale) }));
  const hatch = f.rooms.some((r) => r.kind === "fill") ? '<pattern id="fp-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="var(--fp-fill)"/><line x1="0" y1="0" x2="0" y2="12" stroke="var(--fp-fill-line)" stroke-width="2"/></pattern>' : "";
  // S8.11: an opening cuts a real hole in the wall layer below (halo and stroke, every kind including external),
  // instead of painting a band over it, so a room's own fill or texture shows through. `openingWidths[i]` is the
  // same wallWidthAt(...) + OPENING_EXTRA the opening's own erase-line always used (S8.9 part 3): the widest wall or
  // halo the opening crosses, so no sliver survives at its sides, its ends, or where it meets a corner. The mask id
  // is a hash of the openings' own geometry (never anything from a name, so nothing here needs escaping), the same
  // convention texturePatternId already uses: two cards drawing the same floor mint the identical id and safely
  // share one `<mask>`, exactly like two cards sharing one `<pattern>`; two floors whose openings actually differ
  // mint different ids and never collide. This also keeps renderFloor a pure function of its floor and options,
  // which the rest of this file's tests rely on (byte-identical output for equal input, called any number of times).
  const openingWidths = f.openings.map((op) => wallWidthAt(f, op.a, op.b) + OPENING_EXTRA);
  // Mask colours are the SVG keywords "white"/"black" (luminance, not literal hex), matching the codebase's
  // no-literal-hex-colours convention (a `renderFloor` test enforces it).
  // Diego's field review (2026-09-26, 4x crops): a round cap erodes a full disc of radius half-width around each
  // end, in every direction, not only along the wall — the opening's ends read as concave arcs instead of a square
  // cut, and the erosion reaches past the opening's own span. "butt" cuts exactly at `a` and `b`, wider across only.
  // An open doorway (kind "open") is cut like an opening: it is a door that draws nothing, so the wall must not show through it.
  // S23.7: a door or window is drawn as a plan symbol in a gap, so it is cut the same way.
  const doorways = f.doors.filter((d) => d.kind === "open" || SWING_KINDS.includes(d.kind) || PANE_KINDS.includes(d.kind));
  const openingLines = [...f.openings, ...doorways].map((op) => `<line x1="${num(op.a[0])}" y1="${num(op.a[1])}" x2="${num(op.b[0])}" y2="${num(op.b[1])}" stroke="black" stroke-width="${wallWidthAt(f, op.a, op.b) + OPENING_EXTRA}" stroke-linecap="butt"/>`);
  const maskId = openingLines.length ? `fp-open-mask-${tag(openingLines.join(""))}` : "";
  // Opus review (2026-09-26): `<mask>` itself carries no x/y/width/height, so its region defaults to -10%/120% of
  // the *viewport*, measured from the coordinate system's own 0,0 — never from the viewBox's own x/y. A floor that
  // is viewed away from the origin (zoomed in on the card or the editor, or simply drawn somewhere else in plan
  // space) then has this whole masked wall group erased outright wherever it falls outside that accidental
  // rectangle: real walls vanish, not just the opening. The inner rect already covered a huge span for the same
  // reason the mask needs one; the region attributes below are what was actually missing.
  const openingMask = maskId
    ? `<mask id="${maskId}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><rect x="-100000" y="-100000" width="200000" height="200000" fill="white"/>${openingLines.join("")}</mask>`
    : "";
  const furnPatterns = furniturePatterns(f.furniture ?? []);
  // B54.4: rooms warmed from below, and the one pipe pattern they share. Its colour is the token, read where the pattern sits.
  const underfloor = heatedRooms(f, o.state);
  const pipes = underfloor.size ? PIPE_PATTERN : "";
  // S81: 2D sun wedge & outdoor directional shadows (daytime only, never in heat mode, byte-identical when `o.sun` is absent).
  const sunHeat = o.heat === "temperature" || o.heat === "humidity" || o.heat === "presence";
  const sunNorth = o.sun?.north ?? 0;
  const sunOk = !o.night && !sunHeat && !!o.sun && Number.isFinite(o.sun.azimuth) && Number.isFinite(o.sun.elevation) && o.sun.elevation > 0 && o.sun.elevation <= 90 && Number.isFinite(sunNorth);
  const sunRad = sunOk ? (((o.sun!.azimuth + sunNorth) % 360) * Math.PI) / 180 : 0;
  const sunDx = sunOk ? Math.sin(sunRad) : 0, sunDy = sunOk ? -Math.cos(sunRad) : 0;
  const sunK = sunOk ? 1 / Math.tan((Math.max(12, Math.min(75, o.sun!.elevation)) * Math.PI) / 180) : 0;
  let sunDefs = "";
  let sunWedgePoly = "";
  if (sunOk) {
    const vb = viewBoxFor(f, 0);
    const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2, R = Math.max(150, Math.hypot(vb.w, vb.h) * 0.58);
    const sx = cx + sunDx * R * 1.15, sy = cy + sunDy * R * 1.15;
    const ex = cx - sunDx * R * 0.45, ey = cy - sunDy * R * 0.45;
    const px = -sunDy * R * 0.78, py = sunDx * R * 0.78;
    sunWedgePoly = `${num(sx)},${num(sy)} ${num(ex + px)},${num(ey + py)} ${num(ex - px)},${num(ey - py)}`;
    sunDefs = `<linearGradient id="fp-sun-g" gradientUnits="userSpaceOnUse" x1="${num(sx)}" y1="${num(sy)}" x2="${num(ex)}" y2="${num(ey)}"><stop offset="0%" stop-color="var(--fp-sun-wedge)" stop-opacity=".22"/><stop offset="100%" stop-color="var(--fp-sun-wedge)" stop-opacity="0"/></linearGradient>`
      + (f.outline.length >= 3 ? `<mask id="fp-sun-out"><rect x="${num(vb.x - R * 2)}" y="${num(vb.y - R * 2)}" width="${num(vb.w + R * 4)}" height="${num(vb.h + R * 4)}" fill="var(--fp-pure-white)"/><polygon points="${pts(f.outline)}" fill="var(--fp-pure-black)"/></mask>` : "");
  }
  if (hatch || textured.length || furnPatterns || openingMask || pipes || sunDefs) out.push(`<defs>${hatch}${texturePatterns(textured)}${furnPatterns}${pipes}${openingMask}${sunDefs}</defs>`);
  // S2.6: room_glow. A room glows when any light "in" it (point-in-polygon of the device's x,y; a light never has
  // a/b, only a heater does, but the same "a" in d guard the rest of the file uses is kept here too) is on. Untrusted
  // layout/state: a non-finite coordinate or a light outside every room's polygon is simply not counted, never thrown.
  // S7.6: the same set decides which rooms stay bright at night.
  const plugs = new Map(f.devices.filter((d) => d.type === "plug" && d.entity).map((d) => [d.entity, d]));
  const glowRooms = new Set<number>();
  // S34.7 / S77: a room's heat, by `roomHeat` (temperature/humidity) or precomputed `heatValues` (presence).
  const heatKind = o.heat === "temperature" || o.heat === "humidity" || o.heat === "presence" ? o.heat : null;
  const heated = new Map<number, { text: string; t: number }>();
  if (heatKind === "presence" && o.heatValues) {
    f.rooms.forEach((_, i) => {
      const h = Object.prototype.hasOwnProperty.call(o.heatValues, i) ? o.heatValues![i] : undefined;
      if (h && typeof h.text === "string" && Number.isFinite(h.t)) heated.set(i, { text: h.text, t: Math.max(0, Math.min(1, h.t)) });
    });
  } else if (heatKind) f.rooms.forEach((_, i) => { const h = roomHeat(f, i, heatKind, o.state); if (h) heated.set(i, h); });
  // S42.2: rooms out of their temperature range, by room id (untrusted: own keys only, two values only, ids the floor lacks are ignored).
  const warned = new Map<number, "hot" | "cold">();
  const tw = o.tempWarn;
  if (tw && typeof tw === "object") f.rooms.forEach((r, i) => {
    const w = typeof r.id === "string" && Object.prototype.hasOwnProperty.call(tw, r.id) ? tw[r.id] : undefined;
    if (w === "hot" || w === "cold") warned.set(i, w);
  });
  if (o.roomGlow || o.night)
    for (const d of f.devices) {
      if (d.type !== "light" || classOf(d, o) !== "on") continue;
      const c = "a" in d ? mid(d.a, d.b) : ([d.x, d.y] as Pt);
      if (!c.every(Number.isFinite)) continue;
      f.rooms.forEach((r, i) => { if (inside(c, r.pts)) glowRooms.add(i); });
    }
  // Zones are painted after every other room so they sit on top whatever the array order (the editor picks the top polygon).
  // A room drawn inside a bigger one paints after it, whatever the array order, so a garden house never sits under its garden.
  const ring = (r: { pts?: unknown }): Pt[] | null => Array.isArray(r.pts) && r.pts.length >= 3 && r.pts.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) ? (r.pts as Pt[]) : null;
  const ringArea = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const rings = f.rooms.map(ring), areas = rings.map((p) => (p ? ringArea(p) : 0));
  const roofRidges: string[] = [];
  if (f.roof && f.roof.showCover !== false) {
    const rf = f.roof, gl = resolvedRoofLines(rf);
    const drawGraphLines = (g: { ridges: { a: Pt; b: Pt }[]; hips: { a: Pt; b: Pt }[] }) => {
      const rPath = g.ridges.map((s) => `M${num(s.a[0])} ${num(s.a[1])}L${num(s.b[0])} ${num(s.b[1])}`).join("");
      const hPath = g.hips.map((s) => `M${num(s.a[0])} ${num(s.a[1])}L${num(s.b[0])} ${num(s.b[1])}`).join("");
      if (hPath) roofRidges.push(`<path class="roof-ridge" style="stroke:#f59e0b;stroke-width:2.5;stroke-opacity:.9;stroke-linecap:round" d="${hPath}"/>`);
      if (rPath) roofRidges.push(`<path class="roof-ridge" style="stroke:#e05252;stroke-width:4.5;stroke-opacity:.95;stroke-linecap:round" d="${rPath}"/>`);
    };
    const hasFloorGraph = gl.ridges.length > 0 || gl.hips.length > 0 || gl.ridgePts.length > 0;
    const wings = f.rooms.filter((r, idx) => rings[idx] && (r.roof || (!hasFloorGraph && (r.kind === "room" || r.kind === "structure"))));
    if (wings.length > 0) {
      for (const r of wings) {
        const wr = r.roof;
        const colHex = typeof wr?.color === "string" && COLOR.test(wr.color) ? wr.color : typeof rf.color === "string" && COLOR.test(rf.color) ? rf.color : "";
        const col = colHex ? ` style="fill:${colHex}"` : "";
        out.push(`<polygon class="roof-surf" data-roof="${esc(wr?.shape ?? rf.shape)}"${col} points="${pts(r.pts)}"/>`);
        const wgl = wr ? resolvedRoofLines(wr as unknown as NonNullable<Floor["roof"]>) : { ridges: [], hips: [], ridgePts: [] };
        if (wgl.ridges.length > 0 || wgl.hips.length > 0) {
          drawGraphLines(wgl);
        } else if (Array.isArray(wr?.topPts) && wr!.topPts!.length === r.pts.length) {
          const g = wingRoofGeometry(r.pts, wr, rf);
          const segs = [...g.ridges, ...g.hips].map(([a, b]) => `M${num(a[0])} ${num(a[1])}L${num(b[0])} ${num(b[1])}`).join("");
          if (segs) roofRidges.push(`<path class="roof-ridge" d="${segs}"/>`);
        }
      }
      if (gl.ridges.length > 0 || gl.hips.length > 0) drawGraphLines(gl);
    } else if (gl.ridges.length > 0 || gl.hips.length > 0 || gl.ridgePts.length > 0) {
      const col = typeof rf.color === "string" && COLOR.test(rf.color) ? ` style="fill:${rf.color}"` : "";
      if (f.outline.length >= 3) out.push(`<polygon class="roof-surf" data-roof="graph"${col} points="${pts(f.outline)}"/>`);
      drawGraphLines(gl);
    } else if (f.outline.length >= 3 && rf.ridgePts === undefined) {
      const g = wingRoofGeometry(f.outline, undefined, rf);
      const colHex = typeof rf.color === "string" && COLOR.test(rf.color) ? rf.color : "";
      const col = colHex ? ` style="fill:${colHex}"` : "";
      const segs = [...g.ridges, ...g.hips].map(([a, b]) => `M${num(a[0])} ${num(a[1])}L${num(b[0])} ${num(b[1])}`).join("");
      out.push(`<polygon class="roof-surf" data-roof="${esc(g.shape)}"${col} points="${pts(f.outline)}"/>`);
      if (segs) roofRidges.push(`<path class="roof-ridge" d="${segs}"/>`);
    }
  }
  const depth = rings.map((p, i) => (p ? rings.reduce((n, q, j) => n + +(j !== i && !!q && areas[j] > areas[i] && p.every((v) => inside(v, q))), 0) : 0));
  [...f.rooms.keys()].sort((a, b) => +(f.rooms[a].kind === "zone") - +(f.rooms[b].kind === "zone") || depth[a] - depth[b]).forEach((i) => {
    const r = f.rooms[i];
    if (r.kind === "fill" && !r.name) return;
    const own = paintAttr(r);
    const glow = o.roomGlow && glowRooms.has(i) ? " glow" : "";
    const on = !r.area && entityOn(o, r.entity, plugs) ? " on" : "";
    const h = heated.get(i), heat = h ? ` heat heat-${heatKind}` : "", heatStyle = h ? ` style="--fp-heat:${num(h.t)}"` : "";
    out.push(`<polygon data-r="${i}" class="room room-${esc(String(r.kind))}${r.kind === "water" ? " water" : ""}${glow}${on}${heat}${warned.has(i) ? ` temp-${warned.get(i)}` : ""}"${own}${heatStyle} points="${pts(r.pts)}"/>`);
    // S42.2: the wash, unless the temperature heat map already colours the room by its reading (the border below says it then).
    if (warned.has(i) && heatKind !== "temperature") out.push(`<polygon class="temp-wash temp-wash-${warned.get(i)}" data-tw="${i}" points="${pts(r.pts)}"/>`);
    // B54.4: underfloor heating at work. The wash gives way to a heat map (which already colours the room); the pipes stay. Classes, not attributes (finding 18).
    if (underfloor.has(i)) {
      if (!heatKind) out.push(`<polygon class="floor-heat" data-uf="${i}" points="${pts(r.pts)}"/>`);
      out.push(`<polygon class="floor-pipes" data-fp="${i}" points="${pts(r.pts)}"/>`);
    }
  });
  if (roofRidges.length) out.push(...roofRidges);

  f.stairs.forEach((t, i) => out.push(stairsGroup(t, i, o.around)));

  // S28.5: 2.5D contact shadows, one group after the fills and stairs and before the ghost, the night veil, walls and furniture, so the veil
  // darkens them with the floor. Its content needs the solids, which are built further down, so the slot is kept and filled there.
  const shadeSlot = x25 ? out.length : -1;
  if (x25) out.push("");

  // S27.5 (moved by review 27, again by S28.2): the floor below, over the room fills and stairs, under the night overlay, walls,
  // names and devices. Drawn first it sat under the opaque fills and vanished where Align needs it; drawn after the night veil it kept
  // full contrast while the rooms dimmed. Now an unlit room's veil darkens it with the floor; a lit room and the bare board are as by day.
  // Still one draw path, for the editor and the card.
  const ghost = ghostMarkup(o.ghost);
  if (ghost) out.push(ghost);
  const ghostAbove = ghostMarkup(o.ghostAbove);
  if (ghostAbove) out.push(ghostAbove);

  // S7.6: the night overlay, over every room fill and staircase, under walls, names and devices, so lines and icons stay
  // crisp. Zones and structures sit on a room and share its overlay; a fill with no name is not drawn, so it gets none.
  // No data-r: the overlay is never a pick target (class room-night carries pointer-events:none, CLAUDE.md finding 18).
  if (o.night && !heatKind) // S34.7: in a heat mode the veil is left out, so the scale is not darkened
    f.rooms.forEach((r, i) => {
      if (r.kind === "zone" || r.kind === "structure" || (r.kind === "fill" && !r.name)) return;
      out.push(`<polygon data-night="${i}" class="room-night${OUTDOOR_KINDS.includes(r.kind) ? " out" : ""}${glowRooms.has(i) ? " lit" : ""}" points="${pts(r.pts)}"/>`);
    });

  // Daytime: a thin veil on the outdoor rooms only, so an overcast or evening garden reads duller. Same place and no click as the night overlay.
  if (!o.night && !heatKind && typeof o.daylight === "number" && Number.isFinite(o.daylight) && o.daylight > 0) {
    const a = Math.min(0.35, o.daylight);
    f.rooms.forEach((r, i) => {
      if (OUTDOOR_KINDS.includes(r.kind)) out.push(`<polygon data-day="${i}" class="room-day" style="opacity:${a}" points="${pts(r.pts)}"/>`);
    });
  }
  // S81: 2D outdoor directional shadows (house outline, trees, parked cars) and soft sun wedge.
  if (sunOk) {
    const shOff = (hCm: number): [number, number] => {
      const l = Math.min(260, Math.max(16, hCm * sunK));
      return [-sunDx * l, -sunDy * l];
    };
    const shParts: string[] = [];
    if (f.outline.length >= 3) {
      const [ox, oy] = shOff(260);
      shParts.push(`<polygon class="sun-sh" data-sun-sh="house" mask="url(#fp-sun-out)" points="${pts(f.outline.map(([x, y]) => [x + ox, y + oy] as Pt))}"/>`);
    }
    for (const m0 of f.furniture) {
      if (m0.symbol === "tree") {
        const [ox, oy] = shOff(240);
        shParts.push(`<ellipse class="sun-sh" data-sun-sh="tree" cx="${num(m0.x + ox)}" cy="${num(m0.y + oy)}" rx="${num(m0.w / 2)}" ry="${num(m0.h / 2)}" transform="rotate(${num(m0.rot)} ${num(m0.x + ox)} ${num(m0.y + oy)})"/>`);
      } else if (m0.symbol === "car" && !carOf(o, m0)?.cls.includes("away")) {
        const [ox, oy] = shOff(130);
        shParts.push(`<rect class="sun-sh" data-sun-sh="car" x="${num(-m0.w / 2)}" y="${num(-m0.h / 2)}" width="${num(m0.w)}" height="${num(m0.h)}" rx="${num(Math.min(m0.w, m0.h) * 0.2)}" transform="translate(${num(m0.x + ox)} ${num(m0.y + oy)}) rotate(${num(m0.rot)})"/>`);
      }
    }
    if (shParts.length) out.push(`<g class="sun-shadows">${shParts.join("")}</g>`);
    if (sunWedgePoly) out.push(`<polygon class="sun-w" data-sun-wedge points="${sunWedgePoly}"/>`);
  }

  // S2.8: every lit lamp's aura, drawn as one flat pass before any device group. S8.13: and before walls, doors,
  // furniture and names, now that it reaches 150 cm and would tint them (an open door's red line most of all). One pass, not interleaved with the
  // devices loop below, so two overlapping auras never sit between one lamp's icon and the next lamp's icon; the
  // icons themselves (drawn after every aura) stay on top and legible. The colour is the lamp's own rgb_color, read
  // the same way as the device group's --fp-dev-fill (S2.2): from the light entity's own state, never the bound switch's.
  const auraDefs = new Set<string>(); // S23.8 + S62: each shared falloff mask written once before the first aura that needs it
  f.devices.forEach((d, i) => {
    if (d.type !== "light") return;
    if (layerHides(o.hiddenLayers, "dev", i, d.type, o.selection, o.keep)) return;
    if (classOf(d, o) !== "on") return;
    const floorAt = "a" in d ? mid(d.a, d.b) : ([d.x, d.y] as Pt);
    if (!floorAt.every(Number.isFinite)) return;
    const c = iconAt(d, floorAt); // the aura hangs with the lamp, not on the floor under it
    const fill = lightFill(o.state?.[d.entity], d), level = lightOpacity(o.state?.[d.entity]);
    // S23.4: a dimmed lamp's brightness moved here from its glyph, which is now solid ink on a solid disc.
    const vars = [fill ? `--fp-aura:${fill}` : "", level !== null ? `--fp-dev-opacity:${num(level)}` : ""].filter(Boolean);
    const style = vars.length ? ` style="${vars.join(";")}"` : "";
    const sc = fxScale(d), reach = num(LIGHT_REACH * sc); // S14.3: the lamp's own effect size; 150 at the default
    const rot = typeof d.rot === "number" && Number.isFinite(d.rot) ? d.rot : 0;
    const probeAt: Pt = d.lamp?.kind === "flood"
      ? [floorAt[0] + 15 * Math.sin((rot * Math.PI) / 180), floorAt[1] - 15 * Math.cos((rot * Math.PI) / 180)]
      : floorAt;
    // The light stays in the room it hangs in: clipped to the smallest real room holding the lamp (`roomAt`: a zone, a structure
    // and a fill are not rooms; street lights spill freely across the garden and house exterior without a room-boundary clip).
    const holder = d.lamp?.kind === "street" ? -1 : roomAt(f, probeAt), own = holder < 0 ? null : ring(f.rooms[holder]);
    let clip = "";
    if (own) {
      // The aura hangs with the lamp (`c`), so its clip takes the same lift off the floor.
      const lift = c[0] !== floorAt[0] || c[1] !== floorAt[1] ? ` transform="translate(${at([c[0] - floorAt[0], c[1] - floorAt[1]])})"` : "";
      const cid = `fp-aura-${tag(`${pts(own)}${lift}`)}`;
      out.push(`<clipPath id="${cid}"${lift}><polygon points="${pts(own)}"/></clipPath>`);
      clip = ` clip-path="url(#${cid})"`;
    }
    if (d.lamp && o.lampLib) {
      o.lampLib.aura({ kind: d.lamp.kind, c, rot, scale: sc, reach: LIGHT_REACH * sc, lamp: d.lamp, style, clip, defs: auraDefs, out });
      return;
    }
    if (!auraDefs.has("fp-lamp-falloff")) {
      auraDefs.add("fp-lamp-falloff");
      out.push(`<defs><radialGradient id="fp-lamp-grad"><stop offset="0" stop-opacity="1"/><stop offset=".22" stop-opacity=".72"/><stop offset=".48" stop-opacity=".36"/><stop offset=".76" stop-opacity=".11"/><stop offset="1" stop-opacity="0"/></radialGradient>` +
        `<mask id="fp-lamp-falloff" class="fp-falloff" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#fp-lamp-grad)"/></mask></defs>`);
    }
    out.push(`<circle class="aura" cx="${num(c[0])}" cy="${num(c[1])}" r="${reach}"${clip} mask="url(#fp-lamp-falloff)"${style}/>`);
  });

  const polys: { id: string; pts: Pt[]; wk?: EdgeKind[]; zone?: boolean }[] = [{ id: "o", pts: f.outline, wk: f.owk }, ...f.rooms.map((r, i) => ({ id: `r${i}`, pts: r.pts, wk: r.wk, zone: r.kind === "zone" }))];
  // Every edge has a white twin drawn first (the line version of the text outline), so a dark line stays visible on a dark floor.
  const edgeLines: { cls: string; attr: string; a: Pt; b: Pt; col?: string }[] = [], guides: typeof edgeLines = [];
  const wcol = wallColourMap(f); // B53.9: one colour per drawn edge, however many pieces draw it
  const colOf = (a: Pt, b: Pt) => wcol.get(wallEdgeKey(a, b));
  for (const P of polys)
    P.pts.forEach((a, i) => {
      // The outline defaults external (the house perimeter, S1.52); a room with no wk yet is never valid, so "wall" is only a defensive fallback.
      const b = P.pts[(i + 1) % P.pts.length], kind = P.zone ? "boundary" : P.wk ? P.wk[i] : P.id === "o" ? "external" : "wall";
      // S23.7: an outdoor kind's no-wall edge draws no outline either; the editor keeps the same faint guide.
      const outdoor = kind === "boundary" && P.id !== "o" && OUTDOOR_KINDS.includes(f.rooms[Number(P.id.slice(1))]?.kind);
      if (kind === "none" || outdoor) { if (o.editor) guides.push({ cls: "e none", attr: ` data-e="${P.id}:${i}"`, a, b }); return; } // not drawn: the editor keeps a faint guide so it can be picked again
      if (x25 && !P.zone && edgeHeight(f, P.id === "o" ? null : f.rooms[Number(P.id.slice(1))], i) > 0) return; // a wall with height is drawn as a solid below
      edgeLines.push({ cls: edgeClass(kind) + (P.zone ? " zn" : ""), attr: ` data-e="${P.id}:${i}"`, a, b, col: P.zone ? undefined : colOf(a, b) });
    });
  f.walls.forEach((w, i) => { if (!(x25 && wallHeight(f, w) > 0)) edgeLines.push({ cls: edgeClass(w.kind), attr: ` data-w="${i}"`, a: w.a, b: w.b, col: colOf(w.a, w.b) }); });
  const seg = (a: Pt, b: Pt) => `x1="${num(a[0])}" y1="${num(a[1])}" x2="${num(b[0])}" y2="${num(b[1])}"`;
  // S8.11: every halo and stroke line, of every kind (including external and the free-wall/outline lines above),
  // is what an opening's mask cuts a hole through — collected here instead of pushed straight to `out` so the whole
  // lot can be wrapped in one `<g mask>` when there is a hole to cut, and left alone (no group, no defs, identical
  // output to before) when there is not.
  const wallLines: string[] = [];
  for (const l of edgeLines) wallLines.push(`<line class="eh${l.cls.slice(1)}" ${seg(l.a, l.b)}/>`);
  for (const l of [...guides, ...edgeLines]) wallLines.push(`<line class="${l.cls}${l.col ? " wc" : ""}"${l.attr} ${seg(l.a, l.b)}${l.col ? ` style="--fp-wall-c:${l.col}"` : ""}/>`);
  if (maskId) out.push(`<g mask="url(#${maskId})">${wallLines.join("")}</g>`);
  else out.push(...wallLines);

  // S8.11 review (Opus, 2026-09-26): the seam patch this comment used to sit above is gone. Widening the opening's own
  // cut past the wall halo's edge (OPENING_EXTRA, above) closed the antialiasing gap it was built to hide — checked at
  // 4x in light, blueprint and ha-dark, on an outline-wall opening and on an opening between two differently-coloured
  // rooms (a test layout, not the demo), no line survives. See the S8.11 DECISIONS follow-up.

  // S2.9 round 3: a room's own boundary is almost always also a wall, and a wall's white halo (3.5-5px) is drawn
  // right on top of the room polygon and fully covers a same-width stroke on it — the .room.on rule above proves
  // correct in a computed-style pair, but on screen the "on" ring all but vanished behind the wall it traces
  // (Opus review: rendered and looked at). A second, undecorated pass draws the ring again after every wall line,
  // on top of them, so it actually reads. fill="none" makes the :not([fill]) room rules leave it alone; it takes
  // no clicks of its own, the polygon underneath still does.
  [...f.rooms.keys()].forEach((i) => {
    const r = f.rooms[i];
    if (r.kind === "fill" && !r.name) return;
    if (r.area || !entityOn(o, r.entity, plugs)) return;
    out.push(`<polygon class="room on ring" fill="none" pointer-events="none" points="${pts(r.pts)}"/>`);
  });
  // S42.2: under the temperature heat map, a steady border in the warning colour, after the walls like the ring above. No data-r: never a pick target.
  if (heatKind === "temperature") warned.forEach((w, i) => out.push(`<polygon class="temp-edge temp-edge-${w}" data-tr="${i}" points="${pts(f.rooms[i]!.pts)}"/>`));
  // S11.3: the room the card has picked, a dashed line just inside its walls (the motion perimeter's band, under its own class),
  // drawn after the wall lines: a stroke on the room's own polygon sits under the wall halo and is not seen (finding 16).
  // No data-r: it is never a pick target.
  const pickedAt = typeof o.selectedRoom === "number" ? o.selectedRoom : -1, pickedRing = pickedAt >= 0 && f.rooms[pickedAt] ? ring(f.rooms[pickedAt]) : null;
  if (pickedRing) out.push(motionPerimeter(f, pickedRing, pickedAt, false, 1, null, { cls: "room-picked", data: "data-picked" }));

  // A room with a triggered motion sensor (or radar) in it gets one thin line just inside its walls, for as long as the
  // sensor is on, and while a motion icon is still red from its fade (red icon and no border read as a bug, Diego
  // 0.12.23; the border fades with the icon). The sensor goes to a room by its FLOOR point, never the lifted icon: the
  // smallest room that holds it (a house in a garden lights the house); one screwed into the wall line goes to the
  // nearest room. The first sensor that is on in a room names the colour, a fading one only lends strength. Same pass
  // as the ring above, after the wall lines, so the 2.5D solids below still cover it.
  const { triggered, pulsing } = motionRooms(f, o, now);
  for (const i of [...triggered.keys()].sort((a, b) => a - b)) { const t = triggered.get(i)!; out.push(motionPerimeter(f, rings[i]!, i, t.radar, t.on ? 1 : t.v, pulsing.get(i) ?? null)); }

  // 2.5D: the solids, back to front, over the floor-level things above (fills, flat edges, rings) and under everything
  // below (names, icons, door lines), so a tap target is never hidden behind a wall. Stable sort: equal depth keeps array order.
  let rugSlot = -1;
  const rugs: string[] = [];
  if (x25) {
    const segs = collectWalls(f, px, wallsModeOf(o.walls));
    solids.push(...wallSolids(f, px, wallsModeOf(o.walls), o.state, segs));
    f.furniture.forEach((m0, i) => {
      if (layerHides(o.hiddenLayers, "furn", i, undefined, o.selection, o.keep)) return;
      const m = worktopFrame(m0), mode = furnitureMode(m), sym = FURNITURE[m.symbol];
      const s = mode !== "flat" && sym ? furnitureSolid(m, i, mode, pieceOn(o, m, plugs), symbolOf(m, sym.svg), px, furnitureWaves(o, m), carOf(o, m), linkOf(o, m)) : null;
      if (s) solids.push(s);
    });
    (f.unlinked ?? []).forEach((u, i) => { if (layerHides(o.hiddenLayers, "unl", i, u.type, o.selection, o.keep)) return; const s = unlinkedSolid(u, px); if (s) solids.push(s); });
    f.devices.forEach((d, i) => {
      if (layerHides(o.hiddenLayers, "dev", i, d.type, o.selection, o.keep)) return;
      const m = bodyAir(d) ? acMode(d, o) : null, s = deviceSolid(f, d, `${classOf(d, o)}${m ? ` ${m}` : ""}`, px);
      if (s) solids.push(s);
    });
    for (const t of f.stairs) solids.push(...stairSolids(t, floorHeight(f), px, resolveStairDirection(t, o.around)));
    out[shadeSlot] = shadeMarkup(segs, solids, px);
    rugSlot = out.length; out.push(""); // B53.10: a rug is flat and lies under every solid, so it is drawn here, not after them
    // What lies below the floor (a stairwell) goes first: nothing standing on the floor is ever drawn under it.
    out.push(...solids.filter((s) => s.under).sort((a, b) => a.key - b.key).map((s) => s.svg));
    out.push(...solids.filter((s) => !s.under).sort((a, b) => a.key - b.key).map((s) => s.svg));
  }

  // S7.1: no text overprints another text or a device icon. Every text is placed against one list of boxes, in the screen
  // frame (text is drawn upright, so on screen every box is axis-aligned; a turned plan is turned into that frame first).
  // A text box is len x 0.6 x size wide and size tall, its baseline 0.75 of the size below its top (text-anchor middle).
  // The icons go in first, so nothing may hide one; then room names (what a person reads), room labels, zone labels,
  // extras' names, and last the sensor values, in the device loop below. A text takes the first free candidate; with
  // none free it keeps its first one regardless, so nothing is ever dropped (a name longer than its room, say).
  const placed: Box[] = [], words = new Set<Box>(); // `words`: the boxes in `placed` that are text (a tag may cover an icon, never a text)
  const toScreen = (p: Pt): Pt => (turn ? rotateAbout(p, turn.deg, turn.pivot) : p);
  // S23.F1: the leaders placed so far, as screen segments. A name placed later keeps off them.
  const lines: [Pt, Pt][] = [], onLine = (b: Box) => lines.some(([p, q]) => segHitsBox(p, q, b));
  const cs = Math.cos((planDeg * Math.PI) / 180), sn = Math.sin((planDeg * Math.PI) / 180);
  /** The plan point that shows `dx` right of and `dy` below `a` on the screen: the screen vector turned back into the plan. */
  const screenOff = (a: Pt, dx: number, dy: number): Pt => (planDeg ? [a[0] + dx * cs + dy * sn, a[1] - dx * sn + dy * cs] : [a[0] + dx, a[1] + dy]);
  // S23 review S3: the bounds a name, its tag and its leader must stay in (`RenderOpts.bounds`); none, no limit.
  // Held in by k/2 so a box that lands on the edge stays inside once its numbers are rounded for the markup.
  const B = o.bounds && [o.bounds.x, o.bounds.y, o.bounds.w, o.bounds.h].every(Number.isFinite) && o.bounds.w > k && o.bounds.h > k
    ? { x: o.bounds.x + k / 2, y: o.bounds.y + k / 2, w: o.bounds.w - k, h: o.bounds.h - k } : null;
  const inB = (b: Box) => !B || (b[0] >= B.x && b[1] >= B.y && b[0] + b[2] <= B.x + B.w && b[1] + b[3] <= B.y + B.h);
  const textBox = (a: Pt, size: number, len: number): Box => { const [x, y] = toScreen(a), w = len * 0.6 * size; return [x - w / 2, y - 0.75 * size, w, size]; };
  const place = (cands: Pt[], size: number, text: unknown): Pt => {
    const len = String(text).length, at = cands.find((c) => !placed.some((q) => meets(textBox(c, size, len), q))) ?? cands[0];
    const box = textBox(at, size, len);
    placed.push(box); words.add(box);
    return at;
  };
  const inPoly = inside, centroid = polyCentre;
  /** Centroid, 32k below, 32k above, 64k below, 64k above: 32k clears a 16k disc and a 12k name either way. An extra's
   *  name; a room's name has its own search (placeName). */
  const rows = (a: Pt): Pt[] => [0, 32, -32, 64, -64].map((dy) => screenOff(a, 0, dy * kt));
  const disc = (c: Pt, r: number) => { const [x, y] = toScreen(c); placed.push([x - r, y - r, 2 * r, 2 * r]); };
  // S7.8: a person whose room sensor names a room stands at that room's centroid, the same point its name is tried at
  // first. Several in one room stand on a ring round it, in device order, far enough apart that their 16k discs never
  // touch: the chord between neighbours is 2R sin(pi/n) >= 34k. The icon is placed here, before any text, so the room's
  // name moves off it like off any other icon.
  const personAt = new Map<number, Pt>();
  const byRoom = new Map<number, number[]>();
  f.devices.forEach((d, i) => {
    if (layerHides(o.hiddenLayers, "dev", i, d.type, o.selection, o.keep)) return;
    const r = personRoom(d, f.rooms, o);
    if (r >= 0) byRoom.set(r, [...(byRoom.get(r) ?? []), i]);
  });
  // Demo and real plans put a light at a room's centroid, so the ring's centre moves off any other icon it would cover:
  // the centroid, then 40k below, above, right and left of it, the first where no person lands on another icon's disc.
  const others: Pt[] = [];
  f.devices.forEach((d, i) => {
    if ([...byRoom.values()].some((who) => who.includes(i)) || iconHidden(d)) return;
    const c = "a" in d ? mid(d.a, d.b) : ([d.x, d.y] as Pt);
    if (c.every(Number.isFinite)) others.push(iconAt(d, c));
  });
  for (const [r, who] of byRoom) {
    const c0 = centroid(f.rooms[r].pts), n = who.length;
    if (!c0.every(Number.isFinite)) continue;
    const R = n > 1 ? Math.max(20 * k, (17 * k) / Math.sin(Math.PI / n)) : 0;
    const ring = (c: Pt) => who.map((_, j): Pt => { const a = (2 * Math.PI * j) / n - Math.PI / 2; return [c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]; });
    const free = (ps: Pt[]) => ps.every((p) => others.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 32 * k));
    const spots = [c0, screenOff(c0, 0, 40 * k), screenOff(c0, 0, -40 * k), screenOff(c0, 40 * k, 0), screenOff(c0, -40 * k, 0)].map(ring);
    (spots.find(free) ?? spots[0]).forEach((p, j) => personAt.set(who[j], p));
  }
  const vacLive = new Map<number, ReturnType<typeof vacuumLiveAt>>();
  f.devices.forEach((d, i) => {
    if (d.type === "vacuum" && d.vacuumMap) vacLive.set(i, vacuumLiveAt(d, o.state, o.vacTrails));
  });
  const centreOf = (d: Device, i: number): Pt => personAt.get(i) ?? vacLive.get(i)?.pos ?? ("a" in d ? mid(d.a, d.b) : ([d.x, d.y] as Pt));
  f.devices.forEach((d, i) => {
    if (layerHides(o.hiddenLayers, "dev", i, d.type, o.selection, o.keep)) return;
    if (iconHidden(d)) return;
    const c = centreOf(d, i);
    if (!c.every(Number.isFinite)) return;
    const top = iconAt(d, c);
    disc(top, 16 * k);
    if (top !== c) disc(c, 4 * k); // S23.3: a 2.5D stem's foot, its 3k dot and a margin; no name sits on it either
  });
  (f.unlinked ?? []).forEach((u, i) => {
    if (layerHides(o.hiddenLayers, "unl", i, u.type, o.selection, o.keep)) return;
    const scale = typeof u.scale === "number" && Number.isFinite(u.scale) && u.scale > 0 ? u.scale : 1;
    if (Number.isFinite(u.x) && Number.isFinite(u.y)) disc([u.x, u.y], 16 * k * scale);
  });
  // S7.15: doors are obstacles too, so a name never runs across one (the demo's "Garden pond" sat on the garage
  // door). A door's box is its line, in the screen frame, widened by half its 22-unit stroke on every side.
  for (const d of f.doors) {
    const [ax, ay] = toScreen(d.a), [bx, by] = toScreen(d.b), h = DOOR_HIT_WIDTH / 2;
    if ([ax, ay, bx, by].every(Number.isFinite)) placed.push([Math.min(ax, bx) - h, Math.min(ay, by) - h, Math.abs(bx - ax) + 2 * h, Math.abs(by - ay) + 2 * h]);
  }
  const named = (r: Floor["rooms"][number]) => !!r.name && r.kind !== "fill";
  const area = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const GAP = 4; // plan units (times k) between a room and a name put outside it
  const fromScreen = (p: Pt): Pt => (turn ? rotateAbout(p, -turn.deg, turn.pivot) : p);
  /** S23.3: the point of a room furthest from its edges and from the rooms inside it, on a 16 x 16 grid over its box.
   *  An L-shaped or a ring-shaped room has its centroid outside itself; this is where its name goes instead. */
  const pole = (poly: Pt[], holes: Pt[][]): Pt | null => {
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const edgeDist = (p: Pt, q: Pt[]) => Math.min(...q.map((a, i) => { const b = q[(i + 1) % q.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, s = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - s * dx, p[1] - a[1] - s * dy); }));
    let best: Pt | null = null, far = -1;
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const c: Pt = [x0 + ((i + 0.5) * w) / 16, y0 + ((j + 0.5) * h) / 16];
      if (!inPoly(c, poly) || holes.some((q) => inPoly(c, q))) continue;
      const d = Math.min(edgeDist(c, poly), ...holes.map((q) => edgeDist(c, q)));
      if (d > far) { far = d; best = c; }
    }
    return best;
  };
  /** S23.3: screen offsets tried round a name's anchor, nearest first: 24k and 48k steps across (half a name) and 16k
   *  steps down (a name's height), so a name slides beside a disc as well as above or below it. */
  const OFFSETS: Pt[] = [0, 24, -24, 48, -48, 96, -96, 144, -144].flatMap((dx) => [0, 16, -16, 32, -32, 48, -48, 64, -64].map((dy): Pt => [dx, dy]))
    .sort((a, b) => Math.hypot(a[0], a[1] * 2) - Math.hypot(b[0], b[1] * 2));
  /** Where a room's name goes and at what size (S23.3). Inside its own room and off the rooms drawn in it, always:
   *  the first free spot round the anchor at the full size, then the same at sizes shrunk by 0.85 down to `floor`.
   *  Every spot that fits covered: a tag on top (`tag`), drawn over the icons at the largest size that fits.
   *  Fits nowhere at `floor`: just outside the room, above or below, on a leader line back to the anchor. Never dropped. */
  type Label = { at: Pt; size: number; from?: Pt; tag?: boolean };
  const placeName = (r: Floor["rooms"][number], base0: number, floor0: number): Label => {
    const base = Math.max(base0, nameMin), floor = Math.max(floor0, nameMin); // S23.2: never under 11 px when the size is known
    const mine = area(r.pts), inner = f.rooms.filter((q) => q !== r && named(q) && q.kind !== "zone" && area(q.pts) < mine).map((q) => q.pts);
    const c0 = centroid(r.pts), len = String(r.name).length;
    if (!c0.every(Number.isFinite)) { const size = base; return { at: place(rows(c0), size, r.name), size }; }
    const clear = (p: Pt) => inPoly(p, r.pts) && !inner.some((q) => inPoly(p, q));
    // A box fits when its corners and edge midpoints, 2k inside it, are all in the room: a room is a polygon, not a box.
    const ring = ([x, y, w, h]: Box, d = 2 * kt): Pt[] => [[x - d, y - d], [x + w + d, y - d], [x + w + d, y + h + d], [x - d, y + h + d], [x + w / 2, y - d], [x + w / 2, y + h + d], [x - d, y + h / 2], [x + w + d, y + h / 2]];
    const fits = (c: Pt, size: number) => inB(textBox(c, size, len)) && ring(textBox(c, size, len)).every((p) => clear(fromScreen(p)));
    const sizes: number[] = [];
    for (let s = base; s > floor * 1.001; s *= 0.85) sizes.push(s);
    sizes.push(floor);
    const best: { tag: Label | null } = { tag: null }; // the largest covered spot that fits, for a tag
    const search = (a: Pt): Label | null => {
      for (const size of sizes) for (const [dx, dy] of OFFSETS) {
        const c = screenOff(a, dx * kt, dy * kt);
        if (!fits(c, size)) continue;
        const box = textBox(c, size, len);
        if (!placed.some((q) => meets(box, q)) && !onLine(box)) { placed.push(box); words.add(box); return { at: c, size }; }
        const tagBox: Box = [box[0] - 2 * kt, box[1] - kt, box[2] + 4 * kt, box[3] + 2 * kt];
        if ((!best.tag || size > best.tag.size) && inB(tagBox) && ![...words].some((q) => meets(box, q))) best.tag = { at: c, size, tag: true };
      }
      return null;
    };
    // Round the centroid when it is in the room, else round the pole first; then the other. A pond in a garden pushes
    // the pole to one side, while the free strip may be beside the centroid. The pole is a grid search: only on demand.
    const inC0 = clear(c0), first = inC0 ? search(c0) : null;
    if (first) return first;
    const pl = pole(r.pts, inner), anchor = inC0 || !pl ? c0 : pl;
    const next = (pl ? search(pl) : null) ?? (inC0 ? null : search(c0));
    if (next) return next;
    // S23 review S3: an outdoor name that fits nowhere inside may sit just beside its area on space no room covers,
    // free and in bounds, before a tag over its icons or a leader.
    if (OUTDOOR.has(r.kind)) {
      const owned = f.rooms.filter((q) => q !== r && q.kind !== "zone" && Array.isArray(q.pts) && q.pts.length > 2).map((q) => q.pts);
      const bare = (p: Pt) => clear(p) || !owned.some((q) => inPoly(p, q));
      const sx = r.pts.map((p) => toScreen(p)[0]), sy = r.pts.map((p) => toScreen(p)[1]), m = GAP * kt, st = 8 * kt;
      const [x0, y0, x1, y1] = [Math.min(...sx), Math.min(...sy), Math.max(...sx), Math.max(...sy)], [ax, ay] = toScreen(anchor);
      for (const size of sizes) {
        // Screen points for the baseline middle: under and over the area's box, slid across in 8k steps while the name
        // still overlaps the area's width, and beside it, slid down; nearest the anchor first.
        const w = len * 0.6 * size, n = Math.floor((w + x1 - x0) / 2 / st), spots: Pt[] = [];
        for (let j = -n; j <= n; j++) spots.push([(x0 + x1) / 2 + j * st, y1 + m + 0.75 * size], [(x0 + x1) / 2 + j * st, y0 - m - 0.25 * size]);
        for (let y = y0 + 0.75 * size; y <= y1 - 0.25 * size + 1e-9; y += st) spots.push([x1 + m + w / 2, y], [x0 - m - w / 2, y]);
        spots.sort((a, b) => Math.hypot(a[0] - ax, a[1] - ay) - Math.hypot(b[0] - ax, b[1] - ay));
        for (const sp of spots) {
          const c = fromScreen(sp), box = textBox(c, size, len);
          if (!inB(box) || placed.some((q) => meets(box, q)) || onLine(box) || !ring(box).every((p) => bare(fromScreen(p)))) continue;
          placed.push(box); words.add(box);
          return { at: c, size };
        }
      }
    }
    const tag = best.tag;
    if (tag) { const box = textBox(tag.at, tag.size, len); placed.push(box); words.add(box); return tag; }
    const size = floor;
    // The leader starts at the anchor, moved into bounds when the room reaches in (a garden half under the controls).
    const from = ((): Pt => {
      if (!B) return anchor;
      const [ax, ay] = toScreen(anchor), q = fromScreen([Math.min(Math.max(ax, B.x + k), B.x + B.w - k), Math.min(Math.max(ay, B.y + k), B.y + B.h - k)]);
      return clear(q) ? q : anchor;
    })();
    const ys = r.pts.map((p) => toScreen(p)[1]), ay = toScreen(from)[1];
    // Off the room above or below, then slid sideways and clamped into bounds; the leader runs from `from` to the box.
    const intoB = (c: Pt): Pt => {
      if (!B) return c;
      const [x, y, w, h] = textBox(c, size, len), dx = Math.max(B.x - x, 0) + Math.min(B.x + B.w - (x + w), 0), dy = Math.max(B.y - y, 0) + Math.min(B.y + B.h - (y + h), 0);
      return dx || dy ? screenOff(c, dx, dy) : c;
    };
    const above = intoB(screenOff(from, 0, Math.min(...ys) - GAP * kt - 0.25 * size - ay)), below = intoB(screenOff(from, 0, Math.max(...ys) + GAP * kt + 0.75 * size - ay));
    // The leader is one more thing that must not run across another text: its own thin box counts too.
    // Where the line ends: the edge of the text box nearest the start (the draw below uses the same rule).
    const tip = (c: Pt): Pt => screenOff(c, 0, toScreen(c)[1] > toScreen(from)[1] ? -0.75 * size - 0.5 * kt : 0.25 * size + 0.5 * kt);
    const free = (c: Pt) => { const b = textBox(c, size, len); return !placed.some((q) => meets(b, q)) && !onLine(b); };
    // S23.F1: a leader should not run through another room's inside (it would cross that room's wall). The rooms that count
    // are the indoor ones that do not hold the leader's start; a garden, a zone or a fill is not walled. `across` is the
    // number of 8-unit steps of the line, and the spot itself, that lie in such a room.
    const walled = f.rooms.filter((q) => q !== r && !OUTDOOR.has(q.kind) && q.kind !== "zone" && q.kind !== "fill" && q.kind !== "structure" && Array.isArray(q.pts) && q.pts.length > 2 && !inPoly(from, q.pts)).map((q) => q.pts);
    const across = (c: Pt) => {
      const e = tip(c), n = Math.ceil(Math.hypot(e[0] - from[0], e[1] - from[1]) / 8);
      let hits = 0;
      for (let i = 1; i <= n; i++) { const p: Pt = [from[0] + (e[0] - from[0]) * i / n, from[1] + (e[1] - from[1]) * i / n]; if (walled.some((q) => inPoly(p, q))) hits++; }
      return hits;
    };
    const cands = [below, above], clearOf = (c: Pt) => { const a = toScreen(from), e = toScreen(tip(c)); return !placed.some((q) => segHitsBox(a, e, q)); };
    // Only when above and below both cross a room: the same two rows slid sideways in 12k steps and moved further out in
    // 12k steps, nearest the leader's start first. Bounds clamp them, so a room under the controls still finds a spot.
    const wide = (): Pt[] => {
      const [fx, fy] = toScreen(from), st = 12 * kt, out: Pt[] = [];
      for (let j = -12; j <= 12; j++) for (let m = 0; m <= 8; m++) if (j || m) for (const row of cands) { const [, ry] = toScreen(row); out.push(intoB(fromScreen([fx + j * st, ry + (row === below ? m : -m) * st]))); }
      return out.sort((a, b) => { const [ax, ay] = toScreen(a), [bx, by] = toScreen(b); return Math.hypot(ax - fx, ay - fy) - Math.hypot(bx - fx, by - fy); });
    };
    const pick = (list: Pt[], ok: (c: Pt) => boolean) => list.find((c) => free(c) && ok(c));
    // Off every room and off every text; else the sideways spots; else off every text and across the fewest rooms; else
    // the first free row, as before. A leader over a text is worse than one over a room.
    let at = pick(cands, (c) => across(c) === 0 && clearOf(c));
    if (!at) {
      const w = wide();
      at = pick(w, (c) => across(c) === 0 && clearOf(c));
      if (!at) {
        const open = [...cands, ...w].filter((c) => free(c) && clearOf(c)).map((c, n) => ({ c, n, room: across(c) }));
        at = open.sort((x, y) => x.room - y.room || x.n - y.n)[0]?.c ?? pick(cands, () => true);
      }
    }
    at ??= below;
    const box = textBox(at, size, len);
    // The leader joins the obstacles, so a name placed later does not sit on it (S23.F1).
    placed.push(box); words.add(box); lines.push([toScreen(from), toScreen(tip(at))]);
    return { at, size, from };
  };
  const nameAt: Label[] = [], zoneAt: Label[] = [];
  // S23.1: a room's name is 12, an outdoor name, like a zone's, 10: smaller than a room, never fainter.
  const OUTDOOR = new Set<RoomKind>(["garden", "terrace", "pavement", "road", "water"]);
  // S23.3: the smallest room first. It has the fewest spots, and a pond whose name goes outside on a leader then takes
  // its spot before the garden round it picks one there.
  const bySize = f.rooms.map((r, i) => [area(r.pts), i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
  for (const i of bySize) { const r = f.rooms[i]; if (named(r) && r.kind !== "zone") nameAt[i] = placeName(r, (OUTDOOR.has(r.kind) ? 10 : 12) * kt, 7 * kt); }
  f.rooms.forEach((r, i) => { if (named(r) && r.kind === "zone") zoneAt[i] = placeName(r, 10 * kt, 6 * kt); });

  // Openings erase the wall under them; extras are dashed outlines with a name. Both sit under devices and names.
  // S8.9 part 3: the opening's own stroke must cover whichever wall it is on, now that walls no longer share one width.
  f.openings.forEach((op, i) => out.push(`<line class="opening" x1="${num(op.a[0])}" y1="${num(op.a[1])}" x2="${num(op.b[0])}" y2="${num(op.b[1])}" stroke-width="${openingWidths[i]}"/>`));
  f.extras.forEach((x, i) => {
    const mx = Math.min(x.a[0], x.b[0]), my = Math.min(x.a[1], x.b[1]), w = Math.abs(x.a[0] - x.b[0]), h = Math.abs(x.a[1] - x.b[1]);
    out.push(w && h
      ? `<rect class="extra" data-ex="${i}" x="${num(mx)}" y="${num(my)}" width="${num(w)}" height="${num(h)}"/>`
      : `<line class="extra" data-ex="${i}" x1="${num(x.a[0])}" y1="${num(x.a[1])}" x2="${num(x.b[0])}" y2="${num(x.b[1])}"/>`);
    const [tx, ty] = place(rows([mx + w / 2, my + h / 2]), 11 * kt, x.name);
    if (showText) out.push(`<text class="lbl" x="${num(tx)}" y="${num(ty)}"${up(tx, ty)} text-anchor="middle" font-size="${num(11 * kt)}">${esc(x.name)}</text>`);
  });

  // Opus review of B53.10-B53.13: in 2D too a rug lies under every other piece, so one added later never covers a sofa or takes its click.
  if (rugSlot < 0) { rugSlot = out.length; out.push(""); }
  f.furniture.forEach((m0, i) => {
    if (layerHides(o.hiddenLayers, "furn", i, undefined, o.selection, o.keep)) return;
    const m = worktopFrame(m0), sym = FURNITURE[m.symbol];
    if (!sym || (x25 && furnitureMode(m) !== "flat")) return; // 2.5D draws a block above; a flat piece (a patio) stays as in 2D
    const on = pieceOn(o, m, plugs) ? " on" : "";
    const dst = m.symbol === "rug" ? rugs : out;
    // S28.3: a tree's soft shade patch, offset (+4, +6) cm in the plan whatever its size and turn, so outside the scaled group.
    const shade = treeShadeSvg(m);
    if (shade) dst.push(shade);
    const car = carOf(o, m), link = linkOf(o, m);
    const fp = furniturePaintLook(m);
    let mh = m.h, dy = 0, solarW: number | null = null;
    if (m.symbol === "awning" && m.entity && o.state?.[m.entity]) {
      const s = o.state[m.entity], pos = s.attributes?.current_position;
      const ext = typeof pos === "number" && Number.isFinite(pos) ? Math.max(0.12, Math.min(1, pos / 100)) : s.state === "closed" ? 0.12 : 1;
      mh = m.h * ext; dy = (mh - m.h) / 2;
    }
    if (m.symbol === "solar-panel" && m.entity && o.state?.[m.entity]) {
      const w = wattsOf(o.state[m.entity]);
      if (w !== null && w > 0) solarW = w;
    }
    const solarCls = solarW ? " solar-live" : "";
    dst.push(`<g data-f="${i}" class="furn${on}${furnitureCls(m)}${solarCls}${car?.cls ?? link?.cls ?? ""}${fp.cls}"${furnitureLinked(m)}${car?.style ?? fp.style} transform="translate(${num(m.x)} ${num(m.y)}) rotate(${num(m.rot)})${dy ? ` translate(0 ${num(dy)})` : ""} scale(${num((mirrored(m) ? -m.w : m.w) / 100)} ${num(mh / 100)}) translate(-50 -50)" color="var(--fp-furniture)">${car ? car.glow + carTop(m.model) : (link?.glow ?? "") + symbolOf(m, sym.svg)}</g>`);
    if (solarW && showText) dst.push(`<text class="lbl solar-val" x="${num(m.x)}" y="${num(m.y)}"${up(m.x, m.y)} text-anchor="middle" dominant-baseline="central" font-size="${num(9 * kt)}">${solarW >= 1000 ? `${(solarW / 1000).toFixed(1)} kW` : `${Math.round(solarW)} W`}</text>`);
    if (car?.marks) dst.push(car.marks.replace("%AT%", `${num(m.x)} ${num(m.y)}`));
    if (o.locate?.t === "furn" && o.locate.i === i) dst.push(`<circle class="locate" cx="${num(m.x)}" cy="${num(m.y)}" r="${num(Math.max(m.w, m.h) / 2 + 8 * k)}"/>`);
    const waves = furnitureWaves(o, m);
    if (waves) dst.push(waves.replace("%AT%", `${num(m.x)} ${num(m.y)}`));
  });
  if (rugSlot >= 0) out[rugSlot] = rugs.join("");

  f.doors.forEach((d, i) => {
    // S4.24: several contact sensors may be attached; the door reads open if any one does, and the same for an
    // attached smart lock left unlocked (Diego, 2026-09-28: an unlocked door or window is the same security
    // state as an open one, so it gets the same alert).
    // (doorStateOf, door-state.ts, also drives the 2.5D wall face.) Diego, 2026-09-28: on a window or glass door,
    // `cover` is curtains/blinds - open curtains are not a security state and never colour the opening.
    // S10.3: a triggered vibration sensor gives the door the same red and the same pulsing alert line as an open
    // contact, but solid, not dashed - dashed keeps meaning "open" alone. Both at once: dashed (open wins the
    // dash, class order below puts .open after .alarm so its dasharray is the one asserted last), red, one line.
    const { open, alarm: vibrating, cover: coverOpen, closed } = doorStateOf(d, o.state);
    const sel = o.selection?.t === "door" && o.selection.i === i, doorway = d.kind === "open";
    // S14.5: a tripped doorway is a solid alert band (`band`: no dash, no pulse), not an open door's look.
    const tripped = doorway && (open || vibrating || coverOpen);
    const cls = ["door", `door-${esc(String(d.kind))}`, d.kind === "slit" || d.kind === "fullwindow" ? "door-window" : "", vibrating ? "alarm" : "", open ? "open" : "", coverOpen ? "cover-open" : "", tripped ? "band" : ""].filter(Boolean).join(" ");
    // 2.5D: the wall is already cut open above, so the floor line is only a threshold, thin enough to see through the gap.
    // It keeps every class (open, alarm, cover-open) and its alert line, so a door's state still shows.
    // A slit window is the window mark drawn as a thin band (SLIT_BAND of the wall), so it reads as a slit at a glance.
    const w = x25 ? DOOR_THRESHOLD_25D : d.kind === "slit" ? wallWidthAt(f, d.a, d.b) * SLIT_BAND : SWING_KINDS.includes(d.kind) && closed ? Math.min(wallWidthAt(f, d.a, d.b) * CLOSED_DOOR_BAND, WALL_WIDTH_EXTERNAL) : wallWidthAt(f, d.a, d.b);
    const seg = `x1="${num(d.a[0])}" y1="${num(d.a[1])}" x2="${num(d.b[0])}" y2="${num(d.b[1])}"`;
    // S8.9 part 2 + finding 3: the visible line is now as thin as the internal wall it sits on (10 cm, or 20 on an
    // external wall), so a plain transparent line first, at the old fixed 22 cm, keeps the door as easy to click as
    // it always was. It shares data-d with the visible line, so hitOf() (editor-app.ts) finds the same door either way.
    // S8.13: an open contact door gets a wide pulsing line under its own, so it reads from across the room.
    // S10.3: a vibrating door gets the same line - open or vibrating (or both) is still only ever one alert line.
    if ((open || vibrating) && !doorway) out.push(`<line class="door-alert" ${seg} stroke-width="${w + DOOR_ALERT_EXTRA}"/>`);
    out.push(`<line data-d="${i}" class="door-hit${doorway ? " door-hit-open" : ""}" ${seg} stroke-width="${DOOR_HIT_WIDTH}"/>`);
    // A doorway draws nothing of its own: only its state (open, vibrating, cover open) or the editor's selection shows a line.
    if (doorway && !sel && !open && !vibrating && !coverOpen) return;
    // S23.7: a door or window is its symbol (below); its own line stays for the title, the selection and the alert look, and
    // paints nothing while the door is closed and not selected (`quiet`).
    // S25.D1: a door or glass door is closed (its line shows) only when a sensor says off or a lock says locked, and no lock is unlocked or jammed (`doorStateOf`); otherwise it is a hole and its line is quiet.
    const sym = doorSymbol(f, d.kind, d.a, d.b), swing = SWING_KINDS.includes(d.kind), hushed = (sym || (swing && !closed)) && !sel && !open && !vibrating && !coverOpen;
    // Studio only: a hole with no symbol (door, glass door) shows a faint guide, so it can be seen and picked; the card and 2.5D keep the hole.
    const guide = !!o.editor && hushed && !sym, quiet = hushed && !guide;
    const state = `${vibrating ? " alarm" : ""}${open ? " open" : ""}${coverOpen ? " cover-open" : ""}`, pane = x25 ? null : windowPane(f, d.kind, d.a, d.b);
    // S1: a window's pane goes under its own line and the hairlines; the jambs go on top. Not in 2.5D: the raised wall
    // carries the glass on its face and hides the floor-level cut.
    if (pane) out.push(`<path data-dp="${i}" class="win-pane k-${esc(String(d.kind))}${state}" d="${pane.pane}"/>`);
    out.push(`<line data-d="${i}" class="${cls}${sel ? " sel" : ""}${quiet ? " quiet" : ""}${guide ? " guide" : ""}" ${seg} stroke-width="${sel ? w + DOOR_SELECT_EXTRA : w}"><title>${esc(d.name ?? "")}</title></line>`);
    if (sym) out.push(`<path data-ds="${i}" class="door-sym k-${esc(String(d.kind))}${state}" d="${sym}"/>`);
    if (pane) out.push(`<path data-dj="${i}" class="win-jamb k-${esc(String(d.kind))}${state}" d="${pane.jambs}"/>`);
  });

  const tags: string[] = [], len = (s: unknown) => String(s).length;
  f.rooms.forEach((r, i) => {
    if (!showText || !r.name || r.kind === "fill") return;
    const zone = r.kind === "zone", { at: [x, y], size, from, tag } = (zone ? zoneAt : nameAt)[i];
    // The leader runs from the room's anchor to the edge of the text box nearest it, and is drawn under the text.
    if (from) {
      const down = toScreen([x, y])[1] > toScreen(from)[1], [ex, ey] = screenOff([x, y], 0, down ? -0.75 * size - 0.5 * kt : 0.25 * size + 0.5 * kt);
      out.push(`<line class="lbl-leader" stroke-width="${num(kt)}" x1="${num(from[0])}" y1="${num(from[1])}" x2="${num(ex)}" y2="${num(ey)}"/>`);
    }
    // S23.1: one style for every name; the class says what it is, `--fp-under` what it sits on (a zone: the room under it).
    const cls = zone ? "lbl zone" : OUTDOOR.has(r.kind) ? "lbl out" : "lbl";
    // S23.3: a name whose every spot is covered is a tag, drawn after the icons on its own plate (see below).
    if (tag) return void tags.push(`<rect class="lbl-tag"${up(x, y)} x="${num(x - (len(r.name) * 0.6 * size) / 2 - 2 * kt)}" y="${num(y - 0.75 * size - kt)}" width="${num(len(r.name) * 0.6 * size + 4 * kt)}" height="${num(size + 2 * kt)}" rx="${num(3 * kt)}"/>`,
      `<text class="${cls} lbl-on" x="${num(x)}" y="${num(y)}" data-rl="${i}"${up(x, y)} text-anchor="middle" font-size="${num(size)}" style="--fp-under:var(--fp-outline)">${esc(r.name)}</text>`);
    const under = zone ? underOf(f.rooms[roomAt(f, centroid(r.pts))] ?? { kind: "room" }) : underOf(r);
    out.push(`<text class="${cls}" x="${num(x)}" y="${num(y)}" data-rl="${i}"${up(x, y)} text-anchor="middle" font-size="${num(size)}"${under}>${esc(r.name)}</text>`);
  });

  // S94: room-level hazard warning triangles: small yellow for very bad air quality, bigger red for smoke.
  const hazards = roomHazards(f, o.state, roomAt);
  if (hazards.size) {
    const warnSvg = (cls: string, ri: number, at: Pt, sc: number, title: string) =>
      `<g class="${cls}" data-rw="${ri}" transform="translate(${num(at[0])} ${num(at[1])})${turn ? ` rotate(${num(-planDeg)})` : ""} scale(${num(sc)}) translate(-12 -12)"><title>${title}</title><path class="rw-bg" d="M12 2L1 21H23Z"/><path class="rw-mk" d="M11 9H13V14H11ZM11 16H13V18H11Z"/></g>`;
    hazards.forEach((hz, i) => {
      const r = f.rooms[i];
      if (!r || !rings[i]) return;
      const baseAt = nameAt[i]?.at ?? centroid(r.pts);
      if (hz.airBad) {
        const pt = screenOff(baseAt, hz.smoke ? -18 * kt : 0, -18 * kt);
        out.push(warnSvg("room-warn-air", i, pt, 0.72 * kt, "Poor air quality"));
      }
      if (hz.smoke) {
        const pt = screenOff(baseAt, hz.airBad ? 18 * kt : 0, -22 * kt);
        out.push(warnSvg("room-warn-smoke", i, pt, 1.25 * kt, "Smoke detected"));
      }
    });
  }

  // S11.1: the readout of a room's own sensors, a small line under its name (or at its anchor when it has none). Placed like
  // every other text, so it moves off a name or an icon; nothing readable draws nothing, never "NaN".
  // S34.7: in a heat mode a heated room's reading of the mode's kind is the heat value (the number its colour comes from), the
  // other kind stays as today; under `labels: false` the heat value alone is still drawn, as a colour with no number fails the rule.
  f.rooms.forEach((r, i) => {
    const h = heated.get(i);
    if ((!showText && !h) || !ROOM_OWNS[r.kind]) return;
    const parts = [meanReading(listOf(r, "temps"), o.state), meanReading(listOf(r, "humidity"), o.state)];
    if (h && heatKind !== "presence") parts[heatKind === "temperature" ? 0 : 1] = h.text;
    const text = heatKind === "presence" && h ? h.text : showText ? parts.filter(Boolean).join(" · ") : h?.text ?? "";
    if (!text) return;
    const lab = nameAt[i], base = lab?.at ?? centroid(r.pts), size = showText ? lab?.size ?? 0 : 0, vs = 10 * kt;
    if (!base.every(Number.isFinite)) return;
    const [vx, vy] = place([screenOff(base, 0, 0.25 * size + kt + 0.75 * vs), screenOff(base, 0, -0.75 * size - kt - 0.25 * vs)], vs, text);
    out.push(`<text class="val${h ? " heat-val" : ""}" data-rv="${i}" x="${num(vx)}" y="${num(vy)}"${up(vx, vy)} text-anchor="middle" font-size="${num(vs)}">${esc(text)}</text>`);
  });

  // S25.5: a fanned stack. Leaders and pins first, under every icon; the icons move in the loop below.
  const spiderAt = new Map<number, Pt>();
  const ringOut: string[] = []; // drawn last of all, so nothing else (a later device, an appliance, a name) ever covers a ring member
  if (Array.isArray(o.spider))
    for (const e of o.spider) {
      const d = e && Number.isInteger(e.i) ? f.devices[e.i] : undefined;
      if (!d || !Array.isArray(e.at) || e.at.length !== 2 || !e.at.every((v: unknown) => typeof v === "number" && Number.isFinite(v))) continue;
      if (layerHides(o.hiddenLayers, "dev", e.i, d.type, o.selection, o.keep) || iconHidden(d)) continue;
      const from = centreOf(d, e.i);
      if (!from.every(Number.isFinite)) continue;
      spiderAt.set(e.i, e.at);
      ringOut.push(`<line class="spider-leader" x1="${num(from[0])}" y1="${num(from[1])}" x2="${num(e.at[0])}" y2="${num(e.at[1])}"/><circle class="spider-pin" cx="${num(from[0])}" cy="${num(from[1])}" r="${num(3 * k)}"/>`);
    }

  const ct = o.camThumb && typeof o.camThumb === "object" && o.camThumb.on === true ? o.camThumb : null, thumbs: string[] = [], thumbWithin = () => B ?? viewBoxFor(f, 60, o.rotate, o.view, o.tilt);
  const needs = attentionDevices(f, o.state, o.attention); // S25 fix B: what the Overview's Attention lists stays a dot at far
  const ringCx = spiderAt.size ? [...spiderAt.values()].reduce((a, p) => a + p[0], 0) / spiderAt.size : 0;
  f.devices.forEach((d, i) => {
    const sel = (o.selection?.t === "dev" && o.selection.i === i) || devsHave(o.selection, i); // S26.4: one device, or a member of a multi-selection
    if (layerHides(o.hiddenLayers, "dev", i, d.type, o.selection, o.keep)) return;
    if (iconHidden(d)) return;
    const floorAt = centreOf(d, i);
    if (!floorAt.every(Number.isFinite)) return;
    // `c` is where the icon and all it carries are drawn; `floorAt` only the pin, the stem, the room test and a radar's targets.
    const sp = spiderAt.get(i);
    const c = sp ?? iconAt(d, floorAt);
    const person = d.type === "person";
    const { cls, style: styleParts, icon, s } = deviceMarkup(f, d, o, now, floorAt);
    // S7.8: a person's position is a CSS transform, so .dev-person's transition can glide it to a new room. A person
    // has no facing, so `rot` is not applied.
    const origin = at([c[0] - 12 * k, c[1] - 12 * k]).replace(" ", "px,") + "px";
    if (person) styleParts.push(`transform:translate(${origin}) scale(${num(k)})`);
    const style = styleParts.length ? ` style="${styleParts.join(";")}"` : "";
    const label = d.name ?? d.id;
    const bound = d.type === "light" && d.bound ? d.bound : "";
    const bname = bound ? o.state?.[bound]?.attributes.friendly_name : undefined;
    const w = d.type === "plug" ? plugWatts(d, o) : null;
    const title = `${esc(typeName(d.type, o.tr))}: ${esc(label)}${w === null ? "" : `, ${num(Math.round(w * 10) / 10)} W`}${bound ? ` + ${esc(typeof bname === "string" && bname ? bname : bound)}` : ""}`;
    // The group turns by `rot` about the icon's centre; the icon turns back so the glyph stays upright (only what else is drawn in the group turns).
    const rot = !person && typeof d.rot === "number" && Number.isFinite(d.rot) && d.rot !== 0 ? d.rot : 0;
    const keepRot = d.type === "light" && (d.lamp?.kind === "strip" || d.lamp?.kind === "flood");
    // A turned plan turns the group again from outside; the icon takes that back too, the cone (in the group's frame) and directional lamps do not.
    const back = keepRot ? 0 : (rot + planDeg) % 360 ? rot + planDeg : 0;
    const devIcon = d.type === "light" && d.lamp && o.lampLib
      ? icon.replace(/<circle class="halo"[^/]*\/><path d="[^"]*"\/>/, o.lampLib.icon({ kind: d.lamp.kind, k, lamp: d.lamp }))
      : icon;
    // Camera: a 120 degree, 100 cm cone about "up" (-90 degrees), in plan units (the group is scaled by k). It comes first, so the icon covers its tip.
    let cone = "", clip = "";
    if (d.type === "camera") {
      const R = DEVICE_REACH / k, p = (deg: number) => at([12 + R * Math.cos((deg * Math.PI) / 180), 12 + R * Math.sin((deg * Math.PI) / 180)]);
      // S21.1: the cone stops at the walls of the room the camera stands in (`roomAt`, as the lamp's aura does); a camera in no
      // room keeps the free cone. The clipPath sits in this svg and the cone names it by attribute, so it resolves inside a
      // shadow root (a `url()` in CSS would not) and no stylesheet rule can outrank it. A clip applies in the cone's own frame,
      // the group's, so the room polygon (plan coordinates, lifted with the icon in 2.5D) is carried into that frame by the
      // inverse of the group's transform: undo the shift, the scale (the same rounded `k` the group wears), then the turn.
      // Which room: the one 15 cm ahead of the camera. A camera hangs on a wall, which is the room's edge, and `inside` counts
      // the north and west edge in and the south and east edge out, so the camera's own point picks a room by which wall it is on.
      // Ahead, a camera that looks into a room finds it, one that looks out finds none (free cone), and one on a wall two rooms share
      // finds the room it faces. Left: a camera within 15 cm of a wall it faces looks past the room (rare, a camera is on its wall).
      const ra = (rot * Math.PI) / 180;
      const holder = roomAt(f, [floorAt[0] + 15 * Math.sin(ra), floorAt[1] - 15 * Math.cos(ra)]), own = holder < 0 ? null : ring(f.rooms[holder]);
      if (own) {
        const kk = +num(k), gx = +num(c[0] - 12 * k), gy = +num(c[1] - 12 * k);
        const to = `${rot ? `rotate(${num(-rot)} 12 12) ` : ""}scale(${+(1 / kk).toPrecision(8)}) translate(${num(c[0] - floorAt[0] - gx)} ${num(c[1] - floorAt[1] - gy)})`;
        const cid = `fp-cone-${tag(`${pts(own)}${to}`)}`;
        out.push(`<clipPath id="${cid}" transform="${to}"><polygon points="${pts(own)}"/></clipPath>`);
        clip = ` clip-path="url(#${cid})"`;
      }
      cone = `<path class="cone" d="M12 12L${p(-150)}A${num(R)} ${num(R)} 0 0 1 ${p(-30)}Z"${clip}/>`;
    }
    // 2.5D: a device mounted high (a ceiling light, a camera, a thermostat) is drawn where the real thing hangs (`c`,
    // lifted), with its aura, cone, rings and text. A small pin stays on the floor under it and a thin stem joins the
    // two. The tap target is the lifted icon. A person walks about and a heater bar lies on the floor: neither lifts.
    if (c !== floorAt && !sp) out.push(`<line class="stem" x1="${num(floorAt[0])}" y1="${num(floorAt[1])}" x2="${num(c[0])}" y2="${num(c[1])}"/><circle class="stem-top" cx="${num(floorAt[0])}" cy="${num(floorAt[1])}" r="${num(3 * k)}"/>`);
    // The bar draws first so the icon group (fix/heater-bar-under-icon), with its white disc and halo, always paints on top of it.
    // S2.5: the bar carries the same on/off/unavailable class as the icon, so it goes orange only while heating (classOf already reads hvac_action).
    if ("a" in d) out.push(`<line data-xbar="${i}" class="heater ${cls}${sel ? " sel" : ""}" x1="${num(d.a[0])}" y1="${num(d.a[1])}" x2="${num(d.b[0])}" y2="${num(d.b[1])}" stroke-width="${sel ? 12 : 8}"/>`);
    // B53.6/B53.7: an AC unit or a control screen on its wall, flat in 2D (2.5D has the solid instead); an AC blows while it cools, heats or runs its fan.
    {
      const bk = bodyOf(d), air = bk === "ac-wall" || bk === "ac-floor", m = air ? acMode(d, o) ?? "" : "";
      if (!x25 && (air || bk === "screen")) out.push(bodyFlat(f, d, cls, m));
      if (air && acRuns(d, o)) out.push(bodyWind(f, d, m, x25 ? px : null));
    }
    const dim = o.dimmed?.has(d.entity) ? " dim" : "";
    // S16.3: the camera's picture, in the screen frame beside its icon and upright in a turned plan, over every icon (pushed after the loop).
    const url = ct && d.type === "camera" && !sp && !ct.failed?.has(d.entity) ? thumbUrl(o.state?.[d.entity], ct.bust) : null;
    if (url) {
      const b = thumbBox(toScreen(c), ct!, k, thumbWithin()), mid: Pt = [b.x + b.w / 2, b.y + b.h / 2], q = turn ? rotateAbout(mid, -turn.deg, turn.pivot) : mid;
      const size = `x="${num(q[0] - b.w / 2)}" y="${num(q[1] - b.h / 2)}" width="${num(b.w)}" height="${num(b.h)}"`;
      thumbs.push(`<g class="fp-cam-thumb${o.editor ? " fp-cam-ed" : ""}" data-cam${o.editor ? "x" : ""}="${i}"${up(q[0], q[1])}><title>${esc(label)}</title><rect class="fp-cam-bg" ${size} rx="${num(3 * k)}"/><image class="fp-cam-img" href="${esc(url)}" ${size} preserveAspectRatio="xMidYMid slice"/></g>`);
    }
    (sp ? ringOut : out).push(`<g data-x="${i}" class="dev dev-${esc(String(d.type))}${sp ? " spider" : ""}${d.type === "ac" ? ` ${acMode(d, o) ?? ""}`.trimEnd() : ""}${bound ? " bound" : ""}${o.editor && d.entity === "" ? " unbound" : ""} ${cls}${needs.has(i) ? " needs-attention" : ""}${sel ? " sel" : ""}${dim}"${style}${person ? "" : ` transform="translate(${at([c[0] - 12 * k, c[1] - 12 * k])}) scale(${num(k)})${rot ? ` rotate(${num(rot)} 12 12)` : ""}"`}><title>${title}</title>${cone}${back ? `<g transform="rotate(${num(-back)} 12 12)">${devIcon}</g>` : devIcon}${o.locate?.t === "dev" && o.locate.i === i ? `<circle class="locate" cx="12" cy="12" r="16"/>` : ""}</g>`);
    if (sp && showText) { // S25.5: the member's name, outward of the ring's side so it never covers the next member
      const right = sp[0] >= ringCx, lx = sp[0] + (right ? 1 : -1) * 20 * k, ly = sp[1] + 4 * kt;
      ringOut.push(`<text class="spider-lbl" x="${num(lx)}" y="${num(ly)}"${up(lx, ly)} text-anchor="${right ? "start" : "end"}" font-size="${num(12 * kt)}">${esc(label)}</text>`);
    }
    // S7.9: a radar's targets. Each pair's x (mm, right of the sensor) and y (mm, ahead of it) is turned by the
    // sensor's own `rot` the same way a plan point turns (SVG's own clockwise convention: rot 0 keeps "ahead" up),
    // converted to centimetres, then added to the sensor's own position — the world point a target dot is drawn
    // at, unless that point falls outside the floor's own outline, in which case it is skipped, not clamped.
    // Untrusted state: a non-numeric or missing reading draws nothing for that one pair; nothing caps how many.
    // Opus review 2026-09-25: Number("") and Number(" ") are 0, and an LD2450 reports 0/0 for an empty slot, so a
    // blank reading is not a number here and a pair at exactly 0/0 is "no target", never a dot on the sensor itself.
    if (d.type === "vacuum") {
      const vl = vacLive.get(i);
      if (vl?.trail && vl.trail.length >= 2) out.push(`<polyline class="vac-trail" data-vt="${i}" points="${pts(vl.trail)}"/>`);
      if (vl?.pos && "x" in d) {
        out.push(`<circle class="vac-dock" cx="${num(d.x)}" cy="${num(d.y)}" r="${num(9 * k)}"/>`);
        if (vl.angle !== null) {
          const rad = (vl.angle * Math.PI) / 180, r0 = 17 * k, r1 = 23 * k, s = 4.5 * k;
          const tip: Pt = [vl.pos[0] + Math.cos(rad) * r1, vl.pos[1] + Math.sin(rad) * r1];
          const b1: Pt = [vl.pos[0] + Math.cos(rad) * r0 - Math.sin(rad) * s, vl.pos[1] + Math.sin(rad) * r0 + Math.cos(rad) * s];
          const b2: Pt = [vl.pos[0] + Math.cos(rad) * r0 + Math.sin(rad) * s, vl.pos[1] + Math.sin(rad) * r0 - Math.cos(rad) * s];
          out.push(`<polygon class="vac-dir" points="${pts([tip, b1, b2])}"/>`);
        }
      }
    }
    if (d.type === "radar" && Array.isArray(d.targets)) {
      const rad = (rot * Math.PI) / 180;
      const mm = (e: string) => { const s = String(o.state?.[e]?.state ?? "").trim(); return s === "" ? NaN : Number(s) / 10; }; // mm to cm
      for (const t of d.targets) {
        const xl = mm(t.x), yl = mm(t.y);
        if (!Number.isFinite(xl) || !Number.isFinite(yl) || (xl === 0 && yl === 0)) continue;
        const p: Pt = [floorAt[0] + xl * Math.cos(rad) + yl * Math.sin(rad), floorAt[1] + xl * Math.sin(rad) - yl * Math.cos(rad)];
        if (!inside(p, f.outline)) continue;
        out.push(`<circle class="target" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(6 * k)}"/>`);
      }
    }
    if ((d.type === "temp" || d.type === "humidity" || (d.type === "other" && d.icon === "value")) && s) {
      // Anything that is not a finite number reads as "–". `unknown` and `unavailable` are only the two HA spells for it;
      // an integration can report an empty string, a comma decimal or a word, and printing "not-a-number °C" is worse than saying nothing.
      const raw = s.state.trim();
      const unit = typeof s.attributes.unit_of_measurement === "string" ? `\u202F${s.attributes.unit_of_measurement}` : ""; // S23.1: never wraps
      const isNum = /^-?\d+(\.\d+)?$/.test(raw) && Number.isFinite(Number(raw));
      let text: string;
      if (d.type === "other") {
        if (!raw || raw === "unknown" || raw === "unavailable") text = "–";
        else if (isNum) text = (d.entity && o.formatState?.(d.entity)) || raw + unit;
        else { const rawFmt = (d.entity && o.formatState?.(d.entity)) || raw; text = rawFmt.length > 14 ? `${rawFmt.slice(0, 13)}…` : rawFmt; }
      } else {
        text = !isNum ? "–" : (d.entity && o.formatState?.(d.entity)) || s.state + unit;
      }
      const vs = 11 * kt, gap = 16 * k + 2 * kt; // 2kt clear of the 16k disc
      // S7.1: below the icon, then above, then to the right (the box centred on the icon's centre line).
      const [vx, vy] = place([screenOff(c, 0, gap + 0.75 * vs), screenOff(c, 0, -gap - 0.25 * vs), screenOff(c, gap + (text.length * 0.6 * vs) / 2, 0.25 * vs)], vs, text);
      if (showText) out.push(`<text class="val" x="${num(vx)}" y="${num(vy)}"${up(vx, vy)} text-anchor="middle" font-size="${num(vs)}">${esc(text)}</text>`);
    }
    if (showText && (o.showNames || sel)) out.push(`<text class="lbl" x="${num(c[0])}" y="${num(c[1] - 16 * k)}"${up(c[0], c[1] - 16 * k)} text-anchor="middle" font-size="${num(9 * kt)}">${esc(label)}</text>`);
  });

  // S4.25: an unlinked appliance. Flat idle-grey icon (no on/off state), an optional per-instance colour override,
  // and its own scale/rot — otherwise the same group shape as a device icon, so selection (.sel) and hit-testing
  // (data-u, mirroring data-x) need no new CSS or overlay code (finding 8, one draw path).
  (f.unlinked ?? []).forEach((u, i) => {
    if (!Number.isFinite(u.x) || !Number.isFinite(u.y)) return;
    if (layerHides(o.hiddenLayers, "unl", i, u.type, o.selection, o.keep)) return;
    const sel = o.selection?.t === "unl" && o.selection.i === i;
    const scale = typeof u.scale === "number" && Number.isFinite(u.scale) && u.scale > 0 ? u.scale : 1;
    const rot = typeof u.rot === "number" && Number.isFinite(u.rot) && u.rot !== 0 ? u.rot : 0;
    const uk = k * scale;
    const style = u.color && COLOR.test(u.color) ? ` style="--fp-dev-fill:${u.color};--fp-dev-ink:${inkVar(u.color)}"` : "";
    const label = u.name ?? u.id;
    // A speaker or TV linked to a media player shows that player: playing is on, with the same two waves a speaker device draws.
    const player = playerOf(u), playing = !!player && o.state?.[player]?.state === "playing";
    const waves = playing
      ? `<circle class="wave" cx="12" cy="12" r="16" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="0"/>` +
        `<circle class="wave w2" cx="12" cy="12" r="16" pathLength="100" stroke-dasharray="50 50" stroke-dashoffset="50"/>`
      : "";
    const icon = `${waves}<circle class="halo" cx="12" cy="12" r="16"/><path d="${DEVICE_ICONS[u.type] ?? DEVICE_ICONS.other}"/>`;
    // Unlike a device icon (which stays upright so a live state reads at a glance), an unlinked appliance is a
    // placed object like furniture: `rot` turns the glyph itself, and it turns again with the plan when the
    // plan is rotated (no counter-rotation) — found by looking at the render (npm run shots), not by the unit
    // test alone: a copy of the device's "icon stays upright" logic left `rot` with no visible effect at all.
    out.push(`<g data-u="${i}" class="dev unl${playing ? ` on dev-${u.type}` : ""}${sel ? " sel" : ""}"${style} transform="translate(${at([u.x - 12 * uk, u.y - 12 * uk])}) scale(${num(uk)})${rot ? ` rotate(${num(rot)} 12 12)` : ""}"><title>${esc(typeName(u.type, o.tr))}: ${esc(label)}</title>${icon}</g>`);
    if (showText && (o.showNames || sel)) out.push(`<text class="lbl" x="${num(u.x)}" y="${num(u.y - 16 * k)}"${up(u.x, u.y - 16 * k)} text-anchor="middle" font-size="${num(9 * kt)}">${esc(label)}</text>`);
  });

  out.push(...thumbs, ...tags); // S16.3: pictures over the icons; S23.3: over every icon, under the editor's handles
  if (showText) out.push(...badges({ f, state: o.state, attn: o.attention, k: kt, up, screenOff, anchor: (i) => nameAt[i] ?? { at: centroid(f.rooms[i]!.pts), size: 0 }, hasValue: (i) => heated.has(i) })); // S25.3: shown by CSS at far and mid only; text, so none with labels off
  out.push(...roomBadges({ f, o, kt, up, editor: !!o.editor, label: (i) => (showText && nameAt[i] ? { at: nameAt[i].at, size: nameAt[i].size, len: String(f.rooms[i].name).length } : undefined) })); // S55: not text, so drawn with labels off too; the card's own bubble reads them
  if (o.editor && o.handles !== false)
    for (const P of polys) P.pts.forEach((p, j) => out.push(`<circle class="h" data-h="${P.id}:${j}" cx="${num(p[0])}" cy="${num(p[1])}" r="${num(5 * k)}"/>`));
  out.push(...ringOut);
  const body = out.join("\n");
  const turned = turn ? `<g class="plan-turn" transform="rotate(${num(turn.deg)} ${num(turn.pivot[0])} ${num(turn.pivot[1])})">${body}</g>` : body;
  // Custom properties inherit, so one style on a group reaches every device. Only known types and strict #rrggbb go in: the value ends up in an attribute.
  const wallVars = wallColourVars(o.wallColors), vars = [...deviceColourVars(o.colors), ...wallVars];
  // B53.9: `wcx` says the layout paints external walls, so their 2.5D faces and caps follow --fp-wall-external (a rule below).
  const coloured = vars.length ? `<g class="dev-colours${wallVars.some((v) => v.startsWith("--fp-wall-external:")) ? " wcx" : ""}" style="${vars.join(";")}">${turned}</g>` : turned;
  // A plan-level theme, so one plan can differ from its host. No o.theme writes nothing and inherits the host's. o.theme is checked against THEMES:
  // it lands in an attribute, and a caller's stray string must not.
  const night = o.night ? ' class="night"' : "";
  const detail = o.detail === "far" || o.detail === "mid" || o.detail === "near" ? ` data-detail="${o.detail}"` : ""; // S25.2: three literals, nothing else reaches the attribute
  const edAttr = o.editor ? ' data-ed="1"' : "";
  if (!o.theme || !(THEMES as readonly string[]).includes(o.theme)) return night || detail || edAttr ? `<g${night}${detail}${edAttr}>${coloured}</g>` : coloured;
  return `<g data-theme="${o.theme}"${(o.theme === "ha" || o.theme === "home") && o.dark ? ' data-mode="dark"' : ""}${night}${detail}${edAttr}>${coloured}</g>`;
}

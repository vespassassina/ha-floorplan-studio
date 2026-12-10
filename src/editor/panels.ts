import { html, nothing, type TemplateResult } from "lit";
import { live } from "./live-keep";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";
import { repeat } from "lit/directives/repeat.js";
import { DEVICE_TYPE_LABELS, DEFAULT_FLOOR_HEIGHT, drawsEffect, FX_MAX, FX_MIN, DEFAULT_SLAB, deviceZDefault, FURNITURE_HEIGHTS, FURNITURE_Z, UNLINKED_BASE, furnitureHeight, carSpec, carTop, unlinkedHeight, MAX_HEIGHT, ROOM_OWNS, UNLINKED_HEIGHTS, wallHeight, doorCeiling, doorSpan, entitiesForType, groupKind, inside, mainEntitiesByDevice, placedEntities, roomHaBox, typeForEntity, UI_ICONS } from "../core";
import { worktopIndex, worktopPts, worktopTurn, STAIR_DIRECTIONS, STAIR_DIRECTION_LABELS, areaChoices, floorsAroundKey, resolveStairDirection, seedDefaultRoofGraph, customSceneColors, parseMapPt, extractPathPoints, vacuumMapName } from "../core";
import type { RoomScene } from "../core";
import type { SceneScope } from "./light-designer";
import { DOOR_KINDS, FLOOR_COLOURS, wallColourMap, wallEdgeKey, TEXTURES, FURNITURE_SYMBOLS, ROOM_KINDS, STAIR_SHAPES, WALL_KINDS, EDGE_KINDS, dist, edgeRooms, deleteEdge, onEdge, insertPoint, removePoint, rotatePoly, setEdgeKind, snapped, stairSteps } from "../core";
import { BADGE_KINDS, CAR_MODELS, DEVICE_BODIES, ENERGY_KINDS, ENERGY_SHOWS, LAMP_BOUNDS, LAMP_KINDS, MAX_CAR_ATTACHED, MIN_MOISTURE, ROOF_SHAPES, ROOM_CORNERS, isEntityId, isLinkable, strictEntity, validate, type BadgeKind, type RoofShape } from "../core/schema";
import { LAMP_DEFAULTS, bodyOf, furniturePaintable } from "../core";
import { boxOf, rectPts } from "../core/polygon";
import type { CatalogEntry, Device, DeviceBody, DeviceType, Door, EdgeKind, EnergyKind, EnergyShow, Floor, Furniture, LampKind, Pt, StairDirection, HaBoxRow, HaData, Room, RoomKind, WallKind } from "../core";
import { bindLights, lockDevices, removeDevices } from "./bulk";
import { setRoomList, type RoomSensorField, movePointAll, openingToWall, resizeSegment, roundStairs, rotateSegment, setSecondEnd, stairsAt, wallToOpening } from "./ops";
import { polyPts, ptOf, type EditorState, type Sel } from "./state";
import { removeScene, setRoomHaScenes } from "./room-scenes-ops";
import { GUIDE_STEPS, CONTROLS } from "./guide";
import manifest from "../../custom_components/floorplan_studio/manifest.json";
import "./combo";
import type { ComboOption } from "./combo";
import { groupSensorChoices, type GroupedChoice } from "./sensor-order";
import { CAR_LABELS } from "./car-ops";
import { CORNER_ANGLE_PRESETS, cornerAngleDeg, setCornerAngle } from "./straighten";
import { houseRangePanel, roomRangePanel } from "./temp-range-panel";
import type { TempUnit } from "./temp-range-ops";

/** Selection panels: one function per kind of selection, all pure views over the state. */

export const TYPE_LABELS: [DeviceType, string][] = [
  ["heater", "Heaters"], ["light", "Lights"], ["switch", "Wall switches"], ["plug", "Plugs"], ["temp", "Temperature"],
  ["humidity", "Humidity"], ["motion", "Motion"], ["contact", "Window / door sensor"], ["camera", "Cameras"],
  ["climate", "Climate"], ["ac", "Air conditioning / heat pump"], ["tv", "TV"], ["computer", "Computers"],
  ["media", "Media players"], ["cover", "Covers"], ["battery", "Batteries"], ["inverter", "Inverters"], ["server", "Servers"],
  ["access_point", "Access points"], ["lock", "Door locks"], ["vibration", "Vibration sensors"], ["other", "Other"],
  ["boiler", "Boiler"], ["car", "Car"], ["ups", "UPS"], ["printer", "3D printer"], ["speaker", "Speaker"], ["person", "People"],
  ["radar", "mmWave radar"], ["vacuum", "Vacuums"], ["siren", "Siren"], ["alarm", "Alarm"], ["fan", "Fans"], ["screen", "Control screens"], ["power_meter", "Power meters"], ["air_quality", "Air quality"], ["smoke", "Smoke detectors"],
];

/** A type as a word in a sentence ("Added access point"): its label, lower case unless it is an initialism (UPS, AC, TV).
 *  Never the raw id: "access_point" and "ups" are for files, not people. */
export function typeNoun(t: DeviceType): string {
  const l = Object.hasOwn(DEVICE_TYPE_LABELS, t) ? DEVICE_TYPE_LABELS[t] : "device";
  return /^[A-Z][A-Z0-9]/.test(l) ? l : l[0].toLowerCase() + l.slice(1);
}

/** S18.14: the types people place most, in the order the menu shows them. The rest follow a separator, A to Z. */
export const POPULAR_TYPES: readonly DeviceType[] = ["light", "switch", "motion", "contact", "temp", "speaker", "tv"];

/** The `pairs` split for a type menu: the popular ones first, in `POPULAR_TYPES` order, then the others A to Z by the label shown. Nothing is dropped or doubled. */
export function typeMenu(pairs: readonly [DeviceType, string][] = TYPE_LABELS): { popular: [DeviceType, string][]; rest: [DeviceType, string][] } {
  const popular = POPULAR_TYPES.flatMap((t) => pairs.filter(([x]) => x === t));
  const rest = pairs.filter(([t]) => !POPULAR_TYPES.includes(t)).sort((a, b) => a[1].localeCompare(b[1], "en"));
  return { popular, rest };
}

/** The `<option>`s of every device type select: popular, one `<hr>` (not an option, so it can be neither picked nor reached by keyboard), the rest. `selected` marks the current type. */
export function typeOptions(pairs: readonly [DeviceType, string][] = TYPE_LABELS, selected?: string) {
  const { popular, rest } = typeMenu(pairs);
  const opt = ([t, label]: [DeviceType, string]) => html`<option value=${t} ?selected=${t === selected}>${label}</option>`;
  return html`${popular.map(opt)}${popular.length && rest.length ? html`<hr>` : nothing}${rest.map(opt)}`;
}

export const WALL_LABELS: Record<EdgeKind, string> = { wall: "Internal wall", boundary: "Dotted boundary", external: "External wall", fence: "Fence", hedge: "Hedge (living)", edge: "Outdoor edge", parapet: "Balcony wall (parapet)", none: "Not drawn" };

export interface PanelCtx {
  st: EditorState;
  /** S42.5: the unit the temperature range fields show and take (HA's `unit_system`); the layout holds °C. Absent: °C. */
  tempUnit?: TempUnit;
  /** One undoable edit of the current floor; autosaves and notifies the host. */
  commit(fn: (f: Floor) => Floor | void): void;
  select(s: Sel): void;
  /** Paints a room, zone or staircase (colour, texture or default): one undo step; a new custom colour joins `layout.palette`. */
  paint(on: "rooms" | "stairs" | "furniture", i: number, paint: { color: string } | { texture: string } | null): void;
  /** S35.7: after a car writer on `EditorState` (`setCarModel`, `paintCar`, `convertToCar`) returned `ok`: autosave and tell the host if it changed, else just redraw. Set by the editor host. */
  edited?: (ok: boolean) => void;
  /** S4.22: the paint panel's texture-rotation slider. `live` previews every tick, no undo step; `commit`, once at
   * release, records the whole drag as one step (none if it ended back where it started). */
  rotateTexture(on: "rooms" | "stairs" | "furniture", i: number, rot: number, phase: "live" | "commit"): void;
  /** A piece of furniture or an unlinked object turned to any angle with a slider: same live/commit gesture as `rotateTexture`. */
  rotateItem(on: "furniture" | "unlinked", i: number, rot: number, phase: "live" | "commit"): void;
  /** S4.19: the paint panel's texture-scale slider, 25–200%. Same live/commit gesture as `rotateTexture`. */
  scaleTexture(on: "rooms" | "stairs" | "furniture", i: number, scale: number, phase: "live" | "commit"): void;
  /** S4.4: create a light from the selected switch or plug. Absent when there is no Home Assistant to write to. */
  makeLight?: (devIndex: number) => void;
  /** S4.2: create an HA area named after room `roomIndex` and link the room to it, after asking. Absent without a writer. */
  createArea?: (roomIndex: number) => void;
  /** S4.2: start drawing a room for an HA area no room uses yet. */
  drawArea(area: { id: string; name: string }): void;
  /** S104: start drawing a roof spine (ridge) or hip/corner line. */
  drawRoofLine?: (kind: "ridge" | "hip") => void;
  /** S104: live 3D roof preview state (on by default on roof floors) and toggle. */
  roofPreview?: boolean;
  toggleRoofPreview?: () => void;
  /** S106 / S107: click-to-add / link mode for red ridge points or orange hip edge points. */
  roofAddMode?: "ridge" | "hip" | "link" | null;
  setRoofAddMode?: (mode: "ridge" | "hip" | "link" | null) => void;
  /** S142: live HA entity states & interactive 2-point vacuum calibration picker. */
  hassStates?: Record<string, { state: string; attributes?: Record<string, unknown> }>;
  vacCalPick?: { devIndex: number; point: "p1" | "p2" } | null;
  setVacCalPick?: (pick: { devIndex: number; point: "p1" | "p2" } | null) => void;
  /** S107: create a new Roof floor above the top floor with a custom overhang (cm), or re-apply overhang from the floor below. */
  addRoofWithOverhang?: (overhang: number) => void;
  applyRoofOverhang?: (overhang: number) => void;
  /** S4.15: place the unplaced entities of room `roomIndex`'s HA area; S8.1: opens a popup to pick which. */
  placeArea(roomIndex: number): void;
  /** S17.3: opens the scene designer on scene `id` of room `roomIndex` (null: a new scene). */
  designScene(roomIndex: number, id: string | null): void;
  /** S139: opens the Light Designer mode in 2D/3D for a room/floor/house scene. */
  openLightDesigner?: (opts: { scope: SceneScope; scene?: RoomScene | null; preselectRoomIndex?: number }) => void;
  /** S148: converts a Hue/bridge scene in this room into an editable HA + Studio scene (preserving room, name, colours, intensity & saturation). */
  convertHueScene?: (roomIndex: number, entityId: string, name: string) => void;
  /** S149: batch-converts all Hue/HA scenes in this room into editable HA + Studio scenes. */
  convertAllHueScenes?: (roomIndex: number, scenes: { id: string; name: string }[]) => void;
  /** S4.5: create an HA group of the devices at `is` (all one kind), named `name`, after asking. Absent without a writer. */
  createGroup?: (is: number[], kind: "light" | "motion", name: string) => void;
  /** S4.6: build and create the "switch controls..." automation for the switch at `devIndex`, after asking, then open it in HA. Absent without a writer. */
  controlsAutomation?: (devIndex: number, targets: string[]) => void;
  /** S4.6: build and create the "schedule" automation for the device at `devIndex`, after asking, then open it in HA. Absent without a writer. */
  scheduleAutomation?: (devIndex: number, on: string, off: string) => void;
  /** S8.7: build and create the "turns on with motion" automation for the light at `devIndex`, off `minutes` after
   *  motion stops, after asking, then open it in HA and record `motion` on the light — one undo step. Absent without a writer. */
  linkMotion?: (devIndex: number, motionEntity: string, minutes: number) => void;
  /** S4.7: opens Home Assistant's own more-info dialog for an entity. Always present; harmless when nothing is listening (standalone build). */
  moreInfo(entityId: string): void;
  /** S4.7: runs a scene (`scene.turn_on`) from the room box. Absent without a writer. */
  runScene?: (entityId: string) => void;
  /** S4.7: puts an area-less HA entity into room `roomIndex`'s area, after asking. Absent without a writer. */
  addToArea?: (roomIndex: number, entityId: string) => void;
  /** S4.3: the room whose HA area differs from the device's, when there is one, and the action that moves it there. */
  areaDiff?: (devIndex: number) => { name: string } | null;
  moveArea?: (devIndex: number) => void;
  /** Say something in the status line. */
  say(msg: string): void;
  /** S10.2: attaches `entity` via `apply` and pulls its device icon off every floor, one undo step; `label` names
   *  the door/device/item it was attached to, for the status line, and `keepDeviceId` spares that device's own icon. */
  attachEntity(entity: string | string[], apply: (f: Floor) => void, label: string, keepDeviceId?: string): void;
  /** S11.2: "Attach to room" for the device at `devIndex`: its entity joins the room's list and the icon goes, one undo step, status line told. */
  attachToRoom(devIndex: number): void;
  /** Redraw without an edit. */
  refresh(): void;
  /** S7.2: opens the Help panel, the same as the toolbar's Help button. */
  help(): void;
  /** Floor operations of the editor: each is one undo step and reports in the status line. */
  floors: { rename(key: string, title: string): void; move(key: string, delta: number): void; remove(key: string): void };
}

type Input = HTMLInputElement | HTMLSelectElement | { value: string };
// A combo's own change event carries `detail` (see combo.ts's `commit: false`, S8.7's Motion options): the picked
// value even when the combo's own `.value` property was deliberately left unchanged. A native input/select event
// has no `detail`, so this falls back to `.value` for every other caller unchanged.
const val = (e: Event) => ((e as CustomEvent).detail ?? (e.target as Input).value) as string;
/** A combo box's `id`, `.value` and `@change` wiring, shared by every entity picker below. `options` is flat with
 *  an optional `group` (see combo.ts); `none` is the label of the "" option when the field allows clearing. */
function combo(id: string, label: string, cur: string, options: ComboOption[], on: (v: string) => void, none?: string) {
  const all = none !== undefined ? [{ value: "", label: none }, ...options] : options;
  return html`<fp-combo id=${id} .label=${label} .options=${all} .value=${live(cur)} @change=${(e: Event) => on(val(e))}></fp-combo>`;
}
const numVal = (e: Event): number | null => {
  const v = (e.target as Input).value;
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** CSS that hints at a texture on its swatch: board lines for wood, a grid for stone, over the texture's base colour. */
const texturePreview = (t: { id: string; preview: string }) =>
  t.id.startsWith("wood")
    ? `background:repeating-linear-gradient(0deg,transparent 0 7px,rgba(0,0,0,.35) 7px 8px),${t.preview}`
    : `background:linear-gradient(90deg,rgba(0,0,0,.35) 1px,transparent 1px) 0 0/14px 14px,linear-gradient(rgba(0,0,0,.35) 1px,transparent 1px) 0 0/14px 14px,${t.preview}`;

/**
 * Colour, custom colours, textures and "default" for a room, zone or staircase. A colour picked on the input that is not a swatch
 * yet is added to the swatches (kept in `layout.palette`, so it is still there after a reload). `id` prefixes the element ids.
 */
function paintControls(c: PanelCtx, on: "rooms" | "stairs" | "furniture", i: number, id: string, shape: { color?: string; texture?: string; textureRot?: number; textureScale?: number }) {
  const cur = (shape.color ?? "").toLowerCase(), custom = c.st.layout.palette ?? [];
  const swatch = (hex: string, name: string, extra = "") => html`<button class=${`sw${extra}`} type="button" title=${name} aria-label=${name} aria-pressed=${String(!shape.texture && cur === hex)} style="background:${hex}" @click=${() => c.paint(on, i, { color: hex })}></button>`;
  return html`<label for=${`${id}col`}>colour</label><input id=${`${id}col`} type="color" .value=${live(shape.color ?? "#ffffff")} @change=${(e: Event) => c.paint(on, i, { color: val(e) })}>
    <div class="swatches" role="group" aria-label="Colours">${FLOOR_COLOURS.map((k) => swatch(k.hex, k.name))}${custom.map((hex) => swatch(hex, `Custom ${hex}`, " custom"))}</div>
    <div class="swatches" role="group" aria-label="Textures">${TEXTURES.map((t) => html`<button class="sw tex" type="button" title=${t.name} aria-label=${t.name} aria-pressed=${String(shape.texture === t.id)} style=${texturePreview(t)} @click=${() => c.paint(on, i, { texture: t.id })}></button>`)}</div>
    ${shape.texture ? html`<label for=${`${id}rot`}>texture rotation</label>
      <div class="rangerow">
        <input id=${`${id}rot`} type="range" min="0" max="359" step="1" .value=${live(String(shape.textureRot ?? 0))}
          @input=${(e: Event) => c.rotateTexture(on, i, Number(val(e)), "live")}
          @change=${(e: Event) => c.rotateTexture(on, i, Number(val(e)), "commit")}>
        <span class="rot-val">${shape.textureRot ?? 0}°</span>
      </div>
      <label for=${`${id}scale`}>texture scale</label>
      <div class="rangerow">
        <input id=${`${id}scale`} type="range" min="25" max="200" step="5" .value=${live(String(Math.round((shape.textureScale ?? 1) * 100)))}
          @input=${(e: Event) => c.scaleTexture(on, i, Number(val(e)) / 100, "live")}
          @change=${(e: Event) => c.scaleTexture(on, i, Number(val(e)) / 100, "commit")}>
        <span class="rot-val">${Math.round((shape.textureScale ?? 1) * 100)}%</span>
      </div>` : nothing}
    <p>${button(`${id}colx`, "Use the default colour", () => c.paint(on, i, null))}</p>`;
}

function text(label: string, id: string, value: string, on: (v: string) => void, disabled = false, title?: string) {
  return html`<label for=${id}>${label}</label><input id=${id} type="text" ?disabled=${disabled} .value=${live(value)} title=${title ?? nothing} @change=${(e: Event) => on(val(e))}>`;
}
/** A number field. It always shows what the state holds: `refresh` re-renders it after every change, so a refused or clamped value snaps back. */
function number(c: PanelCtx, label: string, id: string, value: number | string, on: (v: number) => void, title?: string) {
  return html`<label for=${id} title=${title ?? nothing}>${label}</label><input id=${id} type="number" title=${title ?? nothing} .value=${live(String(value))} @change=${(e: Event) => { const n = numVal(e); if (n !== null) on(n); c.refresh(); }}>`;
}
/**
 * An optional height in cm (docs/specs/heights-and-2-5d.md). Empty means "not set": the property is removed and the
 * default, shown as the placeholder, applies again. Text, not a number input, so a stray "tall" reaches us and gets an
 * answer instead of silently arriving as "". A value outside 0 to 1000 is clamped and says so; anything else is refused
 * and the field goes back. `apply` gets the number, or undefined to remove it.
 */
function heightField(c: PanelCtx, label: string, id: string, cur: unknown, fallback: number, apply: (n: number | undefined) => void) {
  return optionalField(c, label, id, cur, fallback, apply, { noun: "a height", min: 0, max: MAX_HEIGHT, how: `cm from 0 to ${MAX_HEIGHT}`, unit: "cm" });
}
/** S14.3: the effect size of a device, a percent from `FX_MIN` to `FX_MAX`; empty removes it and the type's own size (100) applies. */
const fxField = (c: PanelCtx, cur: unknown, apply: (n: number | undefined) => void) =>
  optionalField(c, "effect size (%)", "vfx", cur, 100, apply, { noun: "an effect size", min: FX_MIN, max: FX_MAX, how: `a percent from ${FX_MIN} to ${FX_MAX}`, unit: "%" });
/** The one optional-number field behind heights and the effect size: empty removes it, junk is refused with the reason, a value out of range is clamped and says so. */
function optionalField(c: PanelCtx, label: string, id: string, cur: unknown, fallback: number, apply: (n: number | undefined) => void,
  r: { noun: string; min: number; max: number; how: string; unit: string }) {
  const shown = typeof cur === "number" && Number.isFinite(cur) ? String(cur) : "";
  const on = (e: Event) => {
    const raw = (e.target as Input).value.trim();
    if (raw === "") apply(undefined);
    else {
      const n = Number(raw.replace(",", "."));
      if (!Number.isFinite(n)) c.say(`"${raw}" is not ${r.noun}. Use ${r.how}, or clear the field for the default ${fallback}. Kept ${shown || `the default ${fallback}`}.`);
      else {
        const k = Math.min(r.max, Math.max(r.min, n));
        apply(k);
        if (k !== n) c.say(`${raw} ${r.unit} is outside ${r.min} to ${r.max}; used ${k}.`); // after apply: an edit sets its own "Edited"
      }
    }
    c.refresh();
  };
  // Up and down: a step of 10 from the value shown, or from the default when none is set, held to the field's range.
  const step = (dir: 1 | -1, box: HTMLInputElement) => {
    const now = typeof cur === "number" && Number.isFinite(cur) ? cur : fallback;
    const k = Math.min(r.max, Math.max(r.min, now + dir * 10));
    if (k !== cur) apply(k);
    box.value = String(k); // a focused box is not re-rendered, so show the step here
    c.refresh();
  };
  const boxOf = (e: Event) => (e.currentTarget as HTMLElement).closest(".stepper")!.querySelector("input")!;
  const key = (e: KeyboardEvent) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); step(e.key === "ArrowUp" ? 1 : -1, e.currentTarget as HTMLInputElement); } };
  return html`<label for=${id}>${label}</label><span class="stepper"><input id=${id} type="text" inputmode="decimal" placeholder=${String(fallback)} .value=${live(shown)} @change=${on} @keydown=${key}>
    <button type="button" class="btn step" id=${`${id}-up`} aria-label=${`${label} up`} @click=${(e: Event) => step(1, boxOf(e))}>▲</button><button type="button" class="btn step" id=${`${id}-down`} aria-label=${`${label} down`} @click=${(e: Event) => step(-1, boxOf(e))}>▼</button></span>`;
}
/** Rotation as buttons: 30, 45, 60 or 90 more degrees in the chosen direction, and Reset to 0 when `reset` is given. `turn` gets the signed degrees. */
function rotateButtons(c: PanelCtx, id: string, turn: (deg: number) => void, opts: { reset?: () => void; disabled?: boolean; label?: string; title?: string } = {}) {
  const cw = c.st.turnDir === 1;
  return html`<div class="rotrow" role="group" aria-label="Turn by degrees" title=${opts.title ?? nothing}><span>${opts.label ?? "rotation"}</span>
    <button class="btn" id=${`${id}dir`} aria-pressed=${cw ? "false" : "true"} @click=${() => { c.st.turnDir = cw ? -1 : 1; c.refresh(); }}>${cw ? "clockwise" : "counter-clockwise"}</button>
    ${[30, 45, 60, 90].map((n) => html`<button class="btn" id=${`${id}${n}`} ?disabled=${opts.disabled} aria-label=${`Turn ${n} degrees ${cw ? "clockwise" : "counter-clockwise"}`} @click=${() => turn(c.st.turnDir * n)}>${n}</button>`)}
    ${opts.reset ? html`<button class="btn" id=${`${id}reset`} @click=${opts.reset}>Reset</button>` : nothing}</div>`;
}
/** A 0-359 degree slider under the turn buttons: previews every tick, one undo step per drag. Ids: `<id>sl` the slider, `<id>val` the readout. */
const rotationSlider = (c: PanelCtx, id: string, on: "furniture" | "unlinked", i: number, rot: number) => html`<div class="rangerow">
  <input id=${`${id}sl`} type="range" min="0" max="359" step="1" aria-label="Rotation" .value=${live(String(Math.round(rot) % 360))}
    @input=${(e: Event) => c.rotateItem(on, i, Number(val(e)), "live")}
    @change=${(e: Event) => c.rotateItem(on, i, Number(val(e)), "commit")}>
  <span class="rot-val" id=${`${id}val`}>${Math.round(rot) % 360}°</span></div>`;
function select(label: string, id: string, value: string, options: readonly string[], on: (v: string) => void, names: Record<string, string> = {}, title?: string) {
  return html`<label for=${id} title=${title ?? nothing}>${label}</label><select id=${id} title=${title ?? nothing} .value=${live(value)} @change=${(e: Event) => on(val(e))}>${options.map((o) => html`<option value=${o} ?selected=${o === value}>${names[o] ?? o}</option>`)}</select>`;
}
/** What the door type select shows where it differs from the stored kind id (`slit` is stored, "slit window" is read). */
const DOOR_KIND_NAMES: Record<string, string> = { slit: "slit window", glass: "Glass door", fullwindow: "Full-height window" };
export const ROOM_LABELS: Record<RoomKind, string> = { room: "Room", garden: "Garden", pavement: "Pavement", road: "Road", fill: "Fill", terrace: "Terrace", structure: "Structure", zone: "Zone", water: "Water" };
const kindSelect = (value: string, on: (v: string) => void) =>
  html`<label for="rk">kind</label><select id="rk" .value=${live(value)} @change=${(e: Event) => on(val(e))}>${ROOM_KINDS.map((k) => html`<option value=${k} ?selected=${k === value}>${ROOM_LABELS[k]}</option>`)}</select>`;
/** `cls` adds a style: `warn` (orange) for what deletes an item, `danger` (red) for what deletes a floor or resets everything.
 *  `title` carries detail that does not fit the sidebar's hint line, reachable on hover. */
const button = (id: string, label: string, on: () => void, cls = "", title?: string) => html`<button class=${cls ? `btn ${cls}` : "btn"} id=${id} title=${title ?? nothing} @click=${on}>${label}</button>`;
/** The angle of a segment a-b in degrees, 0 to 360, clockwise on screen, to 0.1. */
const angleOf = (a: [number, number], b: [number, number]) => Math.round((((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 360) % 360) * 10) / 10 % 360;
// S8.9.1: a hint is written short enough to fit the sidebar at its normal width, not clipped to fit. `title`
// still carries the same text for a hover tooltip. `dyn` marks the few hints built from a live Home Assistant
// name or a measurement, which may run long; nowrap+ellipsis in the stylesheet is a safety net for those only.
const hint = (t: string, dyn = false) => html`<p class="hint fit${dyn ? " dyn" : ""}" title=${t}>${t}</p>`;
/**
 * S8.9: a small section heading inside a selection panel. Every panel groups its fields, in this order where they
 * apply: Identity, Home Assistant, Links, Appearance, Automations, Danger (always last, if the panel has one) — so
 * a reader learns one layout for every kind of selection instead of a different field order each time. A section
 * with nothing in it is simply never rendered (the caller decides), so no heading is ever left floating over an
 * empty section. The one deliberate exception is the room panel's Delete, which stays next to Unsnap rather than
 * moving to a Danger section at the bottom — an explicit earlier decision, see docs/DECISIONS.md.
 */
const heading = (label: string) => html`<h4 class="pnl-h">${label}</h4>`;
/** S17.1: a panel section that folds on a click on its title; the fold is remembered (`EditorState.folded`). */
const section = (c: PanelCtx, key: string, label: string, body: unknown) => html`<details class="pnl-sec" data-sec=${key} .open=${live(!c.st.folded.has(key))}><summary class="pnl-h" @click=${(e: Event) => { e.preventDefault(); c.st.setFolded(key, !c.st.folded.has(key)); c.refresh(); }}>${label}</summary>${body}</details>`;

// ---- Home Assistant pickers (S1.38): with HA data a name is chosen, not typed ----
const byName = <T extends { name: string }>(l: readonly T[]) => [...l].sort((a, b) => a.name.localeCompare(b.name));
const NOT_IN_HA = "Not in Home Assistant. Pick another, or leave it.";
/** The id the layout holds but HA does not know: kept as the selected option, never cleared. */
const missingOpt = (id: string) => html`<option value=${id} selected>${id} (not in Home Assistant)</option>`;
/** A select of "(none)" plus every HA entity, grouped by domain; without HA data, a text field that takes an entity id or nothing. */
function entityField(c: PanelCtx, id: string, label: string, cur: string | undefined, none: string, on: (v: string | undefined) => void, firstDomain?: string) {
  const ha = c.st.ha;
  if (!ha) {
    return text(label, id, cur ?? "", (v) => {
      const t = v.trim();
      if (!t) on(undefined);
      else if (t.includes(".")) on(t);
      else { c.say("An entity id looks like sensor.pond"); c.refresh(); }
    });
  }
  const unknown = !!cur && !ha.entities.some((e) => e.id === cur);
  // `firstDomain` (a car's tracker) lists that domain's group before the rest.
  const sorted = byName(ha.entities);
  const options: ComboOption[] = (firstDomain ? [...sorted.filter((e) => e.domain === firstDomain), ...sorted.filter((e) => e.domain !== firstDomain)] : sorted).map((e) => ({ value: e.id, label: e.name, group: e.domain }));
  if (unknown) options.push({ value: cur!, label: `${cur} (not in Home Assistant)` });
  return html`<label for=${id}>${label}</label>${combo(id, label, cur ?? "", options, (v) => on(v || undefined), none)}
    ${unknown ? hint(NOT_IN_HA) : nothing}`;
}

/**
 * S5.5: the Help panel — a step-by-step guide, the same regardless of selection. It replaces the selection panel
 * while open, so the reader can follow a step and do it with the guide still visible; the button that opens it is
 * in the toolbar (editor-app.ts), which also gives focus back to itself when this panel's Close button is used.
 */
/** A guide body with each `[Label]` shown as the bold name of the control, brackets dropped. Split, not innerHTML: text stays text. */
const guideBody = (body: string) => body.split(/\[([^\]]+)\]/).map((part, k) => (k % 2 ? html`<b class="ctl">${part}</b>` : part));

export function helpPanel(close: () => void): TemplateResult {
  return html`<strong>? Help</strong>
    <p><button class="btn" id="helpClose" @click=${close}>Close</button></p>
    <p class="grp" id="version">Floorplan Studio ${manifest.version}</p>
    <table class="controls" id="controls" aria-label="Controls">
      ${CONTROLS.map((c) => html`<tr><th scope="row"><kbd>${c.keys}</kbd></th><td>${c.does}</td></tr>`)}
    </table>
    <ol class="guide">
      ${GUIDE_STEPS.map((s) => html`<li><details><summary>${s.title}</summary><p>${guideBody(s.body)}</p></details></li>`)}
    </ol>`;
}

export function selectionPanel(c: PanelCtx): TemplateResult {
  const { st } = c, f = st.f, s = st.sel;
  if (!s) return floorPanel(c);
  switch (s.t) {
    case "v": return cornerPanel(c, s);
    case "edge": return edgePanel(c, s);
    case "wall": return wallPanel(c, s.i);
    case "extra": return f.extras[s.i] ? extraPanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "opening": return f.openings[s.i] ? openingPanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "door": return f.doors[s.i] ? doorPanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "room": return f.rooms[s.i] ? roomPanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "dev": return f.devices[s.i] ? devicePanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "furn": return f.furniture[s.i] ? furniturePanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "stairs": return f.stairs[s.i] ? stairsPanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "unl": return f.unlinked[s.i] ? unlinkedPanel(c, s.i) : html`<p class="hint fit">Nothing selected.</p>`;
    case "devs": return devsPanel(c, s.is);
  }
}

/**
 * Several selected devices (S4.5 Shift+click; S26.15 the Inspector). Count by type, then the bulk actions: Controlled by
 * (when a light is in it), Lock (ticked, unticked or half-ticked when mixed), Delete n, and Create group when they are all
 * lights or all motion sensors. Each action is one `commit`, so one undo step; `bulk.ts` leaves what does not apply alone.
 */
function devsPanel(c: PanelCtx, is: number[]): TemplateResult {
  const { st } = c, f = st.f;
  const mine = [...new Set(is)].filter((i) => Number.isInteger(i) && !!f.devices[i]);
  const devs = mine.map((i) => f.devices[i]);
  const names = devs.map((d) => d.name ?? d.entity);
  const kind = groupKind(f, is);
  const byType = new Map<DeviceType, number>();
  for (const d of devs) byType.set(d.type, (byType.get(d.type) ?? 0) + 1);
  const label = (t: DeviceType) => TYPE_LABELS.find(([x]) => x === t)?.[1] ?? t;
  const counts = [...byType].sort((a, b) => b[1] - a[1] || label(a[0]).localeCompare(label(b[0]), "en"));
  const lights = mine.filter((i) => f.devices[i].type === "light");
  const locked = devs.filter((d) => d.locked === true).length;
  const allLocked = devs.length > 0 && locked === devs.length, mixed = locked > 0 && !allLocked;
  return html`<strong>${mine.length} devices selected</strong>
    <p class="hint" id="devsTypes">${counts.map(([t, n]) => `${n} ${label(t)}`).join(" · ")}</p>
    <details class="pnl-sec"><summary class="pnl-h">Devices</summary><ul>${names.map((n) => html`<li>${n}</li>`)}</ul></details>
    ${lights.length || !kind || c.createGroup ? heading("Links") : nothing}
    ${lights.length ? bulkBound(c, mine, lights) : nothing}
    ${!kind ? hint("Shift+click more of the same kind to group.") : nothing}
    ${kind && c.createGroup ? html`
      ${text("group name", "grpName", st.groupDraft, (v) => { st.groupDraft = v; c.refresh(); })}
      <p>${button("vgroup", "Create group", () => { const name = st.groupDraft.trim(); if (name) c.createGroup!(is, kind, name); })}</p>` : nothing}
    ${heading("Appearance")}
    <label><input type="checkbox" id="devsLock" .checked=${live(allLocked)} .indeterminate=${mixed} @change=${() => c.commit((fl) => lockDevices(fl, mine, !allLocked))}> Lock</label>
    ${hint(mixed ? `${locked} of ${devs.length} are locked. Tick to lock them all.` : "A locked device does not move.")}
    ${heading("Danger")}
    <p>${button("devsDel", `Delete ${mine.length}`, () => { c.commit((fl) => removeDevices(fl, mine)); c.select(null); }, "warn")}</p>`;
}

/** "Controlled by" for a selection holding lights: the first light's switch and plug choices (they are floor-scoped, so the same for all), `bound` written on the lights only. */
function bulkBound(c: PanelCtx, mine: number[], lights: number[]) {
  const { st } = c, f = st.f;
  const choices = st.switchChoicesForLight(lights[0]);
  const suggested = choices.filter((s) => s.suggested), rest = choices.filter((s) => !s.suggested);
  const bounds = new Set(lights.map((i) => f.devices[i].bound ?? ""));
  const common = bounds.size === 1 ? [...bounds][0] : "";
  const opt = (s: { entity: string; room?: string; name: string }, suggest = false): ComboOption => ({ value: s.entity, label: `${s.room ? `${s.room} - ` : ""}${s.name}${suggest ? " (suggested)" : ""}`, group: s.room });
  const options: ComboOption[] = [...suggested.map((s) => opt(s, true)), ...rest.map((s) => opt(s)),
    ...(common && !choices.some((s) => s.entity === common) ? [{ value: common, label: common }] : [])];
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const set = (v: string) => {
    const own = v ? lights.filter((i) => f.devices[i].entity === v).length : 0; // a light that is the pick itself cannot be bound to itself
    const others = mine.length - lights.length + own;
    // Only the lights that would change count; none: say so, write nothing, make no undo step.
    const changing = lights.filter((i) => { const d = f.devices[i]; return v ? d.entity !== v && d.bound !== v : d.bound !== undefined; }).length;
    if (!changing) {
      c.say(v ? "Nothing to bind: the lights already have it" : "Nothing to clear: no light is linked");
      return;
    }
    c.commit((fl) => bindLights(fl, mine, v).floor);
    c.say(`${v ? "Bound" : "Cleared"} ${plural(changing, "light")}${others > 0 ? `; ${others} other${others === 1 ? "" : "s"} left alone` : ""}`);
  };
  return html`<label for="vbound">Controlled by</label>
    ${combo("vbound", "Controlled by", common, options, set, bounds.size > 1 ? "(mixed)" : "(none)")}`;
}

const ENERGY_KIND_LABELS: Record<EnergyKind, string> = { electricity: "Electricity", solar: "Solar", gas: "Gas", water: "Water" };
const ENERGY_SHOW_LABELS: Record<EnergyShow, string> = { both: "Usage and cost", use: "Usage only", cost: "Cost only" };

function houseEnergyPanel(c: PanelCtx) {
  const cur = c.st.layout.energy ?? {}, hidden = new Set(cur.hide ?? []);
  const toggle = (k: EnergyKind, on: boolean) => {
    const next = new Set(hidden);
    if (on) next.delete(k); else next.add(k);
    c.edited?.(c.st.setHouseEnergy({ hide: ENERGY_KINDS.filter((x) => next.has(x)) }));
  };
  return html`
    <div class="row">${ENERGY_KINDS.map((k) => html`<label><input type="checkbox" id=${`en-${k}`} .checked=${live(!hidden.has(k))} @change=${(e: Event) => toggle(k, (e.target as HTMLInputElement).checked)}> ${ENERGY_KIND_LABELS[k]}</label>`)}</div>
    <label for="enShow">Show</label>
    <select id="enShow" .value=${live(cur.show ?? "both")} @change=${(e: Event) => c.edited?.(c.st.setHouseEnergy({ show: val(e) as EnergyShow }))}>
      ${ENERGY_SHOWS.map((s) => html`<option value=${s}>${ENERGY_SHOW_LABELS[s]}</option>`)}
    </select>
    <label><input type="checkbox" id="enSpark" .checked=${live(cur.spark !== false)} @change=${(e: Event) => c.edited?.(c.st.setHouseEnergy({ spark: (e.target as HTMLInputElement).checked }))}> Sparkline</label>`;
}

const ROOF_PRESETS: readonly [string, string][] = [["Terracotta", "#9c523b"], ["Slate", "#4a4e57"], ["Anthracite", "#2f3238"], ["Copper", "#5f7d6e"]];
let newRoofOverhang = 40;
function roofFloorPanel(c: PanelCtx) {
  const rf = c.st.f.roof;
  if (!rf) return html`
    ${c.addRoofWithOverhang ? html`
      <div class="grid2">
        <div><label for="froofNewOh" title="Outward overhang past the top floor's outline, in cm">overhang (cm)</label><input id="froofNewOh" type="number" min="0" max="150" step="5" title="Outward overhang past the top floor's outline, in cm" .value=${String(newRoofOverhang)} @change=${(e: Event) => { newRoofOverhang = Math.max(0, Math.min(150, Math.round(Number(val(e)) || 0))); }}></div>
        <div style="display:flex;align-items:flex-end">${button("froofAddFloor", "Add Roof floor", () => c.addRoofWithOverhang!(newRoofOverhang), "", "Create a new Roof floor above the top floor using its outline plus this overhang")}</div>
      </div>
      ${hint("Creates a new 'Roof' floor above the top floor with a selectable roof section.")}
    ` : nothing}
    <p>${button("froofOn", "Convert this floor to roof", () => c.commit((f) => { f.stairs = []; f.owk = f.outline.map(() => "none"); delete f.owc; f.roof = { shape: "hip", pitch: 30, ridge: 0, overhang: 40, wallHeight: 0, ridgeHeight: 180, color: "#5a5d64", ridgePts: [], ridgeEdges: [], hipPts: [] }; }), "", "Mark this existing floor as a roof floor without adding a new floor")}</p>`;
  const set = (patch: Partial<NonNullable<Floor["roof"]>>) => c.commit((f) => { if (f.roof) f.roof = { ...f.roof, ...patch }; });
  return html`
    <div class="row">
      ${c.toggleRoofPreview ? button("froof3d", `3D preview: ${c.roofPreview !== false ? "On" : "Off"}`, () => c.toggleRoofPreview!(), "", "Toggle the resizable 3D mini preview in 2D mode") : nothing}
      ${button("froofClear", "Clear all", () => {
        c.setRoofAddMode?.(null);
        c.commit((f) => {
          f.outline = []; delete f.owk; delete f.owc;
          f.rooms = []; f.walls = []; f.doors = []; f.openings = []; f.extras = []; f.furniture = []; f.devices = []; f.unlinked = []; f.stairs = [];
          if (f.roof) { delete f.roof.ridges; delete f.roof.hips; f.roof.ridgePts = []; f.roof.ridgeEdges = []; f.roof.hipPts = []; }
        });
        c.say("Roof floor cleared. Apply overhang from floor below or draw a roof section.");
      }, "warn", "Remove all roof sections, points, walls, and items on this floor")}
    </div>
    ${c.applyRoofOverhang ? html`
      <div class="grid2">
        <div>${number(c, "overhang (cm)", "froofOh", rf.overhang ?? 40, (n) => set({ overhang: Math.max(0, Math.min(150, Math.round(n))) }), "Outward overhang past the floor below, in cm (0–150)")}</div>
        <div style="display:flex;align-items:flex-end">${button("froofApplyOh", "Use floor below", () => c.applyRoofOverhang!(rf.overhang ?? 40), "", "Create or update a Roof section from the floor below's outline plus this overhang")}</div>
      </div>
    ` : nothing}
    <label class="chk" title="Uncheck to hide the roof surface in 3D so you can inspect attic rooms and devices underneath"><input id="froofCover" type="checkbox" .checked=${rf.showCover !== false} @change=${(e: Event) => set({ showCover: (e.target as HTMLInputElement).checked })}> Show roof covering in 3D</label>
    <label for="froofCol" title="Default colour for roof sections without their own colour">default colour</label><div class="rotrow">${ROOF_PRESETS.map(([n, hex]) => html`<button class="btn" type="button" title=${`${n} (${hex})`} aria-pressed=${String(rf.color === hex)} @click=${() => set({ color: hex })}>${n}</button>`)}<input id="froofCol" type="color" title="Pick a custom default roof colour" .value=${live(rf.color ?? "#5a5d64")} @change=${(e: Event) => set({ color: val(e) })}></div>
    <ol class="guide" style="margin:6px 0;padding-left:18px;font-size:12px;line-height:1.45">
      <li><strong>Create section:</strong> Click <b>Use floor below</b> or draw a <b>Room</b> polygon for each roof section.</li>
      <li><strong>Select section:</strong> Click a section on the plan to set its shape (Flat or Pitched), height, and colour.</li>
      <li><strong>Add points:</strong> For pitched roofs, click <b>+ Ridge (red)</b> for peaks and <b>+ Hip (orange)</b> on the border for corners.</li>
      <li><strong>Refine:</strong> Drag points to adjust, use <b>Connect ridge</b> to link/unlink lines, or right-click a point to delete.</li>
    </ol>
    <p>${button("froofOff", "Remove roof mode", () => c.commit((f) => { delete f.roof; }), "", "Convert this floor back to a normal floor")}</p>`;
}

/** Shown when nothing is selected: the current floor. */
function floorPanel(c: PanelCtx) {
  const { st } = c, key = st.floor, keys = Object.keys(st.layout.floors), i = keys.indexOf(key), title = st.f.title || key;
  const hasUnbound = st.f.devices.some((d) => d.entity === "");
  return html`<strong>Floor</strong>
    <p class="hint fit help-line">Nothing selected. Click the plan to edit. <button class="btn" id="floorHelp" @click=${() => c.help()}>Help</button></p>
    ${heading("Identity")}
    ${!st.ha || !st.f.ha ? html`<label for="ft">floor title</label>
    <input id="ft" type="text" .value=${live(st.f.title)} @change=${(e: Event) => { c.floors.rename(key, val(e)); c.refresh(); }}>` : nothing}
    <div class="row">
      <button class="btn" id="fup" title="Higher floor: later in the chips" ?disabled=${i < 0 || i >= keys.length - 1} @click=${() => c.floors.move(key, 1)}>Move up</button>
      <button class="btn" id="fdown" title="Lower floor: earlier in the chips" ?disabled=${i <= 0} @click=${() => c.floors.move(key, -1)}>Move down</button>
    </div>
    <div class="grid2"><div>${heightField(c, "floor height (cm)", "fht", st.f.height, DEFAULT_FLOOR_HEIGHT, (n) => c.commit((f) => { setHeight(f, "height", n); }))}</div><div>${heightField(c, "slab (cm)", "fslab", st.f.slab, DEFAULT_SLAB, (n) => c.commit((f) => { setHeight(f, "slab", n); }))}</div></div>
    ${heading("Roof")}
    ${roofFloorPanel(c)}
    ${heading("Temperature range")}
    ${houseRangePanel(c)}
    ${st.ha ? heading("Home Assistant") : nothing}
    ${st.ha ? floorLink(c, st.ha) : nothing}
    ${st.ha ? unplacedAreas(c, st.ha) : nothing}
    ${hasUnbound ? heading("Links") : nothing}
    ${unboundList(c)}
    ${heading("Energy counters")}
    ${houseEnergyPanel(c)}
    ${heading("Danger")}
    ${st.confirmDelete
      ? html`<p id="fconfirm" role="alert">Delete floor ${title} and everything on it?</p>
        <div class="row">${button("fdelyes", "Delete", () => c.floors.remove(key), "danger")}${button("fdelno", "Cancel", () => { st.confirmDelete = false; c.refresh(); })}</div>`
      : html`<p><button class="btn danger" id="fdel" ?disabled=${keys.length < 2} title=${keys.length < 2 ? "The last floor cannot be deleted" : "Delete this floor"} @click=${() => { st.confirmDelete = true; c.refresh(); }}>Delete floor</button></p>`}
    ${hint("Deleting a floor returns its devices to Add.")}`;
}

/** S4.2: HA areas no room or zone on any floor uses, as buttons that start drawing a room for one. Nothing when every area is on the plan. */
function unplacedAreas(c: PanelCtx, ha: HaData) {
  const used = new Set(Object.values(c.st.layout.floors).flatMap((f) => f.rooms.map((r: Room) => r.area).filter(Boolean)));
  const list = areaChoices(ha).filter((a) => !used.has(a.id)); // S24.6 (U16): an area once, its floor when two share a name
  if (!list.length) return nothing;
  return html`<div id="unplacedAreas"><strong>Areas not on the plan (${list.length})</strong>
    <select id="drawAreaPick" aria-label="Draw a room for a Home Assistant area" .value=${live("")} @change=${(e: Event) => { const a = list.find((x) => x.id === val(e)); if (a) c.drawArea(a); }}>
      <option value="">Choose an area to draw…</option>
      ${list.map((a) => html`<option value=${a.id}>${a.label}</option>`)}
    </select>
    ${hint("Pick one, then click the room's corners on the plan.")}</div>`;
}

/** Devices of this floor with no entity, as buttons that select them; nothing when there are none. */
function unboundList(c: PanelCtx) {
  const list = c.st.f.devices.map((d, i) => ({ d, i })).filter((x) => x.d.entity === "");
  if (!list.length) return nothing;
  return html`<div id="unbound"><strong>Needs an entity (${list.length})</strong>
    <div class="row">${list.map(({ d, i }) => html`<button class="btn" data-unbound=${i} @click=${() => c.select({ t: "dev", i })}>${d.name ?? d.id}</button>`)}</div></div>`;
}

/** The HA floor this floor is. Choosing one writes the id and the name HA gave it; "(not linked)" keeps the title and brings the text field back. */
function floorLink(c: PanelCtx, ha: HaData) {
  const cur = c.st.f.ha ?? "", unknown = !!cur && !ha.floors.some((x) => x.id === cur);
  const pick = (id: string) => c.commit((f) => {
    const hit = ha.floors.find((x) => x.id === id);
    if (hit) { f.ha = hit.id; f.title = hit.name; } else delete f.ha;
  });
  return html`<label for="fha">Home Assistant floor</label><select id="fha" .value=${live(cur)} @change=${(e: Event) => pick(val(e))}>
      <option value="" ?selected=${!cur}>(not linked)</option>
      ${byName(ha.floors).map((x) => html`<option value=${x.id} ?selected=${x.id === cur}>${x.name}</option>`)}
      ${unknown ? missingOpt(cur) : nothing}
    </select>${unknown ? hint(NOT_IN_HA) : nothing}`;
}

function cornerPanel(c: PanelCtx, s: Extract<Sel, { t: "v" }>) {
  const p = ptOf(c.st.f, s.ref);
  if (!p) return html`<p class="hint fit">Nothing selected.</p>`;
  const move = (to: [number, number]) => c.commit((f) => movePointAll(f, p, to, false, s.ref));
  const polyRef = "poly" in s.ref ? s.ref : null;
  const pts = polyRef ? polyPts(c.st.f, polyRef.poly) : null;
  const canDelete = !!pts && pts.length > 3;
  const ang = polyRef && pts ? cornerAngleDeg(pts, polyRef.j) : null;
  const applyAngle = (deg: number) => {
    if (!polyRef || !Number.isFinite(deg) || deg < 1 || deg > 180) return;
    c.commit((f) => setCornerAngle(f, polyRef.poly, polyRef.j, deg));
  };
  return html`<strong>Corner</strong>
    ${heading("Appearance")}
    <div class="grid2"><div>${number(c, "x (cm)", "px", p[0], (x) => move([x, p[1]]))}</div><div>${number(c, "y (cm)", "py", p[1], (y) => move([p[0], y]))}</div></div>
    ${ang !== null ? html`${heading("Angle")}
      ${number(c, "Corner angle (°)", "cang", ang, applyAngle)}
      <div class="row" role="group" aria-label="Corner angle presets">${CORNER_ANGLE_PRESETS.map((deg) => html`<button class="btn" type="button" data-cang=${deg} @click=${() => applyAngle(deg)}>${deg}°</button>`)}</div>` : nothing}
    ${polyRef && canDelete ? html`${heading("Danger")}<p>${button("delv", "Delete corner", () => { c.commit((f) => removePoint(f, polyRef.poly, polyRef.j)); const wi = worktopIndex(polyRef.poly); c.select(wi === null ? null : { t: "furn", i: wi }); }, "warn")}</p>` : nothing}`;
}

/** Delete for a room edge: it stops being drawn, on every room that shares it. A door or window on it asks first. */
function edgeDelete(c: PanelCtx, s: Extract<Sel, { t: "edge" }>, a: [number, number], b: [number, number]) {
  const key = `${s.poly}:${s.i}`, on = onEdge(c.st.f, a, b), n = on.doors.length + on.openings.length;
  const remove = () => { c.st.confirmEdge = null; c.commit((f) => deleteEdge(f, s.poly, s.i)); };
  if (c.st.confirmEdge === key && n)
    return html`<p class="hint">${n === 1 ? "A door or window is on this edge." : `${n} doors and windows are on this edge.`} They stay. Stop drawing the edge?</p>
      <div class="row">${button("edelyes", "Delete", remove, "warn")}${button("edelno", "Cancel", () => { c.st.confirmEdge = null; c.refresh(); })}</div>`;
  return html`<p>${button("edel", "Delete", n ? () => { c.st.confirmEdge = key; c.refresh(); } : remove, "warn")}</p>`;
}

/**
 * B53.9: the colour of one wall (a room or outline edge, or a free wall): a colour input, the palette, and Default. Each pick is
 * one undo step through `EditorState.paintEdge`, and a new colour joins the palette. `cur` is the wall's own colour, if it has one.
 */
const FENCE_PRESETS: readonly [string, string][] = [["Cedar", "#8c5a32"], ["Anthracite", "#3a3d42"], ["White", "#e8e6e1"], ["Forest green", "#355e3b"], ["Slate", "#6b7280"]];
const HEDGE_PRESETS: readonly [string, string][] = [["Boxwood", "#4b7a3f"], ["Laurel", "#355e3b"], ["Privet", "#648f48"], ["Autumn", "#8c6d3b"]];

function wallColourRow(c: PanelCtx, poly: string, i: number, cur: string | undefined, id: string, kind?: EdgeKind) {
  const own = cur?.toLowerCase() ?? "", custom = c.st.layout.palette ?? [];
  const pick = (hex: string | null) => edited(c, c.st.paintEdge(poly, i, hex));
  const swatch = (hex: string, name: string, extra = "") => html`<button class=${`sw${extra}`} type="button" title=${name} aria-label=${name} aria-pressed=${String(own === hex)} style="background:${hex}" @click=${() => pick(hex)}></button>`;
  const presets = kind === "fence" ? FENCE_PRESETS : kind === "hedge" ? HEDGE_PRESETS : null;
  return html`<label for=${id}>colour</label><input id=${id} type="color" .value=${live(own || "#8b8578")} @change=${(e: Event) => pick(val(e))}>
    ${presets ? html`<div class="rotrow" role="group" aria-label=${`${kind} presets`}>${presets.map(([n, hex]) => html`<button class="btn" type="button" title=${`${n} (${hex})`} aria-pressed=${String(own === hex)} @click=${() => pick(hex)}>${n}</button>`)}</div>` : nothing}
    <div class="swatches" role="group" aria-label="Wall colours">${FLOOR_COLOURS.map((k) => swatch(k.hex, k.name))}${custom.map((hex) => swatch(hex, `Custom ${hex}`, " custom"))}</div>
    <p>${button(`${id}x`, "Default", () => pick(null))}</p>`;
}

function edgePanel(c: PanelCtx, s: Extract<Sel, { t: "edge" }>) {
  const pts = polyPts(c.st.f, s.poly);
  if (!pts) return html`<p class="hint fit">Nothing selected.</p>`;
  const a = pts[s.i], b = pts[(s.i + 1) % pts.length];
  const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const rooms = edgeRooms(c.st.f, s.poly, s.i);
  const isOutline = s.poly === "o"; // S1.52: the house perimeter has its own kind, editable even with no room on it
  const end = { poly: s.poly, j: (s.i + 1) % pts.length };
  const set = (how: Parameters<typeof setSecondEnd>[3]) => c.commit((f) => setSecondEnd(f, a, b, how, end));
  const kind = rooms[0]?.room.wk[rooms[0].i] ?? (isOutline ? (c.st.f.owk?.[s.i] ?? "external") : "wall"); // rooms that disagree show the first one's kind
  const editable = rooms.length > 0 || isOutline;
  return html`<strong>${WALL_LABELS[kind] ?? "Wall"}</strong>
    ${hint("Second end moves; shared corners follow.")}
    ${editable ? heading("Identity") : nothing}
    ${editable ? html`<label for="ek">kind</label><select id="ek" .value=${live(kind)} @change=${(e: Event) => c.commit((f) => setEdgeKind(f, s.poly, s.i, val(e) as EdgeKind))}>${EDGE_KINDS.map((k) => html`<option value=${k} ?selected=${k === kind}>${WALL_LABELS[k]}</option>`)}</select>` : nothing}
    ${heading("Appearance")}
    ${editable && kind !== "none" ? wallColourRow(c, s.poly, s.i, wallColourMap(c.st.f).get(wallEdgeKey(a, b)), "ecol", kind) : nothing}
    ${number(c, "length (m)", "elen", (dist(a, b) / 100).toFixed(2), (m) => set({ length: m }))}
    ${hint(`angle ${ang.toFixed(1)}°`, true)}
    <div class="row">${button("mkh", "Make horizontal", () => set({ axis: "h" }))}${button("mkv", "Make vertical", () => set({ axis: "v" }))}</div>
    <p>${button("addpt", "Add a point in the middle", () => { c.commit((f) => insertPoint(f, s.poly, s.i, [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)])); c.select(null); })}</p>
    ${editable && kind !== "none" ? html`${heading("Danger")}${edgeDelete(c, s, a, b)}` : nothing}`;
}

function wallPanel(c: PanelCtx, i: number) {
  const w = c.st.f.walls[i];
  if (!w) return html`<p class="hint fit">Nothing selected.</p>`;
  const set = (how: Parameters<typeof setSecondEnd>[3]) => c.commit((f) => {
    const g = setSecondEnd(f, w.a, w.b, how, { k: "walls", i, end: "b" });
    if ("length" in how) g.walls[i].locked = true; // typing a length locks the wall, by default
    return g;
  });
  return html`<strong>${WALL_LABELS[w.kind] ?? "Wall"}</strong>
    ${hint("Drag ends to place; they snap to corners.")}
    ${heading("Identity")}
    <label for="wk">kind</label><select id="wk" .value=${live(w.kind)} @change=${(e: Event) => {
      const v = val(e);
      if (v !== "opening") { c.commit((f) => { f.walls[i].kind = v as WallKind; }); return; }
      if (dist(w.a, w.b) === 0) { c.say("A wall of zero length cannot become an opening"); c.refresh(); return; }
      c.commit((f) => wallToOpening(f, i, c.st.floor));
      c.select({ t: "opening", i: c.st.f.openings.length - 1 });
    }}>${WALL_KINDS.map((k) => html`<option value=${k} ?selected=${k === w.kind}>${WALL_LABELS[k]}</option>`)}<option value="opening">Opening (a gap in the wall)</option></select>
    <div class="grid2"><div>${number(c, "length (m)", "wlen", (dist(w.a, w.b) / 100).toFixed(2), (m) => set({ length: m }))}</div><div>${heightField(c, "height (cm)", "wht", w.height, wallHeight(c.st.f, { ...w, height: undefined }), heightSetter(c, "walls", i, "height"))}</div></div>
    ${heading("Appearance")}
    ${wallColourRow(c, "w", i, w.color, "wcol", w.kind)}
    <div class="row">${button("wh", "Make horizontal", () => set({ axis: "h" }))}${button("wv", "Make vertical", () => set({ axis: "v" }))}</div>
    ${lockField(c, "wlock", "walls", i)}
    ${angleField(c, "wrot", "walls", i)}
    ${heading("Danger")}
    <p>${button("wdel", "Delete", () => { c.commit((f) => { f.walls.splice(i, 1); }); c.select(null); }, "warn")}</p>`;
}

/** S4.13: a structure line (a free-standing annotation like "boiler + tank" - not a wall, not a room edge). Name and length only; no kind. */
function extraPanel(c: PanelCtx, i: number) {
  const x = c.st.f.extras[i];
  if (!x) return html`<p class="hint fit">Nothing selected.</p>`;
  return html`<strong>Structure line</strong>
    ${hint("Drag ends to resize, or middle to move.")}
    ${heading("Identity")}
    ${text("name", "exn", x.name, (v) => c.commit((f) => { f.extras[i].name = v; }))}
    ${hint(`length ${(dist(x.a, x.b) / 100).toFixed(2)} m`, true)}
    ${heading("Danger")}
    <p>${button("exdel", "Delete", () => { c.commit((f) => { f.extras.splice(i, 1); }); c.select(null); }, "warn")}</p>`;
}

/**
 * "length locked" (S4.9): a wall, door or opening whose length is fixed. Dragging one of its ends then only
 * pivots it, on an arc of that length, around the other end. Typing a length (see `number` callers below)
 * locks a segment that was not locked yet; unticking frees it for an ordinary, length-changing drag.
 */
function lockField(c: PanelCtx, id: string, list: "walls" | "doors" | "openings", i: number) {
  const locked = !!c.st.f[list][i].locked;
  return html`<label><input type="checkbox" id=${id} .checked=${live(locked)} @change=${(e: Event) => c.commit((f) => { f[list][i].locked = (e.target as HTMLInputElement).checked; })}> Lock (keeps its length)</label>`;
}

/** S26.16: the Lock box of a device, a piece of furniture or an unlinked appliance. Ticked writes `locked: true`; unticked removes the key. */
function lockBox(c: PanelCtx, id: string, list: "devices" | "furniture" | "unlinked", i: number) {
  const locked = c.st.f[list][i].locked === true;
  return html`<label><input type="checkbox" id=${id} .checked=${live(locked)} @change=${(e: Event) => c.commit((f) => { if ((e.target as HTMLInputElement).checked) f[list][i].locked = true; else delete f[list][i].locked; })}> Lock</label>`;
}

/** B54.4: the Underfloor box of a climate or heater. Ticked writes `underfloor: true`, unticked removes the key; the same value again is no step. */
function underfloorBox(c: PanelCtx, i: number) {
  const on = c.st.f.devices[i].underfloor === true;
  return html`<label title="While it is heating, the room that holds this icon is washed warm and patterned with pipes."><input type="checkbox" id="vunderfloor" .checked=${live(on)} @change=${(e: Event) => { const v = (e.target as HTMLInputElement).checked; if (v !== on) c.commit((f) => { if (v) f.devices[i].underfloor = true; else delete f.devices[i].underfloor; }); }}> Underfloor</label>`;
}

function whiteOnlyBox(c: PanelCtx, i: number) {
  const on = c.st.f.devices[i].whiteOnly === true;
  return html`<label title="Force this light to render white only, ignoring any colour from Home Assistant."><input type="checkbox" id="vwhiteonly" .checked=${live(on)} @change=${(e: Event) => { const v = (e.target as HTMLInputElement).checked; if (v !== on) c.commit((f) => { if (v) f.devices[i].whiteOnly = true; else delete f.devices[i].whiteOnly; }); }}> White only</label>`;
}

/** B53.2: the Mirror box of an L sofa. Ticked writes `mirror: true`, unticked removes the key; the same value again is no step. */
function mirrorBox(c: PanelCtx, i: number) {
  const on = c.st.f.furniture[i].mirror === true;
  return html`<label><input type="checkbox" id="fumirror" .checked=${live(on)} @change=${(e: Event) => { const v = (e.target as HTMLInputElement).checked; if (v !== on) c.commit((f) => { if (v) f.furniture[i].mirror = true; else delete f.furniture[i].mirror; }); }}> Mirror</label>`;
}

/** "angle (deg)": turns wall, door or opening `i` about its midpoint to the typed angle. Same angle, or rubbish: nothing. */
function angleField(c: PanelCtx, id: string, list: "walls" | "doors" | "openings", i: number) {
  const o = c.st.f[list][i], cur = angleOf(o.a, o.b);
  return number(c, "angle (deg)", id, cur, (n) => {
    const delta = n - cur;
    if (Math.abs(delta) < 0.05) return;
    c.commit((f) => { Object.assign(f[list][i], rotateSegment(o.a, o.b, delta)); });
  });
}

/**
 * S4.24: "attach several entities, filtered by type" — one add-select of catalog entries not yet attached, plus
 * one row with a remove button per entity already attached. Shared by door sensors/vibration/locks and the
 * heater/ac bindings below, so this UI is written once and every caller stays in step.
 */
/**
 * S10.2: `attach`, when given, routes a pick through `c.attachEntity` instead of `set` directly, so picking an
 * entity that is placed as an icon pulls it off the plan in the same undo step (behaviour 1: `apply` writes the
 * attachment, `attachEntity` does the pulling). `set` still does the Remove button either way — detaching only
 * ever removes the attachment (behaviour 3), never the icon. `vctl`'s Controls draft (session state, not a layout
 * field) passes no `attach` and keeps its old direct-`set` behaviour.
 */
/** A round red button with only an X; the name is in `aria-label` and `title`, not in text. */
const removeX = (id: string, name: string, on: () => void) =>
  html`<button class="btn rm-x" id=${id} type="button" aria-label=${`Remove ${name}`} title=${`Remove ${name}`} @click=${on}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${UI_ICONS.close}/></svg></button>`;
function multiAttachField(
  c: PanelCtx, id: string, label: string, cur: string[], choices: CatalogEntry[], set: (next: string[]) => void,
  attach?: { apply: (f: Floor, next: string[]) => void; targetLabel: string; keepDeviceId?: string },
  /** `grouped` orders the offered entries and names each one's heading; `boxed` draws a frame round the picker and its list. */
  look?: { grouped?: (avail: CatalogEntry[]) => GroupedChoice[]; boxed?: boolean },
) {
  const placed = placedEntities(c.st.layout);
  // S24.6 (U16): a friendly name first: the catalog's, else Home Assistant's, and only then the raw id.
  const nameOf = (entity: string) => {
    const e = c.st.layout.catalog.find((x) => x.entity === entity);
    if (e) return e.room ? `${e.room} - ${e.name}` : e.name;
    return c.st.ha?.entities.find((x) => x.id === entity)?.name || entity;
  };
  const row = (en: string) => { const n = nameOf(en); return n === en ? html`${en}` : html`${n} <small class="eid">${en}</small>`; };
  const avail = choices.filter((s) => !cur.includes(s.entity));
  // S10.2 behaviour 2: an entity already placed as an icon is still offered, labelled so the user can tell; the
  // suffix is appended to the label only, so `filterCombo`'s name match (label+value+group) still finds it by name.
  const entries = look?.grouped ? look.grouped(avail) : avail.map((s) => ({ entry: s, group: s.room }));
  const options: ComboOption[] = entries.map(({ entry: s, group }) => ({ value: s.entity, label: placed.has(s.entity) ? `${s.name} (on plan)` : s.name, sub: s.name === s.entity ? undefined : s.entity, group }));
  // Picking adds to the list and clears itself: the combo's own value never lingers on the picked entity, unlike a
  // native `<select>` whose "add..." placeholder simply gets reselected next render.
  const add = (v: string) => {
    if (!v) return;
    if (attach) c.attachEntity(v, (f) => attach.apply(f, [...cur, v]), attach.targetLabel, attach.keepDeviceId);
    else set([...cur, v]);
  };
  const inner = html`<label for=${id}>${label}</label>
    ${combo(id, label, "", options, add, "add...")}
    ${cur.map((en, k) => html`<p class="attach-row">${removeX(`${id}-rm${k}`, nameOf(en), () => set(cur.filter((x) => x !== en)))} ${row(en)}</p>`)}`;
  return look?.boxed ? html`<div class="sens-box">${inner}</div>` : inner;
}

function doorPanel(c: PanelCtx, i: number) {
  const d = c.st.f.doors[i];
  const mutateList = (field: "sensors" | "vibration" | "locks") => (f: Floor, next: string[]) => { if (next.length) f.doors[i][field] = next; else delete f.doors[i][field]; };
  const setList = (field: "sensors" | "vibration" | "locks") => (next: string[]) => c.commit((f) => mutateList(field)(f, next));
  // `cover` is general purpose (a garage door's roller shutter is one too, kind "door") and stays offered on
  // every kind, same as before S4.24 — it doubles as the electric-curtain dropdown on a glass door or window.
  const coverLabel = d.kind === "glass" || d.kind === "window" || d.kind === "slit" || d.kind === "fullwindow" ? "electric curtain" : "cover";
  // The placeholders are what the kind would be with no own value: for a slit that depends on the wall it hangs from.
  const dflt = doorSpan({ kind: d.kind } as Door, doorCeiling(c.st.f, d));
  return html`<strong>Door / window</strong>
    ${hint("Drag along the wall; drag an end to resize.")}
    ${heading("Identity")}
    ${text("name", "dn", d.name, (v) => c.commit((f) => { f.doors[i].name = v; }))}
    ${select("type", "dk", d.kind, DOOR_KINDS, (v) => c.commit((f) => { f.doors[i].kind = v as typeof d.kind; }), DOOR_KIND_NAMES)}
    <div class="grid2"><div>${number(c, "length (cm)", "dl", Math.round(dist(d.a, d.b)), (n) => c.commit((f) => { Object.assign(f.doors[i], resizeSegment(d.a, d.b, Math.max(20, n))); f.doors[i].locked = true; }))}</div><div>${heightField(c, "height (cm)", "dht", d.height, dflt.head - dflt.sill, heightSetter(c, "doors", i, "height"))}</div></div>
    ${d.kind === "window" || d.kind === "slit" || d.kind === "fullwindow" || d.sill !== undefined ? heightField(c, "sill (cm)", "dsill", d.sill, dflt.sill, heightSetter(c, "doors", i, "sill")) : nothing}
    <p>${button("deld", "Delete", () => { c.commit((f) => { f.doors.splice(i, 1); }); c.select(null); }, "warn")}</p>
    ${heading("Home Assistant")}
    ${multiAttachField(c, "dsens", "contact sensors", d.sensors ?? [], c.st.doorAttachChoices(d.id, "sensors"), setList("sensors"), { apply: mutateList("sensors"), targetLabel: d.name })}
    ${multiAttachField(c, "dvibr", "vibration sensors", d.vibration ?? [], c.st.doorAttachChoices(d.id, "vibration"), setList("vibration"), { apply: mutateList("vibration"), targetLabel: d.name })}
    ${multiAttachField(c, "dlocks", "smart locks", d.locks ?? [], c.st.doorAttachChoices(d.id, "locks"), setList("locks"), { apply: mutateList("locks"), targetLabel: d.name })}
    <label for="dcover">${coverLabel}</label>
    ${(() => {
      const choices = c.st.coverChoices(d.id);
      const placed = placedEntities(c.st.layout);
      const options: ComboOption[] = choices.map((s) => ({ value: s.entity, label: placed.has(s.entity) ? `${s.name} (on plan)` : s.name, group: s.room }));
      if (d.cover && !choices.some((s) => s.entity === d.cover)) options.push({ value: d.cover, label: d.cover });
      const setCover = (v: string) => {
        if (v) c.attachEntity(v, (f) => { f.doors[i].cover = v; }, d.name);
        else c.commit((f) => { delete f.doors[i].cover; });
      };
      return combo("dcover", coverLabel, d.cover ?? "", options, setCover, "none");
    })()}
    ${heading("Appearance")}
    ${lockField(c, "dlock", "doors", i)}
    ${angleField(c, "drot", "doors", i)}
    <label><input type="checkbox" id="dopen" .checked=${c.st.openDoor === d.id} @change=${(e: Event) => { c.st.openDoor = (e.target as HTMLInputElement).checked ? d.id : null; c.refresh(); }}> preview open</label>`;
}

function openingPanel(c: PanelCtx, i: number) {
  const o = c.st.f.openings[i];
  const toWall = (e: Event) => {
    const v = val(e);
    if (v === "opening") return;
    if (dist(o.a, o.b) === 0) { c.say("An opening of zero length cannot become a wall"); c.refresh(); return; }
    c.commit((f) => openingToWall(f, i, v as WallKind, c.st.floor));
    c.select({ t: "wall", i: c.st.f.walls.length - 1 });
  };
  return html`<strong>Opening</strong>
    ${hint("Drag an end to resize or move it.")}
    ${heading("Identity")}
    <label for="ok">kind</label><select id="ok" title="A gap hides the wall behind it, unlike a wall kind." .value=${live("opening")} @change=${toWall}><option value="opening" selected>Opening</option>${WALL_KINDS.map((k) => html`<option value=${k}>${WALL_LABELS[k]}</option>`)}</select>
    ${number(c, "length (cm)", "ol", Math.round(dist(o.a, o.b)), (n) => c.commit((f) => { Object.assign(f.openings[i], resizeSegment(o.a, o.b, Math.max(20, n))); f.openings[i].locked = true; }))}
    ${heightField(c, "height (cm)", "oht", o.height, 210, heightSetter(c, "openings", i, "height"))}
    ${heightField(c, "sill (cm)", "osill", o.sill, 0, heightSetter(c, "openings", i, "sill"))}
    ${heading("Appearance")}
    ${lockField(c, "olock", "openings", i)}
    ${angleField(c, "orot", "openings", i)}
    ${heading("Danger")}
    <p>${button("odel", "Delete", () => { c.commit((f) => { f.openings.splice(i, 1); }); c.select(null); }, "warn")}</p>`;
}

/** Room-wide wall colour picker: paints all non-"none" edges of room `i`; individual edges can still be repainted via `edgePanel`. */
function roomWallColourRow(c: PanelCtx, i: number) {
  const r = c.st.f.rooms[i];
  if (!r || r.kind === "zone") return nothing;
  const map = wallColourMap(c.st.f);
  const cols: (string | undefined)[] = [];
  for (let j = 0; j < r.pts.length; j++) {
    if (r.wk[j] === "none") continue;
    cols.push(map.get(wallEdgeKey(r.pts[j], r.pts[(j + 1) % r.pts.length])));
  }
  const first = cols.find((x): x is string => Boolean(x));
  const own = cols.length > 0 && first && cols.every((x) => x === first) ? first.toLowerCase() : "";
  const custom = c.st.layout.palette ?? [];
  const pick = (hex: string | null) => edited(c, c.st.paintRoomWalls(i, hex));
  const swatch = (hex: string, name: string, extra = "") => html`<button class=${`sw${extra}`} type="button" title=${name} aria-label=${name} aria-pressed=${String(own === hex)} style="background:${hex}" @click=${() => pick(hex)}></button>`;
  return html`<label for="rwcol">wall colour</label><input id="rwcol" type="color" .value=${live(own || first || "#8b8578")} @change=${(e: Event) => pick(val(e))}>
    <div class="swatches" role="group" aria-label="Room wall colours">${FLOOR_COLOURS.map((k) => swatch(k.hex, k.name))}${custom.map((hex) => swatch(hex, `Custom ${hex}`, " custom"))}</div>
    <p>${button("rwcolx", "Use the default wall colour", () => pick(null))}</p>`;
}

function roomPanel(c: PanelCtx, i: number) {
  const r = c.st.f.rooms[i];
  // S22.6: the Place entry comes first, under the title: on a room with HA devices left to place it is the main action, and lower down it sat below the fold.
  return html`<strong>Room</strong>
    ${placeAreaButton(c, i)}
    ${r.kind === "zone" ? hint("Drag corners to reshape.") : nothing}
    ${r.kind === "structure" ? hint("Drag body to move; corners to reshape.") : nothing}
    ${section(c, "room:identity", "Identity", html`
    ${c.st.ha ? roomLink(c, c.st.ha, i) : html`${text("name", "rn", r.name, (v) => c.commit((f) => { f.rooms[i].name = v; }))}
    ${text("area id", "ra", r.area, (v) => c.commit((f) => { f.rooms[i].area = v; }), !!r.area, r.kind === "zone" ? "Maps this zone to a Home Assistant area." : undefined)}
    ${r.area ? nothing : entityField(c, "rent", "shows the state of", r.entity, "(none)", (v) => c.commit((f) => { setOrDelete(f.rooms[i], "entity", v); }))}`}
    <p>${button("rdel", "Delete", () => { c.commit((f) => { f.rooms.splice(i, 1); }); c.select(null); }, "warn")}</p>`)}
    ${c.st.ha ? heading("Home Assistant") : nothing}
    ${c.st.f.roof ? roomRoofPanel(c, i) : nothing}
    ${roomSensors(c, i)}
    ${roomBadgesPanel(c, i)}
    ${ROOM_OWNS[r.kind] ? section(c, "room:temprange", "Temperature range", roomRangePanel(c, i)) : nothing}
    ${roomScenesPanel(c, i)}
    ${c.st.ha ? section(c, "room:ha", "In this area (Home Assistant)", haBox(c, i)) : nothing}
    ${section(c, "room:appearance", "Appearance", html`
    ${kindSelect(r.kind, (v) => c.commit((f) => {
      const room = f.rooms[i];
      if (room.kind === v) return;
      room.kind = v as typeof r.kind;
      if (v === "zone") { room.wk = room.pts.map((): WallKind => "boundary"); delete room.wc; } // a zone has no wall edge, so no wall colour
      // A kind `roomAt` cannot pick shows no sensors and has no Sensors section to remove them: drop them in this same step.
      if (!ROOM_OWNS[room.kind]) { for (const [field] of ROOM_SENSORS) delete room[field]; delete room.badges; }
    }))}
    ${heightField(c, "ceiling height (cm)", "rht", r.height, c.st.f.height ?? DEFAULT_FLOOR_HEIGHT, heightSetter(c, "rooms", i, "height"))}
    ${roomTurn(c, i)}
    ${paintControls(c, "rooms", i, "r", r)}
    ${roomWallColourRow(c, i)}`)}`;
  // The room's Delete sits right under the name, before the sensors (Diego, 2026-10-06; it was next to Unsnap, see docs/DECISIONS.md).
}

/**
 * S11.2: the room's temperature, humidity and motion sensors, three pickers built like a door's contact sensors
 * (`multiAttachField`): a pick pulls a loose icon of that entity off the plan in the same undo step, a Remove button
 * only detaches. Only a kind that `roomAt` can pick takes sensors (`ROOM_OWNS`): attached to a zone, structure or fill, nothing would show them.
 */
const ROOM_SENSORS: [RoomSensorField, string, string][] = [["temps", "rtemp", "temperature sensors"], ["humidity", "rhum", "humidity sensors"], ["motion", "rmot", "motion sensors"], ["airQuality", "rair", "air quality sensors"], ["smoke", "rsmk", "smoke detectors"], ["power", "rpow", "power sensors"], ["water", "rwat", "water sensors"]];
const WING_ROOF_SHAPES: Record<string, string> = { flat: "Flat", gable: "Gable (pitched)", hip: "Hip (4-sided)", shed: "Shed (mono-pitch)" };
const WING_ROOF_COLORS: [string, string][] = [["Terracotta", "#9e4b34"], ["Slate", "#4e5864"], ["Anthracite", "#2f333a"], ["Copper", "#4d7c6f"]];
function roomRoofPanel(c: PanelCtx, i: number) {
  const f0 = c.st.f, r = f0.rooms[i];
  const cur = r.roof;
  const shape: RoofShape = cur?.shape ?? (r.kind === "terrace" ? "flat" : f0.roof?.shape ?? "hip");
  const wallH = cur?.wallHeight ?? f0.roof?.wallHeight ?? 0;
  const ridgeH = cur?.ridgeHeight ?? f0.roof?.ridgeHeight ?? 180;
  const wrCount = cur?.ridgePts?.length ?? 0, weCount = cur?.ridgeEdges?.length ?? 0, whCount = cur?.hipPts?.length ?? 0;
  const setRoof = (patch: Partial<NonNullable<Room["roof"]>>) => c.commit((f) => {
    const rm = f.rooms[i];
    const next = { shape, ...(rm.roof ?? {}), ...patch };
    if (next.shape === "flat") delete next.topPts;
    rm.roof = next;
  });
  return section(c, "room:roof", "Roof section", html`
    ${select("Shape", "wrs", shape, [...ROOF_SHAPES], (v) => setRoof({ shape: v as RoofShape }), WING_ROOF_SHAPES, "Flat renders a flat slab; Hip, Gable, and Shed are pitched sections shaped by your ridge and hip points")}
    ${shape === "flat" ? html`
      <div class="grid2">
        <div>${number(c, "roof thickness (cm)", "wrh", cur?.height ?? 14, (v) => setRoof({ height: Math.max(10, Math.min(400, Math.round(v))) }), "Slab height/thickness of this flat roof section, in cm (10–400)")}</div>
        <div>${number(c, "wall under section (cm)", "wrw", wallH, (v) => setRoof({ wallHeight: Math.max(0, Math.min(250, Math.round(v))) }), "Vertical parapet/wall height under this flat section, in cm (0–250)")}</div>
      </div>
    ` : html`
      ${c.setRoofAddMode ? html`
        <div class="row">
          <button class="btn" id="wroofAddRidge" title="Click inside this section to place red peak/ridge points (auto-links to nearest ridge)" aria-pressed=${String(c.roofAddMode === "ridge")} style=${c.roofAddMode === "ridge" ? "border-color:#e05252;color:#e05252;font-weight:600" : ""} @click=${() => c.setRoofAddMode!("ridge")}>+ Ridge (red)</button>
          <button class="btn" id="wroofAddHip" title="Click along this section's border to place orange eave/hip corner points" aria-pressed=${String(c.roofAddMode === "hip")} style=${c.roofAddMode === "hip" ? "border-color:#f59e0b;color:#f59e0b;font-weight:600" : ""} @click=${() => c.setRoofAddMode!("hip")}>+ Hip (orange)</button>
        </div>
        <div class="row">
          <button class="btn" id="wroofLinkRidge" title="Click two red ridge points to add or remove a ridge line between them" aria-pressed=${String(c.roofAddMode === "link")} style=${c.roofAddMode === "link" ? "border-color:#e05252;color:#e05252;font-weight:600" : ""} @click=${() => c.setRoofAddMode!("link")}>Connect ridge</button>
          ${button("wroofSeed", "Auto 4-sided", () => c.commit((f) => {
            const rm = f.rooms[i];
            if (!rm || rm.pts.length < 3) return;
            const seed = seedDefaultRoofGraph(rm.pts);
            rm.roof = { shape, ...(rm.roof ?? {}), ...seed };
          }), "", "Place 2 ridge points and 4 corner hip points for a standard 4-sided hip roof")}
          ${wrCount || whCount ? button("wroofClr", "Clear points", () => c.commit((f) => {
            const rm = f.rooms[i];
            if (rm?.roof) { delete rm.roof.ridgePts; delete rm.roof.ridgeEdges; delete rm.roof.hipPts; }
          }), "warn", "Delete all red ridge and orange hip points in this section") : nothing}
        </div>
        ${hint(`${wrCount} ridge pts (${weCount} lines) · ${whCount} hip pts`)}
      ` : nothing}
      <div class="grid2">
        <div>${number(c, "roof height (cm)", "wrh", ridgeH, (v) => setRoof({ ridgeHeight: Math.max(20, Math.min(500, Math.round(v))) }), "Peak height above this section's base wall, in cm (20–500)")}</div>
        <div>${number(c, "wall under section (cm)", "wrw", wallH, (v) => setRoof({ wallHeight: Math.max(0, Math.min(250, Math.round(v))) }), "Vertical knee/eave wall height under this roof section, in cm (0–250)")}</div>
      </div>
    `}
    <label for="wrcol" title="Roof colour for this section">colour</label>
    <div class="rotrow">${WING_ROOF_COLORS.map(([lbl, hex]) => html`<button class="btn" type="button" title=${`${lbl} (${hex})`} aria-pressed=${String(cur?.color === hex)} @click=${() => setRoof({ color: hex })}>${lbl}</button>`)}<input id="wrcol" type="color" title="Pick a custom colour for this roof section" .value=${live(cur?.color ?? f0.roof?.color ?? "#5a5d64")} @change=${(e: Event) => setRoof({ color: val(e) })}></div>
  `);
}

const BADGE_CORNER_NAMES: Record<string, string> = { off: "Off", nw: "Top left", ne: "Top right", sw: "Bottom left", se: "Bottom right" };
const BADGE_SLOT_NAMES: Record<string, string> = { "": "Auto / empty", lights: "Lights", climate: "Climate", motion: "Motion", energy: "Energy", air: "Air quality", smoke: "Smoke / gas" };
const BADGE_QUADS: [number, string, string][] = [[0, "rbs0", "Top-left"], [1, "rbs1", "Top-right"], [2, "rbs2", "Bottom-left"], [3, "rbs3", "Bottom-right"]];
function roomBadgesPanel(c: PanelCtx, i: number) {
  const r = c.st.f.rooms[i];
  if (!ROOM_OWNS[r.kind]) return nothing;
  const cur = r.badges?.slots ?? [];
  const setSlot = (q: number, v: string) => c.commit((f) => {
    const b = f.rooms[i].badges;
    if (!b) return;
    const next: (BadgeKind | null)[] = [0, 1, 2, 3].map((k) => (k === q ? (v ? v as BadgeKind : null) : (b.slots?.[k] ?? null)));
    if (next.some((x) => x !== null)) b.slots = next; else delete b.slots;
  });
  return section(c, "room:badges", "Badges", html`
    ${select("Corner", "rbadge", r.badges?.corner ?? "off", ["off", ...ROOM_CORNERS], (v) => c.commit((f) => {
      if (v === "off") delete f.rooms[i].badges;
      else f.rooms[i].badges = { ...(f.rooms[i].badges ?? {}), corner: v as (typeof ROOM_CORNERS)[number] };
    }), BADGE_CORNER_NAMES)}
    ${r.badges ? html`<div class="grid2">${BADGE_QUADS.map(([q, id, lbl]) => select(lbl, id, cur[q] ?? "", ["", ...BADGE_KINDS], (v) => setSlot(q, v), BADGE_SLOT_NAMES))}</div>` : nothing}
  `);
}
function roomSensors(c: PanelCtx, i: number) {
  const r = c.st.f.rooms[i];
  if (!ROOM_OWNS[r.kind]) return nothing;
  return section(c, "room:sensors", "Sensors", html`
    ${ROOM_SENSORS.map(([field, id, label]) => {
      const write = (f: Floor, next: string[]) => setRoomList(f.rooms[i], field, next);
      return multiAttachField(c, id, label, r[field] ?? [], c.st.roomSensorChoices(i, field), (next) => c.commit((f) => write(f, next)), { apply: write, targetLabel: r.name || "the room" }, { grouped: (avail) => groupSensorChoices(c.st.layout, avail, c.st.floor, r.name), boxed: true });
    })}`);
}

/**
 * S14.7, S17.4: the room's scenes, as a list. Home Assistant `scene.*` entities come first, marked "Home Assistant": the ones whose area is the
 * room's appear on the card by themselves ("area"), "Also offer" adds scenes from elsewhere ("offered", with a Remove). They run on the card
 * and are not edited here (Hue scenes live on the bridge). Custom scenes follow, each with Edit (the designer, S17.3) and Delete.
 * Every gesture is one `commit`, one undo step.
 */
let renamingSceneKey: string | null = null;
let sceneActionKey: { key: string; mode: "copy" | "assign" } | null = null;

function roomScenesPanel(c: PanelCtx, i: number) {
  const r = c.st.f.rooms[i];
  if (!ROOM_OWNS[r.kind]) return nothing;
  const ha = c.st.ha;
  const sceneRows = ha?.entities.filter((e) => e.domain === "scene") ?? [];
  const inArea = r.area ? sceneRows.filter((e) => e.area === r.area) : [];
  const extra = r.haScenes ?? [];
  const more = sceneRows.filter((e) => !inArea.includes(e) && !extra.includes(e.id));
  const nameOf = (id: string) => sceneRows.find((e) => e.id === id)?.name ?? id;
  const w = (fn: (room: Room) => void) => c.commit((f) => { fn(f.rooms[i]); });
  const custom = r.scenes ?? [];
  const floorKey = c.st.floor;
  const allTargets: { val: string; label: string; floor: string; roomId?: string }[] = [
    { val: "house", label: "House (all floors)", floor: "" },
    ...Object.entries(c.st.layout.floors).flatMap(([fk, fl]) => [
      { val: `floor:${fk}`, label: `Floor: ${fl.title || fk}`, floor: fk },
      ...fl.rooms.filter((rm) => ROOM_OWNS[rm.kind]).map((rm) => ({ val: `room:${fk}:${rm.id}`, label: `${fl.title || fk} › ${rm.name || rm.id}`, floor: fk, roomId: rm.id })),
    ]),
  ];

  const copyOrMove = (sc: RoomScene, targetVal: string, move: boolean) => {
    if (!targetVal) return;
    const ok = c.st.editLayout((lay) => {
      let dstList: RoomScene[] | null = null;
      if (targetVal === "house") dstList = (lay.scenes ??= []);
      else if (targetVal.startsWith("floor:")) {
        const fl = lay.floors[targetVal.slice(6)];
        if (fl) dstList = (fl.scenes ??= []);
      } else if (targetVal.startsWith("room:")) {
        const rest = targetVal.slice(5), sep = rest.indexOf(":");
        const fl = lay.floors[rest.slice(0, sep)];
        const rm = fl?.rooms.find((x) => x.id === rest.slice(sep + 1));
        if (rm) dstList = (rm.scenes ??= []);
      }
      if (!dstList) return lay;
      const srcRoom = lay.floors[floorKey]?.rooms[i];
      if (!srcRoom) return lay;
      if (move && targetVal === `room:${floorKey}:${r.id}`) return lay;
      let n = dstList.length + 1;
      while (dstList.some((x) => x.id === `scene-${n}`)) n++;
      const clone: RoomScene = structuredClone(sc);
      clone.id = `scene-${n}`;
      if (dstList.some((x) => x.name === clone.name)) clone.name = `${clone.name} (copy)`;
      dstList.push(clone);
      if (move) {
        srcRoom.scenes = (srcRoom.scenes ?? []).filter((x) => x.id !== sc.id);
        if (!srcRoom.scenes.length) delete srcRoom.scenes;
      }
      return lay;
    });
    sceneActionKey = null;
    if (ok) { c.edited?.(true); c.say(move ? `Reassigned "${sc.name}"` : `Copied "${sc.name}"`); }
  };

  return section(c, "room:scenes", `Scenes (${custom.length + inArea.length + extra.length})`, html`
    ${hint("Shown as buttons on the card.")}
    <details class="pnl-sec" ?open=${custom.length > 0}>
      <summary class="pnl-h">Light &amp; custom scenes (${custom.length})</summary>
      ${custom.length === 0 ? hint("No custom scenes in this room yet.") : custom.map((sc, k) => {
        const key = `${floorKey}:${r.id}:${sc.id}`;
        const cols = customSceneColors(sc as unknown as Record<string, unknown>);
        const isRen = renamingSceneKey === key;
        const act = sceneActionKey?.key === key ? sceneActionKey.mode : null;
        return html`<div class="scene-item" data-scene=${sc.id} style="flex-direction:column;align-items:stretch;gap:4px;padding:6px;border:1px solid var(--fp-idle);border-radius:6px;margin-bottom:5px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <span style="display:inline-flex;align-items:center;gap:4px;min-width:0;flex:1">
              ${cols.length ? html`<span style="display:inline-flex;gap:2px;flex:none" title="Scene colours">${cols.map((col) => html`<span style="width:9px;height:9px;border-radius:50%;background:${col};border:1px solid rgba(255,255,255,.35)"></span>`)}</span>` : nothing}
              ${isRen
                ? html`<input type="text" id=${`rsc-ren-in-${k}`} .value=${live(sc.name)} style="flex:1;min-width:60px" @keydown=${(e: KeyboardEvent) => {
                    if (e.key === "Escape") { renamingSceneKey = null; c.refresh(); }
                    if (e.key === "Enter") {
                      const nv = (e.target as HTMLInputElement).value.trim().slice(0, 60);
                      renamingSceneKey = null;
                      if (nv && nv !== sc.name) w((room) => { const s = room.scenes?.find((x) => x.id === sc.id); if (s) s.name = nv; });
                      c.refresh();
                    }
                  }} @blur=${(e: Event) => {
                    const nv = (e.target as HTMLInputElement).value.trim().slice(0, 60);
                    renamingSceneKey = null;
                    if (nv && nv !== sc.name) w((room) => { const s = room.scenes?.find((x) => x.id === sc.id); if (s) s.name = nv; });
                    c.refresh();
                  }}>`
                : html`<strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">${sc.name}${sc.animation?.enabled ? " ↻" : ""}</strong>`}
            </span>
            <small class="tag">${sc.items.length}</small>
          </div>
          <div class="row" style="gap:4px;flex-wrap:wrap">
            ${button(`rsc-edit-${k}`, "Edit", () => c.openLightDesigner ? c.openLightDesigner({ scope: { kind: "room", floor: floorKey, roomId: r.id }, scene: sc }) : c.designScene(i, sc.id), "", "Open in Light Designer")}
            ${button(`rsc-ren-${k}`, "Rename", () => { renamingSceneKey = isRen ? null : key; c.refresh(); }, "", "Rename this scene")}
            ${button(`rsc-copy-${k}`, "Copy", () => { sceneActionKey = act === "copy" ? null : { key, mode: "copy" }; c.refresh(); }, "", "Copy this scene to another room")}
            ${button(`rsc-assign-${k}`, "Assign", () => { sceneActionKey = act === "assign" ? null : { key, mode: "assign" }; c.refresh(); }, "", "Reassign this scene to another room, floor, or house")}
            ${button(`rsc-del-${k}`, "Delete", () => w((room) => { removeScene(room, sc.id); }), "warn", "Removes the scene. Undo brings it back.")}
          </div>
          ${act ? html`<select id=${`rsc-pick-${k}`} style="margin-top:2px" @change=${(e: Event) => copyOrMove(sc, val(e), act === "assign")}>
            <option value="">${act === "copy" ? "Copy to room / target…" : "Assign to room / target…"}</option>
            ${allTargets.map((t) => html`<option value=${t.val}>${t.label}</option>`)}
          </select>` : nothing}
        </div>`;
      })}
    </details>
    ${ha ? html`<details class="pnl-sec">
      <summary class="pnl-h">Home Assistant scenes (${inArea.length + extra.length})</summary>
      ${c.convertAllHueScenes && inArea.length + extra.length > 1 ? html`<div style="margin:4px 0 6px">${button("rsc-hue-conv-all", `Convert all (${inArea.length + extra.length}) → HA`, () => c.convertAllHueScenes!(i, [...inArea.map((e) => ({ id: e.id, name: e.name })), ...extra.map((id) => ({ id, name: nameOf(id) }))]), "", "Convert every Hue/HA scene in this room into an editable Home Assistant scene")}</div>` : nothing}
      ${inArea.map((e, k) => html`<div class="scene-item" data-ha-scene=${e.id} style="display:flex;align-items:center;justify-content:space-between;gap:6px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1">${e.name}</span><span style="display:inline-flex;align-items:center;gap:4px;flex:none"><small class="tag">HA</small>${c.convertHueScene ? button(`rsc-hue-conv-${k}`, "→ HA", () => c.convertHueScene!(i, e.id, e.name), "", "Convert this Hue scene to an editable Home Assistant scene (keeps room, name, colours, intensity & saturation)") : nothing}</span></div>`)}
      ${extra.map((e, k) => html`<div class="scene-item" data-ha-scene=${e} style="display:flex;align-items:center;justify-content:space-between;gap:6px">${removeX(`rsc-ha-rm-${k}`, nameOf(e), () => w((room) => { setRoomHaScenes(room, extra.filter((x) => x !== e)); }))}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1">${nameOf(e)}</span><span style="display:inline-flex;align-items:center;gap:4px;flex:none"><small class="tag">offered</small>${c.convertHueScene ? button(`rsc-hue-conv-x-${k}`, "→ HA", () => c.convertHueScene!(i, e, nameOf(e)), "", "Convert this Hue scene to an editable Home Assistant scene (keeps room, name, colours, intensity & saturation)") : nothing}</span></div>`)}
      ${more.length ? html`<label for="rsc-ha-add">Offer another scene</label><select id="rsc-ha-add" .value=${live("")} @change=${(e: Event) => { const v = val(e); if (v) w((room) => { setRoomHaScenes(room, [...extra, v]); }); c.refresh(); }}><option value="">(a Home Assistant scene)</option>${more.map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select>` : nothing}
    </details>` : nothing}
    <p>${button("rsc-new", "New scene", () => c.openLightDesigner ? c.openLightDesigner({ scope: { kind: "room", floor: floorKey, roomId: r.id }, scene: null, preselectRoomIndex: i }) : c.designScene(i, null), "primary", "Opens the Light Designer for this room.")}</p>`);
}

/** S4.15/S8.1: one button, counting what Home Assistant has in the room's area that the plan can show and does not yet; it opens the Place popup. */
function placeAreaButton(c: PanelCtx, i: number) {
  const n = c.st.areaToPlace(i).length;
  return n ? html`<p>${button("rplace", `Place ${n} Home Assistant device${n === 1 ? "" : "s"}`, () => c.placeArea(i))}</p>` : nothing;
}

const setOrDelete = <T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined) => { if (v === undefined || v === "") delete o[k]; else o[k] = v; };
/** A height, sill or mount height: set, or removed so the default applies again. */
const setHeight = (o: object, key: string, n: number | undefined) => { if (n === undefined) delete (o as Record<string, unknown>)[key]; else (o as Record<string, unknown>)[key] = n; };
const heightSetter = (c: PanelCtx, list: "rooms" | "walls" | "doors" | "openings" | "furniture" | "unlinked" | "devices", i: number, key: string) =>
  (n: number | undefined) => c.commit((f) => { setHeight(f[list][i], key, n); });

/** Room, zone or water name: an HA area (id and name written together), or a custom shape with a plan name and maybe one entity. */
function roomLink(c: PanelCtx, ha: HaData, i: number) {
  const r = c.st.f.rooms[i], key = c.st.floor;
  const used = new Set<string>();
  for (const [fk, fl] of Object.entries(c.st.layout.floors)) fl.rooms.forEach((o: Room, j: number) => { if (o.area && !(fk === key && j === i)) used.add(o.area); });
  const areas = areaChoices(ha), free = areas.filter((a) => !used.has(a.id)), taken = areas.filter((a) => used.has(a.id));
  const unknown = !!r.area && !areas.some((a) => a.id === r.area);
  const norm = (t: string) => t.trim().toLowerCase();
  const hits = !r.area || unknown ? areas.filter((a) => r.name.trim() && norm(a.name) === norm(r.name)) : [];
  const pick = (id: string) => {
    const hit = ha.areas.find((a) => a.id === id);
    c.commit((f) => {
      const room = f.rooms[i];
      if (hit) { room.area = hit.id; room.name = hit.name; delete room.entity; } else room.area = "";
    });
    if (hit && used.has(hit.id)) c.say(`${hit.name} is already on the plan`);
  };
  // S24.6 (U16): an area HA sends twice is listed once; two areas of one name carry their floor.
  const opt = (a: { id: string; label: string }) => html`<option value=${a.id} ?selected=${a.id === r.area}>${a.label}</option>`;
  return html`${hits.length === 1 ? html`<p><button class="btn" id="rmatch" @click=${() => pick(hits[0].id)}>Link to the Home Assistant area ${hits[0].name}</button></p>` : nothing}
    <label for="ra">area</label><select id="ra" @change=${(e: Event) => pick(val(e))}>
      <option value="" ?selected=${!r.area}>(no area — custom)</option>
      ${free.map(opt)}
      ${taken.length ? html`<optgroup label="Already on the plan">${taken.map(opt)}</optgroup>` : nothing}
      ${unknown ? missingOpt(r.area) : nothing}
    </select>${unknown ? hint(NOT_IN_HA) : nothing}
    ${c.createArea && r.kind !== "water" && r.name.trim() && (!r.area || unknown) ? html`<p>${button("rcreate", `Create area ${r.name.trim()} in Home Assistant`, () => c.createArea!(i))}</p>` : nothing}
    ${r.area ? nothing : html`${text("plan name", "rn", r.name, (v) => c.commit((f) => { f.rooms[i].name = v; }))}
    ${entityField(c, "rent", "shows the state of", r.entity, "(none)", (v) => c.commit((f) => { setOrDelete(f.rooms[i], "entity", v); }))}`}`;
}

/** S4.7: one row of the "In Home Assistant" box: its name, "Open" (more-info), and a kind-specific extra action. */
function haRow(c: PanelCtx, row: HaBoxRow, kind?: "automation" | "script" | "scene", uid?: string) {
  const edit = (seg: "automation" | "script") => `/config/${seg}/edit/${uid ?? row.id.split(".").slice(1).join(".")}`;
  return html`<div class="harow2" data-ha-row=${row.id}>
    <span>${row.name}${row.placed ? " (on plan)" : ""}</span>
    <button class="btn keep" type="button" @click=${() => c.moreInfo(row.id)}>Open</button>
    ${kind === "scene" && c.runScene ? html`<button class="btn keep" type="button" @click=${() => c.runScene!(row.id)}>Run</button>` : nothing}
    ${(kind === "automation" || kind === "script") ? html`<a class="btn keep" href=${edit(kind)} target="_top">Edit in HA</a>` : nothing}
  </div>`;
}

/**
 * S8.10: fixed display order for the room box's Devices group — reuses `TYPE_LABELS`, the project's one
 * domain/device_class -> DeviceType -> label mapping (`typeForEntity` in `src/core/ha.ts`); no second mapping is
 * invented here. "Other" (unmapped entities) always trails, whatever position it holds in `TYPE_LABELS` itself.
 */
const DEVICE_GROUP_ORDER: DeviceType[] = [...TYPE_LABELS.map(([t]) => t).filter((t) => t !== "other"), "other"];

/**
 * S8.10: the maintainer's real room had ~35 flat rows under "Devices" — TV entities, phones, batteries and so on —
 * "impossible to use". `rows` (already the room's own area, already sorted by name by `roomHaBox`) is split into
 * one collapsible sub-group per `DeviceType`, in `DEVICE_GROUP_ORDER`, each closed by default. A row whose entity
 * cannot be found (should not happen; defensive only) falls into "Other".
 */
function haDeviceGroups(c: PanelCtx, ha: HaData, rows: HaBoxRow[]) {
  const byType = new Map<DeviceType, HaBoxRow[]>();
  for (const row of rows) {
    const e = ha.entities.find((x) => x.id === row.id);
    const t: DeviceType = e ? typeForEntity(e) : "other";
    const list = byType.get(t);
    if (list) list.push(row); else byType.set(t, [row]);
  }
  const labelOf = (t: DeviceType) => TYPE_LABELS.find(([tt]) => tt === t)?.[1] ?? "Other";
  const shown = DEVICE_GROUP_ORDER.filter((t) => byType.get(t)?.length);
  // S8.10 follow-up (Opus review): `repeat`, keyed by the type itself, so a room whose type set differs from the
  // previous one's never reuses another type's DOM node at the same position — an unkeyed `.map` did, and the
  // reused `<details>` kept its stale `open` state under the new type's key (`docs/DECISIONS.md` has the repro).
  // `.open=${live(...)}` (not `?open=`) so the binding always compares against the DOM's real current state, not
  // only lit-html's last-committed value, in case anything else ever changes it outside a render.
  // The write side is `@click` on the `<summary>`, flipping our own tracked state, not `@toggle` on `<details>`.
  // The HTML spec fires `toggle` as a queued task, well after the click that caused it, and `<summary>`'s own
  // click-driven `open` flip happens even later (its "activation behaviour" runs after the click event's own
  // listeners, confirmed empirically: a `click` listener still reads the pre-toggle value). A second render — a
  // room switch is one, and it can land in that gap — would then read `haGroups.has(key)` still false, `live()`
  // would see that mismatch against the DOM's already-true `open`, and force it back closed before the queued
  // `toggle` task ever got to record the click into `haGroups`, silently discarding it (`docs/DECISIONS.md` has
  // the repro). `@click` computes the new state synchronously, in the same task as the click, before any later
  // render can race it.
  return repeat(shown, (t) => t, (t) => {
    const list = byType.get(t)!;
    const key = `dev:${t}`;
    return html`<details class="habox-sub" data-ha-devgroup=${t} .open=${live(c.st.haGroups.has(key))}>
      <summary class="habox-h" @click=${() => c.st.setHaGroup(key, !c.st.haGroups.has(key))}>${labelOf(t)} (${list.length})</summary>
      ${list.map((row) => haRow(c, row))}
    </details>`;
  });
}

/**
 * S8.10: one collapsible block of the room box (Devices, Helpers, Automations, Scripts, Scenes — see `haBox`),
 * closed by default. Its open state lives in `EditorState.haGroups`, keyed by the group's own label (`grp:<label>`,
 * `dev:<type>` for a Devices sub-group) — not by room or by any per-render structure — so it survives selecting
 * another room and back, and a `hass` update (the editor's own `EditorState` instance never gets swapped for those).
 */
function haGroupBlock(c: PanelCtx, ha: HaData, label: string, rows: HaBoxRow[], kind?: "automation" | "script" | "scene") {
  const key = `grp:${label}`;
  const body = label === "Devices"
    ? haDeviceGroups(c, ha, rows)
    : rows.map((row) => haRow(c, row, kind, kind ? ha.entities.find((e) => e.id === row.id)?.uid : undefined));
  // S8.10 follow-up (Opus review): `.open=${live(...)}`, same reasoning as `haDeviceGroups` below — this group's
  // own `<details>` is itself one entry of an unkeyed-turned-`repeat`d list in `haBox`.
  return html`<details class="habox-group" data-ha-group=${label.toLowerCase()} .open=${live(c.st.haGroups.has(key))}>
    <summary class="habox-h" @click=${() => c.st.setHaGroup(key, !c.st.haGroups.has(key))}>${label} (${rows.length})</summary>
    ${body}
  </details>`;
}

/**
 * S4.7: below the room panel, everything Home Assistant has in the room's area, grouped under five headings (placed
 * devices marked), plus "Add to area..." for an entity HA has in no area yet. A custom room (no area) with its own
 * `entity` shows that one row instead; with neither, a hint that there is nothing to show.
 */
function haBox(c: PanelCtx, i: number) {
  const ha = c.st.ha;
  if (!ha) return nothing;
  const r = c.st.f.rooms[i];
  if (!r.area) {
    if (!r.entity) return html`${hint("No area: set one above.")}`;
    const e = ha.entities.find((x) => x.id === r.entity);
    return html`<div class="habox">${haRow(c, { id: r.entity, name: e?.name ?? r.entity, placed: true })}</div>`;
  }
  const box = roomHaBox(ha, r.area, placedEntities(c.st.layout));
  const all: [string, HaBoxRow[], "automation" | "script" | "scene" | undefined][] = [
    ["Devices", box.devices, undefined], ["Helpers", box.helpers, undefined],
    ["Automations", box.automations, "automation"], ["Scripts", box.scripts, "script"], ["Scenes", box.scenes, "scene"],
  ];
  const groups = all.filter(([, rows]) => rows.length);
  const free = byName(ha.entities.filter((e) => !e.area));
  // S8.10 follow-up (Opus review): keyed by label, same reason as the Devices sub-groups — a room whose set of
  // non-empty groups differs from the previous one's must never reuse another group's DOM node (and its open
  // state) at the same position.
  return html`<div class="habox">
    ${groups.length ? repeat(groups, ([label]) => label, ([label, rows, kind]) => haGroupBlock(c, ha, label, rows, kind)) : hint("Nothing in this area yet.")}
    ${c.addToArea && free.length ? html`<label for="haadd">Add to area...</label><select id="haadd" .value=${live("")} @change=${(e: Event) => { const v = val(e); if (v) c.addToArea!(i, v); }}>
      <option value="" selected>(pick an entity)</option>${free.map((e) => html`<option value=${e.id}>${e.name}</option>`)}</select>` : nothing}</div>`;
}

/** Rotation of a room or zone (a turn, in degrees, about its middle) and the Unsnap toggle. A room that still shares a corner cannot turn. */
function roomTurn(c: PanelCtx, i: number) {
  const r = c.st.f.rooms[i], id = `r${i}`;
  const free = r.free === true, locked = !free && snapped(c.st.f, id);
  return html`${rotateButtons(c, "rrot", (n) => c.commit((f) => rotatePoly(f, id, n)), { disabled: locked, label: "Room Rotation" })}
    <p>${button("runsnap", free ? "Snap back" : "Unsnap", () => c.commit((f) => { if (free) delete f.rooms[i].free; else f.rooms[i].free = true; }))}</p>
    ${free ? hint("Unsnapped: no longer joins its neighbours.") : locked ? hint("Shared corner: unsnap to rotate.") : nothing}`;
}

/** S4.6: switch panel "Controls..." — pick lights, switches, plugs or groups, then create the automation. */
function controlsField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i], draft = c.st.controlsDraft;
  const choices = c.st.controlsChoices(i);
  const single = draft.length === 1 ? choices.find((s) => s.entity === draft[0]) : undefined;
  return html`${multiAttachField(c, "vctl", "Controls", draft, choices, (next) => { c.st.controlsDraft = next; c.refresh(); })}
    ${single?.type === "light" && c.st.canMakeLight(i) ? hint(`One light? Use "Create a light" instead.`) : nothing}
    <p>${button("vctlgo", "Create automation", () => { if (draft.length) c.controlsAutomation!(i, draft); }, "", "Home Assistant opens the automation's own editor once it is created, so it can be adjusted or renamed.")}</p>
    ${hint(`"${d.name ?? d.entity}" cannot control itself.`, true)}`;
}

/** S4.6: "Schedule" — two HH:MM fields, then create the automation. On light, switch, plug and media panels. */
function scheduleField(c: PanelCtx, i: number) {
  const st = c.st, d = st.f.devices[i];
  return html`<label for="vschon">on at</label><input id="vschon" type="time" .value=${live(st.scheduleOn)} @change=${(e: Event) => { st.scheduleOn = val(e); c.refresh(); }}>
    <label for="vschoff">off at</label><input id="vschoff" type="time" .value=${live(st.scheduleOff)} @change=${(e: Event) => { st.scheduleOff = val(e); c.refresh(); }}>
    <p>${button("vschgo", "Create schedule automation", () => { if (st.scheduleOn && st.scheduleOff) c.scheduleAutomation!(i, st.scheduleOn, st.scheduleOff); }, "", "Home Assistant opens the automation's own editor once it is created.")}</p>
    ${hint(`Turns ${d.name ?? d.entity} on and off daily.`, true)}`;
}

const SCHEDULABLE: DeviceType[] = ["light", "switch", "plug", "media"];

/** What the Body select calls each solid. */
const BODY_NAMES: Record<DeviceBody, string> = { none: "None", radiator: "Radiator", speaker: "Speaker", tv: "TV", "ac-wall": "AC, wall unit", "ac-floor": "AC, floor unit", screen: "Control screen" };
/** What a device can be drawn as: a bar (a heater's `a`/`b`) only a radiator or nothing, a point anything but a radiator. The same rule `validate` and `bodyOf` apply. */
export const bodyChoices = (d: Device): DeviceBody[] => ("a" in d ? ["radiator", "none"] : DEVICE_BODIES.filter((b) => b !== "radiator"));
/** B53.8: how the device looks in 2.5D and 3D. The first option is the type's own look and stores nothing. */
function bodyField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i], choices = bodyChoices(d);
  const value = d.body && choices.includes(d.body) ? d.body : "";
  const set = (v: string) => {
    if (v === value) return;
    c.commit((f) => { if (v) f.devices[i].body = v as DeviceBody; else delete f.devices[i].body; });
  };
  return select("Body", "vbody", value, ["", ...choices], set, { ...BODY_NAMES, "": `Default (${BODY_NAMES[bodyOf({ ...d, body: undefined })]})` });
}

const LAMP_KIND_LABELS: Record<LampKind, string> = {
  floor: "Floor lamp",
  desk: "Desk lamp",
  strip: "LED strip",
  ceiling: "Ceiling lamp",
  spot: "Ceiling spot",
  pole: "Garden pole",
  flood: "Floodlight",
  street: "Street light",
};

const LAMP_COLOUR_PRESETS: readonly [string, string][] = [
  ["Sodium", "#ff9e3d"],
  ["Warm LED", "#ffd28a"],
  ["Cool LED", "#dceaff"],
  ["Neon", "#ff4fd8"],
];

function lampFields(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const lk = d.lamp, kind = lk?.kind;
  const setKind = (next: string) => c.commit((f) => {
    if (!next) delete f.devices[i].lamp;
    else f.devices[i].lamp = next === "street" ? { kind: "street", color: "#ff9e3d", autoNight: true } : { kind: next as LampKind };
  });
  const setColor = (hex: string) => c.commit((f) => {
    const cur = f.devices[i].lamp;
    if (!cur) return;
    if (hex) cur.color = hex; else delete cur.color;
  });
  const setAutoNight = (on: boolean) => c.commit((f) => {
    const cur = f.devices[i].lamp;
    if (!cur) return;
    if (on) cur.autoNight = true; else delete cur.autoNight;
  });
  const numField = (id: string, label: string, key: "height" | "length" | "diameter" | "angle" | "reach", def: number, [min, max]: readonly [number, number]) => {
    const cur = lk?.[key];
    return html`<label for=${id}>${label}</label><input id=${id} type="number" min=${min} max=${max} placeholder=${String(def)} .value=${live(cur !== undefined ? String(cur) : "")} @change=${(e: Event) => {
      const raw = val(e).trim();
      c.commit((f) => {
        const curLamp = f.devices[i].lamp;
        if (!curLamp) return;
        if (!raw) { delete (curLamp as unknown as Record<string, unknown>)[key]; return; }
        const n = Number(raw);
        if (!Number.isFinite(n)) return;
        (curLamp as unknown as Record<string, unknown>)[key] = Math.min(max, Math.max(min, Math.round(n)));
      });
    }}>`;
  };
  return html`<label for="vlamp">lamp kind</label><select id="vlamp" .value=${live(kind ?? "")} @change=${(e: Event) => setKind(val(e))}>
      <option value="">Default (bulb)</option>
      ${LAMP_KINDS.map((k) => html`<option value=${k} ?selected=${k === kind}>${LAMP_KIND_LABELS[k]}</option>`)}
    </select>
    ${kind === "floor" ? numField("vlampH", "lamp height (cm)", "height", LAMP_DEFAULTS.floor.height, LAMP_BOUNDS.floor.height) : nothing}
    ${kind === "pole" ? numField("vlampH", "pole height (cm)", "height", LAMP_DEFAULTS.pole.height, LAMP_BOUNDS.pole.height) : nothing}
    ${kind === "strip" ? numField("vlampLen", "strip length (cm)", "length", LAMP_DEFAULTS.strip.length, LAMP_BOUNDS.strip.length) : nothing}
    ${kind === "ceiling" ? numField("vlampDia", "diameter (cm)", "diameter", LAMP_DEFAULTS.ceiling.diameter, LAMP_BOUNDS.ceiling.diameter) : nothing}
    ${kind === "flood" ? html`${numField("vlampAng", "cone angle (°)", "angle", LAMP_DEFAULTS.flood.angle, LAMP_BOUNDS.flood.angle)}${numField("vlampReach", "reach (cm)", "reach", LAMP_DEFAULTS.flood.reach, LAMP_BOUNDS.flood.reach)}` : nothing}
    ${kind === "street" ? html`${numField("vlampH", "pole height (cm)", "height", LAMP_DEFAULTS.street.height, LAMP_BOUNDS.street.height)}${numField("vlampReach", "reach (cm)", "reach", LAMP_DEFAULTS.street.reach, LAMP_BOUNDS.street.reach)}` : nothing}
    ${lk ? html`<label for="vlampCol">light colour</label><div class="rotrow">${LAMP_COLOUR_PRESETS.map(([n, hex]) => html`<button class="btn" title=${`${n} (${hex})`} aria-pressed=${lk.color === hex ? "true" : "false"} @click=${() => setColor(hex)}>${n}</button>`)}<input id="vlampCol" type="color" .value=${live(lk.color ?? "#ff9e3d")} @change=${(e: Event) => setColor(val(e))}>${lk.color ? html`<button class="btn" @click=${() => setColor("")}>Auto</button>` : nothing}</div>
      <label class="chk" title="Turn on automatically at night when no HA entity is linked"><input type="checkbox" id="vlampNight" .checked=${live(!!lk.autoNight)} @change=${(e: Event) => setAutoNight((e.target as HTMLInputElement).checked)}> Auto-on at night</label>` : nothing}`;
}

function devicePanel(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  // Opus review of S8.9: areaDiffField renders nothing without c.moveArea, so a Links heading over just an
  // area-diff must not show unless moveArea is also there to fill it.
  const hasLinks = d.type === "light" || !!(c.areaDiff?.(i) && c.moveArea) || ROOM_SENSOR_TYPES.includes(d.type);
  const hasAutomations = !!(c.makeLight && c.st.canMakeLight(i)) || !!(c.controlsAutomation && d.type === "switch") || !!(c.scheduleAutomation && SCHEDULABLE.includes(d.type));
  return html`<strong>${d.name ?? d.id}</strong>
    ${hint("a" in d ? "Drag to move; it aligns to the wall." : "Drag to move.")}
    ${heading("Identity")}
    ${deviceTypeField(c, i)}
    ${"a" in d ? number(c, "length (cm)", "vl", Math.round(dist(d.a, d.b)), (n) => c.commit((f) => { Object.assign(f.devices[i], resizeSegment(d.a, d.b, Math.max(10, n))); })) : nothing}
    ${d.type === "light" ? lampFields(c, i) : nothing}
    ${d.type === "light" ? whiteOnlyBox(c, i) : nothing}
    ${d.type === "other" ? otherIconField(c, i) : nothing}
    ${heading("Home Assistant")}
    ${deviceEntity(c, i)}
    ${viewField(c, i)}
    ${d.type === "camera" ? hint("Cone: 120° field of view, 1 m deep.") : nothing}
    ${d.type === "heater" ? heaterFields(c, i) : nothing}
    ${d.type === "climate" || d.type === "heater" ? underfloorBox(c, i) : nothing}
    ${d.type === "ac" ? acField(c, i) : nothing}
    ${d.type === "plug" ? powerField(c, i) : nothing}
    ${d.type === "person" ? roomSensorField(c, i) : nothing}
    ${d.type === "radar" ? targetsField(c, i) : nothing}
    ${d.type === "vacuum" ? vacuumMapField(c, i) : nothing}
    ${hasLinks ? heading("Links") : nothing}
    ${d.type === "light" ? boundField(c, i) : nothing}
    ${attachToRoomField(c, i)}
    ${areaDiffField(c, i)}
    ${heading("Appearance")}
    ${lockBox(c, "vlock", "devices", i)}
    ${drawsEffect(d)
      ? html`<div class="grid2"><div>${heightField(c, "mount height (cm)", "vz", d.z, deviceZDefault(d), heightSetter(c, "devices", i, "z"))}</div><div>${fxField(c, d.fx, heightSetter(c, "devices", i, "fx"))}</div></div>`
      : heightField(c, "mount height (cm)", "vz", d.z, deviceZDefault(d), heightSetter(c, "devices", i, "z"))}
    ${bodyField(c, i)}
    ${rotateButtons(c, "vrot", (n) => c.commit((f) => { const r = (((d.rot ?? 0) + n) % 360 + 360) % 360; if (r) f.devices[i].rot = r; else delete f.devices[i].rot; }), { reset: () => { if (d.rot) c.commit((f) => { delete f.devices[i].rot; }); } })}
    ${hasAutomations ? heading("Automations") : nothing}
    ${c.makeLight && c.st.canMakeLight(i) ? html`<p>${button("vmklight", "Create a light from this switch", () => c.makeLight!(i))}</p>${hint("Wraps this switch in a new HA light entity.")}` : nothing}
    ${c.controlsAutomation && d.type === "switch" ? controlsField(c, i) : nothing}
    ${c.scheduleAutomation && SCHEDULABLE.includes(d.type) ? scheduleField(c, i) : nothing}
    ${d.type === "car" ? convertCarButton(c, "dev", i) : nothing}
    ${heading("Danger")}
    <p>${button("vdel", "Remove from plan", () => { c.commit((f) => { f.devices.splice(i, 1); }); c.select(null); }, "warn")}</p>`;
}

/**
 * S4.18: corrects a device's type, whatever set it wrong (a guess from the area's entity list, or a bad catalog
 * entry) — there was previously no way to fix one once placed. Changing away from a type drops the fields only that
 * type uses (`bound` for light, `trvs`/`tempSensors` for heater, `linked` for ac, `room` for person), in the same undo step, so the
 * layout stays valid and the panel never shows a field for the wrong type.
 */
/** S11.2: a temp, humidity or motion device either already belongs to a room (shown as text) or may join the one it sits in. */
const ROOM_SENSOR_TYPES: DeviceType[] = ["temp", "humidity", "motion", "air_quality", "smoke"];
function attachToRoomField(c: PanelCtx, i: number) {
  if (!ROOM_SENSOR_TYPES.includes(c.st.f.devices[i].type)) return nothing;
  const owner = c.st.roomOwning(i);
  if (owner) return html`<p class="hint" id="vattached">Attached to ${owner}. Its readings show on the room.</p>`;
  const a = c.st.roomAttach(i);
  return html`<p>${a.ok
    ? button("vattach", "Attach to room", () => c.attachToRoom(i), "", `Adds this sensor to ${c.st.f.rooms[a.room].name || "the room"} and removes the icon.`)
    : html`<button class="btn" id="vattach" disabled title=${a.reason}>Attach to room</button>`}</p>
    ${a.ok ? nothing : html`<p class="hint" id="vattach-why">${a.reason}</p>`}`;
}

function otherIconField(c: PanelCtx, i: number) {
  const value = c.st.f.devices[i].icon === "value" ? "value" : "";
  const set = (v: string) => c.commit((f) => { if (v === "value") f.devices[i].icon = "value"; else delete f.devices[i].icon; });
  return select("Icon", "vicon", value, ["", "value"], set, { "": "Default (Other)", value: "Value sensor" });
}

function deviceTypeField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const set = (t: string) => c.commit((f) => {
    const dv = f.devices[i];
    dv.type = t as DeviceType;
    if (t !== "light") { delete dv.bound; delete dv.motion; delete dv.lamp; delete dv.whiteOnly; }
    if (t !== "other") delete dv.icon;
    if (t !== "heater") { delete dv.trvs; delete dv.tempSensors; }
    if (t !== "climate" && t !== "heater") delete dv.underfloor;
    if (t !== "ac") delete dv.linked;
    if (t !== "person") delete dv.room;
    if (t !== "plug") delete dv.power;
    if (t !== "radar") delete dv.targets;
  });
  return html`<label for="vtype">type</label><select id="vtype" .value=${live(d.type)} @change=${(e: Event) => set(val(e))}>
    ${typeOptions(TYPE_LABELS, d.type)}
  </select>`;
}

/** The device sits in a room whose HA area is not the one HA has it in: say so, and offer the move (asked again even after "don't ask"). */
function areaDiffField(c: PanelCtx, i: number) {
  const diff = c.areaDiff?.(i);
  return diff && c.moveArea ? html`${hint(`Home Assistant has it in another area than ${diff.name}.`, true)}<p>${button("vmovearea", `Move it to ${diff.name} in Home Assistant`, () => c.moveArea!(i))}</p>` : nothing;
}

/** S40.3: the refused text of the Dashboard view box and the validator's words for it. One at a time, for one device: it goes with the next valid edit or another selection. */
let badView: { id: string; raw: string; msg: string; stamp: string } | null = null;
/** Where the layout stood when the text was refused: the undo depth and the device itself. Undo, redo or Load change one of them; a refused write changes neither. */
const viewStamp = (c: PanelCtx, i: number): string => `${c.st.undoDepth}:${JSON.stringify(c.st.f.devices[i])}`;
/** What `validate` says about this path on this device, so the box never words it twice. Empty when the path is good. */
export function viewProblem(c: PanelCtx, i: number, raw: string): string {
  const l = structuredClone(c.st.layout), d = l.floors[c.st.floor].devices[i];
  d.view = raw;
  const r = validate(l);
  // The validator words it `floor <key>: <id> view must ...`; match that whole prefix so id `a` never takes the message of id `aa` (or `x a`).
  const at = `floor ${c.st.floor}: ${d.id} view must`;
  const e = r.ok ? undefined : r.errors.find((m) => m.startsWith(at));
  return e ? e.slice(at.length - "view must".length) : "";
}
/** S40.3: "Dashboard view", a path inside Home Assistant a tap opens instead of the popup. A bad path is not written; the validator's message shows under the box. Empty removes the key. */
function viewField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const bad = badView && badView.id === d.id && badView.stamp === viewStamp(c, i) ? badView : null;
  if (!bad) badView = null;
  const on = (e: Event) => {
    const raw = val(e), v = raw.trim();
    if (v === "") { badView = null; c.commit((f) => { delete f.devices[i].view; }); }
    else {
      const msg = viewProblem(c, i, v);
      if (msg) badView = { id: d.id, raw, msg, stamp: viewStamp(c, i) };
      else { badView = null; if (v !== d.view) c.commit((f) => { f.devices[i].view = v; }); }
    }
    c.refresh();
  };
  return html`<label for="vview">Dashboard view</label><input id="vview" type="text" placeholder="/lovelace/…" title="A tap opens this view instead of the popup" aria-invalid=${bad ? "true" : nothing} aria-describedby=${bad ? "vview-err" : nothing} .value=${live(bad ? bad.raw : d.view ?? "")} @change=${on}>
    ${bad ? html`<p id="vview-err" class="warn-text" role="alert">${bad.msg}</p>` : nothing}`;
}
/**
 * The device's Home Assistant entity. With HA data it is a select: the entities that suit the device's type, those in the room's area first,
 * then everything else, so nothing is out of reach. Entities already placed on the plan are left out. It can attach an unbound device, switch a bound one to another, and go back to
 * "not connected" (entity ""). An id HA does not know stays as the selected option. Without HA data it stays a text field.
 *
 * S8.6: this is the one picker that still lists individual entities rather than collapsing to one row per device —
 * a device icon already exists here, so someone may deliberately want its power sensor rather than its switch. It
 * groups the options under one `<optgroup>` per device instead, nested within the existing In room/Elsewhere/
 * Everything else tiers (an HTML `<optgroup>` cannot itself nest, so each device gets its own sibling optgroup,
 * ordered by device name; the tier's device-less entities keep the tier's own label, in a trailing optgroup). Within
 * a device's optgroup, a config/diagnostic entity (`cat`) sorts after the device's other entities.
 */
function vacuumMapField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  if (!d || d.type !== "vacuum" || !("x" in d)) return nothing;
  const vm = d.vacuumMap;
  const cal = vm?.cal ?? { m1: [0, 0] as Pt, p1: [Math.round(d.x), Math.round(d.y)] as Pt, m2: [1000, 0] as Pt, p2: [Math.round(d.x + 100), Math.round(d.y)] as Pt };
  const setVm = (fn: (cur: NonNullable<Device["vacuumMap"]>) => void) => c.commit((f) => {
    const dev = f.devices[i];
    if (!dev || dev.type !== "vacuum") return;
    if (!dev.vacuumMap) return;
    fn(dev.vacuumMap);
  });
  const setCal = (key: "m1" | "p1" | "m2" | "p2", axis: 0 | 1, val: number) => setVm((v) => {
    const cur = v.cal ?? { m1: [...cal.m1] as Pt, p1: [...cal.p1] as Pt, m2: [...cal.m2] as Pt, p2: [...cal.p2] as Pt };
    cur[key][axis] = Math.round(val * 10) / 10;
    v.cal = cur;
  });
  const camState = vm?.camera ? c.hassStates?.[vm.camera] : undefined;
  const camAttrs = (camState?.attributes && typeof camState.attributes === "object" ? camState.attributes : null) as Record<string, unknown> | null;
  const liveCharger = camAttrs ? parseMapPt(camAttrs.charger_position) : null;
  const liveVac = camAttrs ? (parseMapPt(camAttrs.vacuum_position) ?? parseMapPt(camAttrs.robot_position)) : null;
  const liveMap = vacuumMapName(camAttrs);
  const livePathCount = camAttrs ? extractPathPoints(camAttrs).length : 0;
  const pick1 = c.vacCalPick?.devIndex === i && c.vacCalPick.point === "p1";
  const pick2 = c.vacCalPick?.devIndex === i && c.vacCalPick.point === "p2";
  const captureDock = () => {
    if (!liveCharger) { c.say("No live charger_position found on map camera."); return; }
    setVm((v) => {
      const cur = v.cal ?? { m1: [...cal.m1] as Pt, p1: [...cal.p1] as Pt, m2: [...cal.m2] as Pt, p2: [...cal.p2] as Pt };
      cur.m1 = [Math.round(liveCharger[0] * 10) / 10, Math.round(liveCharger[1] * 10) / 10];
      cur.p1 = [Math.round(d.x * 10) / 10, Math.round(d.y * 10) / 10];
      v.cal = cur;
    });
    c.say("Captured P1 from live dock position.");
  };
  const captureRobot = () => {
    if (!liveVac) { c.say("No live vacuum_position found on map camera."); return; }
    setVm((v) => {
      const cur = v.cal ?? { m1: [...cal.m1] as Pt, p1: [...cal.p1] as Pt, m2: [...cal.m2] as Pt, p2: [...cal.p2] as Pt };
      cur.m2 = [Math.round(liveVac[0] * 10) / 10, Math.round(liveVac[1] * 10) / 10];
      v.cal = cur;
    });
    c.say("Captured P2 map coordinates from live robot. Now click Pick P2 on plan.");
  };
  return html`
    ${heading("Vacuum map (Dreame)")}
    ${entityField(c, "vmapcam", "map camera", vm?.camera, "(none)", (v) => c.commit((f) => {
      const dev = f.devices[i];
      if (!dev) return;
      if (!v) { delete dev.vacuumMap; c.setVacCalPick?.(null); }
      else dev.vacuumMap = { ...(dev.vacuumMap ?? {}), camera: v };
    }), "camera")}
    ${vm ? html`
      ${camAttrs ? html`
        <div class="hint" style="padding:6px 8px;border:1px solid var(--ed-line);border-radius:6px;margin:4px 0 6px;font-size:11px;line-height:1.45">
          <div><strong>Live:</strong> ${liveMap ? html`Map <code>${liveMap}</code> ${vm.mapId !== liveMap ? html`<button class="btn" style="padding:1px 6px;font-size:10px;margin-left:4px" @click=${() => setVm((o) => { o.mapId = liveMap; })}>Use</button>` : nothing}` : "no map_name"} · ${livePathCount} trail pts</div>
          <div>Dock: ${liveCharger ? `${Math.round(liveCharger[0])}, ${Math.round(liveCharger[1])}` : "—"} · Robot: ${liveVac ? `${Math.round(liveVac[0])}, ${Math.round(liveVac[1])}` : "—"}</div>
        </div>
      ` : nothing}
      ${text("map id / name (optional)", "vmapid", vm.mapId ?? "", (v) => setVm((o) => { if (v.trim()) o.mapId = v.trim(); else delete o.mapId; }))}
      <label class="chk"><input type="checkbox" .checked=${vm.showTrail !== false} @change=${(e: Event) => setVm((o) => { o.showTrail = (e.target as HTMLInputElement).checked; })}> Show cleaning trail</label>
      ${c.setVacCalPick ? html`
        <div class="hint" style="margin-top:4px">2-point calibration: capture dock (P1), send robot across the room, capture robot (P2) & click its spot on the plan.</div>
        <div class="grid2" style="gap:4px;margin:6px 0">
          <button class="btn" id="vacCapP1" ?disabled=${!liveCharger} title="Read live charger_position as Map P1 and this vacuum's dock as Plan P1" @click=${captureDock}>Capture P1 (dock)</button>
          <button class="btn" id="vacPickP1" aria-pressed=${String(pick1)} style=${pick1 ? "border-color:#06b6d4;color:#06b6d4;font-weight:600" : ""} title="Click on the 2D plan to place Plan P1" @click=${() => c.setVacCalPick!(pick1 ? null : { devIndex: i, point: "p1" })}>${pick1 ? "Click plan for P1…" : "Pick P1 on plan"}</button>
          <button class="btn" id="vacCapP2" ?disabled=${!liveVac} title="Read live vacuum_position as Map P2" @click=${captureRobot}>Capture P2 (robot)</button>
          <button class="btn" id="vacPickP2" aria-pressed=${String(pick2)} style=${pick2 ? "border-color:#f59e0b;color:#f59e0b;font-weight:600" : ""} title="Click on the 2D plan where the robot currently sits" @click=${() => c.setVacCalPick!(pick2 ? null : { devIndex: i, point: "p2" })}>${pick2 ? "Click plan for P2…" : "Pick P2 on plan"}</button>
        </div>
        ${vm.cal ? html`<button class="btn" id="vacResetCal" style="margin-bottom:6px" @click=${() => setVm((o) => { delete o.cal; })}>Reset calibration</button>` : nothing}
      ` : nothing}
      <details style="margin-top:4px">
        <summary style="cursor:pointer;font-size:11px;color:var(--ed-muted)">Manual coordinates (mm → cm)</summary>
        <div class="grid2" style="margin-top:4px">
          ${number(c, "Map P1 X", "vm1x", cal.m1[0], (v) => setCal("m1", 0, v))}
          ${number(c, "Map P1 Y", "vm1y", cal.m1[1], (v) => setCal("m1", 1, v))}
          ${number(c, "Plan P1 X", "vp1x", cal.p1[0], (v) => setCal("p1", 0, v))}
          ${number(c, "Plan P1 Y", "vp1y", cal.p1[1], (v) => setCal("p1", 1, v))}
          ${number(c, "Map P2 X", "vm2x", cal.m2[0], (v) => setCal("m2", 0, v))}
          ${number(c, "Map P2 Y", "vm2y", cal.m2[1], (v) => setCal("m2", 1, v))}
          ${number(c, "Plan P2 X", "vp2x", cal.p2[0], (v) => setCal("p2", 0, v))}
          ${number(c, "Plan P2 Y", "vp2y", cal.p2[1], (v) => setCal("p2", 1, v))}
        </div>
      </details>
    ` : nothing}
  `;
}

function deviceEntity(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i], ha = c.st.ha;
  const set = (v: string) => c.commit((f) => { f.devices[i].entity = v.trim(); });
  if (!ha) return text("Home Assistant entity", "ve", d.entity, set);
  const at: [number, number] = "a" in d ? [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2] : [d.x, d.y];
  const room = c.st.f.rooms.find((r) => r.area && (r.kind === "room" || r.kind === "structure") && inside(at, r.pts));
  // An entity already on the plan is not offered again, except this device's own.
  const placed = placedEntities(c.st.layout);
  const { match, rest } = entitiesForType({ ...ha, entities: ha.entities.filter((e) => e.id === d.entity || !placed.has(e.id)) }, d.type);
  const here = room ? match.filter((e) => e.area === room.area) : [], elsewhere = match.filter((e) => !here.includes(e));
  const nameOf = new Map((ha.devices ?? []).map((dv) => [dv.id, dv.name]));
  // Opus review finding 11: a device with no name in Home Assistant's registry (`d.name` can be null) falls back
  // to its own main entity's name, never the raw device id — the same rule mainEntitiesByDevice/asDeviceRow follow.
  // The main entity is picked from the device's FULL entity set (`mainEntitiesByDevice`, all of `ha.entities`), not
  // just the entities in whichever tier is being rendered — a tier can hold only a device's diagnostic sibling,
  // which `mainEntity` excludes on its own, so a per-tier lookup found no main entity and fell back to the id.
  const mainOf = mainEntitiesByDevice(ha);
  // S10.1: a native `<optgroup>` cannot nest, so the original picker gave each device its own sibling optgroup
  // within a tier. `fp-combo`'s groups are one flat level, so a device's group label carries the tier along with
  // it ("In Kitchen · Kitchen light"); a tier's device-less entities keep the tier's own label alone, unchanged —
  // this is the one deliberate difference from the original nesting, noted in docs/DECISIONS.md.
  const byTier = (tierLabel: string, l: HaData["entities"]): ComboOption[] => {
    const groups = new Map<string, HaData["entities"]>(), loose: HaData["entities"] = [];
    for (const e of byName(l)) {
      if (!e.dev) { loose.push(e); continue; }
      if (!groups.has(e.dev)) groups.set(e.dev, []);
      groups.get(e.dev)!.push(e);
    }
    const devGroups = [...groups.entries()].map(([devId, ents]) => [nameOf.get(devId) || mainOf.get(devId)?.name || devId, ents] as const)
      .sort(([a], [b]) => a.localeCompare(b));
    const opts: ComboOption[] = [];
    for (const [devName, ents] of devGroups) {
      const sorted = [...ents].sort((a, b) => (a.cat ? 1 : 0) - (b.cat ? 1 : 0)); // config/diagnostic entities last, else name order kept (stable)
      for (const e of sorted) opts.push({ value: e.id, label: e.name, group: `${tierLabel} · ${devName}` });
    }
    for (const e of loose) opts.push({ value: e.id, label: e.name, group: tierLabel });
    return opts;
  };
  const unknown = !!d.entity && !ha.entities.some((e) => e.id === d.entity);
  const label = TYPE_LABELS.find((t) => t[0] === d.type)?.[1] ?? d.type;
  const options: ComboOption[] = [
    ...(here.length ? byTier(`In ${room!.name}`, here) : []),
    ...(elsewhere.length ? byTier(here.length ? "Elsewhere" : label, elsewhere) : []),
    ...(rest.length ? byTier("Everything else", rest) : []),
  ];
  if (unknown) options.push({ value: d.entity, label: `${d.entity} (not in Home Assistant)` });
  return html`<label for="ve">Home Assistant entity</label>
    ${combo("ve", "Home Assistant entity", d.entity, options, set, "(not connected)")}
    ${unknown ? hint(NOT_IN_HA) : nothing}${d.entity ? nothing : hint("Not connected yet. Pick its entity.")}`;
}

/**
 * "Controlled by": the switch or plug that powers a light. Written as `bound`, the key is deleted for none. S8.7:
 * restricted to this floor's own switches and plugs (maintainer feedback: "only show the floor related switches"),
 * via `switchChoicesForLight`, with the one same-area name match, when there is one, shown first and labelled
 * "(suggested)". The current value always stays offered, even off-floor, so a value set before this floor scoping
 * existed does not vanish from the select.
 */
function boundField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const choices = c.st.switchChoicesForLight(i);
  const suggested = choices.filter((s) => s.suggested);
  const rest = choices.filter((s) => !s.suggested); // catalog order kept, same as the all-floors picker this replaces
  const nameOf = (entity: string) => choices.find((s) => s.entity === entity)?.name ?? c.st.layout.catalog.find((x) => x.entity === entity)?.name ?? entity;
  const motionChoices = c.linkMotion ? c.st.motionChoices(i) : [];
  const set = (v: string) => {
    if (v.startsWith("motion:")) { c.st.pendingMotion = v.slice("motion:".length); c.refresh(); return; }
    c.commit((f) => { if (v) f.devices[i].bound = v; else delete f.devices[i].bound; });
  };
  const label = (s: { room?: string; name: string }, suggest: boolean) => `${s.room ? `${s.room} - ` : ""}${s.name}${suggest ? " (suggested)" : ""}`;
  const opt = (s: { entity: string; room?: string; name: string }, suggest = false): ComboOption => ({ value: s.entity, label: label(s, suggest), group: s.room });
  const options: ComboOption[] = [
    ...suggested.map((s) => opt(s, true)),
    ...rest.map((s) => opt(s)),
    ...(d.bound && !choices.some((s) => s.entity === d.bound) ? [{ value: d.bound, label: d.bound }] : []),
    // S8.7: a Motion entry starts the pending-motion flow instead of committing `bound` directly (`commit: false`,
    // see combo.ts); its value is namespaced `motion:<entity>` so it never collides with a real switch/plug id.
    ...motionChoices.map((s): ComboOption => ({ value: `motion:${s.entity}`, label: s.name, group: "Motion", commit: false })),
  ];
  return html`<label for="vbound">Controlled by</label>
    ${combo("vbound", "Controlled by", d.bound ?? "", options, set, "(none)")}
    ${d.bound ? hint(`${d.name ?? nameOf(d.entity)} + ${nameOf(d.bound)}`, true) : nothing}
    ${motionField(c, i)}`;
}

/**
 * S8.7: the row under "Controlled by" for the motion-link flow. `d.motion` set: shows the link and an Unlink
 * button (removes only `motion`; the automation stays in Home Assistant). No `motion` but a Motion option was just
 * picked (`st.pendingMotion`): shows the off-delay field and "Create automation". Neither: nothing. Absent without
 * a writer (`c.linkMotion` unset).
 */
function motionField(c: PanelCtx, i: number) {
  if (!c.linkMotion) return nothing;
  const d = c.st.f.devices[i], ha = c.st.ha;
  const nameOf = (entity: string) => ha?.entities.find((e) => e.id === entity)?.name || entity;
  if (d.motion) {
    return html`${hint(`Turns on with motion: ${nameOf(d.motion)}`, true)}
      <p>${button("vmotionunlink", "Unlink", () => c.commit((f) => { delete f.devices[i].motion; }))}</p>
      ${hint("Its HA automation is not deleted.")}`;
  }
  const pending = c.st.pendingMotion;
  if (!pending) return nothing;
  return html`<label for="vmotionmin">Turn on with ${nameOf(pending)}, off after (minutes)</label>
    <input id="vmotionmin" type="number" min="1" step="1" .value=${live(c.st.pendingMotionMinutes)} @change=${(e: Event) => { c.st.pendingMotionMinutes = val(e); c.refresh(); }}>
    <p>${button("vmotiongo", "Create automation", () => { const min = Number(c.st.pendingMotionMinutes); if (min > 0) c.linkMotion!(i, pending, min); })}</p>`;
}

/** S4.24: a heater attaches several TRV/climate entities and several temperature sensors — design interview,
 * 2026-09-22: this is the whole scope, no open-window cutoff. */
function heaterFields(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const mutateList = (field: "trvs" | "tempSensors") => (f: Floor, next: string[]) => { if (next.length) f.devices[i][field] = next; else delete f.devices[i][field]; };
  const setList = (field: "trvs" | "tempSensors") => (next: string[]) => c.commit((f) => mutateList(field)(f, next));
  return html`${multiAttachField(c, "htrv", "TRVs", d.trvs ?? [], c.st.deviceAttachChoices(i, "trvs"), setList("trvs"), { apply: mutateList("trvs"), targetLabel: d.name ?? d.entity, keepDeviceId: d.id })}
    ${multiAttachField(c, "hsens", "temperature sensors", d.tempSensors ?? [], c.st.deviceAttachChoices(i, "tempSensors"), setList("tempSensors"), { apply: mutateList("tempSensors"), targetLabel: d.name ?? d.entity, keepDeviceId: d.id })}`;
}

/**
 * A plug's power sensor, written as `power` (the key is deleted for none). With HA only sensors of device class
 * `power` are offered; the current value always stays listed, so an id HA does not know is never silently dropped.
 * Empty is not "off": the card then links the device's own power sensor when it has exactly one.
 */
function powerField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const set = (v: string | undefined) => {
    if ((v || undefined) === d.power) return; // unchanged: no undo step
    c.commit((f) => { if (v) f.devices[i].power = v; else delete f.devices[i].power; });
  };
  const note = hint("Active from 2 W of power (card option plug_watts). Empty: the device's own sensor if it has one; none: active when on.", true);
  const ha = c.st.ha;
  if (!ha) return html`${entityField(c, "vpower", "Power sensor", d.power, "(auto)", set)}${note}`;
  const found = byName(ha.entities.filter((e) => e.domain === "sensor" && e.dc === "power"));
  const options: ComboOption[] = found.map((e) => ({ value: e.id, label: e.name }));
  if (d.power && !found.some((e) => e.id === d.power)) options.push({ value: d.power, label: `${d.power} (not a power sensor in Home Assistant)` });
  return html`<label for="vpower">Power sensor</label>${combo("vpower", "Power sensor", d.power ?? "", options, (v) => set(v || undefined), "(auto)")}${note}`;
}

/** S7.8: the entity that says which room a person is in. Written as `room`, the key is deleted for none. The person's
 *  own entity is refused here as `validate` refuses it, so the picker never writes a layout Save would reject. */
function roomSensorField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  return html`${entityField(c, "vroom", "Room sensor", d.room, "(none: stays where placed)", (v) => {
    if (v && v === d.entity) { c.say("The room sensor must be another entity than the person: one whose state names a room."); c.refresh(); return; }
    if (v === d.room) return;
    c.commit((f) => { if (v) f.devices[i].room = v; else delete f.devices[i].room; });
  })}${hint("Sensor showing the person's room.")}`;
}

/**
 * S7.9: a radar's tracked targets, one row of two entities (x, y) per target, add/remove like `multiAttachField`
 * but for a pair, since there is no single catalog entry that names both sensors of one target at once. A blank
 * pair is dropped on remove; `validate` — not this field — refuses one with only x or only y filled in, so the
 * layout can stay in an interim state mid-edit without the writer needing to know that (finding 12).
 */
function targetsField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const cur = d.targets ?? [];
  const setPair = (k: number, key: "x" | "y") => (v: string | undefined) => c.commit((f) => {
    const list = [...(f.devices[i].targets ?? [])];
    list[k] = { x: list[k]?.x ?? "", y: list[k]?.y ?? "", [key]: v ?? "" };
    f.devices[i].targets = list;
  });
  const remove = (k: number) => c.commit((f) => {
    const list = (f.devices[i].targets ?? []).filter((_, j) => j !== k);
    if (list.length) f.devices[i].targets = list; else delete f.devices[i].targets;
  });
  const add = () => c.commit((f) => { f.devices[i].targets = [...(f.devices[i].targets ?? []), { x: "", y: "" }]; });
  return html`<label>Targets</label>
    ${cur.map((t, k) => html`<p class="attach-row target-row">
      ${removeX(`vtgrm${k}`, `target #${k + 1}`, () => remove(k))}
      ${entityField(c, `vtgx${k}`, `#${k + 1} x (right, mm)`, t.x || undefined, "(none)", setPair(k, "x"))}
      ${entityField(c, `vtgy${k}`, `#${k + 1} y (ahead, mm)`, t.y || undefined, "(none)", setPair(k, "y"))}
    </p>`)}
    <p>${button("vtgadd", "Add target", add, "", "From an mmWave radar such as an ESPHome LD2450. rot above sets which way is ahead.")}</p>
    ${hint("x = right, y = ahead, in millimetres.")}`;
}

/** S4.24: an ac attaches several AC-or-TRV entities to one list. */
function acField(c: PanelCtx, i: number) {
  const d = c.st.f.devices[i];
  const mutate = (f: Floor, next: string[]) => { if (next.length) f.devices[i].linked = next; else delete f.devices[i].linked; };
  const set = (next: string[]) => c.commit((f) => mutate(f, next));
  return multiAttachField(c, "aclink", "AC / TRV entities", d.linked ?? [], c.st.deviceAttachChoices(i, "linked"), set, { apply: mutate, targetLabel: d.name ?? d.entity, keepDeviceId: d.id });
}

/**
 * Changes a piece's symbol and takes along what the new one cannot hold, so the layout still validates (`EditorState.edit` does not
 * validate, finding 12): a washer refuses the loose entity a tv may carry, and a mirror takes no paint. A test walks every pair.
 */
export function retype(p: Furniture, from: string, to: string): void {
  // B54.1: a worktop is its `pts`. Entering it, the piece's own footprint becomes them (turned as it was, then `rot` 0); leaving it, they go.
  if (to === "worktop" && from !== "worktop") { p.pts = rectPts(p); p.rot = 0; Object.assign(p, boxOf(p.pts)); } // x, y, w, h are the points' box (C20): a piece turned 90 would keep its old w and h
  if (to !== "worktop") delete p.pts;
  p.symbol = to as Furniture["symbol"];
  if (to !== "car") { delete p.model; if (from === "car") delete p.color; }
  if (!isLinkable(to)) delete p.attached; // B53.11: a car, an appliance and a plant hold attached entities
  if (strictEntity(to) && p.entity !== undefined && !isEntityId(p.entity)) delete p.entity; // a tv's loose id is no id for a washer
  if (to !== "plant") delete p.minMoisture;
  if (!furniturePaintable(to)) { delete p.texture; delete p.textureRot; delete p.textureScale; if (to !== "car") delete p.color; } // a car's `color` is its body
  if (to !== "sofa-l") delete p.mirror;
}

function furniturePanel(c: PanelCtx, i: number) {
  const m = c.st.f.furniture[i];
  const isCar = m.symbol === "car", linked = !isCar && isLinkable(m.symbol), wt = worktopPts(m) !== null;
  // S1.51: width and depth are clamped to the same 5..2000 cm bounds the corner drag and validate() hold.
  const setSize = (k: "w" | "h") => (n: number) => c.commit((f) => { f.furniture[i][k] = Math.min(2000, Math.max(5, n)); });
  // `model` and `attached` belong to a car only (validate says so): leaving "car" takes them along, and its body colour (on another piece `color` is paint).
  // B53.4: a car takes no texture and a tree no paint, so entering either drops what it cannot hold.
  const setSymbol = (v: string) => c.commit((f) => retype(f.furniture[i], m.symbol, v));
  return html`<strong>Furniture</strong>
    ${hint("Drag it to move it.")}
    ${heading("Identity")}
    ${text("plan name", "fun", m.name ?? "", (v) => c.commit((f) => { setOrDelete(f.furniture[i], "name", v.trim()); }))}
    ${select("symbol", "fs", m.symbol, FURNITURE_SYMBOLS, setSymbol)}
    ${isCar ? carModelAndColour(c, i) : nothing}
    ${heading("Home Assistant")}
    ${isCar ? html`${entityField(c, "fuent", "main entity (a tap opens it)", m.entity, "(none)", (v) => c.commit((f) => { setOrDelete(f.furniture[i], "entity", v); }), "device_tracker")}
      ${carAttached(c, i)}`
      : linked ? html`${entityField(c, "fuent", "main entity (a tap opens it)", m.entity, "(none)", (v) => c.commit((f) => { setOrDelete(f.furniture[i], "entity", v); }), m.symbol === "plant" ? "sensor" : undefined)}
        ${carAttached(c, i)}
        ${m.symbol === "plant" ? optionalField(c, "needs water below (%)", "fumin", m.minMoisture, MIN_MOISTURE, (n) => c.commit((f) => { if (n === undefined) delete f.furniture[i].minMoisture; else f.furniture[i].minMoisture = Math.round(n); }), { noun: "a moisture", min: 1, max: 99, how: "a whole percent from 1 to 99", unit: "%" }) : nothing}`
      : entityField(c, "fuent", "shows the state of", m.entity, "(none)", (v) => c.commit((f) => { setOrDelete(f.furniture[i], "entity", v); }))}
    ${heading("Appearance")}
    ${lockBox(c, "fulock", "furniture", i)}
    ${m.symbol === "sofa-l" ? mirrorBox(c, i) : nothing}
    ${wt ? nothing : html`<div class="grid2"><div>${number(c, "width (cm)", "fw", m.w, setSize("w"))}</div><div>${number(c, "depth (cm)", "fh", m.h, setSize("h"))}</div></div>`}
    <div class="grid2"><div>${heightField(c, "height (cm)", "fuht", m.height, isCar ? carSpec(m.model).height : FURNITURE_HEIGHTS[m.symbol] ?? 100, heightSetter(c, "furniture", i, "height"))}</div><div>${heightField(c, "bottom (cm)", "fuz", m.z, FURNITURE_Z[m.symbol] ?? 0, heightSetter(c, "furniture", i, "z"))}</div></div>
    <p class="hint" id="fusize">H ${Math.round(furnitureHeight(m))} × W ${Math.round(m.w)} × L ${Math.round(m.h)} cm</p>
    ${furniturePaintable(m.symbol) ? paintControls(c, "furniture", i, "fp", m) : nothing}
    ${wt
      // B54.3: a worktop turns by moving its points (rot stays 0), so there is no slider, no Reset and no width or depth: the corners are the size.
      ? rotateButtons(c, "fr", (n) => c.commit((f) => worktopTurn(f, i, n)))
      : html`${rotationSlider(c, "frot", "furniture", i, m.rot)}
    ${rotateButtons(c, "fr", (n) => c.commit((f) => { f.furniture[i].rot = ((m.rot + n) % 360 + 360) % 360; }), { reset: () => { if (m.rot) c.commit((f) => { f.furniture[i].rot = 0; }); } })}`}
    ${heading("Danger")}
    <p>${button("fudel", "Delete", () => { c.commit((f) => { f.furniture.splice(i, 1); }); c.select(null); }, "warn")}</p>`;
}

/**
 * S35.7 (spec C9): a car's model, with its top-view swatch (the same `carTop` the plan draws), and its body colour: the palette,
 * a colour input, and Theme colour. Both write through `EditorState`, so each pick is one undo step and a new colour joins the palette.
 */
const edited = (c: PanelCtx, ok: boolean) => (c.edited ? c.edited(ok) : c.refresh());
function carModelAndColour(c: PanelCtx, i: number) {
  const m = c.st.f.furniture[i];
  const model = (CAR_MODELS as readonly string[]).includes(m.model as string) ? m.model! : "sedan";
  const cur = (m.color ?? "").toLowerCase(), custom = c.st.layout.palette ?? [];
  const pick = (hex: string | null) => edited(c, c.st.paintCar(i, hex));
  const swatch = (hex: string, name: string, extra = "") => html`<button class=${`sw${extra}`} type="button" title=${name} aria-label=${name} aria-pressed=${String(cur === hex)} style="background:${hex}" @click=${() => pick(hex)}></button>`;
  const body = /^#[0-9a-f]{6}$/.test(cur) ? `--car-body:${cur}` : "";
  return html`${heading("Car")}
    <div class="car-model">
      ${select("model", "fcm", model, CAR_MODELS, (v) => edited(c, c.st.setCarModel(i, v)), CAR_LABELS)}
      <svg class="car-sw" id="fcsw" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label=${`${CAR_LABELS[model as keyof typeof CAR_LABELS]}, seen from above`} style=${`aspect-ratio:${carSpec(model).w}/${carSpec(model).h};${body}`}>${unsafeSVG(carTop(model as never))}</svg>
    </div>
    <label for="fccol">colour</label><input id="fccol" type="color" .value=${live(cur || "#8b8578")} @change=${(e: Event) => pick(val(e))}>
    <div class="swatches" role="group" aria-label="Car colours">${FLOOR_COLOURS.map((k) => swatch(k.hex, k.name))}${custom.map((hex) => swatch(hex, `Custom ${hex}`, " custom"))}</div>
    <p>${button("fccx", "Theme colour", () => pick(null))}</p>`;
}

/** S35.7: a car's attached entities (device-first suggestions, at most 24) and "Add all from this car" when its device has more. */
function carAttached(c: PanelCtx, i: number) {
  const m = c.st.f.furniture[i];
  const mutate = (f: Floor, next: string[]) => { if (next.length) f.furniture[i].attached = next; else delete f.furniture[i].attached; };
  const cur = m.attached ?? [], noun = m.symbol === "car" ? "the car" : "the piece";
  const more = c.st.carDeviceEntities(i);
  const full = cur.length >= MAX_CAR_ATTACHED;
  return html`${multiAttachField(c, "fuattach", "attached", cur, c.st.carAttachChoices(i).map((g) => g.entry), (next) => c.commit((f) => mutate(f, next)),
      { apply: mutate, targetLabel: m.name ?? noun }, { grouped: () => c.st.carAttachChoices(i) })}
    ${full ? hint(`A ${m.symbol === "car" ? "car" : "piece"} holds ${MAX_CAR_ATTACHED} entities.`) : nothing}
    ${more.length ? html`<p>${button("fuall", `Add all from this ${m.symbol === "car" ? "car" : "piece"} (${more.length})`, () => c.attachEntity(more, (f) => mutate(f, [...(f.furniture[i].attached ?? []), ...more]), m.name ?? noun))}</p>` : nothing}`;
}

/** S35.7: offered on a device or unlinked appliance of type car; one undo step makes it a car piece, selected. */
const convertCarButton = (c: PanelCtx, on: "dev" | "unl", i: number) =>
  html`<p>${button("fuconv", "Convert to car piece", () => edited(c, c.st.convertToCar(on, i)), "", "Replaces this icon with a car piece you can size, turn and pick a model for")}</p>`;

/**
 * S4.25: an unlinked appliance — a fixed icon by type (not a swappable furniture symbol), scaled, coloured and
 * rotated, with zero or more HA entities attached for reference only (`multiAttachField`, same as a heater's
 * trvs). No on/off state: the colour is a flat override, not a live reading.
 */
function unlinkedPanel(c: PanelCtx, i: number) {
  const u = c.st.f.unlinked[i];
  const label = TYPE_LABELS.find((t) => t[0] === u.type)?.[1] ?? u.type;
  const mutateAttached = (f: Floor, next: string[]) => { if (next.length) f.unlinked[i].attached = next; else delete f.unlinked[i].attached; };
  const setAttached = (next: string[]) => c.commit((f) => mutateAttached(f, next));
  return html`<strong>${u.name ?? label}</strong>
    ${hint("Drag it to move it.")}
    ${u.type === "speaker" || u.type === "tv" ? hint("Attach a media player: it shows playing, a tap opens it.") : hint("No single on/off state; for reference only.")}
    ${heading("Identity")}
    ${text("plan name", "uun", u.name ?? "", (v) => c.commit((f) => { setOrDelete(f.unlinked[i], "name", v.trim()); }))}
    ${heading("Home Assistant")}
    ${multiAttachField(c, "uuattach", "attached entities", u.attached ?? [], c.st.unlinkedAttachChoices(u.type), setAttached, { apply: mutateAttached, targetLabel: u.name ?? label })}
    ${heading("Appearance")}
    ${lockBox(c, "uulock", "unlinked", i)}
    <label for="uucol">colour</label>
    <input id="uucol" type="color" .value=${live(u.color ?? "#8b8578")} @change=${(e: Event) => c.commit((f) => { f.unlinked[i].color = val(e); })}>
    ${button("uuclr", "Use default colour", () => c.commit((f) => { delete f.unlinked[i].color; }))}
    ${number(c, "scale", "uusc", u.scale, (n) => c.commit((f) => { f.unlinked[i].scale = Math.min(4, Math.max(0.25, n)); }))}
    ${heightField(c, "height (cm)", "uuht", u.height, UNLINKED_HEIGHTS[u.type] ?? 100, heightSetter(c, "unlinked", i, "height"))}
    <p class="hint" id="uusize">H ${Math.round(unlinkedHeight(u))} × W ${Math.round(UNLINKED_BASE * u.scale)} × L ${Math.round(UNLINKED_BASE * u.scale)} cm</p>
    ${rotationSlider(c, "uurot", "unlinked", i, u.rot)}
    ${rotateButtons(c, "uurot", (n) => c.commit((f) => { f.unlinked[i].rot = ((u.rot + n) % 360 + 360) % 360; }), { reset: () => { if (u.rot) c.commit((f) => { f.unlinked[i].rot = 0; }); } })}
    ${u.type === "car" ? convertCarButton(c, "unl", i) : nothing}
    ${heading("Danger")}
    <p>${button("uudel", "Delete", () => { c.commit((f) => { f.unlinked.splice(i, 1); }); c.select(null); }, "warn")}</p>`;
}

function stairsPanel(c: PanelCtx, i: number) {
  const t = c.st.f.stairs[i], round = t.shape === "round";
  const centre = (): [number, number] => {
    const xs = t.pts.map((p) => p[0]), ys = t.pts.map((p) => p[1]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  };
  // Shape and diameter regenerate the polygon about the centre it has now; name, steps and rotation stay.
  const replace = (n: Pick<typeof t, "pts" | "shape" | "dia" | "inner">) => c.commit((f) => { const o = f.stairs[i]; for (const k of ["dia", "inner"] as const) delete o[k]; Object.assign(o, n); });
  const setShape = (v: string) => {
    if (v === t.shape || !(STAIR_SHAPES as readonly string[]).includes(v)) return;
    const { pts, shape, dia, inner } = v === "round" ? roundStairs(centre(), 200) : stairsAt(centre(), c.st.snapGrid);
    replace({ pts, shape, dia, inner });
  };
  const setDia = (n: number) => {
    const d = Math.max(40, Math.round(n));
    const { pts, shape, inner } = roundStairs(centre(), d, Math.min(t.inner ?? 0, d - 40));
    replace({ pts, shape, dia: d, inner });
  };
  const setInner = (n: number) => c.commit((f) => { const o = f.stairs[i]; if (o.shape === "round") o.inner = Math.max(0, Math.min(Math.round(n), (o.dia ?? 40) - 40)); });
  // Auto is the field left out, so the file stays as it was; the label says what Auto draws on this floor.
  const auto = resolveStairDirection({ ...t, direction: undefined }, floorsAroundKey(c.st.layout, c.st.floor));
  const setDirection = (v: string) => {
    if (v !== "auto" && !(STAIR_DIRECTIONS as readonly string[]).includes(v)) return;
    c.commit((f) => { if (v === "auto") delete f.stairs[i].direction; else f.stairs[i].direction = v as StairDirection; });
  };
  const directionSelect = html`<label for="sdir">direction</label><select id="sdir" .value=${live(t.direction ?? "auto")} @change=${(e: Event) => setDirection(val(e))}>
    <option value="auto" ?selected=${!t.direction}>Auto (${auto})</option>${STAIR_DIRECTIONS.map((d) => html`<option value=${d} ?selected=${d === t.direction}>${STAIR_DIRECTION_LABELS[d]}</option>`)}</select>`;
  return html`<strong>Stairs</strong>
    ${round ? hint("Drag to move; set size below.")
      : t.rot ? hint("Rotated: set 0 to reshape.")
      : html`${hint("Drag corners to reshape.")}${hint("Click an edge to add a point.")}`}
    ${heading("Identity")}
    ${text("name", "sn", t.name, (v) => c.commit((f) => { f.stairs[i].name = v; }))}
    ${select("shape", "ss", t.shape, STAIR_SHAPES, setShape)}
    ${directionSelect}
    <p><span>steps</span> <span id="sstn">${stairSteps(t)}</span> <span class="hint fit">one every 40 cm</span></p>
    ${heading("Appearance")}
    ${rotateButtons(c, "srot", (n) => c.commit((f) => { f.stairs[i].rot = ((t.rot + n) % 360 + 360) % 360; }), { reset: () => { if (t.rot) c.commit((f) => { f.stairs[i].rot = 0; }); }, title: round ? undefined : "A rotated flight has no corner handles: set the rotation to 0 to reshape it." })}
    ${round ? html`${number(c, "outer diameter (cm)", "sdia", t.dia ?? 0, setDia)}${number(c, "inner diameter (cm)", "sinner", t.inner ?? 0, setInner)}` : nothing}
    ${paintControls(c, "stairs", i, "s", t)}
    ${heading("Danger")}
    <p>${button("sdel", "Delete", () => { c.commit((f) => { f.stairs.splice(i, 1); }); c.select(null); }, "warn")}</p>
    ${hint("Added to every floor; deleted from one only.")}`;
}

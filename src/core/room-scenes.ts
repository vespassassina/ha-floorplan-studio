import { SCENE_DOMAINS } from "./schema";
import type { Device, Floor, Room, RoomScene, SceneItem } from "./schema";
import { lampOffEntities, roomSummary } from "./room-info";
import type { StateOverlay } from "./render";

// S14.7: room scenes (docs/specs/card-polish-and-light.md, item 19). Pure rules, no DOM: which scenes a room offers and which
// service calls each one makes. Every input is untrusted (CLAUDE.md finding 1): a malformed room, scene or hass reads as
// "nothing here", never a throw.

/** `states` is the overlay the card renders from; `entities` and `devices` are the frontend's registry copies (see `Hass` in the card). */
export interface SceneHass {
  states?: Record<string, { state?: string; attributes?: Record<string, unknown> } | undefined>;
  entities?: Record<string, { area_id?: string | null; device_id?: string | null } | undefined>;
  devices?: Record<string, { area_id?: string | null } | undefined>;
}
export interface HaSceneRow { entity: string; name: string; playing?: boolean; colors?: string[] }
export interface SceneCall { domain: string; service: string; data: Record<string, unknown> }
export interface RoomSceneMenu { ha: HaSceneRow[]; custom: { id: string; name: string; confirm: boolean; colors?: string[]; animated?: boolean }[]; lights: string[] }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const str = (v: unknown): v is string => typeof v === "string" && !!v;
const isScene = (e: unknown): e is string => str(e) && e.startsWith("scene.");
const isDyn = (e: string) => e.startsWith("script.fp_dyn_");
const MAX_HA_SCENES = 30;
const HEX_RE = /^#[0-9a-f]{3,8}$/i;

/** S117: approximate CSS rgb() for a light colour temperature in Kelvin (1800..6500 K). */
function kelvinToCss(k: number): string {
  const t = Math.max(0, Math.min(1, (k - 2000) / 4500));
  const r = Math.round(255 - t * 35);
  const g = Math.round(166 + t * 72);
  const b = Math.round(82 + t * 173);
  return `rgb(${r},${g},${b})`;
}

/** S117: CSS hsl() from Home Assistant hs_color [hue 0..360, sat 0..100]. */
function hsToCss(h: number, s: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s));
  const ll = Math.round(50 + (100 - ss) * 0.35);
  return `hsl(${Math.round(hh)},${Math.round(ss)}%,${ll}%)`;
}

function rgbTuple(v: unknown): string | null {
  if (!Array.isArray(v) || v.length < 3 || !fin(v[0]) || !fin(v[1]) || !fin(v[2])) return null;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `rgb(${clamp(v[0])},${clamp(v[1])},${clamp(v[2])})`;
}

function dedupeColors(list: string[]): string[] {
  const out: string[] = [];
  for (const c of list) {
    if (!c || out.includes(c)) continue;
    out.push(c);
    if (out.length >= 4) break;
  }
  return out;
}

/** S117/S139: extract up to 4 representative CSS colours from a custom RoomScene's lit items. */
export function customSceneColors(scene: Record<string, unknown>): string[] {
  if (!Array.isArray(scene.items)) return [];
  const out: string[] = [];
  for (const it of scene.items as unknown[]) {
    if (!isObj(it) || it.on !== true || typeof it.entity !== "string") continue;
    if (Array.isArray(it.hs) && fin(it.hs[0]) && fin(it.hs[1])) out.push(hsToCss(it.hs[0], it.hs[1]));
    else if (fin(it.kelvin)) out.push(kelvinToCss(it.kelvin));
  }
  return dedupeColors(out);
}

/** S117: extract up to 4 CSS colours from a Home Assistant scene or dynamic script state attributes. */
function haSceneColors(attrs: unknown): string[] {
  if (!isObj(attrs)) return [];
  const out: string[] = [];
  const pushAny = (v: unknown) => {
    if (typeof v === "string" && HEX_RE.test(v.trim())) out.push(v.trim());
    else {
      const rgb = rgbTuple(v);
      if (rgb) out.push(rgb);
    }
  };
  for (const key of ["colors", "palette"]) {
    if (Array.isArray(attrs[key])) for (const item of attrs[key] as unknown[]) pushAny(item);
  }
  pushAny(attrs.color);
  pushAny(attrs.rgb_color);
  if (Array.isArray(attrs.hs_color) && fin(attrs.hs_color[0]) && fin(attrs.hs_color[1])) out.push(hsToCss(attrs.hs_color[0], attrs.hs_color[1]));
  if (fin(attrs.color_temp_kelvin)) out.push(kelvinToCss(attrs.color_temp_kelvin));
  return dedupeColors(out);
}

/** The area a scene entity sits in: its own, else its device's. Hue scenes take the second way. */
function areaOf(hass: SceneHass, entity: string): string | null {
  const reg = isObj(hass.entities) ? hass.entities[entity] : undefined;
  if (!isObj(reg)) return null;
  if (str(reg.area_id)) return reg.area_id;
  const dev = str(reg.device_id) && isObj(hass.devices) ? hass.devices[reg.device_id] : undefined;
  return isObj(dev) && str(dev.area_id) ? dev.area_id : null;
}

/** S121: Hue & common scene name colour palettes for scenes whose HA state carries no rgb/palette attribute. */
const SCENE_PALETTES: readonly [RegExp, readonly string[]][] = [
  [/\b(savanna|sunset|golden|autumn|amber|fire|fireplace|sahara)\b/i, ["#ff6b35", "#f7b32b", "#d72638"]],
  [/\b(tropical|twilight|dusk|romance|love|magenta|soho|miami|tokyo)\b/i, ["#ff4d8d", "#a855f7", "#fb923c"]],
  [/\b(arctic|aurora|ocean|sea|lagoon|ice|frost|glacier|water|pool)\b/i, ["#22d3ee", "#34d399", "#3b82f6"]],
  [/\b(spring|blossom|pastel|flower|cherry|sakura|lily)\b/i, ["#f9a8d4", "#fde68a", "#86efac"]],
  [/\b(forest|jungle|emerald|nature|garden|meadow|palm|green)\b/i, ["#22c55e", "#10b981", "#84cc16"]],
  [/\b(party|disco|rainbow|club|neon|cyber|galaxy|cosmos|nebula)\b/i, ["#ec4899", "#8b5cf6", "#06b6d4"]],
  [/\b(relax|rest|cozy|warm|candle|dimmed|dim|evening|chill|lounge)\b/i, ["#ffb469", "#ff8c42"]],
  [/\b(concentrate|focus|work|study|office|cool|daylight)\b/i, ["#93c5fd", "#e0f2fe"]],
  [/\b(energize|bright|morning|sunrise|vivid|crisp|day)\b/i, ["#fef08a", "#bae6fd"]],
  [/\b(read|reading|book)\b/i, ["#ffe0a3", "#ffc971"]],
  [/\b(night|nightlight|sleep|bedtime|movie|cinema|tv|midnight)\b/i, ["#4f46e5", "#1e293b"]],
  [/\b(red|crimson|ruby)\b/i, ["#ef4444", "#f97316"]],
  [/\b(blue|indigo|navy)\b/i, ["#3b82f6", "#6366f1"]],
  [/\b(purple|violet|lavender)\b/i, ["#a855f7", "#6366f1"]],
  [/\b(pink|rose)\b/i, ["#f472b6", "#fb7185"]],
  [/\b(yellow|gold|sun)\b/i, ["#facc15", "#fb923c"]],
  [/\b(off|dark)\b/i, ["#64748b"]],
];

/** S121: representative CSS colours for a scene name when explicit rgb/hs/kelvin attributes are absent. */
export function sceneNameColors(name: string): string[] {
  for (const [re, cols] of SCENE_PALETTES) if (re.test(name)) return [...cols];
  return [];
}

/** S121: normalize a scene display name for deduplication (strips leading room name prefix, case/whitespace insensitive). */
function normSceneName(name: string, roomName: string): string {
  let s = name.trim().toLowerCase().replace(/\s+/g, " ");
  const rn = roomName.trim().toLowerCase().replace(/\s+/g, " ");
  if (rn && s.startsWith(rn) && s.length > rn.length) {
    const rest = s.slice(rn.length).replace(/^[\s:\-–—]+/, "");
    if (rest) s = rest;
  }
  return s;
}

/** The `scene.*` entities of a room: those in its Home Assistant area (by the entity, else its device) and those named in its `haScenes`, once each, by name (deduplicated by normalized name). */
export function haScenesFor(room: Room | null | undefined, hass: SceneHass | null | undefined): HaSceneRow[] {
  if (!isObj(room) || !isObj(hass) || !isObj(hass.states)) return [];
  const states = hass.states;
  const area = typeof room.area === "string" ? room.area : "";
  const roomName = typeof room.name === "string" ? room.name : "";
  const picked = new Set<string>(Array.isArray(room.haScenes) ? room.haScenes.filter(isScene) : []);
  if (area) for (const e of Object.keys(states)) if ((isScene(e) || isDyn(e)) && areaOf(hass, e) === area) picked.add(e);
  const rows: HaSceneRow[] = [];
  for (const e of picked) {
    const s = states[e];
    if (!isObj(s)) continue; // Home Assistant no longer has it
    const friendly = isObj(s.attributes) ? s.attributes.friendly_name : undefined;
    const colors = haSceneColors(s.attributes);
    rows.push({ entity: e, name: str(friendly) ? friendly : e, ...(isDyn(e) && s.state === "on" ? { playing: true } : {}), ...(colors.length ? { colors } : {}) });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.entity.localeCompare(b.entity));
  // S121: deduplicate scenes that share the same normalized name (preferring playing or colored ones).
  const byName = new Map<string, HaSceneRow>();
  for (const r of rows) {
    const k = normSceneName(r.name, roomName);
    const prev = byName.get(k);
    if (!prev || (r.playing && !prev.playing) || (!prev.colors?.length && !!r.colors?.length)) byName.set(k, r);
  }
  return [...byName.values()].slice(0, MAX_HA_SCENES);
}

/** What a custom scene asks of Home Assistant: the calls for each listed device, with only the fields it sets. A type outside `SCENE_DOMAINS` is ignored. */
export function customCalls(scene: RoomScene | null | undefined): SceneCall[] {
  if (!isObj(scene) || !Array.isArray(scene.items)) return [];
  const calls: SceneCall[] = [];
  for (const it of scene.items as unknown[]) {
    if (!isObj(it) || typeof it.entity !== "string") continue;
    const domain = it.entity.split(".")[0] as string;
    if (!(SCENE_DOMAINS as readonly string[]).includes(domain)) continue;
    const id = { entity_id: it.entity };
    const add = (service: string, extra: Record<string, unknown> = {}) => calls.push({ domain, service, data: { ...id, ...extra } });
    if (it.on !== true) { add(domain === "cover" ? "close_cover" : "turn_off", domain === "light" && fin(it.transition) ? { transition: it.transition } : {}); continue; }
    switch (domain) {
      case "cover":
        if (fin(it.position)) add("set_cover_position", { position: it.position });
        else if (!fin(it.tilt)) add("open_cover");
        if (fin(it.tilt)) add("set_cover_tilt_position", { tilt_position: it.tilt });
        break;
      case "climate": {
        const hvac = str(it.hvac), t = fin(it.temperature), fm = str(it.fan_mode);
        if (hvac) add("set_hvac_mode", { hvac_mode: it.hvac });
        if (t) add("set_temperature", { temperature: it.temperature });
        if (fm) add("set_fan_mode", { fan_mode: it.fan_mode });
        if (!hvac && !t && !fm) add("turn_on");
        break;
      }
      case "media_player":
        add("turn_on");
        if (fin(it.volume)) add("volume_set", { volume_level: it.volume / 100 });
        if (str(it.source)) add("select_source", { source: it.source });
        break;
      default: {
        const extra: Record<string, unknown> = {};
        if (domain === "light") {
          if (fin(it.brightness)) extra.brightness_pct = it.brightness;
          if (fin(it.kelvin)) extra.color_temp_kelvin = it.kelvin;
          if (Array.isArray(it.hs) && fin(it.hs[0]) && fin(it.hs[1])) extra.hs_color = [it.hs[0], it.hs[1]];
          if (fin(it.transition)) extra.transition = it.transition;
          if (str(it.effect)) extra.effect = it.effect;
        } else if (domain === "fan" && fin(it.percentage)) extra.percentage = it.percentage;
        add("turn_on", extra);
      }
    }
  }
  return calls;
}

/** S14.2's rule: turning anything but a light OFF asks first. A custom scene that turns a switch, fan, climate or player off does; closing a cover does not. */
export function sceneNeedsConfirm(scene: RoomScene | null | undefined): boolean {
  return customCalls(scene).some((c) => c.service === "turn_off" && c.domain !== "light");
}

/** The All off / All on presets: one call per domain over the room's lights; none when it has none. Each entity goes to its own domain's service: a `light.*` to `light`, a `switch.*` to `switch`, anything else to `homeassistant` (a `group` or a fan has no `turn_on` of its own, or not a shared one). Lights only, so no confirm (Diego's spec: "lights only, no confirm"). */
export function presetCalls(which: "on" | "off", lights: string[]): SceneCall[] {
  const service = which === "on" ? "turn_on" : "turn_off";
  const by: Record<string, string[]> = { light: [], switch: [], homeassistant: [] };
  for (const e of lights) {
    const d = e.split(".")[0] ?? "";
    (by[d === "light" || d === "switch" ? d : "homeassistant"] as string[]).push(e);
  }
  return Object.entries(by).filter(([, ids]) => ids.length).map(([domain, ids]) => ({ domain, service, data: { entity_id: ids } }));
}

/** S22.1: Turn off on one lamp's popup: `presetCalls` over `lampOffEntities`, so a relay goes to `switch.turn_off` (or
 *  `homeassistant.turn_off` for another domain) next to the light's own `light.turn_off`. No calls for a lamp drawn off. */
export function lampOffCalls(d: Device, state: StateOverlay | undefined): SceneCall[] {
  return presetCalls("off", lampOffEntities(d, state));
}

/** What the Room section lists for `f.rooms[index]`. All three empty: show no scene section. */
export function roomScenes(f: Floor, index: number, hass: SceneHass | null | undefined): RoomSceneMenu {
  const room = Number.isInteger(index) ? f.rooms[index] : undefined;
  if (!isObj(room)) return { ha: [], custom: [], lights: [] };
  const roomName = typeof room.name === "string" ? room.name : "";
  const seenCustom = new Set<string>();
  const custom = (Array.isArray(room.scenes) ? room.scenes : []).flatMap((s: unknown) => {
    if (!isObj(s) || !str(s.id) || !str(s.name) || !s.name.trim()) return [];
    const nk = normSceneName(s.name, roomName);
    if (seenCustom.has(nk)) return [];
    seenCustom.add(nk);
    const colors = customSceneColors(s);
    const animated = isObj(s.animation) && s.animation.enabled === true;
    return [{ id: s.id, name: s.name, confirm: sceneNeedsConfirm(s as unknown as RoomScene), ...(colors.length ? { colors } : {}), ...(animated ? { animated: true } : {}) }];
  });
  const ha = haScenesFor(room, hass).filter((h) => !seenCustom.has(normSceneName(h.name, roomName)));
  const lights = [...new Set((roomSummary(f, index, undefined, {})?.devices ?? []).filter((d) => d.type === "light").map((d) => d.entity))];
  return { ha, custom, lights };
}

/** The scene `id` of room `index`, or undefined. */
export function customScene(f: Floor, index: number, id: string): RoomScene | undefined {
  const list = f.rooms[index]?.scenes;
  return Array.isArray(list) ? list.find((s) => isObj(s) && s.id === id) : undefined;
}

/**
 * S139: Generates service calls for step `step` of an animated light scene, rotating colour/kelvin/brightness
 * CW (forward) or CCW (backward) across the lit light items in the scene with smooth transition.
 */
export function rotatedSceneCalls(scene: RoomScene, step: number): SceneCall[] {
  if (!isObj(scene) || !Array.isArray(scene.items)) return [];
  const litLights = scene.items.filter((it) => isObj(it) && it.on === true && str(it.entity) && it.entity.startsWith("light."));
  const n = litLights.length;
  if (n < 2) return customCalls(scene);
  const anim = scene.animation;
  const dir = anim?.direction === "ccw" ? -1 : 1;
  const interval = anim && fin(anim.interval) ? Math.max(1, Math.min(120, anim.interval)) : 5;
  const trans = anim && fin(anim.transition) ? Math.max(0, Math.min(60, anim.transition)) : Math.max(1, Math.round(interval * 0.8 * 10) / 10);
  const shift = ((step * dir) % n + n) % n;
  const rotatedItems: SceneItem[] = litLights.map((it, i) => {
    const src = litLights[(i - shift + n) % n];
    const next: SceneItem = { entity: it.entity, on: true, transition: trans };
    if (fin(src.brightness)) next.brightness = src.brightness;
    if (Array.isArray(src.hs) && fin(src.hs[0]) && fin(src.hs[1])) next.hs = [src.hs[0], src.hs[1]];
    else if (fin(src.kelvin)) next.kelvin = src.kelvin;
    return next;
  });
  return customCalls({ id: scene.id, name: scene.name, items: rotatedItems });
}

export type { SceneItem };

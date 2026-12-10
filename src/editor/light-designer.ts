import { html, nothing } from "lit";
import { customSceneColors, inside, rotatedSceneCalls, type Device, type Floor, type Layout, type Pt, type Room, type RoomScene, type SceneAnimation, type SceneItem } from "../core";
import { live } from "./live-keep";
import { readImageColours } from "./image-colours";
import { cleanSceneItem } from "./room-scenes-ops";
import { itemFromState, restoreScene, tryScene } from "./scene-try";
import { convertAllHueScenesToHa, convertHueSceneToHa } from "./editor-popups";
import type { FloorplanStudioEditor } from "./editor-app";

export type SceneScope =
  | { kind: "room"; floor: string; roomId: string }
  | { kind: "floor"; floor: string }
  | { kind: "house" };

export interface LightDesignerState {
  active: boolean;
  editingId: string | null;
  originScope: SceneScope | null;
  name: string;
  scope: SceneScope;
  livePreview: boolean;
  saveToHa: boolean;
  items: Map<string, SceneItem>;
  focusedEntity: string | null;
  globalBrightness: number;
  globalHex: string;
  globalKelvin: number;
  palette: string[];
  animation: SceneAnimation;
  animPlaying: boolean;
  animStep: number;
  backup: SceneItem[];
  error: string;
  note: string;
}

const DEFAULT_PALETTE = ["#ffb469", "#ff6b35", "#a855f7", "#38bdf8", "#34d399"];
const WHITE_PRESETS: readonly [string, number, string][] = [
  ["Candle", 2000, "#ff9d47"],
  ["Warm", 2700, "#ffc785"],
  ["Neutral", 4000, "#fff0d6"],
  ["Daylight", 6500, "#dceeff"],
];
const COLOR_SWATCHES: readonly [string, string][] = [
  ["Amber", "#ff9e3d"],
  ["Coral", "#ff5e5b"],
  ["Magenta", "#e040fb"],
  ["Violet", "#7c4dff"],
  ["Sky", "#29b6f6"],
  ["Mint", "#26a69a"],
  ["Lime", "#9ccc65"],
];

let previewTimer: ReturnType<typeof setTimeout> | null = null;
let animTimer: ReturnType<typeof setInterval> | null = null;

/** Converts `#rrggbb` to HA `[hue 0..360, sat 0..100]`. */
export function hexToHs(hex: string): [number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [36, 65];
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max <= 1e-6 ? 0 : (d / max) * 100;
  return [Math.round(h) % 360, Math.round(s)];
}

/** Converts HA `[hue 0..360, sat 0..100]` to `#rrggbb` at full value for UI colour inputs. */
export function hsToHex(h: number, s: number): string {
  const hh = (((h % 360) + 360) % 360) / 60;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const c = ss, x = c * (1 - Math.abs((hh % 2) - 1)), m = 1 - c;
  let r = 0, g = 0, b = 0;
  if (hh < 1) { r = c; g = x; }
  else if (hh < 2) { r = x; g = c; }
  else if (hh < 3) { g = c; b = x; }
  else if (hh < 4) { g = x; b = c; }
  else if (hh < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** CSS swatch colour for one SceneItem. */
export function itemCssColor(it: SceneItem): string {
  if (!it.on) return "#4b5563";
  if (Array.isArray(it.hs)) return hsToHex(it.hs[0], it.hs[1]);
  if (typeof it.kelvin === "number") {
    const t = Math.max(0, Math.min(1, (it.kelvin - 2000) / 4500));
    return `rgb(${Math.round(255 - t * 35)},${Math.round(166 + t * 72)},${Math.round(82 + t * 173)})`;
  }
  return "#ffd480";
}

/** Finds all placed lights across the layout, indexed by entity. */
export function allLayoutLights(layout: Layout): Map<string, { floor: string; index: number; dev: Device; name: string }> {
  const out = new Map<string, { floor: string; index: number; dev: Device; name: string }>();
  for (const [fk, fl] of Object.entries(layout.floors)) {
    fl.devices.forEach((d, i) => {
      if (d.type !== "light" || !d.entity) return;
      if (!out.has(d.entity)) out.set(d.entity, { floor: fk, index: i, dev: d, name: d.name || d.entity });
    });
  }
  return out;
}

/** Returns all light entities positioned inside `room` on `floor`. */
export function lightsInRoom(f: Floor, room: Room): Device[] {
  if (!Array.isArray(room.pts) || room.pts.length < 3) return [];
  return f.devices.filter((d) => d.type === "light" && d.entity && "x" in d && inside([d.x, d.y], room.pts));
}

function defaultItemFor(ed: FloorplanStudioEditor, entity: string): SceneItem {
  const states = ed.stateForRender();
  const fromLive = states ? itemFromState(entity, states[entity]) : null;
  if (fromLive) return fromLive;
  return { entity, on: false, brightness: 80, kelvin: 2700 };
}

export function stopLightDesignerTimers(): void {
  if (previewTimer !== null) { clearTimeout(previewTimer); previewTimer = null; }
  if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
}

/** Opens Light Designer mode (new scene or editing an existing scene). */
export function openLightDesigner(
  ed: FloorplanStudioEditor,
  opts?: { scope?: SceneScope; scene?: RoomScene | null; preselectLights?: string[] },
): void {
  stopLightDesignerTimers();
  const st = ed.st;
  const scope: SceneScope = opts?.scope ?? { kind: "floor", floor: st.floor };
  const sc = opts?.scene ?? null;
  const items = new Map<string, SceneItem>();
  if (sc) {
    for (const it of sc.items) {
      if (it.entity.startsWith("light.")) items.set(it.entity, structuredClone(it));
    }
  } else if (opts?.preselectLights?.length) {
    for (const ent of opts.preselectLights) items.set(ent, defaultItemFor(ed, ent));
  }
  ed.lightDesigner = {
    active: true,
    editingId: sc?.id ?? null,
    originScope: sc ? structuredClone(scope) : null,
    name: sc?.name ?? "",
    scope: structuredClone(scope),
    livePreview: Boolean(ed.writer),
    saveToHa: Boolean(ed.writer?.saveScene),
    items,
    focusedEntity: items.keys().next().value ?? null,
    globalBrightness: 80,
    globalHex: "#ffb469",
    globalKelvin: 2700,
    palette: [...DEFAULT_PALETTE],
    animation: sc?.animation
      ? { enabled: sc.animation.enabled, direction: sc.animation.direction, interval: sc.animation.interval, transition: sc.animation.transition ?? Math.max(1, Math.round(sc.animation.interval * 0.8)) }
      : { enabled: false, direction: "cw", interval: 6, transition: 4 },
    animPlaying: false,
    animStep: 0,
    backup: [],
    error: "",
    note: sc ? `Editing "${sc.name}"` : "Click lights, drag-select, or click a room to start.",
  };
  ed.draw = null;
  ed.ruler = null;
  ed.roofAddMode = null;
  ed.traceMove = false;
  ed.status = "Light Designer active — click lights, drag-select, or click a room. Pan/zoom/3D orbit work normally.";
  ed.requestUpdate();
}

/** Closes Light Designer mode and restores any live-previewed lights if `restore` is true. */
export function closeLightDesigner(ed: FloorplanStudioEditor, restore = true): void {
  const ld = ed.lightDesigner;
  stopLightDesignerTimers();
  if (restore && ld?.backup.length && ed.writer) {
    void restoreScene(ed.writer, ld.backup);
  }
  ed.lightDesigner = null;
  ed.locate = null;
  ed.status = "Ready";
  ed.requestUpdate();
}

/** Debounced real-time preview of the current draft on real Home Assistant lights. */
export function scheduleLivePreview(ed: FloorplanStudioEditor, immediate = false): void {
  const ld = ed.lightDesigner;
  if (!ld?.active || !ld.livePreview || !ed.writer || !ld.items.size) return;
  const run = async () => {
    const cur = ed.lightDesigner;
    if (!cur?.active || !cur.livePreview || !ed.writer) return;
    const states = ed.stateForRender() ?? {};
    const res = await tryScene(ed.writer, [...cur.items.values()], states, cur.backup);
    cur.backup = res.backup;
  };
  if (previewTimer !== null) { clearTimeout(previewTimer); previewTimer = null; }
  if (immediate) void run();
  else previewTimer = setTimeout(() => { previewTimer = null; void run(); }, 120);
}

/** Pulses a real light twice in Home Assistant and highlights it on the plan. */
export function focusAndPulseLight(ed: FloorplanStudioEditor, entity: string): void {
  const ld = ed.lightDesigner;
  if (!ld) return;
  ld.focusedEntity = entity;
  const info = allLayoutLights(ed.st.layout).get(entity);
  if (info) {
    ed.locate = { floor: info.floor, t: "dev", i: info.index };
    clearTimeout(ed.locateTimer);
    ed.locateTimer = setTimeout(() => { ed.locate = null; ed.requestUpdate(); }, 2200);
  }
  ed.requestUpdate();
  if (ed.writer && entity.startsWith("light.")) {
    const pulse = () => ed.writer!.callService({ domain: "light", service: "turn_on", data: { entity_id: entity, flash: "short" } }).catch(() => {});
    void pulse();
    setTimeout(() => { void pulse(); }, 700);
  }
}

/** Toggles a single light in the Light Designer (add if absent, remove if present) without forcing off lights on. */
export function toggleDesignerLight(ed: FloorplanStudioEditor, entity: string): void {
  const ld = ed.lightDesigner;
  if (!ld?.active || !entity.startsWith("light.")) return;
  if (ld.items.has(entity)) {
    ld.items.delete(entity);
    if (ld.focusedEntity === entity) ld.focusedEntity = ld.items.keys().next().value ?? null;
    ld.note = `Deselected ${entity}`;
  } else {
    ld.items.set(entity, defaultItemFor(ed, entity));
    ld.focusedEntity = entity;
    ld.note = `Selected ${entity}`;
  }
  ed.requestUpdate();
}

/** Adds multiple lights (e.g. from drag-select marquee) into the Light Designer without forcing them on. */
export function addDesignerLights(ed: FloorplanStudioEditor, entities: string[]): void {
  const ld = ed.lightDesigner;
  if (!ld?.active) return;
  let added = 0;
  for (const ent of entities) {
    if (!ent.startsWith("light.") || ld.items.has(ent)) continue;
    ld.items.set(ent, defaultItemFor(ed, ent));
    added++;
  }
  if (added > 0) {
    ld.focusedEntity = entities[0];
    ld.note = `Selected ${added} light${added === 1 ? "" : "s"} (${ld.items.size} total)`;
    ed.requestUpdate();
  }
}

/** Clicking a room in Light Designer selects its lights and pre-fills room assignment WITHOUT turning lights on. */
export function selectDesignerRoom(ed: FloorplanStudioEditor, roomIndex: number): void {
  const ld = ed.lightDesigner;
  const f = ed.st.f, r = f.rooms[roomIndex];
  if (!ld?.active || !r) return;
  const devs = lightsInRoom(f, r);
  ld.scope = { kind: "room", floor: ed.st.floor, roomId: r.id };
  for (const d of devs) {
    if (!ld.items.has(d.entity)) ld.items.set(d.entity, defaultItemFor(ed, d.entity));
  }
  ld.focusedEntity = devs[0]?.entity ?? ld.focusedEntity;
  ld.note = devs.length
    ? `Room "${r.name}" assigned (${devs.length} light${devs.length === 1 ? "" : "s"} selected)`
    : `Room "${r.name}" assigned (no lights placed inside it yet)`;
  ed.requestUpdate();
}

function toggleAnimPreview(ed: FloorplanStudioEditor): void {
  const ld = ed.lightDesigner;
  if (!ld) return;
  if (ld.animPlaying) {
    if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
    ld.animPlaying = false;
    ed.requestUpdate();
    return;
  }
  ld.animPlaying = true;
  ld.animStep = 0;
  const tick = () => {
    const cur = ed.lightDesigner;
    if (!cur?.active || !cur.animPlaying) { if (animTimer !== null) { clearInterval(animTimer); animTimer = null; } return; }
    cur.animStep++;
    if (cur.livePreview && ed.writer) {
      const sc: RoomScene = { id: "preview", name: cur.name || "preview", items: [...cur.items.values()], animation: cur.animation };
      for (const c of rotatedSceneCalls(sc, cur.animStep)) void ed.writer.callService(c).catch(() => {});
    }
    ed.requestUpdate();
  };
  const ms = Math.max(1000, Math.round(ld.animation.interval * 1000));
  animTimer = setInterval(tick, ms);
  tick();
}

/** Applies a global setting (brightness, hs colour, or kelvin white) to all selected lights. */
function applyGlobal(ed: FloorplanStudioEditor, patch: { brightness?: number; hs?: [number, number]; kelvin?: number }): void {
  const ld = ed.lightDesigner;
  if (!ld) return;
  for (const it of ld.items.values()) {
    it.on = true;
    if (patch.brightness !== undefined) it.brightness = patch.brightness;
    if (patch.hs !== undefined) { it.hs = [patch.hs[0], patch.hs[1]]; delete it.kelvin; }
    if (patch.kelvin !== undefined) { it.kelvin = patch.kelvin; delete it.hs; }
  }
  scheduleLivePreview(ed);
  ed.requestUpdate();
}

/** Distributes the current palette across all selected lights. */
function applyPaletteToSelected(ed: FloorplanStudioEditor): void {
  const ld = ed.lightDesigner;
  if (!ld || !ld.palette.length || !ld.items.size) return;
  let k = 0;
  for (const it of ld.items.values()) {
    const hex = ld.palette[k % ld.palette.length];
    it.on = true;
    it.hs = hexToHs(hex);
    delete it.kelvin;
    if (!it.brightness) it.brightness = ld.globalBrightness;
    k++;
  }
  ld.note = `Applied ${Math.min(ld.palette.length, ld.items.size)} palette colours to ${ld.items.size} light${ld.items.size === 1 ? "" : "s"}`;
  scheduleLivePreview(ed);
  ed.requestUpdate();
}

function scopeList(layout: Layout, scope: SceneScope): RoomScene[] | null {
  if (scope.kind === "house") return (layout.scenes ??= []);
  const fl = layout.floors[scope.floor];
  if (!fl) return null;
  if (scope.kind === "floor") return (fl.scenes ??= []);
  const rm = fl.rooms.find((r) => r.id === scope.roomId);
  if (!rm) return null;
  return (rm.scenes ??= []);
}

function removeSceneFromScope(layout: Layout, scope: SceneScope, id: string): void {
  if (scope.kind === "house") {
    if (!layout.scenes) return;
    layout.scenes = layout.scenes.filter((s) => s.id !== id);
    if (!layout.scenes.length) delete layout.scenes;
    return;
  }
  const fl = layout.floors[scope.floor];
  if (!fl) return;
  if (scope.kind === "floor") {
    if (!fl.scenes) return;
    fl.scenes = fl.scenes.filter((s) => s.id !== id);
    if (!fl.scenes.length) delete fl.scenes;
    return;
  }
  const rm = fl.rooms.find((r) => r.id === scope.roomId);
  if (!rm?.scenes) return;
  rm.scenes = rm.scenes.filter((s) => s.id !== id);
  if (!rm.scenes.length) delete rm.scenes;
}

/** Saves the Light Designer draft into its assigned Room, Floor, or House (one undo step). */
export function saveLightDesignerScene(ed: FloorplanStudioEditor): boolean {
  const ld = ed.lightDesigner;
  if (!ld) return false;
  const name = ld.name.trim().slice(0, 60);
  if (!name) { ld.error = "Give the scene a name."; ed.requestUpdate(); return false; }
  const clean: SceneItem[] = [];
  const seen = new Set<string>();
  for (const it of ld.items.values()) {
    const c = cleanSceneItem(it);
    if (c && !seen.has(c.entity)) { seen.add(c.entity); clean.push(c); }
  }
  if (!clean.length) { ld.error = "Select at least one light on the plan."; ed.requestUpdate(); return false; }

  const anim: SceneAnimation | undefined = ld.animation.enabled
    ? {
        enabled: true,
        direction: ld.animation.direction,
        interval: Math.max(1, Math.min(120, Math.round(ld.animation.interval))),
        transition: Math.max(0, Math.min(60, Math.round(ld.animation.transition ?? 4))),
      }
    : undefined;

  let err = "";
  const ok = ed.st.editLayout((lay) => {
    const targetList = scopeList(lay, ld.scope);
    if (!targetList) { err = "Assign this scene to a valid Room, Floor, or House."; return lay; }
    const sameScope = ld.originScope && JSON.stringify(ld.originScope) === JSON.stringify(ld.scope);
    const existing = ld.editingId && sameScope ? targetList.find((s) => s.id === ld.editingId) : undefined;
    if (targetList.some((s) => s !== existing && s.name === name)) {
      err = `A scene called "${name}" already exists in this target.`;
      return lay;
    }
    if (ld.editingId && ld.originScope && !sameScope) {
      removeSceneFromScope(lay, ld.originScope, ld.editingId);
    }
    if (existing) {
      existing.name = name;
      existing.items = clean;
      if (anim) existing.animation = anim; else delete existing.animation;
    } else {
      let n = targetList.length + 1;
      while (targetList.some((s) => s.id === `scene-${n}`)) n++;
      const next: RoomScene = { id: `scene-${n}`, name, items: clean, ...(anim ? { animation: anim } : {}) };
      targetList.push(next);
    }
    return lay;
  });

  if (err || !ok) {
    ld.error = err || "Could not save scene.";
    ed.requestUpdate();
    return false;
  }
  if (ld.saveToHa && ed.writer?.saveScene) {
    const areaId = ld.scope.kind === "room"
      ? ed.st.layout.floors[ld.scope.floor]?.rooms.find((r) => r.id === (ld.scope as { kind: "room"; floor: string; roomId: string }).roomId)?.area ?? ""
      : "";
    void ed.writer.saveScene({ id: null, name, areaId, items: clean }).catch(() => {});
  }
  stopLightDesignerTimers();
  ed.lightDesigner = null;
  ed.locate = null;
  ed.changed(`Saved light scene "${name}"`);
  return true;
}

/** Parses scope selector string `"house" | "floor:<k>" | "room:<k>:<roomId>"`. */
function encodeScope(s: SceneScope): string {
  if (s.kind === "house") return "house";
  if (s.kind === "floor") return `floor:${s.floor}`;
  return `room:${s.floor}:${s.roomId}`;
}
function decodeScope(raw: string): SceneScope {
  if (raw === "house") return { kind: "house" };
  if (raw.startsWith("floor:")) return { kind: "floor", floor: raw.slice(6) };
  if (raw.startsWith("room:")) {
    const rest = raw.slice(5);
    const sep = rest.indexOf(":");
    if (sep > 0) return { kind: "room", floor: rest.slice(0, sep), roomId: rest.slice(sep + 1) };
  }
  return { kind: "house" };
}

/** Renders the streamlined Light Designer side panel inside Studio. */
export function lightDesignerPanel(ed: FloorplanStudioEditor) {
  const ld = ed.lightDesigner;
  if (!ld?.active) return nothing;
  const layout = ed.st.layout;
  const lightMap = allLayoutLights(layout);
  const itemsArr = [...ld.items.values()];
  const previewColors = customSceneColors({ items: itemsArr });
  const scopeVal = encodeScope(ld.scope);

  // Scenes associated with the currently assigned room (custom + HA/Hue)
  const roomFloor = ld.scope.kind === "room" ? layout.floors[ld.scope.floor] : undefined;
  const scopeRoomId = ld.scope.kind === "room" ? ld.scope.roomId : "";
  const roomIdx = scopeRoomId && roomFloor ? roomFloor.rooms.findIndex((r) => r.id === scopeRoomId) : -1;
  const assignedRoom = roomIdx >= 0 && roomFloor ? roomFloor.rooms[roomIdx] : undefined;
  const roomCustomScenes = assignedRoom?.scenes ?? [];
  const haSceneRows = ed.st.ha?.entities.filter((e) => e.domain === "scene") ?? [];
  const roomHaScenes = assignedRoom
    ? [
        ...(assignedRoom.area ? haSceneRows.filter((e) => e.area === assignedRoom.area) : []),
        ...(assignedRoom.haScenes ?? []).map((id) => haSceneRows.find((e) => e.id === id) ?? { id, name: id }),
      ]
    : [];
  const roomSceneTotal = roomCustomScenes.length + roomHaScenes.length;

  const setAllOn = (on: boolean) => {
    for (const it of ld.items.values()) it.on = on;
    scheduleLivePreview(ed);
    ed.requestUpdate();
  };

  const onPhoto = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const cols = await readImageColours(file, 5);
      if (cols.length) {
        ld.palette = cols;
        applyPaletteToSelected(ed);
      } else {
        ld.error = "Could not extract colours from that image.";
        ed.requestUpdate();
      }
    } catch {
      ld.error = "Could not read that image.";
      ed.requestUpdate();
    }
  };

  return html`<div class="ld-panel" id="lightDesignerPanel">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
      <strong style="font-size:14px">Light Designer</strong>
      <div style="display:flex;align-items:center;gap:6px">
        <div class="ld-pill" role="radiogroup" aria-label="Live preview" title="Send edits to real lights in Home Assistant">
          <label class=${ld.livePreview ? "on" : ""}><input type="radio" name="ldLive" id="ldLiveOn" .checked=${ld.livePreview} @change=${() => { ld.livePreview = true; scheduleLivePreview(ed, true); ed.requestUpdate(); }}>Live</label>
          <label class=${!ld.livePreview ? "on" : ""}><input type="radio" name="ldLive" id="ldLiveOff" .checked=${!ld.livePreview} @change=${() => { ld.livePreview = false; if (ld.backup.length && ed.writer) void restoreScene(ed.writer, ld.backup); ed.requestUpdate(); }}>Off</label>
        </div>
        <button class="btn" id="ldClose" type="button" title="Exit Light Designer" @click=${() => closeLightDesigner(ed, true)}>Done</button>
      </div>
    </div>

    ${ld.error ? html`<p class="hint" style="color:var(--fp-danger);font-weight:600;margin:0">${ld.error}</p>` : nothing}
    ${ld.note ? html`<p class="hint" style="margin:0;font-size:11px">${ld.note}</p>` : nothing}

    <div class="ld-card">
      <div>
        <label for="ldName">Scene name</label>
        <input id="ldName" type="text" placeholder="e.g. Movie Night" style="width:100%;box-sizing:border-box" .value=${live(ld.name)} @input=${(e: Event) => { ld.name = (e.target as HTMLInputElement).value; ld.error = ""; }}>
      </div>
      <div>
        <label for="ldScope">Assigned to</label>
        <select id="ldScope" style="width:100%;box-sizing:border-box" .value=${live(scopeVal)} @change=${(e: Event) => { ld.scope = decodeScope((e.target as HTMLSelectElement).value); ed.requestUpdate(); }}>
          <option value="house" ?selected=${scopeVal === "house"}>House (all floors)</option>
          ${Object.entries(layout.floors).map(([fk, fl]) => html`
            <optgroup label=${fl.title || fk}>
              <option value=${`floor:${fk}`} ?selected=${scopeVal === `floor:${fk}`}>Floor: ${fl.title || fk}</option>
              ${fl.rooms.filter((r) => r.kind !== "zone" && r.kind !== "fill").map((r) => html`
                <option value=${`room:${fk}:${r.id}`} ?selected=${scopeVal === `room:${fk}:${r.id}`}>Room: ${r.name || r.id}</option>
              `)}
            </optgroup>
          `)}
        </select>
      </div>
      ${ed.writer?.saveScene ? html`
        <label class="chk" style="font-size:11px;margin-top:2px" title="Also save as a native Home Assistant scene.* entity for automations and voice assistants">
          <input id="ldSaveHa" type="checkbox" .checked=${ld.saveToHa} @change=${(e: Event) => { ld.saveToHa = (e.target as HTMLInputElement).checked; ed.requestUpdate(); }}> Also save as HA scene
        </label>
      ` : nothing}
    </div>

    ${assignedRoom ? html`
      <details class="ld-sec" id="ldRoomScenes">
        <summary><span>Room scenes · ${assignedRoom.name || assignedRoom.id} (${roomSceneTotal})</span><span>▾</span></summary>
        <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">
          ${roomSceneTotal === 0 ? html`<span class="hint" style="margin:0;font-size:11px">No scenes in this room yet.</span>` : nothing}
          ${ed.writer && ld.scope.kind === "room" && ld.scope.floor === ed.st.floor && roomIdx >= 0 && roomHaScenes.length > 1
            ? html`<button type="button" class="btn" id="ldConvAllHue" style="font-size:11px;padding:3px 6px" @click=${() => void convertAllHueScenesToHa(ed, roomIdx, roomHaScenes)}>Convert all (${roomHaScenes.length}) → HA</button>`
            : nothing}
          ${roomCustomScenes.map((sc) => {
            const cols = customSceneColors(sc as unknown as Record<string, unknown>);
            return html`<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 6px;border:1px solid var(--fp-idle);border-radius:6px">
              <span style="display:inline-flex;align-items:center;gap:4px;min-width:0;flex:1">
                ${cols.length ? html`<span style="display:inline-flex;gap:2px;flex:none">${cols.map((col) => html`<span style="width:8px;height:8px;border-radius:50%;background:${col}"></span>`)}</span>` : nothing}
                <span style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${sc.name}${sc.animation?.enabled ? " ↻" : ""}</span>
              </span>
              <button type="button" class="btn" style="font-size:11px;padding:2px 6px" @click=${() => openLightDesigner(ed, { scope: ld.scope, scene: sc })}>Edit</button>
            </div>`;
          })}
          ${roomHaScenes.map((hs) => html`<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 6px;border:1px dashed var(--fp-idle);border-radius:6px">
            <span style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1">${hs.name}</span>
            <span style="display:inline-flex;align-items:center;gap:4px;flex:none">
              <small class="tag">HA</small>
              ${ed.writer && ld.scope.kind === "room" && ld.scope.floor === ed.st.floor && roomIdx >= 0
                ? html`<button type="button" class="btn" style="font-size:11px;padding:2px 6px" title="Convert Hue scene to an editable HA scene" @click=${() => void convertHueSceneToHa(ed, roomIdx, hs.id, hs.name)}>→ HA</button>`
                : nothing}
            </span>
          </div>`)}
        </div>
      </details>
    ` : nothing}

    <div class="ld-card">
      <div class="ld-hd">
        <span>All selected (${itemsArr.length})</span>
        <span style="display:inline-flex;align-items:center;gap:4px">
          ${previewColors.length ? html`<span style="display:inline-flex;gap:2px">${previewColors.map((c) => html`<span style="width:9px;height:9px;border-radius:50%;background:${c};border:1px solid rgba(255,255,255,.35)"></span>`)}</span>` : nothing}
          <button type="button" class="btn" style="font-size:11px;padding:1px 6px" ?disabled=${!itemsArr.length} @click=${() => setAllOn(true)}>All on</button>
          <button type="button" class="btn" style="font-size:11px;padding:1px 6px" ?disabled=${!itemsArr.length} @click=${() => setAllOn(false)}>All off</button>
        </span>
      </div>
      <div style="display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:6px;font-size:11px">
        <label for="ldGlobalBri" style="margin:0">Bri</label>
        <input id="ldGlobalBri" type="range" min="1" max="100" .value=${live(String(ld.globalBrightness))} @input=${(e: Event) => { ld.globalBrightness = Number((e.target as HTMLInputElement).value); applyGlobal(ed, { brightness: ld.globalBrightness }); }}>
        <span>${ld.globalBrightness}%</span>
      </div>
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
        <input id="ldGlobalCol" type="color" title="Colour for all selected lights" style="width:28px;height:22px;padding:0" .value=${live(ld.globalHex)} @input=${(e: Event) => { ld.globalHex = (e.target as HTMLInputElement).value; applyGlobal(ed, { hs: hexToHs(ld.globalHex) }); }}>
        ${COLOR_SWATCHES.map(([lbl, hex]) => html`<button class="sw" type="button" title=${lbl} style="background:${hex}" @click=${() => { ld.globalHex = hex; applyGlobal(ed, { hs: hexToHs(hex) }); }}></button>`)}
      </div>
      <div class="row" style="gap:4px">
        ${WHITE_PRESETS.map(([lbl, k, hex]) => html`<button class="btn" type="button" style="flex:1;padding:2px 4px;font-size:11px;border-bottom:3px solid ${hex}" title=${`${lbl} (${k} K)`} @click=${() => { ld.globalKelvin = k; applyGlobal(ed, { kelvin: k }); }}>${lbl}</button>`)}
      </div>
      <div style="display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:6px;font-size:11px">
        <label for="ldGlobalK" style="margin:0">White</label>
        <input id="ldGlobalK" type="range" min="2000" max="6500" step="100" .value=${live(String(ld.globalKelvin))} @input=${(e: Event) => { ld.globalKelvin = Number((e.target as HTMLInputElement).value); applyGlobal(ed, { kelvin: ld.globalKelvin }); }}>
        <span>${ld.globalKelvin} K</span>
      </div>
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding-top:4px;border-top:1px solid color-mix(in srgb,var(--fp-idle) 40%,transparent)">
        <label class="btn" for="ldPhoto" style="font-size:11px;padding:2px 6px;margin:0;cursor:pointer" title="Extract dominant colours from a picture">From picture…</label>
        <input id="ldPhoto" type="file" accept="image/*" style="display:none" @change=${onPhoto}>
        ${ld.palette.map((hex) => html`<span style="width:14px;height:14px;border-radius:3px;background:${hex};border:1px solid rgba(255,255,255,.35)" title=${hex}></span>`)}
        <button class="btn" id="ldApplyPal" type="button" style="font-size:11px;padding:2px 6px;margin-left:auto" ?disabled=${!itemsArr.length} @click=${() => applyPaletteToSelected(ed)}>Apply</button>
      </div>
    </div>

    <details class="ld-sec" ?open=${ld.animation.enabled}>
      <summary><span>Animation ${ld.animation.enabled ? `(${ld.animation.direction.toUpperCase()} · ${ld.animation.interval}s)` : "(off)"}</span><span>▾</span></summary>
      <div style="margin-top:6px">
        <label class="chk" title="Fade and rotate colours between lights in the list">
          <input id="ldAnimOn" type="checkbox" .checked=${ld.animation.enabled} @change=${(e: Event) => { ld.animation.enabled = (e.target as HTMLInputElement).checked; if (!ld.animation.enabled && ld.animPlaying) toggleAnimPreview(ed); ed.requestUpdate(); }}>
          Animated colour rotation
        </label>
        ${ld.animation.enabled ? html`
          <div class="grid2" style="margin-top:4px">
            <div>
              <label for="ldAnimDir">direction</label>
              <select id="ldAnimDir" .value=${live(ld.animation.direction)} @change=${(e: Event) => { ld.animation.direction = (e.target as HTMLSelectElement).value === "ccw" ? "ccw" : "cw"; ed.requestUpdate(); }}>
                <option value="cw" ?selected=${ld.animation.direction === "cw"}>Clockwise (CW)</option>
                <option value="ccw" ?selected=${ld.animation.direction === "ccw"}>Counter-CW (CCW)</option>
              </select>
            </div>
            <div>
              <label for="ldAnimInt">interval (s)</label>
              <input id="ldAnimInt" type="number" min="1" max="120" .value=${live(String(ld.animation.interval))} @change=${(e: Event) => { ld.animation.interval = Math.max(1, Math.min(120, Math.round(Number((e.target as HTMLInputElement).value) || 6))); ed.requestUpdate(); }}>
            </div>
          </div>
          <div class="row" style="margin-top:6px">
            <button class="btn" id="ldAnimPlay" type="button" ?disabled=${itemsArr.length < 2} @click=${() => toggleAnimPreview(ed)}>${ld.animPlaying ? "Stop animation" : "Preview animation"}</button>
          </div>
        ` : nothing}
      </div>
    </details>

    <div>
      <div class="ld-hd" style="margin-bottom:5px">
        <span>Selected lights (${itemsArr.length})</span>
        <span style="display:inline-flex;align-items:center;gap:4px">
          <button type="button" class="btn" id="ldSelFloor" style="font-size:10px;padding:1px 5px" title="Select all lights on this floor" @click=${() => addDesignerLights(ed, ed.st.f.devices.filter((d) => d.type === "light" && d.entity).map((d) => d.entity))}>All on floor</button>
          <button type="button" class="btn" id="ldClearSel" style="font-size:10px;padding:1px 5px" ?disabled=${!itemsArr.length} title="Deselect all lights" @click=${() => { ld.items.clear(); ld.focusedEntity = null; ed.requestUpdate(); }}>Clear</button>
        </span>
      </div>
      ${itemsArr.length === 0
        ? html`<p class="hint" style="margin:0">Click lights on the map to select/deselect, drag a box, or click a room.</p>`
        : itemsArr.map((it, idx) => {
            const meta = lightMap.get(it.entity);
            const label = meta?.name ?? it.entity;
            const focused = ld.focusedEntity === it.entity;
            const curHex = Array.isArray(it.hs) ? hsToHex(it.hs[0], it.hs[1]) : "#ffb469";
            const curSat = Array.isArray(it.hs) ? Math.round(it.hs[1]) : 0;
            const curBri = it.brightness ?? 80;
            return html`<div class=${`ld-row${focused ? " focused" : ""}`} data-ld-ent=${it.entity}>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:5px">
                <button type="button" class="btn" style="flex:1;min-width:0;text-align:left;padding:2px 4px;display:flex;align-items:center;gap:5px;border:0;background:transparent" title="Focus on map and pulse light twice" @click=${() => focusAndPulseLight(ed, it.entity)}>
                  <span style="width:10px;height:10px;border-radius:50%;flex:none;background:${itemCssColor(it)};border:1px solid rgba(255,255,255,.45)"></span>
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600">${label}</span>
                  ${focused ? html`<span class="ld-badge">Focused</span>` : nothing}
                </button>
                <input type="checkbox" title="Light on/off in scene" .checked=${it.on} @change=${(e: Event) => { it.on = (e.target as HTMLInputElement).checked; scheduleLivePreview(ed); ed.requestUpdate(); }}>
                <button type="button" class="btn warn" id=${`ldRm-${idx}`} title="Remove light from scene" aria-label=${`Remove ${label}`} style="width:22px;height:22px;min-width:22px;padding:0;border-radius:50%;font-weight:700;line-height:1" @click=${() => { ld.items.delete(it.entity); if (ld.focusedEntity === it.entity) ld.focusedEntity = ld.items.keys().next().value ?? null; ed.requestUpdate(); }}>&minus;</button>
              </div>
              ${it.on ? html`
                <div style="display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:4px;margin-top:4px;font-size:11px">
                  <span>Bri</span>
                  <input type="range" min="1" max="100" .value=${live(String(curBri))} @input=${(e: Event) => { it.brightness = Number((e.target as HTMLInputElement).value); scheduleLivePreview(ed); ed.requestUpdate(); }}>
                  <span>${curBri}%</span>
                  <span>Sat</span>
                  <input type="range" min="0" max="100" .value=${live(String(curSat))} @input=${(e: Event) => { const sat = Number((e.target as HTMLInputElement).value); const hue = Array.isArray(it.hs) ? it.hs[0] : hexToHs(curHex)[0]; it.hs = [hue, sat]; delete it.kelvin; scheduleLivePreview(ed); ed.requestUpdate(); }}>
                  <span>${curSat}%</span>
                  <span>Col</span>
                  <div style="display:flex;align-items:center;gap:4px;grid-column:span 2">
                    <input type="color" style="height:20px;width:32px;padding:0" .value=${live(curHex)} @input=${(e: Event) => { it.hs = hexToHs((e.target as HTMLInputElement).value); delete it.kelvin; scheduleLivePreview(ed); ed.requestUpdate(); }}>
                    ${WHITE_PRESETS.slice(0, 3).map(([wl, wk, whex]) => html`<button type="button" class="btn" style="padding:1px 5px;font-size:10px;border-bottom:2px solid ${whex}" title=${`${wl} (${wk} K)`} @click=${() => { it.kelvin = wk; delete it.hs; scheduleLivePreview(ed); ed.requestUpdate(); }}>${wl[0]}</button>`)}
                  </div>
                </div>
              ` : nothing}
            </div>`;
          })}
    </div>

    <div class="ld-footer">
      <button class="btn primary" id="ldSave" type="button" style="flex:1" @click=${() => saveLightDesignerScene(ed)}>Save scene</button>
      <button class="btn" id="ldCancel" type="button" @click=${() => closeLightDesigner(ed, true)}>Cancel</button>
    </div>
  </div>`;
}

/** Projects Light Designer selection & focus states onto the 2D SVG overlay (distinct unselected, selected, and focused visuals). */
export function lightDesignerOverlay(ed: FloorplanStudioEditor, k: number): string {
  const ld = ed.lightDesigner;
  if (!ld?.active) return "";
  const f = ed.st.f;
  const out: string[] = [];
  f.devices.forEach((d) => {
    if (d.type !== "light" || !d.entity || !("x" in d)) return;
    const it = ld.items.get(d.entity);
    if (!it) {
      // Unselected light: muted dim scrim + faint dashed ring so selected lights pop clearly
      out.push(`<circle pointer-events="none" class="ld-unsel" cx="${d.x}" cy="${d.y}" r="${17 * k}" fill="rgba(15,23,42,0.48)" stroke="rgba(148,163,184,0.45)" stroke-width="${1.5 * k}" stroke-dasharray="${3 * k} ${3 * k}"/>`);
      return;
    }
    const focused = ld.focusedEntity === d.entity;
    const col = itemCssColor(it);
    // Selected light: crisp glowing circle around the 20%-bigger icon
    out.push(`<circle pointer-events="none" class="ld-sel" cx="${d.x}" cy="${d.y}" r="${21 * k}" fill="none" stroke="#38bdf8" stroke-opacity="0.92" stroke-width="${3.2 * k}"/>`);
    out.push(`<circle pointer-events="none" cx="${d.x}" cy="${d.y}" r="${18 * k}" fill="none" stroke="${col}" stroke-width="${2.2 * k}"/>`);
    if (focused) {
      // Focused light: unmistakable gold double halo + beacon
      out.push(`<circle pointer-events="none" class="ld-focused" cx="${d.x}" cy="${d.y}" r="${28 * k}" fill="rgba(250,204,21,0.14)" stroke="#facc15" stroke-width="${3 * k}" stroke-dasharray="${6 * k} ${3 * k}"/>`);
    }
  });
  return out.join("");
}

/** Returns all light entities on `f` whose point falls inside the screen-space marquee rectangle. */
export function lightsInBox(f: Floor, a: Pt, b: Pt): string[] {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const out: string[] = [];
  for (const d of f.devices) {
    if (d.type === "light" && d.entity && "x" in d && d.x >= x0 && d.x <= x1 && d.y >= y0 && d.y <= y1) {
      if (!out.includes(d.entity)) out.push(d.entity);
    }
  }
  return out;
}

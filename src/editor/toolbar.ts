import { css, html, nothing } from "lit";
import { mdiCubeOutline, mdiHelpCircleOutline, mdiRedo, mdiUndo } from "@mdi/js";
import { live } from "./live-keep";
import { CAM_POS, CAM_SIZES, DETAIL_LABELS, DETAIL_MODES, HEAT_KINDS, floorAbove, floorBelow, UI_ICONS, UNLINKED_TYPES, WALL_KINDS, layersSummary } from "../core";
import type { HaData } from "../core";
import { FURNITURE_LABELS, furnitureMenu } from "./furniture-menu";
import "../card/search-box";
import { TYPE_LABELS, WALL_LABELS, typeMenu } from "./panels";
import { DEFAULT_DETAIL, GRID_VALUES, THEME_VALUES, isBlank, type EditorState } from "./state";
import type { SearchEntry } from "../core/search";
import { MENU_KEYS, chordLabel } from "./guide";
import { actionIconPath, type CustomAction } from "./custom-actions";
import { STUDIO_LANGS, type StudioKey } from "./i18n";
import type { FloorplanStudioEditor } from "./editor-app";

/** The toolbar's own styles: the bar, its menus and submenus, the Lock plan pill, the search box slot. */
export const toolbarCss = css`
    .bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 0}
    .bico{width:16px;height:16px;display:inline-block;background:currentColor;-webkit-mask:var(--lk) center/contain no-repeat;mask:var(--lk) center/contain no-repeat}
    .bico-sm{width:14px;height:14px;vertical-align:-2px;margin-right:5px}
    .north-dial{position:relative;width:44px;height:44px;display:block}
    .north-dial>span{position:absolute;inset:0;background:currentColor;-webkit-mask:var(--lk) center/contain no-repeat;mask:var(--lk) center/contain no-repeat}
    .north-dial>.north-red{background:var(--fp-danger,#e44848)}
    .btn-ico{display:inline-flex;align-items:center;justify-content:center;padding:4px 7px;min-width:28px;min-height:28px}
    /* S8.10: the floor chips stay left (in normal flow, no longer followed by a .grow spacer — that span's own
       zero flex-basis let the menu cluster after it wrap onto a line of its own with nothing to push it right,
       "floating in the middle", the maintainer's original report). Everything else — status, Filter through File,
       Help, Undo/Redo — is one flex item that wraps its OWN contents (never the floor chips) when the toolbar is
       too narrow, each wrapped row right-aligned in turn (justify-content, since a wrapped row may start with any
       of its items, not always the same one an auto-margin child could anchor). */
    /* S8.10: flex:1 1 0 (not margin-left:auto on a shrink-to-fit box) so this fills whatever room is left on its
       own line, a plain size the outer .bar resolves once. A shrink-to-fit width instead left a flex item that is
       itself flex-wrap ambiguous — Chromium settled on two different equilibrium widths (668px and 740px) for the
       same content depending on what triggered the last layout pass, so the toolbar's height (one row or two) and
       right cluster's own wrapping flipped on a reflow that had nothing to do with its content, such as a status
       message changing. min-width:0 lets it shrink below its content's natural width instead of overflowing. */
    .bar-right{flex:1 1 0%;min-width:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-end}
    /* S8.10 follow-up: below this width the cluster can no longer fit beside the floor chips on one line without
       squeezing itself down to a narrow column (min-width:0 lets it shrink that far). A fixed flex-basis forces it
       onto its own full-width row instead — a plain value the outer .bar resolves once, not a shrink-to-fit result,
       so it carries none of the width-instability risk the .bar-right rule above already had to design around. */
    @media (max-width:768px){.bar-right{flex-basis:100%}}
    /* S8.10 follow-up (Opus review): Undo and Redo as a single flex item of .bar-right, nowrap inside it, so a
       wrap ever carries the whole pair to the next row together, never splitting them. */
    .btnpair{display:flex;flex-wrap:nowrap;gap:6px}
    .menu{position:relative}
    .menu>summary{list-style:none;display:inline-block}
    .menu>summary::-webkit-details-marker{display:none}
    .menu>summary::after{content:" \\25BE"}
    /* z-index above the floating panels (Device colours, Install code: 30): a menu just opened is on top, wherever the
       toolbar puts it. S7.2 moved the menus left to make room for the status line, onto the centred panels. */
    /* S8.10 follow-up (Opus review): right:0 anchors the box to its OWN button (.menu is its containing block), not
       to the viewport. A button in the middle of the toolbar (View, Edit, Filter) can carry a box wide enough to run
       off the left edge — onMenuToggle below clamps it back on open. max-width is a plain backstop so a box can
       never exceed the viewport even before that clamp runs. */
    .box{max-height:75vh;overflow:auto;position:absolute;right:0;top:calc(100% + 4px);z-index:40;min-width:210px;max-width:calc(100vw - 16px);display:flex;flex-direction:column;gap:6px;padding:6px;background:var(--fp-bg);border:1px solid var(--fp-idle);border-radius:4px}
    .box .btn,.box .chip,.box select{width:100%;text-align:left}
    .sub{display:flex;flex-direction:column;gap:6px}
    .sub>summary{list-style:none;display:inline-block}
    .sub>summary::-webkit-details-marker{display:none}
    .sub>summary::after{content:" \\25B8"}
    .sub>.btn:not(summary){padding-left:20px}
    .rotrow{display:flex;flex-wrap:wrap;gap:6px} .rotrow>span{width:100%} .box .rotrow .btn{width:auto;flex:1;text-align:center}
    #snap.rotrow .chip{width:calc(50% - 3px);text-align:center}
    /* S26.18: a key at the right edge of its item. In a menu the button is a full-width row, so the key is pushed to the far
       edge; in the bar the button is as wide as its label and the key follows it. */
    .keyed{display:inline-flex;align-items:baseline;gap:10px}
    .box .keyed{display:flex}
    .kbd{margin-left:auto;padding-left:6px;font:600 .8em ui-monospace,monospace;opacity:.85;white-space:nowrap}
    .viewform{display:flex;flex-direction:column;gap:4px;padding-left:20px}
    .viewform input{width:100%;box-sizing:border-box}
    .layers-note{font-size:.85em;max-width:16em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .bar-search{flex:0 1 260px;min-width:160px}
    /* S7.2: the status line sits in the toolbar. A long message is cut with an ellipsis (the full text is in
       title) and never wraps the toolbar. */
    /* S8.10 follow-up: status is the cluster's first item, no flex-grow and no fixed flex-basis reserving space
       for it — a basis of 12em always held that much room even for "Ready", leaving an empty gap before Help.
       flex-basis:auto sizes the box to its own text, so there is no reserved space anywhere in the cluster; growing
       or shrinking that text changes only status's own left edge (justify-content:flex-end on .bar-right anchors
       the packed block's right edge, and every item after status keeps a fixed distance from that right edge, so
       Filter's x never moves when the status text changes — see the "moves no button" acceptance test). max-width
       still caps an extreme message so text-overflow:ellipsis clips it instead of ever forcing a wrap. */
    /* S26.19: the plan lock is the normal state, so it is quiet: a pill with a drawn lock, ink-filled when locked like any
       pressed button, the warning colour only under the pointer. The checkbox stays in the page (tests and screen readers
       reach it) but draws nothing of its own. */
    .lockplan{position:relative;display:inline-flex;align-items:center;gap:6px;margin:0;padding:3px 10px;border:1px solid var(--fp-idle);border-radius:999px;font-size:.9em;font-weight:600;background:transparent;color:inherit;white-space:nowrap;cursor:pointer}
    .lockplan .lk{flex:none;width:14px;height:14px;background:currentColor;-webkit-mask:var(--lk) center/contain no-repeat;mask:var(--lk) center/contain no-repeat}
    .lockplan>input{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;opacity:0;cursor:pointer}
    .lockplan.on{background:var(--fp-ink);border-color:var(--fp-ink);color:var(--fp-bg)}
    .lockplan:hover{background:var(--fp-warn);border-color:var(--fp-warn);color:var(--fp-on-light)}
    .lockplan:has(>input:focus-visible){outline:2px solid var(--fp-primary);outline-offset:2px}
    /* S46: keep the toolbar on one row at 1024px wide by tightening gaps, padding, and search width. */
    @media (max-width:1120px) and (min-width:769px){
      .bar,.bar-right{gap:4px}
      .bar-search{flex:0 1 140px;min-width:100px}
      .bar .btn,.bar .chip{padding:4px 6px;font-size:.92em}
      .lockplan{padding:3px 7px;gap:4px;font-size:.86em}
    }
`;


/** What each theme is called on its chip. `ha` says what it does rather than what it is. */
const HEAT_LABELS: Record<(typeof HEAT_KINDS)[number], string> = { off: "Off", temperature: "Temperature", humidity: "Humidity", presence: "Presence" };
const STUDIO_HEAT_KINDS = HEAT_KINDS.filter((k) => k !== "presence");
const THEME_LABELS: Record<(typeof THEME_VALUES)[number], string> = {
  home: "Home", blueprint: "Blueprint", midnight: "Midnight", light: "Light", slate: "Light Gray", terminal: "Terminal", solarized: "Solarized", ha: "Home Assistant",
  coffee: "Coffee", "a-team": "A-Team", space: "Space", cyberpunk: "Cyberpunk", "carpenter-brut": "Carpenter Brut", "beach-house": "Beach House",
};

/** The HA groups with a member on this floor, and the one chosen (it dims every other device). */
export function floorGroups(st: EditorState): { groups: HaData["entities"]; activeGroup: HaData["entities"][number] | undefined } {
  const ha = st.ha;
  const floorEntities = new Set(st.f.devices.map((d) => d.entity).filter((e) => e));
  const groups = ha ? ha.entities.filter((e) => e.domain === "group" && (e.members ?? []).some((m) => floorEntities.has(m))) : [];
  return { groups, activeGroup: st.activeGroup ? groups.find((g) => g.id === st.activeGroup) : undefined };
}

/** S4.6: a group's kind (light or motion) read off its first member's domain, to offer "Turns on..." only for a motion group. */
const groupKindOf = (g: { members?: string[] }) => (g.members ?? [])[0]?.split(".")[0] === "binary_sensor" ? "motion" as const : (g.members ?? [])[0]?.split(".")[0] === "light" ? "light" as const : undefined;

export { FURNITURE_LABELS, FURNITURE_AREAS, furnitureMenu } from "./furniture-menu";

/** S26.17: opening a submenu closes the ones beside it, so a menu never grows past what one submenu needs. */
const onSubToggle = (ev: Event) => {
  const d = ev.currentTarget as HTMLDetailsElement;
  if (!d.open) return;
  d.parentElement?.querySelectorAll<HTMLDetailsElement>(":scope > details.sub[open]").forEach((o) => { if (o !== d) o.open = false; });
};
/** The unlinked device types as buttons: the popular ones, a rule, the rest A to Z (the order the select had). */
function unlinkedItems(h: FloorplanStudioEditor) {
  const { popular, rest } = typeMenu(TYPE_LABELS.filter(([t]) => (UNLINKED_TYPES as readonly string[]).includes(t)));
  const item = ([t, label]: [(typeof TYPE_LABELS)[number][0], string]) => html`<button class="btn" id=${`addUnlDev-${t}`} @click=${() => { h.addUnlinked(t); h.closeMenus(); }}>${label}</button>`;
  return html`${popular.map(item)}${popular.length && rest.length ? html`<div class="sep"></div>` : nothing}${rest.map(item)}`;
}
/** One submenu: a summary and its items. */
const sub = (id: string, label: unknown, items: unknown) => html`<details class="sub" id=${id} @toggle=${onSubToggle}><summary class="btn">${label}</summary>${items}</details>`;

/** S26.17: the box never runs past the bottom of the window: it takes the room below its button, and scrolls past that. */
const fitBox = (ev: Event) => {
  const d = ev.currentTarget as HTMLDetailsElement;
  const box = d.querySelector<HTMLElement>(":scope > .box");
  if (!box) return;
  if (!d.open) { box.style.maxHeight = ""; return; }
  const cs = getComputedStyle(box), frame = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((n, k) => n + (parseFloat(cs[k as "paddingTop"]) || 0), 0); // max-height is the content box
  const room = Math.floor(window.innerHeight - box.getBoundingClientRect().top - 8 - frame);
  box.style.maxHeight = `min(75vh, ${Math.max(60, room)}px)`;
};

/** The toolbar template (floor chips, search, the Add/Floors/View/Edit/File menus, Help, Undo/Redo). Handlers stay on the host `h`. */
/** An icon drawn as a CSS mask, not as an inline <svg>: the plan must stay the first <svg> of the editor's shadow root, which
 * tests and helpers rely on. The path is one of our own constants, so the data URI needs no further escaping. */
const maskOf = (d: string) => `--lk:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${d}'/></svg>`)}")`;

/** S33.7: View, Saved views. Save current view (a name and Open in), then one item per view of the floor on show: a click shows it, a right-click (or the menu key) opens Rename and Delete. Names are data and go in as text. */
function viewsSub(h: FloorplanStudioEditor) {
  const st = h.st, form = h.viewForm, mine = st.savedViews.filter((v) => v.floor === st.floor);
  const T = (k: StudioKey) => h.te(k);
  const closed = (ev: Event) => { onSubToggle(ev); if (!(ev.currentTarget as HTMLDetailsElement).open) h.resetViews(); };
  const current = h.viewMenu ? st.savedViews.find((v) => v.id === h.viewMenu!.id) : undefined;
  return html`<details class="sub" id="viewsSub" @toggle=${closed}><summary class="btn">${T("Saved views")}</summary>
    <button class="btn keep" id="saveView" title="Keep the floor, the turn and the zoom on show as a view every card offers" @click=${() => void h.startSaveView()}>${T("Save current view…")}</button>
    ${form ? html`<div class="viewform">
      <label for="viewName">${form.rename ? "Rename view" : "Name of the view"}</label>
      <input id="viewName" type="text" maxlength="60" autocomplete="off" .value=${form.rename ? st.savedViews.find((v) => v.id === form.rename)?.name ?? "" : ""} @keydown=${h.onViewFormKey}>
      ${form.rename ? nothing : html`<label for="viewMode">Open in</label>
      <select id="viewMode" @keydown=${h.onViewFormKey}><option value="">Viewer's choice</option><option value="2d">2D</option><option value="2.5d">2.5D</option><option value="3d">3D</option></select>`}
      <div class="rotrow"><button class="btn keep" id="viewOk" @click=${() => h.submitViewForm()}>${form.rename ? T("Rename") : T("Save")}</button><button class="btn keep" id="viewCancel" @click=${() => { h.viewForm = null; h.requestUpdate(); }}>${T("Cancel")}</button></div>
    </div>` : nothing}
    ${mine.map((v) => html`<button class="btn" data-view=${v.id} title=${`Show this view${v.mode ? `, opening in ${v.mode.toUpperCase()}` : ""}. Right-click to rename or delete`} @click=${() => h.applyView(v.id)} @contextmenu=${(e: MouseEvent) => h.openViewMenu(e, v.id)}>${v.name}</button>`)}
    ${mine.length ? nothing : html`<span class="grp" id="viewsNone">No saved views on this floor</span>`}
    ${current ? html`<div class="ctxmenu" id="viewCtx" role="menu" style=${`left:${h.viewMenu!.x}px;top:${h.viewMenu!.y}px`}>
      <button class="btn keep" id="viewRename" role="menuitem" @click=${() => h.renameViewFromMenu()}>${T("Rename")}…</button>
      <button class="btn keep danger" id="viewDelete" role="menuitem" @click=${() => h.deleteViewFromMenu()}>${T("Delete")}</button>
    </div>` : nothing}
  </details>`;
}

const NORTH_BASE_MASK = `--lk:url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'><circle cx='22' cy='22' r='20' fill='none' stroke='black' stroke-width='1.5'/><path d='M22 39L28 26L22 23L16 26Z' fill='black'/></svg>")}")`;
const NORTH_RED_MASK = `--lk:url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'><path d='M22 4L29 24L22 21L15 24Z' fill='black'/></svg>")}")`;

function northControl(h: FloorplanStudioEditor) {
  const st = h.st;
  function preview(input: HTMLInputElement, deg: number) {
    const needle = input.parentElement!.querySelector<HTMLElement>(".north-dial")!;
    needle.style.transform = `rotate(${deg}deg)`;
  }
  function commit(input: HTMLInputElement) {
    if (st.setNorth(input.valueAsNumber)) h.changed();
    else if (st.planLocked) h.refused();
    input.value = String(st.layout.north);
    preview(input, st.layout.north);
  }
  function drag(e: PointerEvent) {
    const dial = e.currentTarget as HTMLDivElement;
    if (e.type === "pointerdown" && e.button === 0 && e.isPrimary) dial.setPointerCapture(e.pointerId);
    if (!dial.hasPointerCapture(e.pointerId)) return;
    const input = dial.parentElement!.querySelector("input")!;
    const b = dial.getBoundingClientRect();
    const x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2;
    if (e.type === "pointercancel") input.value = String(st.layout.north);
    else if (Math.hypot(x, y) > 3) {
      input.value = String((Math.round(Math.atan2(x, -y) * 1800 / Math.PI) + 3600) % 3600 / 10);
    }
    preview(input, input.valueAsNumber);
    if (e.type === "pointerup") commit(input);
  }
  return html`<div class="grp keep" style="display:flex;align-items:center;gap:6px">
    <label for="north">${h.te("North")} (°)</label>
    <input id="north" type="number" min="0" max="359.9" step="0.1" style="width:5em"
      .value=${String(st.layout.north)}
      @input=${(e: Event) => {
        const input = e.currentTarget as HTMLInputElement;
        preview(input, input.validity.valid && input.value ? input.valueAsNumber : st.layout.north);
      }}
      @change=${(e: Event) => commit(e.currentTarget as HTMLInputElement)}>
    <div aria-hidden="true" style="touch-action:none;cursor:grab;line-height:0"
      @pointerdown=${drag} @pointermove=${drag} @pointerup=${drag} @pointercancel=${drag}>
      <span class="north-dial" style="transform:rotate(${st.layout.north}deg)">
        <span style=${NORTH_BASE_MASK}></span>
        <span class="north-red" style=${NORTH_RED_MASK}></span>
      </span>
    </div>
  </div>`;
}

export function toolbarView(h: FloorplanStudioEditor, entries: SearchEntry[]) {
  const st = h.st, ha = st.ha;
  const T = (k: StudioKey) => h.te(k);
  const { groups, activeGroup } = floorGroups(st);
  const floorKeys = Object.keys(st.layout.floors);
  const hiddenNote = layersSummary(st.hidden);
  const pressed = (b: boolean) => (b ? "true" : "false");
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const kbd = (chord: string) => html`<span class="kbd">${chordLabel(chord, mac)}</span>`;
  const langLabel = STUDIO_LANGS.find(([code]) => code === h.langPref)?.[1] ?? h.langPref;
  return html`
      <div class="bar">
        ${Object.entries(st.layout.floors).map(([name, fl]) => html`<button class="chip" data-f=${name} aria-pressed=${pressed(name === st.floor)} @click=${() => h.setFloor(name)}>${fl.title || name}</button>`)}
        ${h.addingFloor
          ? html`<input id="newFloor" type="text" aria-label="Title of the new floor" placeholder="Floor title" @keydown=${h.onNewFloorKey} @blur=${() => { if (document.hasFocus()) h.addingFloor = false; }}>`
          : nothing}
        <fp-search id="search" class="bar-search" .entries=${entries} label="Search or run a command" placeholder=${`Search or run a command ${mac ? "⌘K" : "Ctrl+K"}`} @fp-pick=${h.onSearchPick}></fp-search>
        <div class="bar-right">
        <!-- S8.10 follow-up: status is the cluster's first item; growing it moves only its own left edge, never
             a button after it (see .status's own comment above). -->
        <label class="lockplan ${st.planLocked ? "on" : ""}" title=${st.planLocked ? "The plan is locked: walls, rooms, doors, windows, stairs and furniture stay as they are. Click to unlock it. Devices and objects can still be added, moved and removed" : "The plan is editable. Click to lock it: walls, rooms, doors, windows, stairs and furniture then stay as they are"}><input type="checkbox" id="fixPlan" aria-label="Lock plan" .checked=${live(st.planLocked)} @change=${(e: Event) => h.setPlanLocked((e.target as HTMLInputElement).checked)}><span class="lk" aria-hidden="true" style=${maskOf(st.planLocked ? UI_ICONS.lock : UI_ICONS.lockOpen)}></span><span>${st.planLocked ? T("Plan locked") : T("Plan editable")}</span></label>
        <button class="chip btn-ico" id="btn3d" aria-pressed=${pressed(h.open3d)} aria-label=${h.open3d ? "Switch to 2D plan" : "Switch to 3D view"} title=${h.open3d ? "Switch to 2D plan" : "Switch to 3D view"} @click=${() => h.toggle3d()}><span class="bico" aria-hidden="true" style=${maskOf(mdiCubeOutline)}></span></button>
        <button class="chip" id="btnLightDesigner" aria-pressed=${pressed(Boolean(h.lightDesigner?.active))} title="Light Designer mode: select lights in 2D or 3D to design static or animated light scenes" @click=${() => h.toggleLightDesigner()}>${T("Light Designer")}</button>
        ${hiddenNote ? html`<button class="btn layers-note" id="layersNote" title="Open the Layers tab" @click=${h.openLayers}>${hiddenNote}</button>` : nothing}
        <details class="menu" id="mAdd" @toggle=${(e: Event) => { h.onMenuToggle(e); fitBox(e); }}><summary class="btn">${T("Add")}</summary><div class="box">
          <details class="sub" id="addOpenings" @toggle=${onSubToggle}><summary class="btn">${T("Openings")}</summary>
            <button class="btn" id="addDoor" @click=${() => h.addDoor("door", 90)}>${T("Door")}</button>
            <button class="btn" id="addOpenDoor" title="A doorway in a wall, with nothing drawn in it. Unlike Opening it can have a name and sensors" @click=${() => h.addDoor("open", 90)}>${T("Open doorway")}</button>
            <button class="btn" id="addWin" @click=${() => h.addDoor("window", 120)}>${T("Window")}</button>
            <button class="btn" id="addSlit" title="A window 60 cm high, from the ceiling down" @click=${() => h.addDoor("slit", 120)}>${T("Slit window")}</button>
            <button class="btn" id="addGap" title="A gap in a wall: the wall is not drawn there" @click=${() => h.addOpeningGap()}>${T("Opening")}</button>
            <button class="btn" id="drawOpening" @click=${() => h.startDraw("opening")}>${T("Draw opening")}</button>
          </details>
          <details class="sub" id="addWallSub" @toggle=${onSubToggle}><summary class="btn">${T("Wall")}</summary>
            ${WALL_KINDS.map((k) => html`<button class="btn" id=${`addWall-${k}`} @click=${() => h.addWall(k)}>${WALL_LABELS[k]}</button>`)}
            <details class="sub" id="drawWallSub" @toggle=${onSubToggle}><summary class="btn">${T("Draw")}</summary>
              ${WALL_KINDS.map((k) => html`<button class="btn" id=${`drawWall-${k}`} @click=${() => h.startDraw("wall", k)}>${WALL_LABELS[k]}</button>`)}
            </details>
          </details>
          <details class="sub" id="addAreas" @toggle=${onSubToggle}><summary class="btn">${T("Areas")}</summary>
            <button class="btn" id="addStr" @click=${() => h.addStructure()}>${T("Structure")}</button>
            <button class="btn" id="addZone" @click=${() => h.addArea("zone")}>${T("Zone")}</button>
            <button class="btn" id="addStairs" @click=${() => h.addStairs()}>${T("Stairs")}</button>
            <button class="btn" id="drawRoom" @click=${() => h.startDraw("room")}>${T("Draw room")}</button>
            <button class="btn" id="drawZone" @click=${() => h.startDraw("zone")}>${T("Draw zone")}</button>
            <button class="btn" id="drawWater" @click=${() => h.startDraw("water")}>${T("Draw water")}</button>
            <button class="btn" id="drawOutline" title="Replaces the outline of this floor" @click=${() => h.startDraw("outline")}>${T("Draw outline")}</button>
            <button class="btn" id="drawExtra" @click=${() => h.startDraw("extra")}>${T("Draw structure line")}</button>
          </details>
          <button class="btn" id="addDevBtn" @click=${() => h.openAddDev()}>${T("Device…")}</button>
          <button class="btn" id="addStreetLight" title="Ambient city/street light (sodium, LED, neon) that glows at night" @click=${() => { h.addStreetLight(); h.closeMenus(); }}>${T("Street light")}</button>
          ${sub("addFurn", T("Furniture"), furnitureMenu().map(([area, s]) => html`<div class="mh" role="presentation">${area}</div>${s.map((y) => html`<button class="btn" id=${`addFurn-${y}`} @click=${() => { h.addFurniture(y); h.closeMenus(); }}>${FURNITURE_LABELS[y]}</button>`)}`))}
          ${sub("addUnlDev", T("Unlinked device"), unlinkedItems(h))}
        </div></details>
        <details class="menu" id="mFloors" @toggle=${(e: Event) => { h.onMenuToggle(e); fitBox(e); }}><summary class="btn">${T("Floors")}</summary><div class="box">
          <button class="btn" id="addFloor" title="Add a floor" @click=${() => h.startAddFloor()}>${T("Add floor")}</button>
          <button class="btn" id="addRoofFloor" title="Add a roof floor with overhang above the top floor" @click=${() => { h.addRoofFloor(); h.closeMenus(); }}>${T("Add roof floor")}</button>
          <button class="btn" id="alignFloor" ?disabled=${floorBelow(st.layout, st.floor) === null} title=${floorBelow(st.layout, st.floor) === null ? "This is the lowest floor: there is no floor below to align to" : "Lay this floor over the floor below"} @click=${() => h.openAlign("below")}>${T("Align to floor below…")}</button>
          <button class="btn" id="alignFloorAbove" ?disabled=${floorAbove(st.layout, st.floor) === null} title=${floorAbove(st.layout, st.floor) === null ? "This is the highest floor: there is no floor above to align to" : "Lay this floor under the floor above"} @click=${() => h.openAlign("above")}>${T("Align to floor above…")}</button>
          <button class="btn" id="mFloorUp" ?disabled=${floorKeys.indexOf(st.floor) >= floorKeys.length - 1} title="Higher floor: later in the chips" @click=${() => h.moveCurrentFloor(1)}>${T("Move up")}</button>
          <button class="btn" id="mFloorDown" ?disabled=${floorKeys.indexOf(st.floor) <= 0} title="Lower floor: earlier in the chips" @click=${() => h.moveCurrentFloor(-1)}>${T("Move down")}</button>
          <button class="btn danger" id="mFloorDel" ?disabled=${floorKeys.length < 2} title=${floorKeys.length < 2 ? "The last floor cannot be deleted" : "Delete this floor"} @click=${() => h.askDeleteFloor()}>${T("Delete floor…")}</button>
        </div></details>
        <details class="menu" id="mOpt" @toggle=${(e: Event) => { h.onMenuToggle(e); fitBox(e); }}><summary class="btn">${T("View")}</summary><div class="box">
          ${northControl(h)}
          <div class="rotrow" id="snap" role="group" aria-label=${T("Snap")}><span>${T("Snap")}</span>
            ${GRID_VALUES.map((g) => html`<button class="chip keep" data-grid=${g} aria-pressed=${pressed(st.snapGrid === g)} @click=${() => { st.setGrid(g); h.requestUpdate(); }}>${g ? `${g} cm` : T("None")}</button>`)}</div>
          <button class="chip" id="mgrid" aria-pressed=${pressed(st.measure)} title="A faint 50 cm grid with metre markers, behind the plan" @click=${() => { st.setMeasure(!st.measure); h.requestUpdate(); }}>${T("Measure grid")}</button>
          <button class="chip" id="mGraph" aria-pressed=${pressed(h.showGraph)} title="Show rooms, passages, stairs, and device links as a graph over the plan" @click=${() => { h.showGraph = !h.showGraph; h.requestUpdate(); }}>${T("Graph overlay")}</button>
          <button class="chip" id="lens" aria-pressed=${pressed(st.showLen)} @click=${() => { st.showLen = !st.showLen; h.requestUpdate(); }}>${T("Lengths")}</button>
          <button class="chip" id="ruler" aria-pressed=${pressed(!!h.ruler)} title="Click two points to measure distance (shortcut: M)" @click=${() => h.toggleRuler()}>${T("Ruler")}</button>
          ${sub("labelsSub", T("Labels"), html`
            <button class="chip" id="names" aria-pressed=${pressed(st.showNames)} title="Show every visible device's name on the plan" @click=${() => { st.showNames = !st.showNames; h.requestUpdate(); }}>${T("Device names")}</button>
            <button class="chip" id="labels" aria-pressed=${pressed(st.labels)} title="Show the names and values on the plan. Off leaves only the items and sensors." @click=${() => { st.setLabels(!st.labels); h.requestUpdate(); }}>${T("Names and values")}</button>`)}
          <button class="chip" id="ghostFloor" aria-pressed=${pressed(st.ghostFloor)} ?disabled=${floorBelow(st.layout, st.floor) === null} title=${floorBelow(st.layout, st.floor) === null ? "Floor below: this is the lowest floor, nothing is under it" : "Show the floor under this one as faint lines, at its place in the house"} @click=${() => { st.setGhostFloor(!st.ghostFloor); h.requestUpdate(); }}>${T("Floor below")}</button>
          <button class="chip" id="ghostFloorAbove" aria-pressed=${pressed(st.ghostFloorAbove)} ?disabled=${floorAbove(st.layout, st.floor) === null} title=${floorAbove(st.layout, st.floor) === null ? "Floor above: this is the highest floor, nothing is above it" : "Show the floor above this one as faint lines, at its place in the house"} @click=${() => { st.setGhostFloorAbove(!st.ghostFloorAbove); h.requestUpdate(); }}>${T("Floor above")}</button>
          <button class="chip" id="night" aria-pressed=${pressed(st.night)} title="Draw the plan as the card does after sunset. The editor has no live lights, so every room is dark." @click=${() => { st.setNight(!st.night); h.requestUpdate(); }}>${T("Preview night")}</button>
          <details class="sub" id="thSub" @toggle=${onSubToggle}><summary class="btn">${T("Theme")}: ${THEME_LABELS[st.theme]}</summary>
            ${THEME_VALUES.map((t) => html`<button class="btn keep" data-th=${t} aria-pressed=${pressed(st.theme === t)} @click=${() => { st.setTheme(t); h.requestUpdate(); }}>${THEME_LABELS[t]}</button>`)}
          </details>
          <details class="sub" id="detailSub" @toggle=${onSubToggle}><summary class="btn">${T("Detail")}: ${DETAIL_LABELS[st.detail]}</summary>
            ${DETAIL_MODES.map((m) => html`<button class="btn keep" data-detail=${m} aria-pressed=${pressed(st.detail === m)} title=${m === "auto" ? "Follow the zoom: rooms far out, devices closer in" : m === "full" ? "Always draw everything (the default while editing)" : "Always draw only rooms and what needs attention"} @click=${() => { st.setDetail(m); h.requestUpdate(); }}>${DETAIL_LABELS[m]}</button>`)}
          </details>
          <details class="sub" id="heatSub" @toggle=${onSubToggle}><summary class="btn">${T("Heat map")}: ${HEAT_LABELS[st.heat]}</summary>
            ${STUDIO_HEAT_KINDS.map((k) => html`<button class="btn keep" data-heat=${k} aria-pressed=${pressed(st.heat === k)} title=${k === "off" ? "Rooms in their own colours" : `Colour each room by its ${k} reading, on the same scale every day`} @click=${() => { st.heat = k; h.requestUpdate(); }}>${HEAT_LABELS[k]}</button>`)}
          </details>
          <details class="sub" id="camSub" @toggle=${onSubToggle}><summary class="btn">${T("Camera thumbnail")}: ${st.cam.on ? T("On") : T("Off")}</summary>
            ${[false, true].map((on) => html`<button class="btn keep" data-camon=${on ? "on" : "off"} aria-pressed=${pressed(st.cam.on === on)} title=${on ? "A small live picture beside each camera icon" : "No camera pictures"} @click=${() => { st.cam = { ...st.cam, on }; h.requestUpdate(); }}>${on ? T("On") : T("Off")}</button>`)}
            ${CAM_SIZES.map((size) => html`<button class="btn keep" data-camsize=${size} aria-pressed=${pressed(st.cam.size === size)} title="Picture size" @click=${() => { st.cam = { ...st.cam, size }; h.requestUpdate(); }}>Size: ${size}</button>`)}
            ${CAM_POS.map((pos) => html`<button class="btn keep" data-campos=${pos} aria-pressed=${pressed(st.cam.pos === pos)} title="Which side of the icon the picture sits" @click=${() => { st.cam = { ...st.cam, pos }; h.requestUpdate(); }}>Position: ${pos}</button>`)}
          </details>
          <details class="sub" id="langSub" @toggle=${onSubToggle}><summary class="btn">${T("Language")}: ${langLabel}</summary>
            ${STUDIO_LANGS.map(([code, name]) => html`<button class="btn keep" data-lang=${code} aria-pressed=${pressed(h.langPref === code)} @click=${() => h.setLangPref(code)}>${name}</button>`)}
          </details>
          ${viewsSub(h)}
          <button class="btn" id="recenter" @click=${() => { st.recenter(); h.requestUpdate(); }}>${T("Re-center")}</button>
          <button class="btn keyed" id="fit" title="Fit the whole floor in the window" @click=${() => { st.fit(); h.requestUpdate(); }}>${T("Fit to window")}${kbd(MENU_KEYS.fit)}</button>
          <button class="btn" id="view3dMenu" aria-pressed=${pressed(h.open3d)} title=${h.open3d ? "Switch to 2D plan" : "Switch to 3D view"} @click=${() => { h.toggle3d(); h.closeMenus(); }}>${T("3D view")}</button>
          <button class="btn" id="mini3dMenu" aria-pressed=${pressed(h.roofPreview)} title="Show resizable 3D preview in 2D mode" @click=${() => { h.toggleMini3d(); h.closeMenus(); }}>${T("3D preview")}</button>
          <button class="btn" id="fullscreenBtn" aria-pressed=${pressed(h.fullscreenOn)} title="Expand Studio to fullscreen (shortcut: F)" @click=${() => { h.toggleFullscreen(); h.closeMenus(); }}>${T("Fullscreen")}</button>
          <button class="btn" id="copyCardView" title="Copies center and zoom_level for a card pinned to what's on screen now" @click=${() => h.copyCardView()}>${T("Copy card view")}</button>
        </div></details>
        <details class="menu" id="mEdit" @toggle=${(e: Event) => { h.onMenuToggle(e); fitBox(e); }}><summary class="btn">${T("Edit")}</summary><div class="box">
          ${h.writer ? html`<button class="btn" id="mHA" ?disabled=${!h.haList?.length && !h.haListErr} aria-expanded=${pressed(!!h.haPos)} title=${h.haListErr || (h.haList?.length ? "What Floorplan Studio made in Home Assistant" : "Nothing Floorplan Studio made is labelled in Home Assistant yet")} @click=${() => h.toggleHa()}>${T("Home Assistant")}</button>` : nothing}
          ${ha ? html`<button class="btn" id="mHaSync" aria-expanded=${pressed(!!h.haSyncPos)} title="Check orphaned entities, room/device areas, and HA floors" @click=${() => h.toggleHaSync()}>${T("Check HA sync…")}</button>` : nothing}
          ${h.hassState ? html`<button class="btn" id="mAttention" aria-expanded=${pressed(!!h.attentionPos)} title="View Attention items and create notification automations" @click=${() => h.toggleAttention()}>${T("Attention…")}</button>` : nothing}
          ${ha ? html`<details class="sub" id="mGroup" @toggle=${onSubToggle}><summary class="btn">${T("Group")}</summary>
            <button class="btn" id="groupAll" aria-pressed=${pressed(!st.activeGroup)} @click=${() => { st.activeGroup = null; h.requestUpdate(); }}>${T("All")}</button>
            ${groups.length === 0 ? html`<span class="grp" id="groupNone">No Home Assistant group has a member on this floor</span>` : nothing}
            ${groups.map((g) => html`<button class="btn" data-group=${g.id} aria-pressed=${pressed(st.activeGroup === g.id)} @click=${() => { st.activeGroup = g.id; h.requestUpdate(); }}>${g.name}</button>`)}
            ${h.writer && activeGroup && groupKindOf(activeGroup) === "motion" ? html`<div class="sep"></div>
              <details class="sub" id="motLightGrp" @toggle=${onSubToggle}><summary class="btn">Turns on: ${groups.find((g) => g.id === st.motionLightGroup)?.name ?? "choose a light group..."}</summary>
                ${groups.filter((g) => groupKindOf(g) === "light").map((g) => html`<button class="btn keep" data-light-group=${g.id} aria-pressed=${pressed(g.id === st.motionLightGroup)} @click=${(e: Event) => { st.motionLightGroup = g.id; (e.currentTarget as HTMLElement).closest("details")!.open = false; h.requestUpdate(); }}>${g.name}</button>`)}
              </details>
              <label for="motMinutes">off after (minutes)</label>
              <input id="motMinutes" type="number" min="1" step="1" .value=${live(st.motionMinutes)} @change=${(e: Event) => { st.motionMinutes = (e.target as HTMLInputElement).value; h.requestUpdate(); }}>
              <p><button class="btn" id="motGo" @click=${() => { const min = Number(st.motionMinutes); if (st.motionLightGroup && min > 0) void h.motionAutomation(activeGroup.id, st.motionLightGroup, min); }}>Create automation</button></p>` : nothing}
          </details>
          <button class="btn" id="linkLights" title="Preview which switch each unbound light would be linked to, in the selection, the selected room or on this floor" @click=${() => h.openLink()}>${T("Link lights to switches")}</button>` : nothing}
          <div class="rotrow"><span id="rotv">${T("Rotate the plan")}: ${st.layout.rotate ?? 0}°</span>
            <button class="btn keep" id="rotl" aria-label="Rotate the plan 45 degrees left" @click=${() => h.rotatePlan(-45)}>&#8630; 45°</button>
            <button class="btn keep" id="rotr" aria-label="Rotate the plan 45 degrees right" @click=${() => h.rotatePlan(45)}>45° &#8631;</button></div>
          <button class="btn" id="devcols" aria-expanded=${pressed(!!h.devColsPos)} @click=${() => h.toggleDevCols()}>${T("Colours")}</button>
          <button class="btn" id="traceBtn" aria-expanded=${pressed(h.traceOpen)} @click=${() => h.toggleTrace()}>${T("Trace image…")}</button>
          <div class="sep"></div>
          <button class="btn" id="straighten90" title="Snap slightly skewed walls to exact 90° angles while keeping rooms stitched" @click=${() => h.straightenWalls(90)}>${T("Straighten walls (90°)")}</button>
          <button class="btn" id="straighten45" title="Snap slightly skewed walls to exact 45°/90° angles" @click=${() => h.straightenWalls(45)}>${T("Straighten walls (45°)")}</button>
          <button class="btn" id="simplifyWalls" title="Collapse multi-segment nearly-straight walls into single straight walls" @click=${() => h.simplifyWalls()}>${T("Merge collinear walls")}</button>
        </div></details>
        <details class="menu" id="mFile" @toggle=${(e: Event) => { h.onMenuToggle(e); fitBox(e); }}><summary class="btn">${T("File")}</summary><div class="box">
          <button class="btn" id="imp" @click=${() => h.renderRoot.querySelector<HTMLInputElement>("#file")?.click()}>${T("Open…")}</button>
          <button class="btn" id="impSvg" title="Import rooms and Home Assistant entity IDs from an ha-floorplan SVG" @click=${() => h.renderRoot.querySelector<HTMLInputElement>("#svgFile")?.click()}>${T("Import SVG…")}</button>
          <button class="btn" id="impAerial" title="Import a Google Maps satellite screenshot or drone roof photo to trace and align" @click=${() => { h.closeMenus(); void h.importAerialPhoto(); }}>${T("Import aerial / drone photo…")}</button>
          <button class="btn" id="exp" title="Download the current layout as JSON" @click=${() => h.exportJson()}>${T("Export…")}</button>
          <details class="sub" id="expSub" @toggle=${onSubToggle}><summary class="btn">${T("Export as…")}</summary>
            <button class="btn" id="expDxf" title="Export current floor as AutoCAD ASCII DXF (walls, rooms, doors, windows, devices)" @click=${() => { h.exportPlanAs("dxf"); h.closeMenus(); }}>CAD DXF (.dxf)</button>
            <button class="btn" id="expSvg" title="Export current floor as standalone architectural SVG with scale bar and north compass" @click=${() => { h.exportPlanAs("svg"); h.closeMenus(); }}>Architectural SVG (.svg)</button>
            <button class="btn" id="expObj" title="Export full 3D house geometry as Wavefront OBJ for Blender / CAD / 3D print" @click=${() => { h.exportPlanAs("obj"); h.closeMenus(); }}>3D Model OBJ (.obj)</button>
            <button class="btn" id="expGeoJson" title="Export rooms, doors, windows, and devices as GeoJSON FeatureCollection" @click=${() => { h.exportPlanAs("geojson"); h.closeMenus(); }}>GeoJSON (.geojson)</button>
            <div class="sep"></div>
            <button class="btn" id="expGraphJson" title="Export spatial and semantic Home Graph (rooms, passages, stairs, devices, links) as JSON" @click=${() => { h.exportPlanAs("graph-json"); h.closeMenus(); }}>Home Graph JSON (.json)</button>
            <button class="btn" id="expGraphMmd" title="Export Home Graph as a Mermaid flowchart diagram" @click=${() => { h.exportPlanAs("graph-mermaid"); h.closeMenus(); }}>Home Graph Mermaid (.mmd)</button>
            <button class="btn" id="expGraphMl" title="Export Home Graph as GraphML for yEd, Gephi, or Cytoscape" @click=${() => { h.exportPlanAs("graph-graphml"); h.closeMenus(); }}>Home Graph GraphML (.graphml)</button>
            <button class="btn" id="expGraphDot" title="Export Home Graph as Graphviz DOT" @click=${() => { h.exportPlanAs("graph-dot"); h.closeMenus(); }}>Home Graph DOT (.dot)</button>
          </details>
          <label class="grp"><input type="checkbox" id="expTrace" .checked=${live(h.exportTrace)} @change=${(e: Event) => { h.exportTrace = (e.target as HTMLInputElement).checked; }}> ${T("Include trace image")}</label>
          <button class="btn" id="installcode" aria-expanded=${pressed(h.installCodeOpen)} @click=${() => h.toggleInstallCode()}>${T("Install code…")}</button>
          ${h.demo ? html`<button class="btn" id="loaddemo" ?disabled=${!isBlank(st.layout)} title=${isBlank(st.layout) ? "Load the demo home" : "Reset first: loading the demo would overwrite your plan."} @click=${() => h.loadDemo()}>${T("Load demo")}</button>` : nothing}
          <button class="btn danger" id="reset" title="Erase everything and start from a blank plan" @click=${() => h.reset()}>${T("Reset")}</button>
          <button class="btn primary keyed" id="save" @click=${() => h.save()}>${T("Save")}${kbd(MENU_KEYS.save)}</button>
        </div></details>
        ${h.customActions.length ? html`<details class="menu" id="mActions" @toggle=${(e: Event) => { h.onMenuToggle(e); fitBox(e); }}><summary class="btn">${T("Actions")}</summary><div class="box">
          ${h.customActions.map((a: CustomAction) => {
            const p = actionIconPath(a.icon);
            return html`<button class="btn" data-custom-action=${a.id} title=${a.title ?? a.label} @click=${() => h.runCustomAction(a.id)}>${p ? html`<span class="bico bico-sm" aria-hidden="true" style=${maskOf(p)}></span>` : nothing}${a.label}</button>`;
          })}
        </div></details>` : nothing}
        <!-- S8.10 follow-up: Help, then Undo and Redo as the cluster's last items, so Redo's own right edge is
             the one the toolbar-alignment acceptance test pins. -->
        ${st.detail !== DEFAULT_DETAIL ? html`<span class="grp" id="detailMode" title="Set in View, Detail">${T("Detail")}: ${DETAIL_LABELS[st.detail]}</span>` : nothing}
        <button class="btn btn-ico" id="help" aria-expanded=${pressed(st.helpOpen)} aria-label=${T("Help")} title="Controls and a step-by-step guide" @click=${() => h.toggleHelp()}><span class="bico" aria-hidden="true" style=${maskOf(mdiHelpCircleOutline)}></span></button>
        <!-- S8.10 follow-up (Opus review): Undo and Redo as one flex item (nowrap inside), so wrapping ever moves
             the pair together onto the next row — two separate items let the row that fit Undo split Redo onto
             its own row alone. -->
        <div class="btnpair">
        <button class="btn light btn-ico" id="undo" ?disabled=${!st.canUndo} aria-label=${T("Undo")} title=${`${T("Undo")} (${chordLabel(MENU_KEYS.undo, mac)})`} @click=${() => h.undo(true)}><span class="bico" aria-hidden="true" style=${maskOf(mdiUndo)}></span></button>
        <button class="btn light btn-ico" id="redo" ?disabled=${!st.canRedo} aria-label=${T("Redo")} title=${`${T("Redo")} (${chordLabel(MENU_KEYS.redo, mac)})`} @click=${() => h.undo(false)}><span class="bico" aria-hidden="true" style=${maskOf(mdiRedo)}></span></button>
        </div>
        </div>
        <input type="file" id="file" accept=".json,application/json" hidden @change=${(e: Event) => h.openFile(e)}>
        <input type="file" id="svgFile" accept=".svg,image/svg+xml" hidden @change=${(e: Event) => h.importSvgFile(e)}>
      </div>`;
}

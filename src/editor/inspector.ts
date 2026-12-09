import { css, html, nothing } from "lit";
import { live } from "./live-keep";
import { addCandidates, capEntityRows, entityCandidates, typeForEntity } from "../core";
import type { AddCandidate, HaData, Pt } from "../core";
import { TYPE_LABELS, helpPanel, selectionPanel, typeOptions } from "./panels";
import type { EditorState } from "./state";
import { lightDesignerPanel } from "./light-designer";
import type { FloorplanStudioEditor } from "./editor-app";

/** The Place and Add device popups, the Scene designer's frame, and the side panel's own styles. */
export const inspectorCss = css`
    .fpanel{position:fixed;z-index:30;width:440px;max-width:90vw;max-height:80vh;display:flex;flex-direction:column;background:var(--fp-bg);border:1px solid var(--fp-idle);border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.35)}
    .fpanel-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--fp-idle);font-weight:600;cursor:move;touch-action:none}
    .fpanel-head button{width:auto;padding:0 8px;font-size:1.2em;line-height:1.6}
    .fpanel p{margin:8px 10px 0;font-size:13px}
    .fpanel .grp,.imode .grp{padding:8px 10px 0}
    .fpanel .harow{padding:2px 10px}
    .fpanel .harow .name{flex:1;text-align:left;text-decoration:none}
    .fpanel .chips,.imode .chips{display:flex;flex-wrap:wrap;gap:4px;padding:8px 10px 0}
    .fpanel .rows,.imode .rows{overflow:auto;padding:6px 10px;display:flex;flex-direction:column;gap:2px}
    .prow{display:flex;align-items:center;gap:6px;cursor:pointer}
    /* S8.8: line 1 the name (ellipsis on overflow, title carries the full text), line 2 a smaller muted subtitle. */
    .prow-text{flex:1;display:flex;flex-direction:column;gap:0;min-width:0}
    .prow-name{display:block;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .prow small{opacity:.7}
    /* S22.3: only the list (.rows, overflow:auto) shrinks in a popup capped by the window; the action buttons stay in view. */
    .fpanel>.btn,.imode>.btn{margin:8px 10px 10px;width:auto;align-self:flex-start;flex:none}
    /* S8.8: 50% larger than the S8.5 baseline (520x642 / 440x642 measured at an 800px-tall viewport, panel maxed
       out): width and max-height both grow by half, clamped so a small screen still fits it — see docs/DECISIONS.md. */
    .add-dev-panel>input[type=search]{margin:8px 10px 0;box-sizing:border-box;width:calc(100% - 20px)}
    .add-dev-filters select{flex:1 1 45%;min-width:140px}
    .add-dev-panel .rows .btn{display:flex;flex-direction:column;align-items:flex-start;gap:0;min-width:0;text-align:left}
    .add-dev-panel .rows .btn .devrow-name{display:block;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .add-dev-panel .rows .btn small{opacity:.7}
    .scene-panel{width:min(760px, 100vw - 24px);max-height:min(900px, 100vh - 40px)}
    .sd-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid var(--fp-idle)}
    .sd-dev{display:flex;align-items:center;gap:6px;flex:1 1 180px;min-width:0}
    .sd-row input[type=number],.sd-row input[type=text]{width:120px}
    #sceneName{width:260px}
    .sd-palette{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px}
    .sd-palette input[type=color]{width:36px;height:28px;padding:0}
    .sd-try{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 10px}
    .sd-actions{display:flex;gap:8px;padding:8px 10px 10px}
    .warn-text{color:var(--fp-warn,#c0392b)}
    /* S26.14: Place and Add are modes of the aside, not floating panels. The aside is 300 px wide and scrolls on its own; the
       list scrolls inside the mode (capped below the editor's height) so the buttons under it stay in view. */
    .imode{display:flex;flex-direction:column;min-width:0}
    .imode-head{display:flex;align-items:center;gap:8px;padding:0 0 6px;font-weight:600}
    .imode-head button{width:auto;padding:0 8px;font-size:1.2em;line-height:1.6}
    .imode p{margin:8px 0 0;font-size:13px}
    .imode .rows{max-height:max(120px, calc(var(--fp-editor-height,calc(100dvh - 64px)) - 380px))}
    .imodes{border-bottom:1px solid var(--fp-idle)}
    /* S29.9: the Align panel's Move cross, Turn pair and step choices. Plain buttons in rows that wrap; 44 px targets on a coarse pointer. */
    .align-panel .al-cross{display:grid;grid-template-columns:repeat(3,minmax(36px,1fr));gap:4px;margin:6px 0}
    .align-panel .al-cross .btn{min-height:28px;padding:2px 4px}
    .align-panel .al-cross .up{grid-column:2} .align-panel .al-cross .left{grid-column:1;grid-row:2} .align-panel .al-cross .right{grid-column:3;grid-row:2} .align-panel .al-cross .down{grid-column:2;grid-row:3}
    .align-panel .al-stairs{margin:4px 0;padding-left:18px}
    .align-panel .al-row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
    .align-panel .al-row .btn{flex:1 1 auto;min-width:36px;min-height:28px;padding:2px 6px}
    .align-panel .al-label{font-size:.85em;opacity:.8;margin:6px 0 0}
    @media (pointer:coarse){.align-panel .btn,.align-panel .al-cross .btn,.align-panel .al-row .btn{min-height:44px;min-width:44px} .align-panel input{min-height:44px}}
    .imodes .tab:disabled{opacity:.4;cursor:default}
    /* S22.6: the aside is its own scroll container, as tall as the canvas beside it (same height rule, same floor), so
       a long room panel scrolls inside it and the plan stays put; before, it grew the page and scrolling it moved the plan away. */
    aside{display:flex;flex-direction:column;gap:8px;overflow:auto;max-height:max(420px, var(--fp-editor-height,calc(100dvh - 64px)))}
    aside label{display:block;font-size:.85em;margin-top:4px;opacity:.8}
    aside input:not([type=checkbox]),aside select{width:100%;box-sizing:border-box}
    /* S10.1: fp-combo sizes itself (its own :host rule); margin-top here only matches the spacing a select/input
       gets from the label above it. Since S22.6 the aside scrolls, so a combo's dropdown (position:absolute, inside
       its shadow root) that reaches past the aside's bottom extends the scroll area instead of spilling over the page. */
    aside fp-combo{margin-top:2px}
    .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px;align-items:end}
    .rotrow{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:6px}
    .rotrow>span:first-child{font-size:.85em;opacity:.8;margin-right:auto}
    .rotrow .btn{padding:2px 6px;font-size:12px}
    .row{display:flex;gap:6px}
    /* S8.9.1 / Opus review of S8.9: hints are written to fit one line at the sidebar's own width; nowrap+ellipsis
       is a safety net only, and only for the sidebar's own static hints (.fit: the hint() helper's output and the
       fixed "Nothing selected." messages). A confirm prompt or the trace-image instructions build their own <p
       class="hint"> without .fit, and wrap normally: their text is never a tooltip fallback away from the user. */
    .hint{font-size:.85em;opacity:.75;margin:3px 0}
    .hint.fit{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    /* A hint that carries its own button (Help) never clips it: full width, wraps instead of ellipsising. */
    .hint.help-line{white-space:normal;overflow:visible;text-overflow:clip;display:flex;flex-wrap:wrap;gap:4px;align-items:center}
    /* S8.9: a selection panel's section headings (Identity, Home Assistant, Links, Appearance, Automations, Danger),
       a divider above each except the first so the groups read apart without adding a new colour. */
    h4.pnl-h{margin:8px 0 2px;padding-top:6px;border-top:1px solid var(--fp-idle);font-size:.8em;font-weight:600;text-transform:uppercase;letter-spacing:.03em;opacity:.7}
    summary.pnl-h{cursor:pointer;margin:8px 0 2px;padding-top:6px;border-top:1px solid var(--fp-idle);font-size:.8em;font-weight:600;text-transform:uppercase;letter-spacing:.03em;list-style:none;display:flex;align-items:center;gap:4px}
    summary.pnl-h::-webkit-details-marker{display:none}
    summary.pnl-h::before{content:"▾";opacity:.6;width:1em}
    details.pnl-sec:not([open])>summary.pnl-h::before{content:"▸"}
    h4.pnl-h:first-child,strong+h4.pnl-h,strong+p+h4.pnl-h,strong+p+p+h4.pnl-h{margin-top:4px;padding-top:0;border-top:none}
`;

/** S8.1/S8.4: the room panel's Place popup: the area's placeable entities (`areaToPlace`, noise already left out), a chip
 * per type present to narrow the list, a tick per row (none ticked on open), a Select all/Deselect all above the rows
 * that acts only on the shown rows, and Place for the ticked rows that are shown. Draggable, X top-left. */
export function placeView(h: FloorplanStudioEditor, st: EditorState, i: number) {
  const room = st.f.rooms[i];
  const all = st.areaToPlace(i);
  const types = TYPE_LABELS.filter(([t]) => all.some((e) => typeForEntity(e, st.ha) === t));
  const shown = h.placeType ? all.filter((e) => typeForEntity(e, st.ha) === h.placeType) : all;
  const picked = shown.filter((e) => h.placeOn.has(e.id));
  const allShownOn = shown.length > 0 && shown.every((e) => h.placeOn.has(e.id));
  const tick = (e: HaData["entities"][number]) => (ev: Event) => { if ((ev.target as HTMLInputElement).checked) h.placeOn.add(e.id); else h.placeOn.delete(e.id); h.requestUpdate(); };
  const toggleAll = () => { for (const e of shown) { if (allShownOn) h.placeOn.delete(e.id); else h.placeOn.add(e.id); } h.requestUpdate(); };
  // Opus review of S8.1: a ticked checkbox keeps focus and `onKey` ignores keys typed in an input, so Escape is handled here too.
  const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); h.closePlace(); } };
  return html`<div class="imode place-panel" id="placePanel" role="tabpanel" aria-label="Place devices" @keydown=${esc}>
    <div class="imode-head">
      <button class="btn keep" id="placeClose" aria-label="Close" @click=${() => h.closePlace()}>&times;</button>
      <span>Place devices of ${room.name}</span>
    </div>
    <p>What Home Assistant has in this area and the plan does not show yet. Readings with no icon of their own (power, energy, battery…) are left out. Tick what to place; each placed device can then be dragged to its spot.</p>
    <div class="chips">${types.map(([t, label]) => html`<button class="chip keep" data-ptype=${t} aria-pressed=${h.placeType === t ? "true" : "false"} @click=${() => { h.placeType = h.placeType === t ? null : t; h.requestUpdate(); }}>${label}</button>`)}</div>
    <button class="btn keep" id="placeAll" ?disabled=${!shown.length} @click=${toggleAll}>${allShownOn ? "Deselect all" : "Select all"}</button>
    <div class="rows">${shown.map((e) => html`<label class="prow" data-pent=${e.id} title=${e.name}><input type="checkbox" .checked=${live(h.placeOn.has(e.id))} @change=${tick(e)}><span class="prow-text"><span class="prow-name">${e.name}</span><small>${TYPE_LABELS.find((t) => t[0] === typeForEntity(e, st.ha))?.[1] ?? typeForEntity(e, st.ha)} · ${room.name}</small></span></label>`)}</div>
    <button class="btn primary keep" id="placeGo" ?disabled=${!picked.length} @click=${() => h.placeGo(i, picked.map((e) => e.id))}>Place ${picked.length}</button>
  </div>`;
}

/**
 * S8.5: Add > Device — one floating, draggable panel (X top-left) merging the old Device and Entities submenus:
 * `addCandidates` for the source list, a search box, and four selects (Floor/Room/Area/Type). Each select's own
 * options are only the values present among candidates that pass the OTHER active filters and the search, so
 * picking one narrows the rest; the select's own current value always stays listed, even if it would otherwise
 * drop out. A select is left out entirely when no candidate in the whole list has a value for it (no Home
 * Assistant known yet → no Area select). Rows are grouped by type, as the old Device menu grouped its own list.
 * A pick places at once (switching floor first when the candidate's floor differs, `pickAddDev`); the panel stays
 * open, since the placed row simply drops out of `addCandidates` on the next render.
 */
export function addDevView(h: FloorplanStudioEditor, st: EditorState) {
  const all = addCandidates(st.layout, st.ha ?? null);
  const q = h.addDevQuery.trim().toLowerCase();
  const bySearch = q ? all.filter((c) => c.name.toLowerCase().includes(q) || c.entity.toLowerCase().includes(q)) : all;
  const passes = (c: AddCandidate, skip?: "floor" | "room" | "area" | "type") =>
    (skip === "floor" || !h.addDevFloor || (h.addDevFloor === "__none__" ? !c.floor : c.floor === h.addDevFloor)) &&
    (skip === "room" || !h.addDevRoom || (h.addDevRoom === "__none__" ? !c.room : c.room === h.addDevRoom)) &&
    (skip === "area" || !h.addDevArea || (h.addDevArea === "__none__" ? !c.area : c.area === h.addDevArea)) &&
    (skip === "type" || !h.addDevType || c.type === h.addDevType);
  const shown = bySearch.filter((c) => passes(c));
  // S40.4: while there is search text, the single entities of an HA device whose own name or id matches, after the device rows.
  const entAll = q ? entityCandidates(st.layout, st.ha ?? null, q, all) : [];
  const ents = capEntityRows(entAll.filter((c) => passes(c)));
  const pool = (skip?: "floor" | "room" | "area" | "type") => [...bySearch, ...entAll].filter((c) => passes(c, skip));
  const selectFor = (field: "floor" | "room" | "area", current: string) => {
    const pooled = pool(field);
    let values = [...new Set(pooled.map((c) => c[field]).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
    let none = pooled.some((c) => !c[field]);
    if (current && current !== "__none__" && !values.includes(current)) values = [...values, current].sort((a, b) => a.localeCompare(b));
    if (current === "__none__") none = true;
    return { values, none };
  };
  const selHtml = (id: string, field: "floor" | "room" | "area", allLabel: string, current: string, onSet: (v: string) => void) => {
    if (!all.some((c) => c[field])) return nothing; // no candidate in the whole list has a value: leave the select out entirely
    const { values, none } = selectFor(field, current);
    return html`<select id=${id} aria-label=${allLabel} .value=${live(current)} @change=${(e: Event) => { onSet((e.target as HTMLSelectElement).value); h.requestUpdate(); }}>
      <option value="">${allLabel}</option>
      ${values.map((v) => html`<option value=${v}>${v}</option>`)}
      ${none ? html`<option value="__none__">None</option>` : nothing}
    </select>`;
  };
  const typePool = pool("type");
  let typeOpts = TYPE_LABELS.filter(([t]) => typePool.some((c) => c.type === t));
  if (h.addDevType && !typeOpts.some(([t]) => t === h.addDevType)) {
    const found = TYPE_LABELS.find(([t]) => t === h.addDevType);
    if (found) typeOpts = [...typeOpts, found];
  }
  // Opus review of S8.1's own place popup: an input or select swallows keys before `onKey` sees them, so Escape is handled here too.
  const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); h.closeAddDev(); } };
  return html`<div class="imode add-dev-panel" id="addDevPanel" role="tabpanel" aria-label="Add device" @keydown=${esc}>
    <div class="imode-head">
      <button class="btn keep" id="addDevClose" aria-label="Close" @click=${() => h.closeAddDev()}>&times;</button>
      <span>Add device</span>
    </div>
    <input id="addDevSearch" type="search" autocomplete="off" aria-label="Search name or entity id" placeholder="Search name or entity" .value=${live(h.addDevQuery)} @input=${(e: Event) => { h.addDevQuery = (e.target as HTMLInputElement).value; h.requestUpdate(); }}>
    <div class="chips add-dev-filters">
      ${selHtml("addDevFloor", "floor", "All floors", h.addDevFloor, (v) => { h.addDevFloor = v; })}
      ${selHtml("addDevRoom", "room", "All rooms", h.addDevRoom, (v) => { h.addDevRoom = v; })}
      ${selHtml("addDevArea", "area", "All areas", h.addDevArea, (v) => { h.addDevArea = v; })}
      ${all.length ? html`<select id="addDevType" aria-label="All types" .value=${live(h.addDevType)} @change=${(e: Event) => { h.addDevType = (e.target as HTMLSelectElement).value; h.requestUpdate(); }}>
        <option value="">All types</option>
        ${typeOptions(typeOpts)}
      </select>` : nothing}
    </div>
    ${all.length === 0 ? html`<span class="grp" id="addDevNone">Everything is on the plan</span>`
      : shown.length === 0 && ents.total === 0 ? html`<span class="grp" id="addDevNone">Nothing matches</span>`
      : html`<div class="rows">${TYPE_LABELS.map(([t, label]) => { const g = shown.filter((c) => c.type === t); return g.length ? html`<span class="grp">${label}</span>${g.map((c) => html`<button class="btn" data-add=${c.key} title=${c.name} @click=${() => h.pickAddDev(c)}><span class="devrow-name">${c.name}</span><small>${label}${c.room || c.area ? ` · ${c.room || c.area}` : ""}</small></button>`)}` : nothing; })}${ents.total ? html`<span class="grp" id="addDevEntities">Entities</span>${ents.rows.map((c) => html`<button class="btn" data-add=${c.key} title=${c.entity} @click=${() => h.pickAddDev(c)}><span class="devrow-name">${c.name}</span><small>${TYPE_LABELS.find(([t]) => t === c.type)?.[1] ?? c.type}${c.device ? ` · ${c.device}` : ""}</small></button>`)}${ents.note ? html`<span class="grp" id="addDevMore">${ents.note}</span>` : nothing}` : nothing}</div>`}
  </div>`;
}

/** S26.14: the Inspector's modes. Selection follows the selection; Place (a room's HA area) and Add (Add > Device) open in the aside. */
export type AsideMode = "selection" | "place" | "add" | "link" | "align";

/** The mode on show: Place needs its room still on the floor, otherwise the aside falls back to Selection. */
export function effectiveMode(h: FloorplanStudioEditor): AsideMode {
  if (h.asideMode === "place") return h.placeIndex() >= 0 ? "place" : "selection";
  if (h.asideMode === "align") return h.alignPreview() ? "align" : "selection";
  if (h.asideMode === "link") return h.st.ha && h.linkScope ? "link" : "selection";
  return h.asideMode;
}

/** S26.23: the Link mode. A preview of the pairs (light, suggested switch) in the scope fixed when it opened, a tick per
 *  pair (all ticked), and Apply for the ticked ones: one undo step. Nothing is written before Apply. */
export function linkView(h: FloorplanStudioEditor, st: EditorState) {
  const rows = h.linkRows(), scope = h.linkScope;
  const where = !scope || scope.t === "floor" ? "on this floor" : scope.t === "room" ? `in ${st.f.rooms[scope.i]?.name ?? "the room"}` : "in the selection";
  const id = (i: number) => st.f.devices[i].id;
  const picked = rows.filter((p) => !h.linkOff.has(id(p.i)));
  const tick = (i: number) => (ev: Event) => { if ((ev.target as HTMLInputElement).checked) h.linkOff.delete(id(i)); else h.linkOff.add(id(i)); h.requestUpdate(); };
  const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); h.closeLink(); } };
  return html`<div class="imode link-panel" id="linkPanel" role="tabpanel" aria-label="Link lights to switches" @keydown=${esc}>
    <div class="imode-head">
      <button class="btn keep" id="linkClose" aria-label="Close" @click=${() => h.closeLink()}>&times;</button>
      <span>Link lights to switches</span>
    </div>
    <p>Unbound lights ${where} and the switch each would be linked to (the one in its area with a matching name). Untick what should stay as it is.</p>
    ${rows.length === 0 ? html`<span class="grp" id="linkNone">No unbound light ${where} has a clear switch match</span>`
      : html`<div class="rows">${rows.map((p) => html`<label class="prow" data-link=${p.i} title=${`${p.name} to ${p.switchName}`}><input type="checkbox" .checked=${live(!h.linkOff.has(id(p.i)))} @change=${tick(p.i)}><span class="prow-text"><span class="prow-name">${p.name}</span><small>${p.room ? `${p.room} · ` : ""}switch: ${p.switchName}</small></span></label>`)}</div>`}
    <button class="btn primary keep" id="linkApply" ?disabled=${!picked.length} @click=${() => h.applyLink()}>Link ${picked.length}</button>
  </div>`;
}

/** S29.9: the choices of the two step controls (Move in cm, Turn in degrees) and their defaults. */
export const ALIGN_MOVE_STEPS = [1, 5, 50] as const;
export const ALIGN_TURN_STEPS = [0.1, 0.5, 1, 3] as const;
export interface AlignSteps { move: number; turn: number }
export const ALIGN_STEPS_KEY = "fp-align-steps";
export const DEFAULT_ALIGN_STEPS: AlignSteps = { move: 5, turn: 0.5 };

/**
 * Review 29: the text of an offset or rotation box as a number, or NaN. Plain decimals only: an optional sign, digits, and one
 * point or comma. `Number()` would take "0x10" (16), "1e3" (1000), "Infinity" and "0b11", none of which anyone types on purpose.
 */
export function parseAlignNumber(text: string): number {
  const t = String(text).trim();
  if (!/^[+-]?(\d+[.,]?\d*|[.,]\d+)$/.test(t)) return NaN;
  return Number(t.replace(",", "."));
}

/** The remembered steps (per viewer, never in the layout). Storage is untrusted: blocked, missing or junk gives the defaults. */
export function readAlignSteps(): AlignSteps {
  try {
    const o = JSON.parse(localStorage.getItem(ALIGN_STEPS_KEY) ?? "null");
    const move = (ALIGN_MOVE_STEPS as readonly unknown[]).includes(o?.move) ? (o.move as number) : DEFAULT_ALIGN_STEPS.move;
    const turn = (ALIGN_TURN_STEPS as readonly unknown[]).includes(o?.turn) ? (o.turn as number) : DEFAULT_ALIGN_STEPS.turn;
    return { move, turn };
  } catch { return { ...DEFAULT_ALIGN_STEPS }; }
}
export function writeAlignSteps(s: AlignSteps): void {
  try { localStorage.setItem(ALIGN_STEPS_KEY, JSON.stringify(s)); } catch { /* blocked storage: the choice lasts this session */ }
}

/** S27.10, S29.9: the Align mode. The floor below by name, Auto align (score, the move in words, Apply), the Move cross and Turn pair with their step choices, and the offset as two fields with Reset. Nothing is written before a press, Apply or a field change. */
export function alignView(h: FloorplanStudioEditor) {
  const a = h.alignPreview();
  if (!a) return nothing;
  const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); h.closeAlign(); } };
  const field = (id: string, label: string, axis: 0 | 1) => html`<label for=${id}>${label}</label>
    <input id=${id} type="text" inputmode="decimal" autocomplete="off" .value=${live(String(a.cur[axis]))} @change=${(e: Event) => h.setAlignOffset(axis, (e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}>`;
  const steps = h.alignSteps, stairs = h.alignStairInfo();
  const mv = (id: string, cls: string, label: string, glyph: string, dir: Pt) => html`<button class="btn keep ${cls}" id=${id} aria-label=${label} title=${label} @click=${() => h.moveAlign(dir)}>${glyph}</button>`;
  const turn = (id: string, label: string, glyph: string, sign: 1 | -1) => html`<button class="btn keep" id=${id} aria-label=${label} title=${label} @click=${() => h.turnAlign(sign)}>${glyph}</button>`;
  const above = h.alignDir === "above", headingTxt = above ? "Align to floor above" : "Align to floor below";
  return html`<div class="imode align-panel" id="alignPanel" role="tabpanel" aria-label=${headingTxt} @keydown=${esc}>
    <div class="imode-head">
      <button class="btn keep" id="alignClose" aria-label="Close" @click=${() => h.closeAlign()}>&times;</button>
      <span>${headingTxt}</span>
    </div>
    <p>Align this floor with <strong>${a.belowTitle}</strong>. The floor ${above ? "above" : "below"} is drawn as faint lines on the plan.</p>
    <h4 class="pnl-h">Auto align</h4>
    ${a.r && a.words
      ? html`<p id="alignScore">${a.words.score}</p>
        ${a.words.alt === null ? nothing : html`<p id="alignAlt">${a.words.alt}</p>`}
        <p id="alignMove">${a.words.move}</p>`
      : html`<p id="alignNone">Nothing to match: ${a.belowTitle} or this floor has no outline or walls.</p>`}
    <button class="btn primary keep" id="alignApply" ?disabled=${!a.r || !a.words || a.words.move === "Already aligned"} @click=${() => h.applyAlign()}>Apply</button>
    <h4 class="pnl-h">Move</h4>
    <div class="al-cross" role="group" aria-label="Move this floor">
      ${mv("alignUp", "up", "Move this floor up", "\u2191", [0, -1])}${mv("alignLeft", "left", "Move this floor left", "\u2190", [-1, 0])}${mv("alignRight", "right", "Move this floor right", "\u2192", [1, 0])}${mv("alignDown", "down", "Move this floor down", "\u2193", [0, 1])}
    </div>
    <p class="al-label" id="alignStepLabel">Step (cm)</p>
    <div class="al-row" role="group" aria-labelledby="alignStepLabel">
      ${ALIGN_MOVE_STEPS.map((n) => html`<button class="btn keep" data-step=${n} aria-pressed=${steps.move === n ? "true" : "false"} aria-label=${`Move step ${n} cm`} @click=${() => h.setAlignStep("move", n)}>${n} cm</button>`)}
    </div>
    <h4 class="pnl-h">Turn</h4>
    <div class="al-row" role="group" aria-label="Turn this floor">
      ${turn("alignTurnL", "Turn this floor anticlockwise", "\u21B6 Anticlockwise", -1)}${turn("alignTurnR", "Turn this floor clockwise", "Clockwise \u21B7", 1)}
    </div>
    <p class="al-label" id="alignAngleLabel">Angle step (degrees)</p>
    <div class="al-row" role="group" aria-labelledby="alignAngleLabel">
      ${ALIGN_TURN_STEPS.map((n) => html`<button class="btn keep" data-angle=${n} aria-pressed=${steps.turn === n ? "true" : "false"} aria-label=${`Angle step ${n} degrees`} @click=${() => h.setAlignStep("turn", n)}>${n}\u00B0</button>`)}
    </div>
    <p id="alignWho">This floor moves. The floor below (faint lines) is drawn moving the other way.</p>
    <h4 class="pnl-h">Offset (cm)</h4>
    ${field("alignX", "x (right)", 0)}${field("alignY", "y (down)", 1)}
    <h4 class="pnl-h">Rotation (degrees)</h4>
    <label for="alignRot">turn (clockwise)</label>
    <input id="alignRot" type="text" inputmode="decimal" autocomplete="off" .value=${live(String(a.rot))} @change=${(e: Event) => h.setAlignRotation((e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}>
    <button class="btn keep" id="alignReset" ?disabled=${a.rot === 0 && a.cur[0] === 0 && a.cur[1] === 0} @click=${() => h.resetAlignOffset()}>Reset</button>
    <h4 class="pnl-h">Stairs</h4>
    ${!stairs || !stairs.rows.length ? html`<p id="alignStairsNone">No stairs on this floor</p>`
      : stairs.rows.every((r) => r.nearest === null) ? html`<p id="alignStairsNone">No stairs on ${stairs.belowTitle}</p>`
      : html`<ul id="alignStairs" class="al-stairs">${stairs.rows.map((r) => html`<li>${r.name}: ${r.distance === null || !r.nearest ? "no stair below" : html`${Math.round(r.distance)} cm from ${r.nearest.name}${r.angle === null ? nothing : `, ${(Math.round(r.angle * 10) / 10).toFixed(1)}\u00B0 off`}`}</li>`)}</ul>`}
    <button class="btn keep" id="alignStairsBtn" ?disabled=${!stairs?.can} @click=${() => h.alignStairs()}>Align stairs</button>
    <h4 class="pnl-h">External walls & copy</h4>
    <div class="al-row">
      <button class="btn keep" id="alignWallBtn" title="Rotate and shift this floor so its main external wall matches the floor below" @click=${() => h.alignExternalWall()}>Align external wall</button>
    </div>
    <div class="al-row">
      <button class="btn keep" id="copyPerimeterBtn" title="Copy the exterior outline from the floor below onto this floor" @click=${() => h.copyPerimeterFromBelow()}>Copy perimeter</button>
      <button class="btn keep" id="copyStairsBtn" title="Copy stairs from the floor below onto this floor" @click=${() => h.copyStairsFromBelow()}>Copy stairs</button>
    </div>
  </div>`;
}

/** The side panel: tabs, then the Help text or the selection's panel, or the Place or Add mode. */
export function asideView(h: FloorplanStudioEditor) {
  if (h.lightDesigner?.active) return html`<aside><div id="panel">${lightDesignerPanel(h)}</div></aside>`;
  const mode = effectiveMode(h), st = h.st;
  const sel = st.sel, selRoom = sel && sel.t === "room" ? sel.i : -1;
  const canPlace = h.placeIndex() >= 0 || (selRoom >= 0 && st.areaToPlace(selRoom).length > 0);
  const tab = (id: AsideMode, label: string, on: () => void, disabled = false) =>
    html`<button class="tab" role="tab" data-mode=${id} id=${`imode-${id}`} aria-selected=${mode === id ? "true" : "false"} ?disabled=${disabled} @click=${on}>${label}</button>`;
  // Help shows in every mode (R3); a tab click closes it (setAsideMode).
  const body = st.helpOpen ? html`<div id="panel">${helpPanel(() => h.toggleHelp())}</div>`
    : mode === "place" ? placeView(h, st, h.placeIndex()) : mode === "add" ? addDevView(h, st) : mode === "link" ? linkView(h, st) : mode === "align" ? alignView(h)
    : html`<div id="panel">${selectionPanel(h.ctx())}</div>`;
  return html`<aside>
    <div class="tabs imodes" role="tablist" aria-label="Inspector">
      ${tab("selection", "Selection", () => h.setAsideMode("selection"))}
      ${tab("place", "Place", () => h.setAsideMode("place"), !canPlace)}
      ${tab("add", "Add", () => h.setAsideMode("add"))}
      ${mode === "link" ? tab("link", "Link", () => undefined) : nothing}
      ${mode === "align" ? tab("align", "Align", () => undefined) : nothing}
    </div>
    ${body}
  </aside>`;
}

// S64.1: Lazy zero-import modal dialogs chunk (`floorplan-studio-dialogs-<hash>.js`).
// Holds cover, floor-off, vacuum, and chooser dialog templates + handlers so the main card pays only the opener state.
import type { html as Html } from "lit";
import type { Device, Door } from "../../core";
import type { FloorplanStudioCard } from "../floorplan-studio-card";

export const DIALOGS_CHUNK = "fp-dialogs-v1";

export type CardCtxTarget =
  | { kind: "dev"; index: number }
  | { kind: "furn"; index: number }
  | { kind: "room"; index: number }
  | { kind: "canvas" };

export interface CardCtxMenu { x: number; y: number; target: CardCtxTarget }

const CTX_TOGGLE_TYPES = new Set(["light", "switch", "plug", "fan", "media", "tv", "speaker", "cover", "lock", "climate", "ac", "heater"]);
const OFF_GROUPS = ["lights", "switches", "plugs", "fans", "media"] as const;
const OFF_GROUP_LABEL: Record<(typeof OFF_GROUPS)[number], string> = { lights: "Lights", switches: "Switches", plugs: "Plugs", fans: "Fans", media: "Media" };
const OFF_DOMAINS = ["light", "switch", "media_player"];
function floorOffCalls(rows: readonly { entities: readonly string[] }[]) {
  const by = new Map<string, string[]>([...OFF_DOMAINS, "homeassistant"].map((d) => [d, []]));
  const seen = new Set<string>();
  for (const r of rows) for (const e of r.entities) {
    if (seen.has(e)) continue;
    seen.add(e);
    const d = e.split(".")[0] ?? "";
    by.get(OFF_DOMAINS.includes(d) ? d : "homeassistant")!.push(e);
  }
  return [...by].filter(([, ids]) => ids.length).map(([domain, ids]) => ({ domain, service: "turn_off", data: { entity_id: ids } }));
}

const DIALOGS_CSS = `
.fp-dialog-backdrop{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35)}
.fp-dialog{background:var(--fp-room);color:var(--fp-ink);border-radius:8px;padding:16px 20px;min-width:200px;box-shadow:0 4px 16px rgba(0,0,0,.3)}
.fp-dialog p{margin:0 0 14px;font:14px/1.3 var(--fp-font,system-ui,sans-serif)}
.fp-dialog-actions{display:flex;justify-content:flex-end;gap:8px}
.fp-dialog-actions button{font:13px/1.2 var(--fp-font,system-ui,sans-serif);color:var(--fp-ink);background:var(--fp-bg);border:1px solid var(--fp-idle);border-radius:6px;padding:6px 14px;cursor:pointer}
.fp-dialog-actions button.confirm{color:var(--fp-on-dark,#fff);background:var(--fp-primary);border-color:var(--fp-primary)}
.fp-vacuum-dialog .fp-dialog-actions{flex-wrap:wrap}
.fp-dialog-actions button:disabled{opacity:.45;cursor:default}
.fp-chooser-list{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}
.fp-chooser-list button{display:flex;justify-content:space-between;gap:12px;text-align:left;font:13px/1.2 var(--fp-font,system-ui,sans-serif);color:var(--fp-ink);background:var(--fp-bg);border:1px solid var(--fp-idle);border-radius:6px;padding:8px 12px;cursor:pointer}
.fp-chooser-list button .state{opacity:.7;white-space:nowrap}
.fp-chooser-dialog .fp-dialog-actions{justify-content:flex-end}
.fp-off-dialog{display:flex;flex-direction:column;max-width:min(360px,calc(100% - 32px));max-height:calc(100% - 32px);box-sizing:border-box}
.fp-off-list{overflow-y:auto;margin:0 0 14px;min-height:0}
.fp-off-group{border:none;margin:0 0 8px;padding:0}
.fp-off-group legend{padding:0;font:600 12px/1.6 var(--fp-font,system-ui,sans-serif)}
.fp-off-row{display:flex;align-items:center;gap:8px;min-height:32px;font:13px/1.3 var(--fp-font,system-ui,sans-serif);cursor:pointer}
.fp-off-row input{width:18px;height:18px;margin:0;flex:0 0 auto;accent-color:var(--fp-primary)}
.fp-off-via{font-size:11px;color:var(--fp-text)}
.fp-ctx-backdrop{position:fixed;inset:0;z-index:20}
.fp-ctx{position:fixed;z-index:21;min-width:170px;max-width:240px;display:flex;flex-direction:column;gap:2px;padding:6px;background:var(--fp-room);color:var(--fp-ink);border:1px solid var(--fp-idle);border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.32)}
.fp-ctx-h{padding:4px 8px 6px;margin-bottom:2px;border-bottom:1px solid color-mix(in srgb,var(--fp-idle) 35%,transparent);font:600 12px/1.2 var(--fp-font,system-ui,sans-serif);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fp-ctx button{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;text-align:left;border:none;background:transparent;color:inherit;font:13px/1.3 var(--fp-font,system-ui,sans-serif);padding:6px 8px;border-radius:6px;cursor:pointer}
.fp-ctx button:hover,.fp-ctx button:focus-visible{background:color-mix(in srgb,var(--fp-ink) 10%,transparent);outline:none}
@media (pointer:coarse){.fp-dialog-actions button{min-height:44px;min-width:44px}.fp-chooser-list button,.fp-off-row,.fp-ctx button{min-height:44px}}
.fp-ml{position:fixed;z-index:26;width:248px;padding:10px 12px;border-radius:10px;background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#eee);border:1px solid var(--divider-color,rgba(255,255,255,.16));box-shadow:0 8px 28px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:8px;font:13px/1.3 var(--ha-font-family-body,system-ui,sans-serif)}
.fp-ml-h{display:flex;align-items:center;justify-content:space-between;font-weight:600}
.fp-ml-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.fp-ml-btn{flex:1;padding:5px 8px;border-radius:6px;border:1px solid var(--divider-color,rgba(255,255,255,.2));background:transparent;color:inherit;cursor:pointer;font-size:12px}
.fp-ml-sw{width:22px;height:22px;border-radius:50%;border:1px solid rgba(255,255,255,.35);cursor:pointer;padding:0}
`;

export interface DialogDeps {
  html: typeof Html;
  nothing: unknown;
  t: (key: string, vars?: Record<string, string | number>) => string;
  fireEvent: (el: HTMLElement, type: string, detail?: unknown) => void;
  callService: (c: FloorplanStudioCard, domain: string, service: string, data?: Record<string, unknown>) => void;
  coverService: (c: FloorplanStudioCard, door: Door) => "open_cover" | "close_cover";
  closeCover: (c: FloorplanStudioCard) => void;
  closeOff: (c: FloorplanStudioCard) => void;
  closeVacuum: (c: FloorplanStudioCard) => void;
  closeChooser: (c: FloorplanStudioCard) => void;
  closeCtx: (c: FloorplanStudioCard) => void;
  closeMultiLight: (c: FloorplanStudioCard) => void;
  openPopup: (c: FloorplanStudioCard, sub: { device: Device; index: number }, at: { x: number; y: number }) => void;
  openHistory: (c: FloorplanStudioCard, entity: string, name: string) => void;
  pickRoom: (c: FloorplanStudioCard, index: number) => void;
  resetView: (c: FloorplanStudioCard) => void;
  toggleView: (c: FloorplanStudioCard) => void;
  toggleLabels: (c: FloorplanStudioCard) => void;
  toggleDeviceIcons: (c: FloorplanStudioCard) => void;
}

function chooserEntityName(card: FloorplanStudioCard, entityId: string): string {
  const friendly = card._hass?.states[entityId]?.attributes?.friendly_name;
  if (typeof friendly === "string" && friendly) return friendly;
  const cat = Array.isArray(card._layout?.catalog) ? card._layout!.catalog.find((c) => c?.entity === entityId)?.name : undefined;
  return typeof cat === "string" && cat ? cat : entityId;
}

function chooserEntityState(c: FloorplanStudioCard, entityId: string): string {
  const st = c._hass?.states[entityId];
  if (!st || typeof st.state !== "string") return "";
  const unit = st.attributes?.unit_of_measurement;
  return typeof unit === "string" && unit ? `${st.state} ${unit}` : st.state;
}

function vacuumDisabled(c: FloorplanStudioCard): boolean {
  const d = c._vacuumDialog;
  if (!d) return true;
  const s = c._hass?.states[d.entity]?.state;
  return !s || s === "unavailable" || s === "unknown";
}

export function renderCoverDialog(d: DialogDeps, c: FloorplanStudioCard): unknown {
  const door = c._coverDialog;
  if (!door?.cover) return null;
  const { html, t } = d;
  const closing = d.coverService(c, door) === "close_cover";
  return html`<style>${DIALOGS_CSS}</style>
    <div class="fp-dialog-backdrop" @keydown=${c._onDialogKeydown}>
      <div class="fp-dialog" role="dialog" aria-modal="true" aria-labelledby="fp-dialog-title">
        <p id="fp-dialog-title">${closing ? t("Close {name}?", { name: door.name }) : t("Open {name}?", { name: door.name })}</p>
        <div class="fp-dialog-actions">
          <button type="button" class="cancel" @click=${() => d.closeCover(c)}>${t("Cancel")}</button>
          <button type="button" class="confirm" @click=${() => {
            if (door.cover) d.callService(c, "cover", d.coverService(c, door), { entity_id: door.cover });
            d.closeCover(c);
          }}>${closing ? t("Close") : t("Open")}</button>
        </div>
      </div>
    </div>
  `;
}

export function renderOffDialog(d: DialogDeps, c: FloorplanStudioCard): unknown {
  const dlg = c._offDialog;
  if (!dlg) return null;
  const { html, nothing, t } = d;
  const n = dlg.ticked.filter(Boolean).length;
  const tick = (i: number, on: boolean) => {
    if (i < 0 || i >= dlg.ticked.length) return;
    dlg.ticked = dlg.ticked.map((v, j) => (j === i ? on : v));
    c.requestUpdate();
  };
  return html`<style>${DIALOGS_CSS}</style>
    <div class="fp-dialog-backdrop" @keydown=${c._onDialogKeydown}>
      <div class="fp-dialog fp-off-dialog" role="dialog" aria-modal="true" aria-labelledby="fp-off-title">
        <p id="fp-off-title">${t("Turn off on {name}", { name: dlg.title })}</p>
        <div class="fp-off-list">
          ${OFF_GROUPS.map((g) => {
            const idx = dlg.rows.flatMap((r, i) => (r.group === g ? [i] : []));
            return idx.length ? html`<fieldset class="fp-off-group"><legend>${t("{group} · {n}", { group: t(OFF_GROUP_LABEL[g]), n: idx.length })}</legend>
              ${idx.map((i) => { const r = dlg.rows[i]!; return html`<label class="fp-off-row" data-entity=${r.entity}><input type="checkbox" .checked=${dlg.ticked[i] ?? false} @change=${(e: Event) => tick(i, (e.target as HTMLInputElement).checked)} /><span>${r.name}${r.via ? html` <span class="fp-off-via">${t("with {name}", { name: r.via })}</span>` : nothing}</span></label>`; })}
            </fieldset>` : nothing;
          })}
        </div>
        <div class="fp-dialog-actions">
          <button type="button" class="cancel" @click=${() => d.closeOff(c)}>${t("Cancel")}</button>
          <button type="button" class="confirm" ?disabled=${n === 0} @click=${() => {
            for (const call of floorOffCalls(dlg.rows.filter((_, i) => dlg.ticked[i]))) d.callService(c, call.domain, call.service, call.data);
            d.closeOff(c);
          }}>${t("Turn off {n}", { n })}</button>
        </div>
      </div>
    </div>
  `;
}

export function renderVacuumDialog(d: DialogDeps, c: FloorplanStudioCard): unknown {
  const dev: Device | null = c._vacuumDialog;
  if (!dev) return null;
  const { html, t } = d;
  const disabled = vacuumDisabled(c);
  const act = (service: "start" | "pause" | "return_to_base") => {
    d.callService(c, "vacuum", service, { entity_id: dev.entity });
    d.closeVacuum(c);
  };
  return html`<style>${DIALOGS_CSS}</style>
    <div class="fp-dialog-backdrop" @keydown=${c._onDialogKeydown}>
      <div class="fp-dialog fp-vacuum-dialog" role="dialog" aria-modal="true" aria-labelledby="fp-vacuum-dialog-title">
        <p id="fp-vacuum-dialog-title">${dev.name ?? dev.id}</p>
        <div class="fp-dialog-actions">
          <button type="button" class="cancel" @click=${() => d.closeVacuum(c)}>${t("Cancel")}</button>
          <button type="button" ?disabled=${disabled} @click=${() => act("start")}>${t("Start")}</button>
          <button type="button" ?disabled=${disabled} @click=${() => act("pause")}>${t("Pause")}</button>
          <button type="button" class="confirm" ?disabled=${disabled} @click=${() => act("return_to_base")}>${t("Return to dock")}</button>
        </div>
      </div>
    </div>
  `;
}

export function renderChooserDialog(d: DialogDeps, card: FloorplanStudioCard): unknown {
  const dlg = card._chooserDialog;
  if (!dlg) return null;
  const { html, t } = d;
  return html`<style>${DIALOGS_CSS}</style>
    <div class="fp-dialog-backdrop" @keydown=${card._onDialogKeydown} @click=${(e: Event) => { if (e.target === e.currentTarget) d.closeChooser(card); }}>
      <div class="fp-dialog fp-chooser-dialog" role="dialog" aria-modal="true" aria-labelledby="fp-chooser-dialog-title">
        <p id="fp-chooser-dialog-title">${[dlg.title, dlg.line?.()].filter(Boolean).join(" · ")}</p>
        <div class="fp-chooser-list">
          ${dlg.entities.map((id) => html`<button type="button" @click=${() => { d.closeChooser(card); d.fireEvent(card, "hass-more-info", { entityId: id }); }}><span class="name">${chooserEntityName(card, id)}</span><span class="state">${chooserEntityState(card, id)}</span></button>`)}
        </div>
        <div class="fp-dialog-actions">
          <button type="button" class="cancel" @click=${() => d.closeChooser(card)}>${t("Cancel")}</button>
        </div>
      </div>
    </div>
  `;
}

export function resolveCtxMenu(c: FloorplanStudioCard, x: number, y: number, el: Element | null): CardCtxMenu | null {
  if (!c._floor()) return null;
  let target: CardCtxTarget = { kind: "canvas" };
  if (c._shows3d()) {
    const h = c._view3d?.hit(x, y);
    if (h?.kind === "device") target = { kind: "dev", index: h.index };
    else if (h?.kind === "solid" && h.solid.kind === "furniture" && typeof h.solid.ref.index === "number") target = { kind: "furn", index: h.solid.ref.index };
    else if (h?.kind === "solid" && h.solid.kind === "room" && typeof h.solid.ref.index === "number") target = { kind: "room", index: h.solid.ref.index };
  } else {
    const dx = el?.closest?.("g[data-x], [data-xbar]"), df = el?.closest?.("[data-f]"), dr = el?.closest?.("[data-r]");
    if (dx) target = { kind: "dev", index: Number(dx.getAttribute("data-x") ?? dx.getAttribute("data-xbar") ?? -1) };
    else if (df) target = { kind: "furn", index: Number(df.getAttribute("data-f") ?? -1) };
    else if (dr) target = { kind: "room", index: Number(dr.getAttribute("data-r") ?? -1) };
  }
  return { x, y, target };
}

function renderCtxMenu(d: DialogDeps, c: FloorplanStudioCard): unknown {
  const m = c._ctxMenu;
  const fl = c._floor();
  if (!m || !fl) return null;
  const { html, nothing, t } = d;
  const kiosk = c._kiosk();
  const replaying = c._replayGuard().replaying();
  const left = Math.max(8, Math.min(m.x, (globalThis.innerWidth ?? 800) - 210));
  const top = Math.max(8, Math.min(m.y, (globalThis.innerHeight ?? 600) - 180));
  const act = (fn: () => void) => () => { d.closeCtx(c); fn(); };
  let title = "";
  const rows: unknown[] = [];

  if (m.target.kind === "dev") {
    const dev = fl.devices[m.target.index];
    if (!dev) return null;
    const st = c._hass?.states[dev.entity];
    const isOn = st?.state === "on" || st?.state === "open" || st?.state === "playing" || st?.state === "unlocked";
    title = dev.name || String(st?.attributes?.friendly_name ?? dev.entity);
    if (!replaying && dev.entity && CTX_TOGGLE_TYPES.has(dev.type)) {
      const dom = dev.entity.split(".")[0] ?? "homeassistant";
      const svc = dom === "cover" ? (isOn ? "close_cover" : "open_cover")
        : dom === "lock" ? (isOn ? "lock" : "unlock")
          : isOn ? "turn_off" : "turn_on";
      const lbl = dom === "cover" ? (isOn ? t("Close") : t("Open")) : isOn ? t("Turn off") : t("Turn on");
      rows.push(html`<button type="button" data-ctx="toggle" @click=${act(() => d.callService(c, dom, svc, { entity_id: dev.entity }))}>${lbl}</button>`);
    }
    rows.push(html`<button type="button" data-ctx="popup" @click=${act(() => d.openPopup(c, { device: dev, index: m.target.kind === "dev" ? m.target.index : 0 }, { x: m.x, y: m.y }))}>${t("Overview")}</button>`);
    if (!kiosk && dev.entity) {
      rows.push(html`<button type="button" data-ctx="more" @click=${act(() => d.fireEvent(c, "hass-more-info", { entityId: dev.entity }))}>${t("More info")}</button>`);
      rows.push(html`<button type="button" data-ctx="history" @click=${act(() => d.openHistory(c, dev.entity, title))}>${t("History")}</button>`);
    }
  } else if (m.target.kind === "furn") {
    const fn = fl.furniture?.[m.target.index];
    if (!fn) return null;
    title = fn.name || fn.symbol;
    if (!kiosk && fn.entity) {
      rows.push(html`<button type="button" data-ctx="more" @click=${act(() => d.fireEvent(c, "hass-more-info", { entityId: fn.entity }))}>${t("More info")}</button>`);
      rows.push(html`<button type="button" data-ctx="history" @click=${act(() => d.openHistory(c, fn.entity!, title))}>${t("History")}</button>`);
    }
  } else if (m.target.kind === "room") {
    const rm = fl.rooms[m.target.index];
    if (!rm) return null;
    title = rm.name;
    rows.push(html`<button type="button" data-ctx="room" @click=${act(() => d.pickRoom(c, m.target.kind === "room" ? m.target.index : 0))}>${t("Overview")}</button>`);
    rows.push(html`<button type="button" data-ctx="fit" @click=${act(() => d.resetView(c))}>${t("Fit")}</button>`);
  } else {
    rows.push(html`<button type="button" data-ctx="fit" @click=${act(() => d.resetView(c))}>${t("Fit")}</button>`);
    rows.push(html`<button type="button" data-ctx="view" @click=${act(() => d.toggleView(c))}>${c._shows3d() ? "2D" : "3D"}</button>`);
    rows.push(html`<button type="button" data-ctx="labels" @click=${act(() => d.toggleLabels(c))}>${t("Labels")}</button>`);
    rows.push(html`<button type="button" data-ctx="devicons" @click=${act(() => d.toggleDeviceIcons(c))}>${t("Device icons")}</button>`);
  }
  if (!rows.length) return null;
  return html`
    <style>${DIALOGS_CSS}</style>
    <div class="fp-ctx-backdrop" @click=${() => d.closeCtx(c)} @contextmenu=${(e: Event) => { e.preventDefault(); d.closeCtx(c); }}></div>
    <div class="fp-ctx" role="menu" style="left:${left}px;top:${top}px" @keydown=${c._onDialogKeydown} @contextmenu=${(e: Event) => e.preventDefault()}>
      ${title ? html`<div class="fp-ctx-h">${title}</div>` : nothing}
      ${rows}
    </div>
  `;
}

const ML_SWATCHES: readonly [string, [number, number]][] = [
  ["#ff9e3d", [30, 76]], ["#ff5e5b", [1, 64]], ["#e040fb", [291, 74]], ["#7c4dff", [260, 70]], ["#29b6f6", [199, 83]], ["#26a69a", [174, 77]],
];
const ML_WHITES: readonly [string, number, string][] = [["2700K", 2700, "#ffc785"], ["4000K", 4000, "#fff0d6"], ["6500K", 6500, "#dceeff"]];

function hexToHsCard(hex: string): [number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [36, 65];
  const n = parseInt(m[1], 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), df = max - min;
  let h = 0;
  if (df > 1e-6) h = max === r ? ((g - b) / df + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / df + 2) * 60 : ((r - g) / df + 4) * 60;
  return [Math.round(h) % 360, max <= 1e-6 ? 0 : Math.round((df / max) * 100)];
}

/** S139: Floating multi-light popover shown after drag-selecting lights on the card. */
function renderMultiLightPopover(d: DialogDeps, c: FloorplanStudioCard): unknown {
  const ml = c._multiLight;
  if (!ml || !ml.entities.length) return null;
  const { html, t } = d;
  const left = Math.max(8, Math.min(ml.x, window.innerWidth - 260));
  const top = Math.max(8, Math.min(ml.y, window.innerHeight - 280));
  const send = (service: "turn_on" | "turn_off", data: Record<string, unknown> = {}) => {
    d.callService(c, "light", service, { entity_id: ml.entities, ...data });
  };
  return html`
    <style>${DIALOGS_CSS}</style>
    <div class="fp-ctx-backdrop" @click=${() => d.closeMultiLight(c)}></div>
    <div class="fp-ml" role="dialog" aria-label=${t("Lights")} style="left:${left}px;top:${top}px" @keydown=${c._onDialogKeydown}>
      <div class="fp-ml-h"><span>${t("Lights")} (${ml.entities.length})</span><button type="button" class="fp-ml-btn" aria-label=${t("Close")} style="flex:0;padding:2px 8px" @click=${() => d.closeMultiLight(c)}>${"×"}</button></div>
      <div class="fp-ml-row">
        <button type="button" class="fp-ml-btn" @click=${() => send("turn_on")}>${t("On")}</button>
        <button type="button" class="fp-ml-btn" @click=${() => send("turn_off")}>${t("Off")}</button>
      </div>
      <label style="font-size:11px;display:flex;flex-direction:column;gap:2px">${t("Brightness")}<input type="range" min="1" max="100" value="80" @change=${(e: Event) => send("turn_on", { brightness_pct: Number((e.target as HTMLInputElement).value) })}></label>
      <div class="fp-ml-row">
        <input type="color" value="#ffb469" title=${t("Colour")} style="width:30px;height:24px;padding:0;border:0;background:transparent" @change=${(e: Event) => send("turn_on", { hs_color: hexToHsCard((e.target as HTMLInputElement).value) })}>
        ${ML_SWATCHES.map(([hex, hs]) => html`<button type="button" class="fp-ml-sw" style="background:${hex}" @click=${() => send("turn_on", { hs_color: hs })}></button>`)}
      </div>
      <div class="fp-ml-row">
        ${ML_WHITES.map(([lbl, k, hex]) => html`<button type="button" class="fp-ml-btn" style="border-bottom:3px solid ${hex}" @click=${() => send("turn_on", { color_temp_kelvin: k })}>${lbl}</button>`)}
      </div>
      <label style="font-size:11px;display:flex;flex-direction:column;gap:2px">${t("White temp")}<input type="range" min="2000" max="6500" step="100" value="2700" @change=${(e: Event) => send("turn_on", { color_temp_kelvin: Number((e.target as HTMLInputElement).value) })}></label>
    </div>
  `;
}

export function renderDialogs(d: DialogDeps, c: FloorplanStudioCard): unknown {
  return c._coverDialog ? renderCoverDialog(d, c)
    : c._vacuumDialog ? renderVacuumDialog(d, c)
    : c._chooserDialog ? renderChooserDialog(d, c)
    : c._offDialog ? renderOffDialog(d, c)
    : c._multiLight ? renderMultiLightPopover(d, c)
    : c._ctxMenu ? renderCtxMenu(d, c)
    : null;
}

export function handleDialogKeydown(d: DialogDeps, c: FloorplanStudioCard, e: KeyboardEvent): void {
  if (e.key === "Escape") {
    e.preventDefault();
    if (c._ctxMenu) d.closeCtx(c);
    else if (c._multiLight) d.closeMultiLight(c);
    else if (c._vacuumDialog) d.closeVacuum(c);
    else if (c._chooserDialog) d.closeChooser(c);
    else if (c._offDialog) d.closeOff(c);
    else d.closeCover(c);
    return;
  }
  if (e.key !== "Tab") return;
  const root = c.shadowRoot;
  const buttons = root ? [...root.querySelectorAll<HTMLElement>(".fp-dialog-actions button:not(:disabled), .fp-chooser-list button, .fp-off-list input")] : [];
  if (buttons.length < 2) return;
  const first = buttons[0]!, last = buttons[buttons.length - 1]!;
  const active = root?.activeElement;
  if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
}

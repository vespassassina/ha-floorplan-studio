// S14.2: the tap popup's markup and its placement. The card owns the state (floorplan-studio-card.ts); this draws it.
import { css, html, nothing } from "lit";
import type { Device, Door, InfoRow } from "../core";
import type { FanCaps, LightCaps, PopupOp } from "./popup";
import { mark, t } from "../core/i18n";

/** What a popup is about: a device, a door or an appliance, reduced to what the popup reads. `key` tells one subject from another (a second tap on the same one closes). */
export interface PopupSubject {
  key: string;
  name: string;
  type: string;
  /** The device's own entity: what the button operates and the state line reads. */
  entity?: string;
  /** Every entity it names: More info opens the one, or the chooser for several. */
  entities: string[];
  /** A door with a cover: its button opens the card's confirm dialog. */
  door?: Door;
  /** A plug's power sensor, for the state line. */
  powerEntity?: string;
  /** S22.1: a light with a `bound` relay: its state line and its button count the relay (`lampOp`). */
  lamp?: Device;
  /** B53.11: a linked appliance or plant: its symbol and (plant) threshold, for the status line. */
  link?: { sym: string; min?: number; plugs?: string[] };
  /** B53.13: print the power and energy lines under the state (a linked piece, or a tv with a plug attached). */
  meters?: true;
}

export type SliderKind = "b" | "t" | "h" | "s";

export interface PopupView {
  subject: PopupSubject;
  /** The state line (`stateText`), the same text the tooltip shows. */
  text: string;
  op: PopupOp | null;
  /** A cover door's button label ("Open" or "Close"). */
  doorLabel: string | null;
  confirming: boolean;
  /** Kiosk mode: More info is left out, so a tap cannot reach Home Assistant's dialog. */
  kiosk: boolean;
  caps: LightCaps | null;
  /** S33.2: a fan with a speed slider, or null. */
  fan: FanCaps | null;
  /** brightness percent, kelvin, hue degrees, fan speed percent; null when the entity does not say. */
  level: Record<SliderKind, number | null>;
  /** S64.2: optional rich content injected by a lazy chunk (e.g. car telemetry & controls). */
  extra?: unknown;
  /** S24.7 (A3): what Home Assistant's registries know (`deviceInfo`), folded under "Details". It replaces the ▸ chevron every
   *  row used to carry. Empty in kiosk, as More info is. */
  info: InfoRow[];
  act(): void;
  cancel(): void;
  more(): void;
  history?(): void;
  key(e: KeyboardEvent): void;
  /** `input` moves the shown value only; `change` (a release) is the one service call. */
  slide(kind: SliderKind, value: number, commit: boolean): void;
  /** S31.8: drawn in the phone's bottom sheet (the Device level), not floating: no absolute position, no border. */
  inSheet?: boolean;
  /** S151: floating popup drag, resize, and double-click size reset handlers. */
  onDrag?(e: PointerEvent): void;
  onResize?(e: PointerEvent): void;
  onResetSize?(e: MouseEvent): void;
}

export const POPUP_CSS = css`.fp-pop{position:absolute;z-index:3;box-sizing:border-box;width:min(248px,calc(100% - 8px));max-height:calc(100% - 16px);display:flex;flex-direction:column;gap:6px;padding:10px 12px;color:var(--fp-ink);background:var(--fp-room);border:1px solid var(--fp-idle);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.35);font:13px/1.3 var(--fp-font,system-ui,sans-serif)}.fp-pop:not(.fp-pop-sheet) .fp-pop-head{cursor:grab;user-select:none;touch-action:none}.fp-pop.fp-pop-drag .fp-pop-head{cursor:grabbing}.fp-pop-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none}.fp-pop-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:8px;height:8px;background:linear-gradient(135deg,transparent 42%,color-mix(in srgb,var(--fp-ink) 45%,transparent) 42%,color-mix(in srgb,var(--fp-ink) 45%,transparent) 54%,transparent 54%,transparent 72%,color-mix(in srgb,var(--fp-ink) 45%,transparent) 72%,color-mix(in srgb,var(--fp-ink) 45%,transparent) 84%,transparent 84%);opacity:.55}.fp-pop:hover .fp-pop-resize::after{opacity:1}.fp-pop-sliders{display:flex;flex-direction:column;gap:4px;min-height:0;overflow-y:auto;flex:0 1 auto}.fp-pop>*{flex-shrink:0}.fp-pop>.fp-pop-sliders{flex-shrink:1}.fp-pop-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.fp-pop-name{font-weight:600;font-size:14px;overflow-wrap:anywhere;min-width:0}.fp-pop-state{font-size:12px;font-weight:600;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--fp-ink) 10%,transparent);opacity:.9;overflow-wrap:anywhere;white-space:pre-line;flex-shrink:0;max-width:55%;text-align:right}.fp-pop-state:empty{display:none}.fp-pop-actions{display:flex;align-items:center;gap:6px}.fp-pop button{min-height:44px;font:14px/1.2 var(--fp-font,system-ui,sans-serif);color:var(--fp-ink);background:var(--fp-bg);border:1px solid var(--fp-idle);border-radius:8px;padding:0 12px;cursor:pointer}.fp-pop button.fp-pop-primary{color:var(--fp-on-dark,#fff);background:var(--fp-primary);border-color:var(--fp-primary);font-weight:600;flex:1}.fp-pop button.fp-pop-more{flex:0 0 auto;white-space:nowrap;background:transparent;border-color:transparent;text-decoration:underline;min-height:36px;padding:0 10px;font-size:12px}.fp-pop-confirm{display:flex;gap:8px}.fp-pop-confirm button{flex:1}.fp-pop label{display:flex;flex-direction:column;gap:2px;font-size:12px}.fp-pop label span{display:flex;justify-content:space-between;opacity:.8}.fp-pop input[type="range"]{width:100%;height:34px;margin:0;accent-color:var(--fp-primary);cursor:pointer}@media (pointer:coarse){.fp-pop input[type="range"]:not(.fp-pop-hue){height:44px}}.fp-pop input.fp-pop-hue{background:linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);border-radius:8px;height:20px;margin:6px 0;-webkit-appearance:none;appearance:none}.fp-pop input.fp-pop-hue::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:28px;border-radius:6px;background:var(--fp-ink);border:2px solid var(--fp-room)}.fp-pop input.fp-pop-hue::-moz-range-thumb{width:22px;height:28px;border-radius:6px;background:var(--fp-ink);border:2px solid var(--fp-room)}.fp-pop-info summary{cursor:pointer;min-height:32px;display:flex;align-items:center;font-size:12px;opacity:.8}.fp-pop-info dl{margin:4px 0 0;font-size:11px;line-height:1.4}.fp-pop-info dl>div{display:flex;gap:6px}.fp-pop-info dt{flex:0 0 84px;opacity:.8}.fp-pop-info dd{margin:0;min-width:0;overflow-wrap:anywhere}.fp-tip{position:absolute;left:0;top:0;z-index:3;pointer-events:none;max-width:min(260px,90%);padding:4px 8px;color:var(--fp-ink);background:var(--fp-room);border:1px solid var(--fp-idle);border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);font:12px/1.3 var(--fp-font,system-ui,sans-serif);display:flex;flex-direction:column}.fp-tip[hidden]{display:none}.fp-tip b{font-weight:600;overflow-wrap:anywhere}.fp-tip span{opacity:.8}`;

const RANGE: Record<SliderKind, { label: string; unit: string }> = { b: { label: mark("Brightness"), unit: " %" }, t: { label: mark("Colour temperature"), unit: " K" }, h: { label: mark("Colour"), unit: "°" }, s: { label: mark("Speed"), unit: " %" } };

/** The popup, drawn from `v`. Every string reaches the page through lit's text bindings, which escape it (finding 2). */
export function popupTemplate(v: PopupView) {
  const s = v.subject;
  const slider = (kind: SliderKind, min: number, max: number, step: number, cls = "") => {
    const val = v.level[kind];
    return html`<label>
      <span>${t(RANGE[kind].label)}<output>${val === null ? "–" : `${val}${RANGE[kind].unit}`}</output></span>
      <input type="range" class=${cls} aria-label=${t(RANGE[kind].label)} min=${min} max=${max} step=${step} .value=${String(val ?? min)}
        @input=${(e: Event) => v.slide(kind, Number((e.target as HTMLInputElement).value), false)}
        @change=${(e: Event) => v.slide(kind, Number((e.target as HTMLInputElement).value), true)} />
    </label>`;
  };
  const label = v.doorLabel ?? v.op?.label ?? null;
  const more = s.entities.length && !v.kiosk ? html`<button type="button" class="fp-pop-more" @click=${v.more}>${t("More info")}</button>` : nothing;
  const hist = v.history ? html`<button type="button" class="fp-pop-more fp-pop-hist" @click=${v.history}>${t("History")}</button>` : nothing;
  const actions = label === null ? (hist === nothing ? more : html`<div class="fp-pop-actions">${more}${hist}</div>`)
    : v.confirming && v.op?.confirm
      ? html`<div class="fp-pop-confirm"><button type="button" class="fp-pop-primary fp-pop-do" @click=${v.act}>${v.op.confirm}</button><button type="button" class="fp-pop-cancel" @click=${v.cancel}>${t("Cancel")}</button></div>${more}${hist}`
      : html`<div class="fp-pop-actions"><button type="button" class="fp-pop-primary fp-pop-do" @click=${v.act}>${label}</button>${more}${hist}</div>`;
  return html`<div class=${v.inSheet ? "fp-pop fp-pop-sheet" : "fp-pop"} role="dialog" aria-label=${s.name} data-pop @keydown=${v.key}>
    <div class="fp-pop-head" @pointerdown=${v.inSheet ? undefined : v.onDrag}><div class="fp-pop-name">${s.name}</div><div class="fp-pop-state">${v.text}</div></div>
    ${v.extra ?? nothing}
    ${v.fan ? html`<div class="fp-pop-sliders">${slider("s", 0, 100, v.fan.step)}</div>` : nothing}
    ${v.caps && (v.caps.brightness || v.caps.temp || v.caps.hue) ? html`<div class="fp-pop-sliders">
      ${v.caps.brightness ? slider("b", 1, 100, 1) : nothing}
      ${v.caps.temp ? slider("t", v.caps.temp.min, v.caps.temp.max, 50) : nothing}
      ${v.caps.hue ? slider("h", 0, 360, 1, "fp-pop-hue") : nothing}
    </div>` : nothing}
    ${actions}
    ${v.info.length && !v.kiosk ? html`<details class="fp-pop-info"><summary>${t("Details")}</summary><dl>${v.info.map((r) => html`<div><dt>${r.label}</dt><dd>${r.value}</dd></div>`)}</dl></details>` : nothing}
    ${v.inSheet ? nothing : html`<div class="fp-pop-resize" role="separator" aria-label=${t("Resize")} @pointerdown=${v.onResize} @dblclick=${v.onResetSize}></div>`}
  </div>`;
}

/** The part of the page the user sees, in client coordinates: the visual viewport (pinch zoom, an on-screen keyboard) when the
 *  browser has one, else the window. */
function visibleBox(): { left: number; top: number; right: number; bottom: number } {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  if (vv && vv.width > 0 && vv.height > 0) return { left: vv.offsetLeft, top: vv.offsetTop, right: vv.offsetLeft + vv.width, bottom: vv.offsetTop + vv.height };
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

/**
 * Puts `el` (absolutely positioned in `host`) just below the point (client x, y), above it when there is no room below, and
 * inside the host either way. S22.2: "inside" is the host cut to what the user can see (`visibleBox`), so on a card taller than
 * the screen a tap low on the plan opens the popup above the point, not under the bottom edge. The popup's height is capped to
 * that box, and its sliders scroll (POPUP_CSS). A host scrolled almost out of sight (less than 40 px showing) falls back to the
 * host's own box, the rule before S22.2.
 */
export function placeNear(el: HTMLElement, host: HTMLElement, x: number, y: number, gap = 14, beside: DOMRect | null = null): void {
  const h = host.getBoundingClientRect(), v = visibleBox();
  let L = Math.max(h.left, v.left), T = Math.max(h.top, v.top), R = Math.min(h.right, v.right), B = Math.min(h.bottom, v.bottom);
  if (R - L < 40 || B - T < 40) ({ left: L, top: T, right: R, bottom: B } = h);
  el.style.maxHeight = `${Math.max(0, Math.round(B - T - 16))}px`; // the CSS cap (100% - 16px) for a host in full view
  const w = el.offsetWidth, ht = el.offsetHeight;
  const clampTop = (t: number) => Math.max(T + 4, Math.min(B - ht - 4, t));
  // Beside a list row, the popup goes to the side of the list and lines up with the row, so the rows under it stay reachable.
  if (beside) {
    const right = beside.right + 8, room = right + w + 4 <= R;
    el.style.left = `${Math.round(Math.max(L + 4, room ? right : beside.left - w - 8) - h.left)}px`;
    el.style.top = `${Math.round(clampTop(beside.top + beside.height / 2 - ht / 2) - h.top)}px`;
    return;
  }
  const left = Math.max(L + 4, Math.min(R - w - 4, x - w / 2));
  let top = y + gap;
  if (top + ht > B - 4) top = y - gap - ht;
  el.style.left = `${Math.round(left - h.left)}px`;
  el.style.top = `${Math.round(clampTop(top) - h.top)}px`;
}

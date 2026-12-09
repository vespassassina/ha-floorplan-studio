// S14.7: the scene buttons of the card's Room section. The card owns the state (which scene waits for its confirm);
// this draws it. Names go through lit's text bindings, which escape them (CLAUDE.md finding 2).
import { css, html, nothing } from "lit";
import { sceneNameColors, type RoomSceneMenu } from "../core";
import { t } from "../core/i18n";

export const SCENES_CSS = css`.fp-scenes{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 6px}.fp-scene,.fp-scene-ed-btn{display:inline-flex;align-items:center;gap:6px;min-height:32px;max-width:100%;padding:0 10px;font:12px/1.2 var(--fp-font,system-ui,sans-serif);color:var(--fp-ink);background:var(--fp-sc-bg,var(--fp-bg));border:1px solid var(--fp-sc-bd,var(--fp-idle));border-radius:8px;cursor:pointer;overflow-wrap:anywhere}.fp-scene-dot{width:11px;height:11px;border-radius:50%;flex:0 0 11px;background:var(--fp-sc-sw);border:1px solid color-mix(in srgb,var(--fp-ink) 28%,transparent)}.fp-scene:hover,.fp-scene:focus-visible,.fp-scene-ed-btn:hover,.fp-scene-ed-btn:focus-visible,.fp-scene-play{border-color:var(--fp-primary)}.fp-scene.fp-scene-ha,.fp-scene-ed-btn{border-style:dashed}.fp-scene.fp-scene-ask{color:var(--fp-on-dark,#fff);background:var(--fp-primary);border-color:var(--fp-primary)}.fp-scene.fp-scene-ask,.fp-scene-play{font-weight:600}`;

export interface ScenesView {
  menu: RoomSceneMenu;
  /** The key (`ha:<entity>`, `custom:<id>`) of the scene that waits for its confirm, or null. */
  asking: string | null;
  /** `key` is `ha:<entity>`, `custom:<id>` or `preset:on`. */
  run: (key: string) => void;
  cancel: () => void;
  /** Whether the section is open. It starts folded (Diego, 2026-10-07). */
  open: boolean;
  toggle: () => void;
  /** S50: opens the lazy WYSIWYG scene editor for this room. */
  onEdit?: () => void;
  /** S115: render only the buttons container when wrapped by a collapsible sidebar card. */
  bare?: boolean;
}

function sceneColorStyle(colors?: string[]): string {
  if (!colors?.length) return "";
  if (colors.length === 1) {
    const c = colors[0];
    return `--fp-sc-bg:color-mix(in srgb,${c} 30%,var(--fp-bg));--fp-sc-bd:color-mix(in srgb,${c} 78%,var(--fp-idle));--fp-sc-sw:${c}`;
  }
  const stops = colors.map((c) => `color-mix(in srgb,${c} 32%,var(--fp-bg))`).join(",");
  return `--fp-sc-bg:linear-gradient(135deg,${stops});--fp-sc-bd:color-mix(in srgb,${colors[0]} 78%,var(--fp-idle));--fp-sc-sw:linear-gradient(135deg,${colors.join(",")})`;
}

/** Nothing for a room with no scene and no light, so the section never prints an empty label. */
export function scenesTemplate(v: ScenesView) {
  const { ha, custom, lights } = v.menu;
  if (!ha.length && !custom.length && !lights.length) return nothing;
  const btn = (key: string, label: string, cls = "", colors?: string[]) => {
    const resolved = colors?.length ? colors : sceneNameColors(label);
    const st = sceneColorStyle(resolved);
    return v.asking === key
      ? html`<button type="button" class="fp-scene fp-scene-ask" data-scene=${key} @click=${() => v.run(key)}>${t("Confirm: {name}", { name: label })}</button><button type="button" class="fp-scene" @click=${v.cancel}>${t("Cancel")}</button>`
      : html`<button type="button" class="fp-scene ${cls}" data-scene=${key} style=${st} @click=${() => v.run(key)}>${resolved.length ? html`<span class="fp-scene-dot" aria-hidden="true"></span>` : nothing}<span>${label}</span></button>`;
  };
  const btns = html`<div class="fp-scenes">
      ${ha.map((s) => btn(`ha:${s.entity}`, `${s.name}${s.playing ? " ■" : ""}`, `fp-scene-ha${s.playing ? " fp-scene-play" : ""}`, s.colors))}
      ${custom.map((s) => btn(`custom:${s.id}`, `${s.name}${s.animated ? " ↻" : ""}`, "", s.colors))}
      ${/* S24.8 (C2): no preset All off: the room's Lights off button does it, relays too. */ lights.length ? btn("preset:on", t("All on"), "", ["var(--fp-dev-light)"]) : nothing}
      ${v.onEdit ? html`<button type="button" class="fp-scene-ed-btn" aria-label=${t("Scenes")} @click=${v.onEdit}>✎</button>` : nothing}
    </div>`;
  if (v.bare) return v.open ? btns : nothing;
  const count = ha.length + custom.length + (lights.length ? 1 : 0);
  return html`<div class="fp-active-group">
    <button type="button" class="fp-active-group-label fp-cat fp-scenes-head" aria-expanded=${String(v.open)} @click=${v.toggle}>
      <span class="fp-cat-chev" aria-hidden="true">${v.open ? "▾" : "▸"}</span><span class="fp-cat-name">${t("Scenes")}</span><span class="fp-active-count">${count}</span>
    </button>
    ${v.open ? btns : nothing}
  </div>`;
}

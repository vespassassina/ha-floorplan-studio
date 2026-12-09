import {
  doorCeiling,
  doorSpan,
  floorsAroundKey,
  floorsBelow,
  floorElevation,
  floorPlace,
  openingSpan,
  plugThreshold,
  snapPoint,
  stitch,
  validate,
  worktopIndex,
  type Floor,
  type Pt,
  dist,
} from "../core";
import { liveDeps, sceneDeps, textureDeps } from "../core/three-deps";
import type { Hit3D, View3D } from "../card/three/host";
import { pivotOnArc, gridRound, movePointAll } from "./ops";
import { openCtxMenuAt } from "./editor-pointer";
import {
  applyHeightHandle,
  handlesForSel,
  itemAnchor3D,
  moveItem3D,
  rayOnZ,
  rayZAt,
  selFromHit,
  setItemRot,
  setItemZ,
  type HandleSpec,
  type V3,
} from "./ops3d";
import { offerAreaMove } from "./editor-ha";
import { num } from "./editor-kit";
import { polyPts, type PtRef } from "./state";
import { selectDesignerRoom, toggleDesignerLight } from "./light-designer";
import type { FloorplanStudioEditor } from "./editor-app";

type Lib3d = typeof import("../card/three/host");

declare const __FP3D_PANEL_FILE__: string | undefined;
declare const __FP3D_DEV_MOD__: string | undefined;

const THREE_FILE: string = typeof __FP3D_PANEL_FILE__ === "string" ? __FP3D_PANEL_FILE__ : "";
const DEV_MOD: string = typeof __FP3D_DEV_MOD__ === "string" ? __FP3D_DEV_MOD__ : "";

const REBUILD_MS = 80;
const DRAG_SLOP_PX = 4;

const isZoneRef = (f: Floor, ref: PtRef) =>
  "poly" in ref && (worktopIndex(ref.poly) !== null || (ref.poly[0] === "r" && (f.rooms[+ref.poly.slice(1)]?.kind === "zone" || f.rooms[+ref.poly.slice(1)]?.free === true)));

let cachedLib: Lib3d | null = null;
let loadingLib: Promise<Lib3d> | null = null;

function load3d(): Promise<Lib3d> {
  if (cachedLib) return Promise.resolve(cachedLib);
  if (!loadingLib) {
    let p: Promise<Lib3d>;
    if (DEV_MOD) {
      p = import(/* @vite-ignore */ DEV_MOD) as Promise<Lib3d>;
    } else if (!THREE_FILE || globalThis.location?.protocol === "file:") {
      p = Promise.reject(new Error("3D preview requires HTTP or Home Assistant"));
    } else {
      const base = import.meta.url.split(/[?#]/)[0].replace(/[^/]*$/, "");
      p = import(/* @vite-ignore */ `${base}${THREE_FILE}`) as Promise<Lib3d>;
    }
    loadingLib = p.then(
      (m) => ((cachedLib = m), m),
      (err) => {
        loadingLib = null;
        throw err;
      },
    );
  }
  return loadingLib;
}

type Drag3D =
  | {
      mode: "item";
      base: Floor;
      kind: "dev" | "furn" | "unl";
      i: number;
      startPx: Pt;
      anchor: V3;
      off: Pt;
      zStartRay: number | null;
      shiftZ: boolean;
      moved: boolean;
      locked: boolean;
    }
  | {
      mode: "handle";
      handle: HandleSpec;
      base: Floor;
      startPx: Pt;
      from: Pt;
      to: Pt;
      zStartRay: number | null;
      span?: { sill: number; head: number };
      moved: boolean;
    };

/** Owns the split-pane 3D preview and direct 3D manipulation in the Studio. */
export class Studio3D {
  view: View3D | null = null;
  walls: "cut" | "full" | "low" = "cut";
  loading = false;
  error = "";
  pendingBuilds = 0;

  private hostEl: HTMLElement | null = null;
  private ovEl: SVGSVGElement | null = null;
  private lastFloorKey = "";
  private lastSig = "";
  private lastBelowSig = "";
  private lastOvHtml = "";
  private lastFloorRef: Floor | null = null;
  private lastMini3d: boolean | null = null;
  private lastColorsRef: unknown = undefined;
  private lastWallColorsRef: unknown = undefined;
  private lastThemeKey = "";
  private lastWallsMode = "";
  private lastBelowCheck = "";
  private lastLiveSig = "";
  private lastLiveStateRef: unknown = undefined;
  private lastLiveFloorRef: Floor | null = null;
  private lastLiveAt = 0;
  private lastRingIdx: number | null | undefined = undefined;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private drag: Drag3D | null = null;
  private pendingClick: { id: number; x: number; y: number; hit: Hit3D | null } | null = null;
  private drawnHandles: HandleSpec[] = [];

  constructor(private ed: FloorplanStudioEditor) {}

  get dragging(): boolean {
    return this.drag !== null;
  }

  /** Resets the 3D camera to frame the current floor. */
  resetCamera(): void {
    this.view?.reset();
    this.ed.requestUpdate();
  }

  /** Cycles the 3D wall cutaway mode between cut, low and full. */
  cycleWalls(): void {
    this.walls = this.walls === "cut" ? "low" : this.walls === "low" ? "full" : "cut";
    this.view?.setWalls(this.walls);
    this.ed.requestUpdate();
  }

  /** Cancels any active 3D drag, restoring the floor before it and dropping any undo snapshot. */
  cancelDrag(): boolean {
    const d = this.drag;
    if (!d) return false;
    this.drag = null;
    this.ed.st.replaceFloor(d.base);
    if (d.moved) this.ed.st.dropSnapshot();
    this.sync(true);
    this.ed.requestUpdate();
    return true;
  }

  /** Flushes any debounced 3D rebuild right away. */
  flush(): void {
    if (this.rebuildTimer !== null) {
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = null;
      this.sync(true);
    }
  }

  /** Disposes the WebGL context and clears timers; safe to call multiple times. */
  dispose(): void {
    if (this.rebuildTimer !== null) {
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = null;
    }
    this.unbindHost();
    this.drag = null;
    this.pendingClick = null;
    this.view?.dispose();
    this.view = null;
    this.lastFloorKey = "";
    this.lastSig = "";
    this.lastBelowSig = "";
    this.lastOvHtml = "";
    this.lastFloorRef = null;
    this.lastMini3d = null;
    this.lastColorsRef = undefined;
    this.lastWallColorsRef = undefined;
    this.lastThemeKey = "";
    this.lastWallsMode = "";
    this.lastBelowCheck = "";
    this.lastLiveSig = "";
    this.lastLiveStateRef = undefined;
    this.lastLiveFloorRef = null;
    this.lastLiveAt = 0;
    this.lastRingIdx = undefined;
    this.drawnHandles = [];
  }

  private wire(el: EventTarget, map: readonly (readonly [string, EventListener, boolean])[], add: boolean): void {
    for (const [ev, fn, cap] of map) {
      if (add) el.addEventListener(ev, fn, cap);
      else el.removeEventListener(ev, fn, cap);
    }
  }

  private hostEvents = () =>
    [
      ["pointerdown", this.onHostDown as EventListener, true],
      ["pointermove", this.onHostMove as EventListener, true],
      ["pointerup", this.onHostUp as EventListener, true],
      ["pointercancel", this.onHostUp as EventListener, true],
    ] as const;

  private ovEvents = () =>
    [
      ["pointerdown", this.onHandleDown as EventListener, false],
      ["pointermove", this.onHandleMove as EventListener, false],
      ["pointerup", this.onHandleUp as EventListener, false],
      ["pointercancel", this.onHandleUp as EventListener, false],
    ] as const;

  private unbindHost(): void {
    if (this.hostEl) { this.wire(this.hostEl, this.hostEvents(), false); this.hostEl = null; }
    if (this.ovEl) { this.wire(this.ovEl, this.ovEvents(), false); this.ovEl = null; }
  }

  private bindHost(host: HTMLElement, ov: SVGSVGElement | null): void {
    if (this.hostEl !== host) {
      if (this.hostEl) this.wire(this.hostEl, this.hostEvents(), false);
      this.hostEl = host;
      this.wire(host, this.hostEvents(), true);
    }
    if (ov && this.ovEl !== ov) {
      if (this.ovEl) this.wire(this.ovEl, this.ovEvents(), false);
      this.ovEl = ov;
      this.wire(ov, this.ovEvents(), true);
    }
  }

  /** Keeps the 3D view and overlay synchronized with the editor's floor, theme, selection and live state. */
  sync(immediate = false): void {
    if (!this.ed.any3d) {
      if (this.view || this.hostEl) this.dispose();
      return;
    }
    const host = this.ed.renderRoot.querySelector<HTMLElement>("#stage3d");
    const ov = this.ed.renderRoot.querySelector<SVGSVGElement>("#ov3d");
    if (!host) return;
    this.bindHost(host, ov);

    if (!this.view) {
      if (!cachedLib) {
        if (!this.loading && !this.error) {
          this.loading = true;
          void load3d().then(
            () => {
              this.loading = false;
              this.error = "";
              if (this.ed.any3d) this.ed.requestUpdate();
            },
            (err) => {
              this.loading = false;
              this.error = err instanceof Error ? err.message : "3D unavailable";
              this.ed.requestUpdate();
            },
          );
        }
        return;
      }
      try {
        this.view = cachedLib.createView3D(host, {
          turnDeg: this.ed.st.turnDeg,
          deps: { scene: sceneDeps, live: liveDeps, texture: textureDeps.texture },
          onFrame: () => this.drawOverlay(),
          onFail: (why) => {
            this.error = `3D unavailable: ${why}`;
            this.dispose();
            this.ed.requestUpdate();
          },
        });
      } catch (err) {
        this.error = err instanceof cachedLib.NoWebGL ? "WebGL unavailable" : "3D could not start";
        this.ed.requestUpdate();
        return;
      }
    }

    // Skip expensive 3D sync while a 2D drag/pan/marquee is in flight; pointerup triggers a clean sync.
    if (this.ed.drag) return;

    const view = this.view, st = this.ed.st, layout = st.layout, f = st.f;
    const themeKey = `${st.theme}|${this.ed.isDark()}|${JSON.stringify(layout.wallColors ?? null)}`;
    if (themeKey !== this.lastThemeKey) {
      this.lastThemeKey = themeKey;
      view.setTheme(themeKey);
    }
    if (this.walls !== this.lastWallsMode) {
      this.lastWallsMode = this.walls;
      view.setWalls(this.walls);
    }

    const floorSwitched = st.floor !== this.lastFloorKey;
    const mini = this.ed.showMini3d;
    const ldActive = this.ed.lightDesigner?.active === true;
    const f3d: Floor = mini
      ? { ...f, devices: [], unlinked: [] }
      : ldActive
        ? { ...f, devices: f.devices.filter((d) => d.type === "light"), unlinked: [] }
        : f;
    const modeTag = mini ? 1 : ldActive ? 2 : 0;
    const floorRefChanged = f !== this.lastFloorRef || (modeTag !== 0) !== this.lastMini3d || layout.colors !== this.lastColorsRef || layout.wallColors !== this.lastWallColorsRef;
    let around: ReturnType<typeof floorsAroundKey> | undefined;

    if (floorSwitched || !this.lastSig || floorRefChanged) {
      around = floorsAroundKey(layout, st.floor);
      this.lastFloorRef = f;
      this.lastMini3d = mini;
      this.lastColorsRef = layout.colors;
      this.lastWallColorsRef = layout.wallColors;
      // Exclude f.trace (can hold a multi-MB base64 data URL unused in 3D) from JSON serialization.
      const fNoTrace = f3d.trace ? { ...f3d, trace: undefined } : f3d;
      const sig = JSON.stringify({ f: fNoTrace, around, colors: layout.colors ?? null, wallColors: layout.wallColors ?? null });

      if (floorSwitched || !this.lastSig) {
        if (this.rebuildTimer !== null) {
          clearTimeout(this.rebuildTimer);
          this.rebuildTimer = null;
        }
        this.lastFloorKey = st.floor;
        this.lastSig = sig;
        view.setFloor(f3d, around, false);
      } else if (sig !== this.lastSig) {
        if (immediate || this.drag) {
          if (this.rebuildTimer !== null) {
            clearTimeout(this.rebuildTimer);
            this.rebuildTimer = null;
          }
          this.lastSig = sig;
          view.setFloor(f3d, around, true);
        } else {
          if (this.rebuildTimer !== null) clearTimeout(this.rebuildTimer);
          this.rebuildTimer = setTimeout(() => {
            this.rebuildTimer = null;
            this.sync(true);
          }, mini ? 250 : REBUILD_MS);
        }
      }
    }

    const belowMode = st.ghostFloor ? "ghost" : "none";
    const belowCheck = `${belowMode}|${st.floor}|${f === this.lastFloorRef}`;
    if (belowCheck !== this.lastBelowCheck || floorRefChanged) {
      this.lastBelowCheck = belowCheck;
      const curElev = floorElevation(layout, st.floor);
      const belowList = belowMode === "ghost"
        ? floorsBelow(layout, st.floor).map((k) => {
            const bf = layout.floors[k];
            return {
              floor: bf.trace ? { ...bf, trace: undefined } : bf,
              elevation: floorElevation(layout, k) - curElev,
              ...floorPlace(layout, k, st.floor),
            };
          })
        : [];
      const belowSig = `${belowMode}|${JSON.stringify(belowList)}`;
      if (belowSig !== this.lastBelowSig) {
        this.lastBelowSig = belowSig;
        view.setBelow(belowList, belowMode);
      }
    }

    const now = Date.now();
    const state = this.ed.stateForRender();
    const liveSig = `${st.floor}|${st.night}|${st.labels}|${st.showNames}|${this.ed.showMini3d}|${st.cam.on}|${st.cam.size}|${st.cam.pos}`;
    if (f !== this.lastLiveFloorRef || state !== this.lastLiveStateRef || liveSig !== this.lastLiveSig || now - this.lastLiveAt >= 1000) {
      this.lastLiveFloorRef = f;
      this.lastLiveStateRef = state;
      this.lastLiveSig = liveSig;
      this.lastLiveAt = now;
      const sunAttr = state?.["sun.sun"]?.attributes;
      const sun = !st.night && typeof sunAttr?.azimuth === "number" && typeof sunAttr?.elevation === "number"
        ? { azimuth: sunAttr.azimuth, elevation: sunAttr.elevation, north: layout.north }
        : undefined;
      view.setLive(
        f3d,
        {
          scale: 1,
          state,
          now,
          plugWatts: plugThreshold(undefined),
          roomGlow: true,
          night: st.night,
          sun,
          labels: st.labels,
          showNames: st.showNames,
          hideDeviceIcons: mini,
          camThumb: st.cam.on ? { ...st.cam, bust: this.ed.thumbs.bust, failed: this.ed.thumbs.failed } : undefined,
          around: around ?? floorsAroundKey(layout, st.floor),
        },
        now,
      );
    }
    const ringIdx = st.sel?.t === "room" ? st.sel.i : null;
    if (ringIdx !== this.lastRingIdx) {
      this.lastRingIdx = ringIdx;
      view.setRing(ringIdx);
    }
    if (this.ed.open3d || this.lastOvHtml !== "") this.drawOverlay();
  }

  /** Projects current selection wireframes and Stage 3 handles into `#ov3d`. */
  drawOverlay(): void {
    const ov = this.ed.renderRoot.querySelector<SVGSVGElement>("#ov3d");
    if (!ov || !this.view) return;
    const { wires, handles } = handlesForSel(this.ed.st.f, this.ed.st.sel);
    this.drawnHandles = handles;
    const parts: string[] = [];

    for (const w of wires) {
      const pts = w.pts.map((p) => this.view!.project(p[0], p[1], p[2]));
      if (pts.some((p) => !p || !p.front)) continue;
      const d = (pts as NonNullable<(typeof pts)[number]>[]).map((p, i) => `${i === 0 ? "M" : "L"}${num(p.x)} ${num(p.y)}`).join(" ") + (w.closed ? " Z" : "");
      parts.push(`<path class="w3d${w.zone ? " zone" : ""}" d="${d}"/>`);
    }

    for (const h of handles) {
      const p = this.view.project(h.at[0], h.at[1], h.at[2]);
      if (!p || !p.front) continue;
      const isZ = h.kind === "dev-z" || h.kind === "furn-z", isRot = h.kind === "rot";
      const cls = h.kind === "corner" || isRot ? "h3d corner" : "h3d vert";
      const x = num(p.x), y = num(p.y);
      parts.push(`<circle class="${cls}" data-h3d="${h.kind}" data-hid="${h.id}" cx="${x}" cy="${y}" r="${isZ || isRot ? 8 : 6}"><title>${h.label}</title></circle>`);
      if (isZ) {
        parts.push(`<path pointer-events="none" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round" d="M${x} ${num(p.y - 4.5)}V${num(p.y + 4.5)} M${num(p.x - 3)} ${num(p.y - 2)}L${x} ${num(p.y - 5)}L${num(p.x + 3)} ${num(p.y - 2)} M${num(p.x - 3)} ${num(p.y + 2)}L${x} ${num(p.y + 5)}L${num(p.x + 3)} ${num(p.y + 2)}"/>`);
        if (this.drag?.mode === "handle" && this.drag.handle.id === h.id && h.baseZ !== undefined) {
          parts.push(`<text pointer-events="none" x="${num(p.x + 12)}" y="${num(p.y + 4)}" fill="var(--fp-ink,#fff)" font-size="11" font-weight="600">z ${Math.round(h.baseZ)} cm</text>`);
        }
      } else if (isRot) {
        parts.push(`<path pointer-events="none" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" d="M${num(p.x - 3.5)} ${num(p.y - 1)}A3.8 3.8 0 1 1 ${num(p.x + 1)} ${num(p.y + 3.8)}"/>`);
        if (this.drag?.mode === "handle" && this.drag.handle.id === h.id && h.baseRot !== undefined) {
          parts.push(`<text pointer-events="none" x="${num(p.x + 12)}" y="${num(p.y + 4)}" fill="var(--fp-ink,#fff)" font-size="11" font-weight="600">${Math.round(h.baseRot)}°</text>`);
        }
      }
    }

    const nextHtml = parts.join("");
    if (nextHtml === this.lastOvHtml && ov.childNodes.length === parts.length) return;
    this.lastOvHtml = nextHtml;
    ov.innerHTML = nextHtml;
  }

  /** S75: right-click in the 3D pane picks the solid under the cursor and opens the Studio context menu at the floor point. */
  openCtxAt(clientX: number, clientY: number) {
    if (!this.view) return;
    const f = this.ed.st.f;
    const hit = this.view.hit(clientX, clientY);
    const sel = selFromHit(f, hit);
    const ray = this.view.rayAt(clientX, clientY);
    const pt = ray ? rayOnZ(ray, 0) : null;
    const forced = sel
      ? sel.t === "edge" ? { k: "edge", poly: sel.poly, i: sel.i }
        : sel.t === "dev" || sel.t === "furn" || sel.t === "unl" || sel.t === "room" || sel.t === "wall" || sel.t === "door" || sel.t === "opening" || sel.t === "stairs"
          ? { k: sel.t, i: sel.i } : { k: "bg" }
      : { k: "bg" };
    openCtxMenuAt(this.ed, clientX, clientY, forced, pt ?? undefined);
  }

  private onHostDown = (ev: PointerEvent) => {
    if (!this.view || ev.button !== 0 || ev.ctrlKey || ev.metaKey) return;
    const st = this.ed.st, f = st.f;
    const hit = this.view.hit(ev.clientX, ev.clientY);
    const sel = selFromHit(f, hit);

    if (this.ed.lightDesigner?.active) {
      this.pendingClick = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, hit };
      return;
    }

    if (sel && (sel.t === "dev" || sel.t === "furn" || sel.t === "unl")) {
      const anchor = itemAnchor3D(f, sel), ray = this.view.rayAt(ev.clientX, ev.clientY);
      if (anchor && ray) {
        ev.stopPropagation();
        try { this.hostEl?.setPointerCapture(ev.pointerId); } catch { /* synthetic */ }
        const pt = rayOnZ(ray, anchor[2]);
        const off: Pt = pt ? [pt[0] - anchor[0], pt[1] - anchor[1]] : [0, 0];
        const locked =
          sel.t === "dev" ? !!f.devices[sel.i]?.locked
          : sel.t === "furn" ? !!f.furniture[sel.i]?.locked
          : !!f.unlinked[sel.i]?.locked;
        this.drag = {
          mode: "item",
          base: structuredClone(f),
          kind: sel.t,
          i: sel.i,
          startPx: [ev.clientX, ev.clientY],
          anchor,
          off,
          zStartRay: rayZAt(ray, anchor[0], anchor[1]),
          shiftZ: ev.shiftKey,
          moved: false,
          locked,
        };
        return;
      }
    }

    this.pendingClick = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, hit };
  };

  private onHostMove = (ev: PointerEvent) => {
    const d = this.drag;
    if (!d || d.mode !== "item" || !this.view) return;
    ev.stopPropagation();
    const movedFar = Math.hypot(ev.clientX - d.startPx[0], ev.clientY - d.startPx[1]) > DRAG_SLOP_PX;
    if (!d.moved && !movedFar) return;

    const st = this.ed.st;
    if (d.locked) return;
    if (d.kind === "furn" && st.planLocked) {
      this.drag = null;
      this.ed.planFixed();
      return;
    }

    const ray = this.view.rayAt(ev.clientX, ev.clientY);
    if (!ray) return;

    let next: Floor | null = null;
    if ((ev.shiftKey || d.shiftZ) && (d.kind === "dev" || d.kind === "furn")) {
      const zNow = rayZAt(ray, d.anchor[0], d.anchor[1]);
      if (zNow !== null && d.zStartRay !== null) {
        next = setItemZ(d.base, d.kind, d.i, d.anchor[2] + (zNow - d.zStartRay));
      }
    } else {
      const pt = rayOnZ(ray, d.anchor[2]);
      if (pt) {
        next = moveItem3D(d.base, d.kind, d.i, [pt[0] - d.off[0], pt[1] - d.off[1]], ev.altKey ? 0 : st.snapGrid);
      }
    }
    if (!next) return;
    if (!d.moved) {
      d.moved = true;
      st.sel = { t: d.kind, i: d.i };
      st.snapshot();
    }
    st.replaceFloor(next);
    this.sync(true);
    this.ed.requestUpdate();
  };

  private onHostUp = (ev: PointerEvent) => {
    if (this.drag?.mode === "item") {
      ev.stopPropagation();
      try { this.hostEl?.releasePointerCapture(ev.pointerId); } catch { /* not captured */ }
      const d = this.drag;
      this.drag = null;
      const st = this.ed.st;
      if (!d.moved || ev.type === "pointercancel") {
        if (d.moved) st.dropSnapshot();
        st.sel = { t: d.kind, i: d.i };
        this.ed.requestUpdate();
        return;
      }
      if (JSON.stringify(st.f) === JSON.stringify(d.base)) {
        st.dropSnapshot();
        this.ed.requestUpdate();
        return;
      }
      this.ed.changed(d.shiftZ || ev.shiftKey ? "Adjusted height" : "Moved in 3D");
      if (d.kind === "dev") void offerAreaMove(this.ed, d.i);
      return;
    }

    const pc = this.pendingClick;
    this.pendingClick = null;
    if (pc && pc.id === ev.pointerId && ev.type === "pointerup" && !this.view?.dragged && Math.hypot(ev.clientX - pc.x, ev.clientY - pc.y) <= 6) {
      const picked = selFromHit(this.ed.st.f, pc.hit);
      if (this.ed.lightDesigner?.active) {
        if (picked?.t === "dev") {
          const lights = this.ed.st.f.devices.filter((d) => d.type === "light");
          const dev = lights[picked.i] ?? this.ed.st.f.devices[picked.i];
          if (dev?.type === "light" && dev.entity) toggleDesignerLight(this.ed, dev.entity);
        } else if (picked?.t === "room") {
          selectDesignerRoom(this.ed, picked.i);
        }
        return;
      }
      this.ed.st.sel = picked;
      this.ed.requestUpdate();
    }
  };

  private onHandleDown = (ev: PointerEvent) => {
    if (!this.view || ev.button !== 0 || !this.ovEl) return;
    const el = (ev.target as Element | null)?.closest<SVGCircleElement>("[data-h3d]");
    if (!el) return;
    ev.stopPropagation();
    const hid = el.dataset.hid;
    const h = this.drawnHandles.find((x) => x.id === hid);
    if (!h) return;
    const st = this.ed.st;
    if (st.planLocked && h.kind !== "dev-z") {
      this.ed.planFixed();
      return;
    }
    const ray = this.view.rayAt(ev.clientX, ev.clientY);
    if (!ray) return;
    try { this.ovEl.setPointerCapture(ev.pointerId); } catch { /* synthetic */ }
    const span = (h.kind === "sill" || h.kind === "head") && h.list && typeof h.index === "number"
      ? (h.list === "doors" ? doorSpan(st.f.doors[h.index], doorCeiling(st.f, st.f.doors[h.index])) : openingSpan(st.f.openings[h.index]))
      : undefined;
    this.drag = {
      mode: "handle",
      handle: h,
      base: structuredClone(st.f),
      startPx: [ev.clientX, ev.clientY],
      from: [h.at[0], h.at[1]],
      to: [h.at[0], h.at[1]],
      zStartRay: rayZAt(ray, h.at[0], h.at[1]),
      span,
      moved: false,
    };
  };

  private onHandleMove = (ev: PointerEvent) => {
    const d = this.drag;
    if (!d || d.mode !== "handle" || !this.view) return;
    ev.stopPropagation();
    if (!d.moved && Math.hypot(ev.clientX - d.startPx[0], ev.clientY - d.startPx[1]) <= DRAG_SLOP_PX) return;

    const ray = this.view.rayAt(ev.clientX, ev.clientY);
    if (!ray) return;
    const st = this.ed.st, h = d.handle;
    let next: Floor | null = null;

    if (h.kind === "corner" && h.ref) {
      const pt = rayOnZ(ray, h.at[2]);
      if (!pt) return;
      const gs = ev.altKey ? 0 : st.snapGrid;
      let to: Pt = [gridRound(pt[0], gs), gridRound(pt[1], gs)];
      if (!ev.altKey && !isZoneRef(d.base, h.ref)) {
        to = snapPoint(d.base, to, { threshold: 10, grid: gs, exclude: [d.from], neighbours: [] });
      }
      if (!("poly" in h.ref) && (h.ref.k === "walls" || h.ref.k === "openings")) {
        const seg = d.base[h.ref.k][h.ref.i];
        if (seg?.locked) to = pivotOnArc(seg[h.ref.end === "a" ? "b" : "a"], to, dist(seg.a, seg.b), d.from);
      }
      if ("poly" in h.ref) {
        const pts = polyPts(d.base, h.ref.poly) ?? [], n = pts.length;
        const neigh = [pts[(h.ref.j + 1) % n], pts[(h.ref.j + n - 1) % n]];
        if (neigh.some((q) => q && q[0] === to[0] && q[1] === to[1])) return;
      }
      next = movePointAll(d.base, d.from, to, ev.shiftKey, h.ref);
      if (next === d.base) return;
      d.to = to;
    } else if (h.kind === "rot" && h.center && h.itemKind && typeof h.index === "number") {
      const pt = rayOnZ(ray, h.at[2]);
      if (!pt) return;
      const raw = (Math.atan2(pt[1] - h.center[1], pt[0] - h.center[0]) * 180) / Math.PI + 90;
      const deg = ev.altKey ? Math.round(raw) : Math.round(raw / 15) * 15;
      next = setItemRot(d.base, h.itemKind, h.index, deg, h.baseRot ?? 0);
    } else {
      const zNow = rayZAt(ray, h.at[0], h.at[1]);
      if (zNow === null || d.zStartRay === null) return;
      next = applyHeightHandle(d.base, h, (h.baseZ ?? h.at[2]) + (zNow - d.zStartRay), d.span);
    }

    if (!next) return;
    if (!d.moved) {
      d.moved = true;
      st.snapshot();
    }
    st.replaceFloor(next);
    this.sync(true);
    this.ed.requestUpdate();
  };

  private onHandleUp = (ev: PointerEvent) => {
    const d = this.drag;
    if (!d || d.mode !== "handle") return;
    ev.stopPropagation();
    try { this.ovEl?.releasePointerCapture(ev.pointerId); } catch { /* not captured */ }
    this.drag = null;
    const st = this.ed.st;
    if (!d.moved || ev.type === "pointercancel") {
      if (d.moved) {
        st.replaceFloor(d.base);
        st.dropSnapshot();
        this.sync(true);
      }
      this.ed.requestUpdate();
      return;
    }
    if (d.handle.kind === "corner" && d.handle.ref && !isZoneRef(d.base, d.handle.ref)) {
      const f = stitch(st.f, d.to);
      st.replaceFloor(f);
    }
    const v = validate(st.layout);
    if (!v.ok || JSON.stringify(st.f) === JSON.stringify(d.base)) {
      st.replaceFloor(d.base);
      st.dropSnapshot();
      this.sync(true);
      this.ed.status = v.ok ? "No change" : `Invalid geometry: ${v.errors[0]}`;
      this.ed.requestUpdate();
      return;
    }
    this.ed.changed(d.handle.kind === "corner" ? "Moved corner in 3D" : "Adjusted height in 3D");
  };
}

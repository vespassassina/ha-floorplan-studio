// The Overview: the side sheet and the phone's bottom sheet, with their rows, scenes, favourites and search (B52.2).
//
// This file is a chunk of its own, loaded the first time the card has a layout to show (card-overview.ts). It imports nothing at run time:
// a value import from the card, or from a module the card also uses, would make the bundler hoist that module into the card and have the
// chunk import the card's file, a second copy of it under another URL (the 3D and replay chunks hold to the same rule; tests/card/size-budget.spec.ts
// checks it). What it needs of the card's helpers arrives as `deps`. The imports below are types, erased by the build.
import type { ALL_OFF_TITLE, DEVICE_ICONS, activeDevices, allOffTitle, computeSolarSummary, customCalls, customScene, filterToRoom, floorSummary, formatAge, formatChanged, formatEta, groupByCategory, layerWord, layoutEntries, pieceDevice, plugThreshold, presetCalls, roomHeat, roomScenes, roomSummary, sceneNeedsConfirm, stateText } from "../../core";
import type { colorVarFor } from "../../core/active";
import type { t, tn } from "../../core/i18n";
import type { fireEvent, openView } from "../actions";
import type { favouriteRefs } from "../favourites";
import type { scenesTemplate } from "../room-scenes-ui";
import type { html, nothing } from "lit";
import type { TOGGLE_AT_ONCE, attentionOf, floorTitle, isCardHidden, keptHere, locate, pickRoom, picked, pickedFloorKey, toggleCardVisible, windowCtxOf } from "../card-overview";
import type { DEFAULT_CARD_W, MIN_CARD_H, MIN_CARD_W, Rect, SNAP_GAP, dockStackPositions, findAttachedBelow, findAttachedRight, followAttachedBorders, hasLevelCustomPrefs, maxWindowZ, patchWindowPref, pushSnappedBelow, resetWindowPrefs, resetWindowSize, resolveWindowPref, snapMove, snapResize } from "../window-prefs";
import type { floorOffButton, openVacuumDialog } from "../card-dialogs";
import type { openHistory, openLegend, openSceneEditor } from "../card-extras";
import type { overviewStates } from "../card-replay";
import type { callService, deviceSubject, openPopup, popupMarkup, runOp, subjectOp, subjectText } from "../card-popup";
import type { back, popupInSheet, toggleActiveCollapsed } from "../card-sheet";
import type { ActiveDevice, Attention, AttentionItem, AttentionKind, CategoryId, DeviceType, RoomDeviceRow, RoomSensorRow, RoomSummary, SearchEntry, ThingRef } from "../../core";
import type { PopupOp } from "../popup";
import type { PopupSubject } from "../popup-ui";
import type { FloorplanStudioCard } from "../floorplan-studio-card";

export { OVERVIEW_CSS } from "./css";

/** What the card hands the chunk: its helpers, each typed as it is in the card. */
export interface OverviewDeps {
  ALL_OFF_TITLE: typeof ALL_OFF_TITLE;
  DEFAULT_CARD_W: typeof DEFAULT_CARD_W;
  DEVICE_ICONS: typeof DEVICE_ICONS;
  MIN_CARD_H: typeof MIN_CARD_H;
  MIN_CARD_W: typeof MIN_CARD_W;
  SNAP_GAP: typeof SNAP_GAP;
  TOGGLE_AT_ONCE: typeof TOGGLE_AT_ONCE;
  activeDevices: typeof activeDevices;
  allOffTitle: typeof allOffTitle;
  attentionOf: typeof attentionOf;
  back: typeof back;
  callService: typeof callService;
  colorVarFor: typeof colorVarFor;
  computeSolarSummary: typeof computeSolarSummary;
  customCalls: typeof customCalls;
  customScene: typeof customScene;
  deviceSubject: typeof deviceSubject;
  dockStackPositions: typeof dockStackPositions;
  favouriteRefs: typeof favouriteRefs;
  filterToRoom: typeof filterToRoom;
  findAttachedBelow: typeof findAttachedBelow;
  findAttachedRight: typeof findAttachedRight;
  fireEvent: typeof fireEvent;
  floorOffButton: typeof floorOffButton;
  floorSummary: typeof floorSummary;
  floorTitle: typeof floorTitle;
  followAttachedBorders: typeof followAttachedBorders;
  formatAge: typeof formatAge;
  formatChanged: typeof formatChanged;
  formatEta: typeof formatEta;
  groupByCategory: typeof groupByCategory;
  hasLevelCustomPrefs: typeof hasLevelCustomPrefs;
  html: typeof html;
  isCardHidden: typeof isCardHidden;
  keptHere: typeof keptHere;
  layerWord: typeof layerWord;
  layoutEntries: typeof layoutEntries;
  locate: typeof locate;
  maxWindowZ: typeof maxWindowZ;
  nothing: typeof nothing;
  openHistory: typeof openHistory;
  openLegend: typeof openLegend;
  openPopup: typeof openPopup;
  openSceneEditor: typeof openSceneEditor;
  openVacuumDialog: typeof openVacuumDialog;
  openView: typeof openView;
  overviewStates: typeof overviewStates;
  patchWindowPref: typeof patchWindowPref;
  pickRoom: typeof pickRoom;
  picked: typeof picked;
  pickedFloorKey: typeof pickedFloorKey;
  pieceDevice: typeof pieceDevice;
  plugThreshold: typeof plugThreshold;
  popupInSheet: typeof popupInSheet;
  popupMarkup: typeof popupMarkup;
  presetCalls: typeof presetCalls;
  pushSnappedBelow: typeof pushSnappedBelow;
  resetWindowPrefs: typeof resetWindowPrefs;
  resetWindowSize: typeof resetWindowSize;
  resolveWindowPref: typeof resolveWindowPref;
  roomHeat: typeof roomHeat;
  roomScenes: typeof roomScenes;
  roomSummary: typeof roomSummary;
  runOp: typeof runOp;
  sceneNeedsConfirm: typeof sceneNeedsConfirm;
  scenesTemplate: typeof scenesTemplate;
  snapMove: typeof snapMove;
  snapResize: typeof snapResize;
  stateText: typeof stateText;
  subjectOp: typeof subjectOp;
  subjectText: typeof subjectText;
  t: typeof t;
  tn: typeof tn;
  toggleActiveCollapsed: typeof toggleActiveCollapsed;
  toggleCardVisible: typeof toggleCardVisible;
  windowCtxOf: typeof windowCtxOf;
}

/** The words the side panel says for a room and for a floor (S20.2): the same panel, one subject. */
interface Scope { unnamed: string; clear: string; noDevices: string; nothingOn: string; activeHere: string; onlyHere: string }

/** S24.7: one Overview row, an Attention item or an active device, with where it is (`at`) so a tap can go there. */
interface OverviewRow { entity: string; name: string; floor: string; at: ThingRef | { what: "room"; index: number }; room?: string; state: string; age?: string; type?: DeviceType; colorVar: string; attn: boolean }

export function make(d: OverviewDeps) {
  const { ALL_OFF_TITLE, DEFAULT_CARD_W, DEVICE_ICONS, MIN_CARD_H, MIN_CARD_W, TOGGLE_AT_ONCE, activeDevices, allOffTitle, attentionOf, back, callService, colorVarFor, computeSolarSummary, customCalls, customScene, deviceSubject, dockStackPositions, favouriteRefs, filterToRoom, findAttachedBelow, findAttachedRight, fireEvent, floorOffButton, floorSummary, floorTitle, followAttachedBorders, formatAge, formatChanged, formatEta, groupByCategory, hasLevelCustomPrefs, html, isCardHidden, keptHere, layerWord, layoutEntries, locate, maxWindowZ, nothing, openHistory, openLegend, openPopup, openSceneEditor, openVacuumDialog, openView, overviewStates, patchWindowPref, pickRoom, picked, pickedFloorKey, pieceDevice, plugThreshold, popupInSheet, popupMarkup, presetCalls, resetWindowPrefs, resetWindowSize, resolveWindowPref, roomHeat, roomScenes, roomSummary, runOp, sceneNeedsConfirm, scenesTemplate, snapMove, snapResize, stateText, subjectOp, subjectText, t, tn, toggleActiveCollapsed, toggleCardVisible, windowCtxOf } = d;


  const ROOM_SCOPE: Scope = {
    get unnamed() { return t("Unnamed room"); }, get clear() { return t("Clear the room selection"); }, get noDevices() { return t("No devices in this room"); },
    get nothingOn() { return t("Nothing on in this room"); }, get activeHere() { return t("Active in this room"); }, get onlyHere() { return t("This room only"); },
  };

  const FLOOR_SCOPE: Scope = {
    get unnamed() { return t("Unnamed floor"); }, get clear() { return t("Clear the floor selection"); }, get noDevices() { return t("No devices on this floor"); },
    get nothingOn() { return t("Nothing is on, on this floor"); }, get activeHere() { return t("Active on this floor"); }, get onlyHere() { return t("This floor only"); },
  };

  /** The Scenes section starts folded, so its fold set entry means "opened by the user" (the other groups start open and the entry means folded). */
  const SCENES_OPEN = "r:scenes:open";

  /** S24.7: the Overview's Unavailable row starts folded, like Scenes: its entry means "opened". */
  const UNAVAILABLE_OPEN = "a:unavailable:open";

  /** S115 / S116 / S120 / S151: hierarchical (house/floor/area/room) floating card positions, sizes & visibility, with border snapping and push-below. */
  type CardScope = "home" | "room";
  interface CardGeom { x: number; y: number; w?: number; h?: number; z: number }
  const ORDER_KEY = "fp-ov-order-v1";
  const DEFAULT_ORDER: Record<CardScope, string[]> = {
    home: ["summary", "scenes", "favs", "attn", "active"],
    room: ["summary", "music", "scenes", "active", "devices"],
  };
  let orderCache: Record<string, string[]> | null = null;
  let topZ = maxWindowZ();
  let dragState: { scope: CardScope; id: string } | null = null;
  let dragOverId: string | null = null;
  let suppressToggle = false;
  /** S121: Music card UI state (selected player entity, search query, Music Assistant media type). */
  let musicPlayerId = "";
  let musicQuery = "";
  let musicType: "track" | "album" | "artist" | "playlist" | "radio" = "track";

  let dockMode: "split" | "left" | "right" = "split";
  let litDimDraft: number | null = null;
  const sKey = (scope: CardScope, floor?: string | null) => (floor ? `${scope}:${floor}` : scope);

  function showGuides(stage: HTMLElement, gx?: number, gy?: number): void {
    const elX = stage.querySelector<HTMLElement>(".fp-snap-gx");
    const elY = stage.querySelector<HTMLElement>(".fp-snap-gy");
    if (elX) { elX.hidden = gx === undefined; if (gx !== undefined) elX.style.left = `${gx}px`; }
    if (elY) { elY.hidden = gy === undefined; if (gy !== undefined) elY.style.top = `${gy}px`; }
  }

  function cycleDock(c: FloorplanStudioCard, scope: CardScope): void {
    dockMode = dockMode === "split" ? "left" : dockMode === "left" ? "right" : "split";
    const ctx = windowCtxOf(c);
    if (dockMode === "split") {
      resetWindowPrefs(ctx, scope);
      c.requestUpdate();
      return;
    }
    const stage = c.shadowRoot?.querySelector<HTMLElement>(`.fp-ov-cards[data-scope="${scope}"]`);
    if (!stage) return;
    const sRect = stage.getBoundingClientRect();
    const headH = c.shadowRoot?.querySelector(".fp-active-head")?.getBoundingClientRect().height ?? 0;
    const topY = dockMode === "left" ? Math.max(scope === "home" ? 168 : 72, Math.ceil(headH + 18)) : (globalThis.matchMedia?.("(pointer: coarse)")?.matches ? 184 : 58);
    const els = Array.from(stage.querySelectorAll<HTMLElement>(".fp-ov-card[data-card]"));
    const list = els.map((el) => ({ id: el.dataset.card!, h: el.getBoundingClientRect().height || 140 }));
    for (const p of dockStackPositions(list, dockMode, sRect.width || 1000, topY)) {
      patchWindowPref(ctx, p.id, { x: p.x, y: p.y, w: p.w });
    }
    c.requestUpdate();
  }

  function defaultCardPos(scope: CardScope, id: string, stageW: number, hasAttn: boolean, headH = 0, hasMusic = false): CardGeom {
    const coarse = globalThis.matchMedia?.("(pointer: coarse)")?.matches === true;
    const rightX = Math.max(DEFAULT_CARD_W + 20, stageW - DEFAULT_CARD_W - 10);
    const rightY = coarse ? 184 : 58;
    const baseHomeY = coarse ? 264 : 168;
    const homeY = Math.max(baseHomeY, headH > 0 ? Math.ceil(headH + 18) : baseHomeY);
    if (scope === "home") {
      if (id === "summary") return { x: 10, y: homeY, z: 1 };
      if (id === "scenes") return { x: 10, y: homeY + 200, z: 2 };
      if (id === "favs") return { x: 10, y: homeY + 340, z: 3 };
      if (id === "attn") return { x: rightX, y: rightY, z: 4 };
      return { x: rightX, y: hasAttn ? rightY + 148 : rightY, z: 5 };
    }
    const baseRoomY = coarse ? 184 : 72;
    const roomY = Math.max(baseRoomY, headH > 0 ? Math.ceil(headH + 18) : baseRoomY);
    if (id === "summary") return { x: 10, y: roomY, z: 1 };
    if (id === "music") return { x: 10, y: roomY + 250, z: 2 };
    if (id === "scenes") return { x: 10, y: roomY + (hasMusic ? 380 : 250), z: 3 };
    if (id === "active") return { x: rightX, y: rightY, z: 4 };
    return { x: rightX, y: rightY + 262, z: 5 };
  }

  function cardGeom(c: FloorplanStudioCard, scope: CardScope, id: string, stageW: number, hasAttn: boolean, hasMusic = false): CardGeom {
    const headH = c.shadowRoot?.querySelector(".fp-active-head")?.getBoundingClientRect().height ?? 0;
    const def = defaultCardPos(scope, id, stageW, hasAttn, headH, hasMusic);
    const saved = resolveWindowPref(windowCtxOf(c), id, scope);
    return {
      x: saved.x ?? def.x,
      y: saved.y ?? def.y,
      w: saved.w,
      h: saved.h,
      z: saved.z ?? def.z,
    };
  }

  function resetPositions(c: FloorplanStudioCard, scope: CardScope): void {
    resetWindowPrefs(windowCtxOf(c), scope);
    c.requestUpdate();
  }

  /** Read sibling floating cards' rectangles in stage-local coordinates. */
  function siblingRects(stage: HTMLElement, excludeId?: string): { id: string; el: HTMLElement; rect: Rect }[] {
    const sRect = stage.getBoundingClientRect();
    const out: { id: string; el: HTMLElement; rect: Rect }[] = [];
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>(".fp-ov-card[data-card]"))) {
      const id = el.dataset.card;
      if (!id || id === excludeId) continue;
      const r = el.getBoundingClientRect();
      out.push({ id, el, rect: { x: r.left - sRect.left, y: r.top - sRect.top, w: r.width, h: r.height } });
    }
    return out;
  }

  function loadOrder(scope: CardScope, floor?: string | null): string[] {
    if (!orderCache) {
      try {
        const raw = globalThis.localStorage?.getItem(ORDER_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        orderCache = parsed && typeof parsed === "object" ? (parsed as Record<string, string[]>) : {};
      } catch {
        orderCache = {};
      }
    }
    const def = DEFAULT_ORDER[scope], fk = sKey(scope, floor);
    const raw = orderCache?.[fk] ?? orderCache?.[scope];
    const saved = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && def.includes(x)) : [];
    const seen = new Set(saved);
    return [...saved, ...def.filter((x) => !seen.has(x))];
  }

  function saveOrder(c: FloorplanStudioCard, scope: CardScope, floor: string | null | undefined, next: string[]): void {
    orderCache = { ...(orderCache ?? {}), [sKey(scope, floor)]: next };
    try { globalThis.localStorage?.setItem(ORDER_KEY, JSON.stringify(orderCache)); } catch { /* storage blocked */ }
    c.requestUpdate();
  }

  function moveCard(c: FloorplanStudioCard, scope: CardScope, floor: string | null | undefined, fromId: string, toId: string): void {
    if (fromId === toId) return;
    const ord = loadOrder(scope, floor);
    const fi = ord.indexOf(fromId), ti = ord.indexOf(toId);
    if (fi < 0 || ti < 0) return;
    ord.splice(fi, 1);
    ord.splice(ti, 0, fromId);
    saveOrder(c, scope, floor, ord);
  }

  function stepCard(c: FloorplanStudioCard, scope: CardScope, floor: string | null | undefined, id: string, dir: -1 | 1, visibleIds: string[]): void {
    const vi = visibleIds.indexOf(id), target = visibleIds[vi + dir];
    if (target) moveCard(c, scope, floor, id, target);
  }

  interface CardSpec {
    id: string;
    title: string;
    count?: number;
    extra?: unknown;
    cls?: string;
    hdCls?: string;
    titleCls?: string;
    btnCls?: string;
    foldKey?: string;
    invertFold?: boolean;
    body: () => unknown;
    rawBody?: boolean;
  }

  function renderCardDeck(c: FloorplanStudioCard, scope: CardScope, cards: CardSpec[]) {
    const fl = c._floorKey();
    const ctx = windowCtxOf(c);
    const byId = new Map(cards.filter((k) => !isCardHidden(c, scope, k.id)).map((k) => [k.id, k]));
    const ordered = loadOrder(scope, fl).map((id) => byId.get(id)).filter((x): x is CardSpec => !!x);
    const visIds = ordered.map((k) => k.id);
    const floating = c._frame === "side";
    const stageW = Math.max(640, c.getBoundingClientRect().width || 1000);
    const hasAttn = byId.has("attn"), hasMusic = byId.has("music");
    return html`<div class="fp-ov-cards" data-scope=${scope}><div class="fp-snap-gx" hidden></div><div class="fp-snap-gy" hidden></div>${ordered.map((k, idx) => {
      const fKey = k.foldKey ?? `card:${sKey(scope, fl)}:${k.id}`;
      const folded = k.invertFold ? !c._foldedCats.has(fKey) : c._foldedCats.has(fKey);
      const isDrag = dragState?.scope === scope && dragState.id === k.id;
      const isOver = dragState?.scope === scope && dragOverId === k.id && dragState.id !== k.id;
      const pos = floating ? cardGeom(c, scope, k.id, stageW, hasAttn, hasMusic) : null;
      const narrow = Boolean(pos?.w && pos.w < 300);
      const secCls = ["fp-ov-card", k.cls ?? "", folded ? "fp-card-folded" : "", narrow ? "fp-card-narrow" : "", isDrag ? "fp-card-dragging" : "", isOver ? "fp-card-over" : ""].filter(Boolean).join(" ");
      const posStyle = pos
        ? [
          `left:${Math.round(pos.x)}px`,
          `top:${Math.round(pos.y)}px`,
          `z-index:${pos.z}`,
          pos.w ? `width:${Math.round(pos.w)}px` : "",
          !folded && pos.h ? `height:${Math.round(pos.h)}px;max-height:none` : "",
        ].filter(Boolean).join(";")
        : "";

      const onPtrDown = (e: PointerEvent) => {
        if (!floating || e.button !== 0) return;
        const tgt = e.target as HTMLElement | null;
        if (tgt?.closest(".fp-show-all, .fp-room-clear, .fp-ov-snooze-clear, .fp-ov-mv-b, .fp-ov-hide, .fp-ov-resize")) return;
        const hd = e.currentTarget as HTMLElement;
        const sec = hd.closest(".fp-ov-card") as HTMLElement | null;
        const stage = sec?.closest(".fp-ov-cards") as HTMLElement | null;
        if (!sec || !stage) return;
        const startX = e.clientX, startY = e.clientY;
        const origX = pos ? pos.x : sec.offsetLeft, origY = pos ? pos.y : sec.offsetTop;
        const sRect = stage.getBoundingClientRect();
        const cRect = sec.getBoundingClientRect();
        const others = siblingRects(stage, k.id).map((s) => s.rect);
        let moved = false, curX = origX, curY = origY;
        const z = ++topZ;
        sec.style.zIndex = String(z);
        const onMove = (ev: PointerEvent) => {
          const dx = ev.clientX - startX, dy = ev.clientY - startY;
          if (!moved && Math.hypot(dx, dy) < 5) return;
          if (!moved) {
            moved = true;
            sec.classList.add("fp-card-dragging");
            try { hd.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          }
          const snapped = snapMove({ x: origX + dx, y: origY + dy, w: cRect.width, h: cRect.height }, others, { w: sRect.width, h: sRect.height });
          curX = snapped.x;
          curY = snapped.y;
          sec.classList.toggle("fp-card-snapped", snapped.snapped);
          showGuides(stage, snapped.guideX, snapped.guideY);
          sec.style.left = `${curX}px`;
          sec.style.top = `${curY}px`;
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          sec.classList.remove("fp-card-dragging", "fp-card-snapped");
          showGuides(stage);
          if (moved) {
            suppressToggle = true;
            setTimeout(() => { suppressToggle = false; }, 0);
            patchWindowPref(ctx, k.id, { x: curX, y: curY, z });
          } else {
            patchWindowPref(ctx, k.id, { z });
          }
          c.requestUpdate();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      };

      const onResizeDown = (e: PointerEvent) => {
        if (!floating || folded || e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        const handle = e.currentTarget as HTMLElement;
        const sec = handle.closest(".fp-ov-card") as HTMLElement | null;
        const stage = sec?.closest(".fp-ov-cards") as HTMLElement | null;
        if (!sec || !stage) return;
        const sRect = stage.getBoundingClientRect();
        const cRect = sec.getBoundingClientRect();
        const origRect: Rect = { x: cRect.left - sRect.left, y: cRect.top - sRect.top, w: cRect.width, h: cRect.height };
        const startX = e.clientX, startY = e.clientY;
        const sibs = siblingRects(stage, k.id);
        const origSibs = sibs.map((s) => ({ id: s.id, rect: { ...s.rect } }));
        const belowLinks = findAttachedBelow(k.id, origRect, origSibs);
        const rightLinks = findAttachedRight(k.id, origRect, origSibs);
        const followerIds = new Set([...belowLinks.map((l) => l.id), ...rightLinks.map((l) => l.id)]);
        // Exclude attached followers from snap targets so resizing moves them smoothly without snagging.
        const snapOthers = origSibs.filter((s) => !followerIds.has(s.id)).map((s) => s.rect);
        for (const s of sibs) if (followerIds.has(s.id)) s.el.classList.add("fp-card-following");
        let movedSibs: { id: string; x?: number; y?: number }[] = [];
        let curW = origRect.w, curH = origRect.h;
        const z = ++topZ;
        sec.style.zIndex = String(z);
        sec.classList.add("fp-card-resizing");
        try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ }

        const onMove = (ev: PointerEvent) => {
          const snapped = snapResize(
            { x: origRect.x, y: origRect.y, w: origRect.w + (ev.clientX - startX), h: origRect.h + (ev.clientY - startY) },
            snapOthers,
            { w: sRect.width, h: sRect.height },
            MIN_CARD_W,
            MIN_CARD_H,
          );
          curW = snapped.w;
          curH = snapped.h;
          sec.classList.toggle("fp-card-snapped", snapped.snapped);
          showGuides(stage, snapped.guideX, snapped.guideY);
          sec.classList.toggle("fp-card-narrow", curW < 300);
          sec.style.width = `${curW}px`;
          sec.style.height = `${curH}px`;
          sec.style.maxHeight = "none";

          // S156: move cards attached to this card's bottom or right border along with the border (both grow & shrink).
          movedSibs = followAttachedBorders(
            k.id,
            origRect,
            { x: origRect.x, y: origRect.y, w: curW, h: curH },
            origSibs,
            { w: sRect.width, h: sRect.height },
            belowLinks,
            rightLinks,
          );
          const movedMap = new Map(movedSibs.map((u) => [u.id, u]));
          for (const s of sibs) {
            const u = movedMap.get(s.id);
            if (u?.x !== undefined) s.el.style.left = `${u.x}px`;
            else if (followerIds.has(s.id)) s.el.style.left = `${Math.round(s.rect.x)}px`;
            if (u?.y !== undefined) s.el.style.top = `${u.y}px`;
            else if (followerIds.has(s.id)) s.el.style.top = `${Math.round(s.rect.y)}px`;
          }
        };

        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          sec.classList.remove("fp-card-resizing", "fp-card-snapped");
          showGuides(stage);
          for (const s of sibs) s.el.classList.remove("fp-card-following");
          patchWindowPref(ctx, k.id, { w: curW, h: curH, z });
          for (const u of movedSibs) patchWindowPref(ctx, u.id, { ...(u.x !== undefined ? { x: u.x } : {}), ...(u.y !== undefined ? { y: u.y } : {}) });
          c.requestUpdate();
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      };

      const onResizeDblClick = (e: MouseEvent) => {
        e.stopPropagation();
        resetWindowSize(ctx, k.id);
        c.requestUpdate();
      };

      const onToggleFold = (e: MouseEvent) => {
        if (suppressToggle) return;
        const btn = e.currentTarget as HTMLElement | null;
        const sec = btn?.closest(".fp-ov-card") as HTMLElement | null;
        const stage = sec?.closest(".fp-ov-cards") as HTMLElement | null;
        // S156: capture attached cards below BEFORE toggling so both expand (push down) and collapse (pull up) keep docked cards attached to the border.
        const before = floating && sec && stage ? (() => {
          const sRect = stage.getBoundingClientRect();
          const cRect = sec.getBoundingClientRect();
          const prevRect: Rect = { x: cRect.left - sRect.left, y: cRect.top - sRect.top, w: cRect.width, h: cRect.height };
          const sibs = siblingRects(stage, k.id).map((s) => ({ id: s.id, rect: s.rect }));
          return {
            prevRect,
            stage: { w: sRect.width, h: sRect.height },
            sibs,
            belowLinks: findAttachedBelow(k.id, prevRect, sibs),
          };
        })() : null;
        toggleCat(c, fKey);
        if (before) {
          void c.updateComplete.then(() => {
            const toggledEl = c.shadowRoot?.querySelector<HTMLElement>(`.fp-ov-cards[data-scope="${scope}"] .fp-ov-card[data-card="${k.id}"]`);
            const stageEl = toggledEl?.closest(".fp-ov-cards") as HTMLElement | null;
            if (!toggledEl || !stageEl) return;
            const sRect = stageEl.getBoundingClientRect();
            const r = toggledEl.getBoundingClientRect();
            const nextRect: Rect = { x: r.left - sRect.left, y: r.top - sRect.top, w: r.width, h: r.height };
            const updates = followAttachedBorders(
              k.id,
              before.prevRect,
              nextRect,
              before.sibs,
              { w: sRect.width || before.stage.w, h: sRect.height || before.stage.h },
              before.belowLinks,
              [],
            );
            if (updates.length) {
              for (const u of updates) patchWindowPref(ctx, u.id, { ...(u.x !== undefined ? { x: u.x } : {}), ...(u.y !== undefined ? { y: u.y } : {}) });
              c.requestUpdate();
            }
          });
        }
      };

      const onDragStart = (e: DragEvent) => {
        if (floating) { e.preventDefault(); return; }
        dragState = { scope, id: k.id };
        e.dataTransfer?.setData("text/plain", k.id);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        c.requestUpdate();
      };
      const onDragOver = (e: DragEvent) => {
        if (floating || dragState?.scope !== scope) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        if (dragOverId !== k.id) { dragOverId = k.id; c.requestUpdate(); }
      };
      const onDrop = (e: DragEvent) => {
        if (floating || dragState?.scope !== scope) return;
        e.preventDefault();
        const from = dragState.id;
        dragState = null; dragOverId = null;
        moveCard(c, scope, fl, from, k.id);
      };
      const onDragEnd = () => {
        if (dragState || dragOverId) { dragState = null; dragOverId = null; c.requestUpdate(); }
      };
      const mvBtns = !floating && visIds.length > 1 ? html`<span class="fp-ov-mv">
        <button type="button" class="fp-ov-mv-b" aria-label=${t("Move up")} ?disabled=${idx === 0} @click=${(e: Event) => { e.stopPropagation(); stepCard(c, scope, fl, k.id, -1, visIds); }}>↑</button>
        <button type="button" class="fp-ov-mv-b" aria-label=${t("Move down")} ?disabled=${idx === visIds.length - 1} @click=${(e: Event) => { e.stopPropagation(); stepCard(c, scope, fl, k.id, 1, visIds); }}>↓</button>
      </span>` : nothing;
      return html`<section class=${secCls} data-card=${k.id} style=${posStyle} @dragover=${onDragOver} @drop=${onDrop} @dragend=${onDragEnd}>
        <div class=${["fp-ov-card-hd", k.hdCls ?? ""].filter(Boolean).join(" ")} draggable=${floating ? "false" : "true"} @pointerdown=${onPtrDown} @dragstart=${onDragStart}>
          <span class="fp-ov-grip" aria-hidden="true">⋮⋮</span>
          <button type="button" class=${["fp-ov-card-toggle", k.btnCls ?? ""].filter(Boolean).join(" ")} aria-expanded=${folded ? "false" : "true"} @click=${onToggleFold}>
            <span class="fp-cat-chev" aria-hidden="true">${folded ? "▸" : "▾"}</span>
            <span class=${["fp-cat-name", k.titleCls ?? ""].filter(Boolean).join(" ")}>${k.title}</span>
            ${k.count !== undefined ? html`<span class="fp-active-count">${k.count}</span>` : nothing}
          </button>
          ${k.extra ?? nothing}
          ${mvBtns}
          <button type="button" class="fp-ov-hide" aria-label=${t("Hide")} title=${t("Hide")} @click=${(e: Event) => { e.stopPropagation(); toggleCardVisible(c, scope, k.id); }}>×</button>
        </div>
        ${folded ? nothing : k.rawBody ? k.body() : html`<div class="fp-ov-card-body">${k.body()}</div>`}
        ${floating && !folded ? html`<div class="fp-ov-resize" role="separator" aria-label=${t("Resize")} title=${t("Resize")} @pointerdown=${onResizeDown} @dblclick=${onResizeDblClick}></div>` : nothing}
      </section>`;
    })}</div>`;
  }

  /** What an Attention row says after its name. Every kind is a decision (finding 17): a new kind fails to compile here. */
  const ATTENTION_TEXT: Record<AttentionKind, (it: AttentionItem, level: string) => string> = {
    "alarm-triggered": () => t("triggered"),
    "alarm-armed": (it) => it.state.replace(/_/g, " "), // Home Assistant's own state word
    open: () => t("open"),
    jammed: () => t("jammed"),
    unlocked: () => t("unlocked"),
    leak: () => t("leak"),
    smoke: () => t("smoke"),
    "too-hot": (it) => t("{reading}, above {bound}", { reading: it.state, bound: String(it.bound ?? "") }), // the name is the room's
    "too-cold": (it) => t("{reading}, below {bound}", { reading: it.state, bound: String(it.bound ?? "") }),
    "battery-low": (_it, level) => (level ? t("battery {level} %", { level }) : t("battery low")),
    unavailable: () => t("unavailable"),
  };

  /** The header's count chips, short: "6 lights · 2 alerts". Singular and plural per category; every category is a decision. */
  const CHIP_TEXT: Record<CategoryId, (n: number) => string> = {
    lights: (n) => tn("{n} light", "{n} lights", n), climate: (n) => tn("{n} heating", "{n} heating", n), security: (n) => tn("{n} sensor", "{n} sensors", n),
    media: (n) => tn("{n} playing", "{n} playing", n), power: (n) => tn("{n} plug", "{n} plugs", n), covers: (n) => tn("{n} cover", "{n} covers", n),
    computing: (n) => tn("{n} computer", "{n} computers", n), sensors: (n) => tn("{n} sensor", "{n} sensors", n),
    people: (n) => tn("{n} person", "{n} people", n), other: (n) => tn("{n} other", "{n} other", n),
  };

  function toggleCat(c: FloorplanStudioCard, id: string): void {
    if (!c._foldedCats.delete(id)) c._foldedCats.add(id);
    try { globalThis.localStorage?.setItem(c._catStorageKey(), JSON.stringify([...c._foldedCats])); } catch { /* storage blocked: the fold just does not persist */ }
    c.requestUpdate();
  }

  /** S14.6: one category of rows under a header button. `list` is `a` (Active), `r` (Room) or `f` (Favourites); folded state is per list. */
  function catGroup(c: FloorplanStudioCard, list: "a" | "r" | "f", id: string, label: string, count: number, rows: unknown) {
    const key = `${list}:${id}`, folded = c._foldedCats.has(key);
    return html`<div class="fp-active-group" data-cat=${id}>
        <button type="button" class="fp-active-group-label fp-cat" aria-expanded=${folded ? "false" : "true"} @click=${() => toggleCat(c, key)}>
          <span class="fp-cat-chev" aria-hidden="true">${folded ? "▸" : "▾"}</span><span class="fp-cat-name">${label}</span><span class="fp-active-count">${count}</span>
        </button>${folded ? null : rows}
      </div>`;
  }

  /** S24.7 (F2): a tap on an Overview row goes to its thing; the popup opens beside the row. */
  function tapOverviewRow(c: FloorplanStudioCard, o: OverviewRow, e: MouseEvent): void {
    if (o.at.what === "room") return goToRoom(c, o.floor, o.at.index);
    const row = e.currentTarget as Element, b = row.getBoundingClientRect();
    locate(c, { floor: o.floor, ...o.at }, row, e.detail > 0 ? { x: e.clientX, y: e.clientY } : { x: b.left + b.width / 2, y: b.bottom });
  }

  /** S42.3: a tap on a temperature row does what a tap on the room does on the plan: the floor, then the room picked (the
   *  sheet rises on a phone). A floor the card cannot show does nothing. */
  function goToRoom(c: FloorplanStudioCard, floor: string, index: number): void {
    if (!(floor === c._floorKey() || c._floorList()?.some(([k]) => k === floor))) return;
    c._selectFloor(floor); // a no-op on the floor already shown
    pickRoom(c, index);
  }

  /** A keyboard press on a toggling row does what a tap on its icon does (S14.2): it opens the popup, anchored on the row. Nothing is operated by the press itself. */
  function keyToggle(c: FloorplanStudioCard, r: RoomDeviceRow, row: Element | null): void {
    const d = c._floor()?.devices[r.index];
    const b = row?.getBoundingClientRect();
    if (!c._replayGuard().replaying() && !c._kiosk() && openView(d?.view)) return; // as its tap does (the replay guard of the popup says "Replaying")
    if (d?.type === "vacuum") { openVacuumDialog(c, d); return; } // as its tap on the plan does
    if (d) openPopup(c, { device: d, index: r.index }, { x: b ? b.left + b.width / 2 : 0, y: b ? b.bottom : 0 }, row);
  }

  /** A row of the room section's device list. It carries `data-x`, so the panel's own `bindDeviceActions` gives it the
   *  plan icon's gestures: a tap opens the popup, a hold opens more-info. Its `click` only acts for a keyboard press
   *  (`detail` 0), which sends no pointer events. */
  function roomDeviceRow(c: FloorplanStudioCard, r: RoomDeviceRow) {
    // S14 review: every row is the plan icon's twin (`data-x`): a tap opens the popup, a hold opens more-info, whatever the type.
    const click = (e: MouseEvent) => { if (e.detail === 0) keyToggle(c, r, e.currentTarget as Element); };
    // A linked piece has no `data-x` (its index is in `furniture`, not `devices`): its row is its tap on the plan, more-info.
    if (r.piece) {
      return html`<div class="fp-item">
        <button type="button" class=${r.on ? "fp-active-row" : "fp-active-row fp-off"} style="--fp-active-row-color:var(${r.colorVar})" @click=${() => fireEvent(c, "hass-more-info", { entityId: r.entity })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DEVICE_ICONS[r.type]}></path></svg>
          <span>${r.name}</span><span class="fp-row-state">${r.state}</span>
        </button>
      </div>`;
    }
    return html`<div class="fp-item">
        <button type="button" class=${r.on ? "fp-active-row" : "fp-active-row fp-off"} data-x=${String(r.index)} style="--fp-active-row-color:var(${r.colorVar})" @click=${click}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DEVICE_ICONS[r.type]}></path></svg>
          <span>${r.name}</span><span class="fp-row-state">${r.state}</span>
        </button>
      </div>`;
  }

  /** A sensor the room owns that has no icon on the plan: listed by its friendly name (or entity id), a plain more-info row. */
  function roomSensorRow(c: FloorplanStudioCard, r: RoomSensorRow) {
    const type = r.kind === "temps" ? "temp" : r.kind;
    return html`<div class="fp-item">
        <button type="button" class=${r.state === "on" ? "fp-active-row" : "fp-active-row fp-off"} style="--fp-active-row-color:var(${r.state === "on" ? "--fp-dev-motion" : "--fp-ink"})" @click=${() => fireEvent(c, "hass-more-info", { entityId: r.entity })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DEVICE_ICONS[type]}></path></svg>
          <span>${r.name}</span><span class="fp-row-state">${r.state}</span>
        </button>
      </div>`;
  }

  let activeAnimKey: string | null = null;
  let activeAnimTimer: ReturnType<typeof setInterval> | null = null;
  const stopAnimScene = () => {
    if (activeAnimTimer !== null) { clearInterval(activeAnimTimer); activeAnimTimer = null; }
    activeAnimKey = null;
  };

  /** Runs a custom scene (static or animated CW/CCW rotation) from any scope (room, floor, or house). */
  function runCustomSceneObj(card: FloorplanStudioCard, key: string, scene: { id: string; name: string; items: { entity: string; on: boolean; brightness?: number; kelvin?: number; hs?: [number, number]; transition?: number }[]; animation?: { enabled: boolean; direction: "cw" | "ccw"; interval: number; transition?: number } }): void {
    const send = (c: { domain: string; service: string; data: Record<string, unknown> }) => callService(card, c.domain, c.service, c.data);
    if (sceneNeedsConfirm(scene) && card._sceneAsk !== key) { card._sceneAsk = key; card.requestUpdate(); return; }
    if (scene.animation?.enabled) {
      if (activeAnimKey === key) { stopAnimScene(); card._sceneAsk = null; card.requestUpdate(); return; }
      stopAnimScene();
      activeAnimKey = key;
      const lit = scene.items.filter((it) => it.on && it.entity.startsWith("light."));
      const n = lit.length;
      const dir = scene.animation.direction === "ccw" ? -1 : 1;
      const interval = Math.max(1, Math.min(120, scene.animation.interval || 5));
      const trans = scene.animation.transition ?? Math.max(1, Math.round(interval * 0.8));
      for (const c of customCalls(scene)) send(c);
      if (n >= 2) {
        let step = 0;
        activeAnimTimer = setInterval(() => {
          if (!card.isConnected || activeAnimKey !== key) { stopAnimScene(); return; }
          step++;
          const shift = ((step * dir) % n + n) % n;
          const rotated = lit.map((it, i) => {
            const src = lit[(i - shift + n) % n];
            return { entity: it.entity, on: true, transition: trans, ...(src.brightness !== undefined ? { brightness: src.brightness } : {}), ...(src.hs ? { hs: src.hs } : src.kelvin !== undefined ? { kelvin: src.kelvin } : {}) };
          });
          for (const c of customCalls({ id: scene.id, name: scene.name, items: rotated })) send(c);
        }, interval * 1000);
      }
    } else {
      stopAnimScene();
      for (const c of customCalls(scene)) send(c);
    }
    card._sceneAsk = null;
    card.requestUpdate();
  }

  /** S141.1: Floor & House scenes card in the Home Overview deck (supports colours & CW/CCW animation). */
  function homeScenesCard(c: FloorplanStudioCard): CardSpec | null {
    const fl = c._floor(), lay = c._layout;
    if (!fl || !lay) return null;
    const flScenes = Array.isArray(fl.scenes) ? fl.scenes : [];
    const houseScenes = Array.isArray(lay.scenes) ? lay.scenes : [];
    const all = [
      ...flScenes.map((s) => ({ key: `floor:${s.id}`, scene: s })),
      ...houseScenes.map((s) => ({ key: `house:${s.id}`, scene: s })),
    ];
    if (!all.length) return null;
    const custom = all.map(({ key, scene }) => {
      const cols: string[] = [];
      for (const it of scene.items ?? []) {
        if (!it.on) continue;
        if (Array.isArray(it.hs)) cols.push(`hsl(${Math.round(it.hs[0])},${Math.round(it.hs[1])}%,${Math.round(50 + (100 - it.hs[1]) * 0.35)}%)`);
        else if (typeof it.kelvin === "number") {
          const tK = Math.max(0, Math.min(1, (it.kelvin - 2000) / 4500));
          cols.push(`rgb(${Math.round(255 - tK * 35)},${Math.round(166 + tK * 72)},${Math.round(82 + tK * 173)})`);
        }
        if (cols.length >= 4) break;
      }
      return { id: key, name: scene.name, confirm: sceneNeedsConfirm(scene), ...(cols.length ? { colors: cols } : {}), ...(scene.animation?.enabled ? { animated: true } : {}) };
    });
    const byKey = new Map(all.map((x) => [x.key, x.scene]));
    return {
      id: "scenes",
      title: t("Scenes"),
      count: all.length,
      body: () => scenesTemplate({
        menu: { ha: [], custom, lights: [] },
        asking: c._sceneAsk,
        run: (k) => { const raw = k.startsWith("custom:") ? k.slice(7) : k; const sc = byKey.get(raw); if (sc) runCustomSceneObj(c, k, sc); },
        cancel: () => { c._sceneAsk = null; c.requestUpdate(); },
        open: true,
        toggle: () => {},
        bare: true,
      }),
    };
  }

  /** S141.2: Compact horizontal room-chip bar on mobile (<520px) for one-thumb room zoom. */
  function quickRoomsBar(c: FloorplanStudioCard, at: number | null, items: ActiveDevice[]) {
    const fl = c._floor();
    if (!fl || !fl.rooms?.length) return nothing;
    const litRooms = new Set(items.filter((it) => it.type === "light" && it.room).map((it) => it.room));
    const chipsList = fl.rooms
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.name && (r.kind === "room" || r.kind === "terrace" || r.kind === "garden"));
    if (!chipsList.length) return nothing;
    return html`<div class="fp-quick-rooms" role="toolbar" aria-label=${t("Rooms")}>
      ${chipsList.map(({ r, i }) => {
        const active = at === i;
        const lit = litRooms.has(r.name);
        return html`<button type="button" class=${`fp-qroom${lit ? " fp-qroom-lit" : ""}`} data-qroom=${i} aria-pressed=${String(active)} @click=${() => (active ? back(c) : pickRoom(c, i))}>${lit ? html`<span class="fp-qroom-dot" aria-hidden="true"></span>` : nothing}<span>${r.name}</span></button>`;
      })}
    </div>`;
  }

  /** One tap on a scene button. A Home Assistant scene is `scene.turn_on`; a custom scene and the presets go through the light and switch services (`customCalls`, `presetCalls`). A custom scene that turns a switch off asks first. */
  function runScene(card: FloorplanStudioCard, key: string): void {
    const f = card._floor(), at = picked(card), call = card._hass?.callService;
    if (!f || at === null || !call) return;
    const [kind, id = ""] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    const send = (c: { domain: string; service: string; data: Record<string, unknown> }) => callService(card, c.domain, c.service, c.data);
    if (kind === "ha") {
      stopAnimScene();
      const hit = roomScenes(f, at, card._hass).ha.find((s) => s.entity === id);
      if (!hit) return;
      send(id.startsWith("script.")
        ? { domain: "script", service: hit.playing ? "turn_off" : "turn_on", data: { entity_id: id } }
        : { domain: "scene", service: "turn_on", data: { entity_id: id } });
    } else if (kind === "preset") {
      stopAnimScene();
      if (id !== "on") return; // S24.8: the only preset left; the room's Lights off button is the off
      for (const c of presetCalls("on", roomScenes(f, at, card._hass).lights)) send(c);
    } else if (kind === "custom") {
      const scene = customScene(f, at, id);
      if (!scene) return;
      if (sceneNeedsConfirm(scene) && card._sceneAsk !== key) { card._sceneAsk = key; card.requestUpdate(); return; }
      if (scene.animation?.enabled) {
        if (activeAnimKey === key) { stopAnimScene(); card._sceneAsk = null; card.requestUpdate(); return; }
        stopAnimScene();
        activeAnimKey = key;
        const lit = scene.items.filter((it) => it.on && it.entity.startsWith("light."));
        const n = lit.length;
        const dir = scene.animation.direction === "ccw" ? -1 : 1;
        const interval = Math.max(1, Math.min(120, scene.animation.interval || 5));
        const trans = scene.animation.transition ?? Math.max(1, Math.round(interval * 0.8));
        for (const c of customCalls(scene)) send(c);
        if (n >= 2) {
          let step = 0;
          activeAnimTimer = setInterval(() => {
            if (!card.isConnected || activeAnimKey !== key) { stopAnimScene(); return; }
            step++;
            const shift = ((step * dir) % n + n) % n;
            const rotated = lit.map((it, i) => {
              const src = lit[(i - shift + n) % n];
              return { entity: it.entity, on: true, transition: trans, ...(src.brightness !== undefined ? { brightness: src.brightness } : {}), ...(src.hs ? { hs: src.hs } : src.kelvin !== undefined ? { kelvin: src.kelvin } : {}) };
            });
            for (const c of customCalls({ id: scene.id, name: scene.name, items: rotated })) send(c);
          }, interval * 1000);
        }
      } else {
        stopAnimScene();
        for (const c of customCalls(scene)) send(c);
      }
    }
    card._sceneAsk = null;
    card.requestUpdate();
  }

  /** S20.1: the room's or floor's Lights off (S24.8; was All off). One call per domain (`presetCalls`, the scene preset's own builder) over
   *  `offEntities`: the lights that are on, and (S22.1) the bound relays that are on, each once. In practice one
   *  `light.turn_off` and, with a relay-lit lamp, one `switch.turn_off`. */
  function allOff(card: FloorplanStudioCard, lights: string[]): void {
    for (const c of presetCalls("off", lights)) callService(card, c.domain, c.service, c.data);
    card.requestUpdate();
  }

  /** S121: compact Music Assistant media selector and player card for rooms with music/media players. */
  function roomMusicCard(c: FloorplanStudioCard, s: RoomSummary): CardSpec | null {
    const seen = new Set<string>();
    const players = s.devices.filter((d) => {
      if (!d.entity || seen.has(d.entity)) return false;
      const isPlayer = d.entity.startsWith("media_player.") || d.type === "speaker" || d.type === "media";
      if (isPlayer) seen.add(d.entity);
      return isPlayer;
    });
    if (!players.length) return null;
    const states = overviewStates(c);
    const active = players.find((p) => p.entity === musicPlayerId)
      ?? players.find((p) => states?.[p.entity]?.state === "playing")
      ?? players[0];
    const ent = active.entity;
    const st = states?.[ent];
    const attrs = (st?.attributes ?? {}) as Record<string, unknown>;
    const playing = st?.state === "playing";
    const title = typeof attrs.media_title === "string" && attrs.media_title ? attrs.media_title : active.name;
    const sub = [attrs.media_artist, attrs.media_album_name].filter((x): x is string => typeof x === "string" && !!x).join(" · ") || active.state;
    const picRaw = typeof attrs.entity_picture === "string" ? attrs.entity_picture : "";
    const pic = /^(\/|https?:\/\/)/.test(picRaw) ? picRaw : "";
    const vol = typeof attrs.volume_level === "number" && Number.isFinite(attrs.volume_level) ? Math.round(attrs.volume_level * 100) : null;
    const muted = attrs.is_volume_muted === true;
    const sources = Array.isArray(attrs.source_list) ? attrs.source_list.filter((x): x is string => typeof x === "string" && !!x) : [];
    const curSource = typeof attrs.source === "string" ? attrs.source : "";
    const mp = (service: string, extra: Record<string, unknown> = {}) => { callService(c, "media_player", service, { entity_id: ent, ...extra }); c.requestUpdate(); };
    const playQuery = () => {
      const q = musicQuery.trim();
      if (!q) return;
      const svcs = (c._hass as { services?: Record<string, Record<string, unknown>> } | undefined)?.services;
      if (svcs?.mass?.play_media && !svcs?.music_assistant?.play_media) {
        callService(c, "mass", "play_media", { entity_id: ent, media_id: q, media_type: musicType, enqueue: "replace" });
      } else if (!svcs || svcs.music_assistant?.play_media) {
        callService(c, "music_assistant", "play_media", { entity_id: ent, media_id: q, media_type: musicType, enqueue: "replace" });
      } else {
        callService(c, "media_player", "play_media", { entity_id: ent, media_content_id: q, media_content_type: "music" });
      }
      musicQuery = "";
      c.requestUpdate();
    };
    const types: readonly ["track" | "album" | "artist" | "playlist" | "radio", string][] = [
      ["track", t("Track")], ["album", t("Album")], ["artist", t("Artist")], ["playlist", t("Playlist")], ["radio", t("Radio")],
    ];
    return {
      id: "music",
      title: t("Music"),
      count: players.length > 1 ? players.length : undefined,
      cls: "fp-ov-music",
      body: () => html`
        ${players.length > 1 ? html`<div class="fp-mu-tabs">${players.map((p) => html`<button type="button" class="fp-mu-tab" aria-pressed=${p.entity === ent ? "true" : "false"} @click=${() => { musicPlayerId = p.entity; c.requestUpdate(); }}>${p.name}</button>`)}</div>` : nothing}
        <div class="fp-mu-now">
          <div class="fp-mu-art">${pic ? html`<img src=${pic} alt=""/>` : html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DEVICE_ICONS.speaker}></path></svg>`}</div>
          <div class="fp-mu-meta">
            <div class="fp-mu-title">${title}</div>
            <div class="fp-mu-sub">${sub}</div>
          </div>
        </div>
        <div class="fp-mu-ctrl">
          <button type="button" class="fp-mu-btn" aria-label=${t("Previous")} title=${t("Previous")} @click=${() => mp("media_previous_track")}>⏮</button>
          <button type="button" class=${playing ? "fp-mu-btn fp-mu-play" : "fp-mu-btn"} aria-label=${playing ? t("Pause") : t("Play")} title=${playing ? t("Pause") : t("Play")} @click=${() => mp("media_play_pause")}>${playing ? "⏸" : "▶"}</button>
          <button type="button" class="fp-mu-btn" aria-label=${t("Next")} title=${t("Next")} @click=${() => mp("media_next_track")}>⏭</button>
          <button type="button" class="fp-mu-btn" aria-label=${t("Stop")} title=${t("Stop")} @click=${() => mp("media_stop")}>⏹</button>
          <button type="button" class="fp-mu-btn" aria-label=${t("Mute")} title=${t("Mute")} aria-pressed=${muted ? "true" : "false"} @click=${() => mp("volume_mute", { is_volume_muted: !muted })}>${muted ? "🔇" : "🔊"}</button>
          <input type="range" class="fp-mu-vol" min="0" max="100" .value=${String(vol ?? 50)} aria-label=${t("Volume")} @change=${(e: Event) => mp("volume_set", { volume_level: Number((e.target as HTMLInputElement).value) / 100 })}/>
        </div>
        <div class="fp-mu-ma">
          <select class="fp-mu-sel" aria-label=${t("Music")} .value=${musicType} @change=${(e: Event) => { musicType = (e.target as HTMLSelectElement).value as typeof musicType; c.requestUpdate(); }}>
            ${types.map(([v, lbl]) => html`<option value=${v} ?selected=${v === musicType}>${lbl}</option>`)}
          </select>
          <input type="search" class="fp-mu-in" placeholder=${t("Search music")} aria-label=${t("Search music")} .value=${musicQuery} @input=${(e: Event) => { musicQuery = (e.target as HTMLInputElement).value; }} @keydown=${(e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); playQuery(); } }}/>
          <button type="button" class="fp-mu-btn fp-mu-go" aria-label=${t("Play")} title=${t("Play")} @click=${playQuery}>▶</button>
        </div>
        ${sources.length ? html`<div class="fp-mu-src">
          <select class="fp-mu-sel fp-mu-src-sel" aria-label=${t("Source")} .value=${curSource} @change=${(e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) mp("select_source", { source: v }); }}>
            <option value="">${t("Source")}</option>
            ${sources.map((src) => html`<option value=${src} ?selected=${src === curSource}>${src}</option>`)}
          </select>
        </div>` : nothing}`,
    };
  }

  /** S11.3 / S115: the room section rendered as draggable, collapsible, persisted cards. */
  function roomSection(c: FloorplanStudioCard, s: RoomSummary, list: unknown, activeCount: number, scope: Scope) {
    const facts: [string, string][] = [
      [t("Area|size"), s.areaM2 === null ? "" : `${s.areaM2} m²`],
      [t("Temperature"), s.temperature],
      [t("Humidity"), s.humidity],
      [t("Motion"), s.motion ? (s.motion.on ? t("on since {when}", { when: formatChanged(s.motion.since) }) : t("off since {when}", { when: formatChanged(s.motion.since) })) : ""],
      // S24.3 (G3): an unlocked door is not an open one. "Unlocked" shows only where a door carries a lock.
      [t("Open|openings"), s.openings.join(", ") || t("none")],
      [t("Unlocked"), s.hasLocks ? s.unlocked.join(", ") || t("none") : ""],
      [t("Lights on"), s.lightsOn.join(", ") || t("none")],
    ];
    const sensorSpecs = [
      ...s.sensors.map((r) => ({ id: r.entity, label: r.name })),
      ...s.devices.filter((r) => r.type === "temp" || r.type === "humidity" || r.type === "other").map((r) => ({ id: r.entity, label: r.name })),
    ];
    const histBtn = sensorSpecs.length && !c._kiosk() && c._hass?.connection?.sendMessagePromise
      ? html`<button type="button" class="fp-alloff fp-room-hist" @click=${() => openHistory(c, s.name || scope.unnamed, sensorSpecs)}>${t("History")}</button>`
      : nothing;
    const cards: CardSpec[] = [{
      id: "summary",
      title: s.name || scope.unnamed,
      hdCls: "fp-room-head",
      titleCls: "fp-room-name",
      extra: c._frame === "side" ? nothing : html`<button type="button" class="fp-room-clear" aria-label=${scope.clear} @click=${() => pickRoom(c, null)}>×</button>`,
      body: () => html`
        <dl class="fp-room-facts">${facts.filter(([, v]) => v).map(([k, v]) => html`<div class=${v.length > 16 ? "fp-rf-wide" : ""}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
        ${roomAirGauge(c, s)}
        ${s.offEntities.length || scope === FLOOR_SCOPE || histBtn !== nothing ? html`<div class="fp-alloff-row">${s.offEntities.length ? html`<button type="button" class="fp-alloff" aria-label=${t("Lights off in {name}", { name: s.name || scope.unnamed })} title=${c._layout ? allOffTitle(c._layout.floors, c._floorKey() ?? "", s) : t(ALL_OFF_TITLE)} @click=${() => allOff(c, s.offEntities)}>${t("Lights off")}</button>` : nothing}${scope === FLOOR_SCOPE ? floorOffButton(c) : nothing}${histBtn}</div>` : nothing}`,
    }];
    const music = roomMusicCard(c, s);
    if (music) cards.push(music);
    const f = c._floor(), at = picked(c);
    if (f && at !== null) {
      const menu = roomScenes(f, at, c._hass);
      const sceneCount = menu.ha.length + menu.custom.length + (menu.lights.length ? 1 : 0);
      if (sceneCount > 0) {
        cards.push({
          id: "scenes",
          title: t("Scenes"),
          count: sceneCount,
          btnCls: "fp-cat fp-scenes-head",
          foldKey: SCENES_OPEN,
          invertFold: true,
          body: () => scenesTemplate({ menu, asking: c._sceneAsk, run: (key) => runScene(c, key), cancel: () => { c._sceneAsk = null; c.requestUpdate(); }, open: c._foldedCats.has(SCENES_OPEN), toggle: () => toggleCat(c, SCENES_OPEN), onEdit: !c._kiosk() ? () => openSceneEditor(c, at) : undefined, bare: true }),
        });
      }
    }
    cards.push({
      id: "active",
      title: c._roomFilter ? scope.activeHere : t("Active everywhere"),
      count: activeCount,
      hdCls: "fp-filter",
      extra: html`<button type="button" class="fp-show-all" @click=${() => { c._roomFilter = !c._roomFilter; c.requestUpdate(); }}>${c._roomFilter ? t("Show all") : scope.onlyHere}</button>`,
      body: () => html`<div class="fp-filtered">${list}</div>`,
    });
    cards.push({
      id: "devices",
      title: t("Devices"),
      count: s.devices.length + s.sensors.length,
      btnCls: "fp-active-group-label",
      body: () => html`<div class="fp-room-devices">
          ${s.devices.length || s.sensors.length
          ? groupByCategory([...s.devices.map((r) => ({ type: r.type, tpl: roomDeviceRow(c, r) })), ...s.sensors.map((r) => ({ type: (r.kind === "temps" ? "temp" : r.kind) as DeviceType, tpl: roomSensorRow(c, r) }))])
              .map((g) => catGroup(c, "r", g.id, t(g.label), g.items.length, g.items.map((i) => i.tpl)))
          : html`<p class="fp-active-empty">${scope.noDevices}</p>`}
        </div>`,
    });
    return html`<div class="fp-room">${renderCardDeck(c, "room", cards)}</div>`;
  }

  /** An Attention item as a row: the name, then what is wrong and for how long ("open · 12 min"). */
  function attnRow(c: FloorplanStudioCard, it: AttentionItem, now: number): OverviewRow {
    // `attention` read the level, from whichever entity or attribute reported it (S24.R1).
    const level = typeof it.level === "number" && Number.isFinite(it.level) ? String(Math.round(it.level)) : "";
    const age = formatAge(it.lastChanged, now);
    const what = ATTENTION_TEXT[it.kind]?.(it, level) ?? it.kind;
    return { entity: it.entity, name: it.name, floor: it.floor, at: { what: it.at.what, index: it.at.index }, ...(it.room ? { room: it.room } : {}), state: what, ...(age ? { age } : {}), ...(it.type ? { type: it.type } : {}), colorVar: "--fp-warn", attn: true };
  }

  /** An active device as a row, its state in the popup's own words (`_subjectText`): a relay-lit lamp reads "on · via …". */
  function activeRow(c: FloorplanStudioCard, it: ActiveDevice): OverviewRow {
    const f = c._layout?.floors[it.floor];
    const d = it.at.what === "device" ? f?.devices[it.at.index] : it.at.what === "piece" ? (f?.furniture?.[it.at.index] && pieceDevice(f.furniture[it.at.index]!)) || undefined : undefined;
    const state = d ? subjectText(c, deviceSubject(c, d)) : stateText(it.type, c._stateForRender()?.[it.entity], undefined, it.entity, c._format);
    return { entity: it.entity, name: it.name, floor: it.floor, at: it.at, ...(it.room ? { room: it.room } : {}), state, type: it.type, colorVar: it.colorVar, attn: false };
  }

  /** One row: the whole row is the one target (A3: no chevron; the details are in the popup). Text through lit, escaped (finding 2). */
  function ovRow(c: FloorplanStudioCard, o: OverviewRow, badge: boolean) {
    const icon = o.type && DEVICE_ICONS[o.type];
    return html`<button type="button" class=${o.attn ? "fp-active-row fp-ov-row fp-ov-alert" : "fp-active-row fp-ov-row"} data-pop data-entity=${o.entity} data-floor=${o.floor}
        style="--fp-active-row-color:var(${o.colorVar})" @click=${(e: MouseEvent) => tapOverviewRow(c, o, e)}>
        ${o.attn || !icon ? html`<span class="fp-ov-mark" aria-hidden="true">⚠</span>` : html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon}></path></svg>`}
        <span class="fp-ov-text"><span class="fp-ov-name">${o.name}</span>${o.room || badge
        ? html`<span class="fp-ov-where">${o.room ?? ""}${badge ? html`<span class="fp-row-floor">${floorTitle(c, o.floor)}</span>` : nothing}</span>`
        : nothing}</span>
        <span class="fp-row-state">${o.state}${o.age ? html` · <span class="fp-ov-age">${o.age}</span>` : nothing}</span>
      </button>`;
  }

  /** S34.4 / S115: Favourites as a sidebar CardSpec, or null when empty. */
  function favouriteCard(c: FloorplanStudioCard): CardSpec | null {
    const layout = c._layout;
    if (!layout || !c._fav.ids.length) return null;
    const shown = c._floorList()?.map(([k]) => k) ?? [c._floorKey() ?? ""];
    const badge = shown.length > 1;
    const rows = favouriteRefs(layout, c._fav.ids, shown).flatMap((r) => {
      const f = layout.floors[r.floor], m = f?.furniture?.[r.ref.index];
      const d = r.ref.what === "device" ? f?.devices[r.ref.index] : m ? pieceDevice(m) : undefined;
      if (!d) return [];
      const s = deviceSubject(c, d), op = subjectOp(c, s), state = c._stateForRender()?.[r.entity]?.state;
      const row: OverviewRow = { entity: r.entity, name: s.name, floor: r.floor, at: r.ref, state: subjectText(c, s), type: d.type, colorVar: colorVarFor(d, c._stateForRender()), attn: false };
      const confirm = op ? favConfirm(c, op, r.entity) : null;
      const asking = !!confirm && c._favAsk === r.entity;
      const act = !op ? nothing : asking
        ? html`<div class="fp-fav-confirm"><button type="button" class="fp-fav-act" @click=${() => favAct(c, s, op)}>${confirm}</button><button type="button" class="fp-fav-cancel" @click=${() => { c._favAsk = null; c.requestUpdate(); }}>${t("Cancel")}</button></div>`
        : html`<button type="button" class="fp-fav-act" @click=${() => favAct(c, s, op)}>${op.label}</button>`;
      return [html`<div class=${state === "unavailable" || state === "unknown" ? "fp-fav-row fp-fav-gone" : "fp-fav-row"} data-entity=${r.entity}>${ovRow(c, row, badge)}${act}</div>`];
    });
    if (!rows.length) return null;
    return { id: "favs", title: t("Favourites"), count: rows.length, cls: "fp-ov-section fp-ov-fav", btnCls: "fp-cat", foldKey: "f:favourites", body: () => rows };
  }

  /** The confirm text a row button asks with, or null when it acts at once. Same rule as `tap_action: toggle`: only a plain
   *  on/off (`TOGGLE_AT_ONCE`) acts on one tap; a lock or a cover asks, so one phone tap never unlocks or opens anything (S33). */
  function favConfirm(c: FloorplanStudioCard, op: PopupOp, entity: string): string | null {
    if (op.confirm) return op.confirm;
    return TOGGLE_AT_ONCE.has(entity.split(".")[0] ?? "") ? null : op.ask;
  }

  /** The row button: one service call, or (a turn OFF that asks) the first press only opens the confirm step. */
  function favAct(c: FloorplanStudioCard, s: PopupSubject, op: PopupOp): void {
    if (favConfirm(c, op, s.entity ?? "") && c._favAsk !== s.entity) { c._favAsk = s.entity ?? null; c.requestUpdate(); return; }
    c._favAsk = null;
    runOp(c, s, op);
    c.requestUpdate();
  }

  /** S115: Attention and Active as sidebar CardSpecs for the Home deck. */
  function homeListCards(c: FloorplanStudioCard, attn: Attention, items: ActiveDevice[], badge: boolean, empty: string): CardSpec[] {
    const now = c._now();
    const unOpen = c._foldedCats.has(UNAVAILABLE_OPEN);
    const snoozedCount = Object.keys(c._snooze).length;
    const snoozeItem = (it: AttentionItem) => {
      const k = `${it.floor}\u0000${it.kind}\u0000${it.entity}`;
      c._saveSnooze({ ...c._snooze, [k]: it.state });
    };
    const groups = groupByCategory(items.map((it) => ({ type: it.type, row: activeRow(c, it) })));
    const out: CardSpec[] = [];
    if (attn.items.length || attn.unavailable.length || snoozedCount) {
      out.push({
        id: "attn",
        title: t("Attention · {n}", { n: attn.items.length }),
        cls: "fp-ov-section fp-ov-attn",
        hdCls: "fp-ov-head",
        extra: snoozedCount ? html`<button type="button" class="fp-ov-snooze-clear" @click=${() => c._saveSnooze({})}>${t("Clear snooze ({n})", { n: snoozedCount })}</button>` : nothing,
        body: () => html`
          ${attn.items.map((it) => html`<div class="fp-fav-row">${ovRow(c, attnRow(c, it, now), badge)}<button type="button" class="fp-ov-snooze" data-snooze=${it.entity} title=${t("Hide until state changes")} @click=${() => snoozeItem(it)}>${t("Snooze")}</button></div>`)}
          ${attn.unavailable.length ? html`<div class="fp-active-group" data-cat="unavailable">
            <button type="button" class="fp-active-group-label fp-cat" aria-expanded=${unOpen ? "true" : "false"} @click=${() => toggleCat(c, UNAVAILABLE_OPEN)}>
              <span class="fp-cat-chev" aria-hidden="true">${unOpen ? "▾" : "▸"}</span><span class="fp-cat-name">${t("Unavailable")}</span><span class="fp-active-count">${attn.unavailable.length}</span>
            </button>${unOpen ? attn.unavailable.map((it) => ovRow(c, attnRow(c, it, now), badge)) : nothing}
          </div>` : nothing}`,
      });
    }
    out.push({
      id: "active",
      title: t("Active · {n}", { n: items.length }),
      cls: "fp-ov-section fp-ov-act",
      hdCls: "fp-ov-head",
      rawBody: true,
      body: () => (groups.length ? groups.map((g) => catGroup(c, "a", g.id, t(g.label), g.items.length, g.items.map((i) => ovRow(c, i.row, badge)))) : html`<p class="fp-active-empty">${empty}</p>`),
    });
    return out;
  }

  /** S24.7: Attention on top, then Active by category, over `attn` and `items` (used inside Room's Active card). */
  function overviewList(c: FloorplanStudioCard, attn: Attention, items: ActiveDevice[], badge: boolean, empty: string) {
    const now = c._now();
    const unOpen = c._foldedCats.has(UNAVAILABLE_OPEN);
    const snoozedCount = Object.keys(c._snooze).length;
    const snoozeItem = (it: AttentionItem) => {
      const k = `${it.floor}\u0000${it.kind}\u0000${it.entity}`;
      c._saveSnooze({ ...c._snooze, [k]: it.state });
    };
    const groups = groupByCategory(items.map((it) => ({ type: it.type, row: activeRow(c, it) })));
    return html`${attn.items.length || attn.unavailable.length || snoozedCount ? html`<section class="fp-ov-section fp-ov-attn"><div class="fp-ov-head"><span>${t("Attention · {n}", { n: attn.items.length })}</span>${snoozedCount ? html`<button type="button" class="fp-ov-snooze-clear" @click=${() => c._saveSnooze({})}>${t("Clear snooze ({n})", { n: snoozedCount })}</button>` : nothing}</div>
          ${attn.items.map((it) => html`<div class="fp-fav-row">${ovRow(c, attnRow(c, it, now), badge)}<button type="button" class="fp-ov-snooze" data-snooze=${it.entity} title=${t("Hide until state changes")} @click=${() => snoozeItem(it)}>${t("Snooze")}</button></div>`)}
          ${attn.unavailable.length ? html`<div class="fp-active-group" data-cat="unavailable">
            <button type="button" class="fp-active-group-label fp-cat" aria-expanded=${unOpen ? "true" : "false"} @click=${() => toggleCat(c, UNAVAILABLE_OPEN)}>
              <span class="fp-cat-chev" aria-hidden="true">${unOpen ? "▾" : "▸"}</span><span class="fp-cat-name">${t("Unavailable")}</span><span class="fp-active-count">${attn.unavailable.length}</span>
            </button>${unOpen ? attn.unavailable.map((it) => ovRow(c, attnRow(c, it, now), badge)) : nothing}
          </div>` : nothing}
        </section>` : nothing}
        <section class="fp-ov-section fp-ov-act"><div class="fp-ov-head">${t("Active · {n}", { n: items.length })}</div>
          ${groups.length ? groups.map((g) => catGroup(c, "a", g.id, t(g.label), g.items.length, g.items.map((i) => ovRow(c, i.row, badge)))) : html`<p class="fp-active-empty">${empty}</p>`}
        </section>`;
  }

  /** The header's chips: the alerts, then one per category with something on, short ("2 alerts · 6 lights"). */
  function chips(c: FloorplanStudioCard, items: ActiveDevice[], alerts: number) {
    const parts = groupByCategory(items).map((g) => ({ text: CHIP_TEXT[g.id](g.items.length), warn: false }));
    // What is wrong comes first, so a folded header that cuts the line short still shows it.
    if (alerts) parts.unshift({ text: tn("{n} alert", "{n} alerts", alerts), warn: true });
    return html`<span class="fp-ov-chips" title=${parts.map((p) => p.text).join(" · ")}>${parts.length ? parts.map((p, i) => html`${i ? " · " : ""}<span class=${p.warn ? "fp-chip fp-chip-warn" : "fp-chip"}>${p.text}</span>`) : t("Nothing on")}</span>`;
  }

  /** S9.5, S24.7: the floating Overview, card chrome outside the `<svg>` (finding 8). What is wrong (`attention`) comes before
   *  what is on (`activeDevices`, the one place that decides "active"); a thing in Attention is not listed again under Active.
   *  The scope is the floor on show, or every floor with "All floors" (F3), which then badges each row with its floor.
   *
   *  S11.3, S20.2: with a room or floor picked, its section comes first and the list below is cut to its entities
   *  (`filterToRoom`) until "Show all", which lists every floor. The panel stays open while a room is picked. */
  /** S111: Air quality gauge + 3 main KPIs (CO2, HVOC, PM) from room-attached `airQuality` sensors and `air_quality` devices. */
  function airGaugeTile(ids: string[], state: Record<string, { state: string; attributes: Record<string, unknown> }> | undefined) {
    if (!ids.length || !state) return nothing;
    let co2: { n: number; u: string } | null = null;
    let voc: { n: number; u: string } | null = null;
    let pm: { n: number; u: string } | null = null;
    let worst = 0; // 0 = good, 1 = fair, 2 = poor
    const bump = (lvl: number) => { if (lvl > worst) worst = lvl; };
    const fmt = (v: { n: number; u: string } | null) => (!v ? "—" : `${v.n >= 10 ? Math.round(v.n) : Math.round(v.n * 100) / 100}${v.u ? ` ${v.u}` : ""}`);
    for (const id of new Set(ids)) {
      const s = state[id];
      if (!s || typeof s.state !== "string") continue;
      const raw = s.state.trim().toLowerCase();
      if (!raw || raw === "unavailable" || raw === "unknown") continue;
      if (/^(poor|very_poor|bad|unhealthy|hazardous|danger|high)$/.test(raw)) { bump(2); continue; }
      if (/^(fair|moderate|medium)$/.test(raw)) { bump(1); continue; }
      const n = Number(raw);
      if (!Number.isFinite(n)) continue;
      const dc = String(s.attributes?.device_class ?? "").toLowerCase();
      const u = String(s.attributes?.unit_of_measurement ?? "");
      const ul = u.toLowerCase(), il = id.toLowerCase();
      const has = (k: string) => dc.includes(k) || il.includes(k);
      if (has("carbon_dioxide") || has("co2")) {
        if (!co2 || n > co2.n) co2 = { n, u: u || "ppm" };
        bump(n >= 1200 ? 2 : n >= 800 ? 1 : 0);
      } else if (has("volatile_organic") || has("hvoc") || has("tvoc") || has("voc") || has("formaldehyde") || has("hcho")) {
        if (!voc || n > voc.n) voc = { n, u: u || "ppb" };
        bump(ul.includes("mg") ? (n >= 1 ? 2 : n >= 0.3 ? 1 : 0) : (n >= 500 ? 2 : n >= 250 ? 1 : 0));
      } else if (has("pm25") || has("pm2_5") || has("pm2") || has("pm10") || has("pm1") || has("pmi") || has("pm5")) {
        if (!pm || n > pm.n) pm = { n, u: u || "µg/m³" };
        bump(n >= 35 ? 2 : n >= 15 ? 1 : 0);
      }
    }
    const colorVar = worst >= 2 ? "--fp-danger" : worst === 1 ? "--fp-warn" : "--fp-on";
    const status = worst >= 2 ? "Poor" : worst === 1 ? "Fair" : "Good";
    const pct = worst >= 2 ? 22 : worst === 1 ? 58 : 92;
    return html`<div class="fp-gl-tile fp-gl-air" style="--fp-gl-c:var(${colorVar})">
      <div class="fp-gl-top"><span style="display:inline-flex;align-items:center;gap:4px;min-width:0"><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DEVICE_ICONS.air_quality}></path></svg><span class="fp-gl-lbl">${t("Air quality")}</span></span><span class="fp-gl-air-st">${status}</span></div>
      <div class="fp-gl-bar"><span style="width:${pct}%"></span></div>
      <div class="fp-aq-kpis">
        <div class="fp-aq-k"><span class="fp-aq-kl">${t("CO₂")}</span><span class="fp-aq-kv">${fmt(co2)}</span></div>
        <div class="fp-aq-k"><span class="fp-aq-kl">${t("HVOC")}</span><span class="fp-aq-kv">${fmt(voc)}</span></div>
        <div class="fp-aq-k"><span class="fp-aq-kl">${t("PM")}</span><span class="fp-aq-kv">${fmt(pm)}</span></div>
      </div>
    </div>`;
  }

  function roomAirGauge(c: FloorplanStudioCard, s: RoomSummary) {
    const f = c._floor(), at = picked(c);
    if (!f) return nothing;
    const ids: string[] = [];
    const rm = at !== null ? f.rooms[at] : null;
    if (rm?.airQuality) ids.push(...rm.airQuality);
    if (at === null) for (const r of f.rooms ?? []) if (r.airQuality) ids.push(...r.airQuality);
    for (const d of s.devices) {
      if (d.type !== "air_quality") continue;
      ids.push(d.entity);
      const dev = f.devices.find((x) => x.entity === d.entity);
      if (dev && "airSensors" in dev && Array.isArray(dev.airSensors)) ids.push(...dev.airSensors);
    }
    return airGaugeTile(ids, overviewStates(c));
  }

  /** S74: compact Home Glance KPI strip at the top of the Overview: lights, open openings, climate, power, water, gas, air quality, and monetary cost. */
  function glanceSection(c: FloorplanStudioCard, state: Record<string, { state: string; attributes: Record<string, unknown> }> | undefined, items: ActiveDevice[], attn: Attention, all: boolean) {
    if (!c._layout || !state) return nothing;
    const shown = c._floorKey();
    const fls = all ? Object.values(c._layout.floors) : shown && c._layout.floors[shown] ? [c._layout.floors[shown]] : [];
    let totalLights = 0, powerW = 0, hasPower = false, water = 0, hasWater = false, waterUnit = "", gas = 0, hasGas = false, gasUnit = "", cost = 0, hasCost = false, costUnit = "";
    const temps: number[] = [], airIds: string[] = [];
    let tempUnit = "°C";
    const seen = new Set<string>();
    const readNum = (id: string | undefined) => {
      if (!id || seen.has(id)) return null;
      const s = state[id];
      if (!s) return null;
      const n = Number(s.state);
      if (!Number.isFinite(n)) return null;
      seen.add(id);
      return { n, u: String(s.attributes.unit_of_measurement ?? ""), dc: String(s.attributes.device_class ?? "") };
    };
    for (const fl of fls) {
      for (const dev of fl.devices ?? []) {
        if (dev.type === "light") totalLights++;
        if (dev.type === "air_quality") {
          if (dev.entity) airIds.push(dev.entity);
          if (Array.isArray(dev.airSensors)) airIds.push(...dev.airSensors);
        }
        if (dev.type === "power_meter" || dev.type === "plug") {
          const r = readNum(dev.type === "plug" ? dev.power : dev.entity);
          if (r && (r.dc === "power" || r.u === "W" || r.u === "kW")) { powerW += r.u === "kW" ? r.n * 1000 : r.n; hasPower = true; }
        }
      }
      for (const rm of fl.rooms ?? []) {
        for (const id of rm.temps ?? []) { const r = readNum(id); if (r) { temps.push(r.n); if (r.u) tempUnit = r.u; } }
        for (const id of rm.power ?? []) { const r = readNum(id); if (r) { powerW += r.u === "kW" ? r.n * 1000 : r.n; hasPower = true; } }
        for (const id of rm.water ?? []) { const r = readNum(id); if (r) { water += r.n; hasWater = true; if (r.u) waterUnit = r.u; } }
        if (Array.isArray(rm.airQuality)) airIds.push(...rm.airQuality);
      }
    }
    for (const [id, s] of Object.entries(state)) {
      if (seen.has(id)) continue;
      const dc = s.attributes?.device_class, n = Number(s.state);
      if (!Number.isFinite(n)) continue;
      if (dc === "gas" && !hasGas) { gas = n; hasGas = true; gasUnit = String(s.attributes.unit_of_measurement ?? "m³"); }
      else if (dc === "monetary" && /(energy|electric|gas|water|cost)/i.test(id)) { cost += n; hasCost = true; costUnit = String(s.attributes.unit_of_measurement ?? ""); }
    }
    const litLightItems = items.filter((it) => it.type === "light" && it.entity?.startsWith("light."));
    const litLights = items.filter((it) => it.type === "light").length;
    const openN = attn.items.filter((it) => it.kind === "open" || it.kind === "unlocked").length;
    const litBrs = litLightItems.map((it) => Number(state[it.entity]?.attributes?.brightness)).filter((n) => Number.isFinite(n) && n > 0);
    const avgBr = litBrs.length ? Math.round((litBrs.reduce((a, b) => a + b, 0) / litBrs.length / 255) * 100) : 100;
    const dimVal = litDimDraft ?? avgBr;
    const litDimBar = litLightItems.length > 0 && !c._kiosk() ? html`<div class="fp-lit-dim">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DEVICE_ICONS.light}></path></svg>
      <input type="range" min="1" max="100" aria-label=${t("Brightness")} .value=${String(dimVal)}
        @input=${(e: Event) => { litDimDraft = Number((e.target as HTMLInputElement).value); c.requestUpdate(); }}
        @change=${(e: Event) => {
          const pct = Math.max(1, Math.min(100, Number((e.target as HTMLInputElement).value) || 50));
          litDimDraft = null;
          callService(c, "light", "turn_on", { entity_id: litLightItems.map((it) => it.entity), brightness_pct: pct });
          c.requestUpdate();
        }} />
      <span class="fp-lit-dim-v">${dimVal}%</span>
    </div>` : nothing;
    const tile = (icon: string, label: string, val: string, colorVar: string, pct?: number, sub?: string) => html`<div class="fp-gl-tile" style="--fp-gl-c:var(${colorVar})">
      <div class="fp-gl-top"><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon}></path></svg><span class="fp-gl-lbl">${label}</span></div>
      <div class="fp-gl-val">${val}${sub ? html`<span class="fp-gl-sub">${sub}</span>` : nothing}</div>
      ${pct !== undefined ? html`<div class="fp-gl-bar"><span style="width:${Math.max(0, Math.min(100, Math.round(pct)))}%"></span></div>` : nothing}
    </div>`;
    const tiles = [
      totalLights > 0 ? tile(DEVICE_ICONS.light, t("Lights"), `${litLights}/${totalLights}`, litLights ? "--fp-dev-light" : "--fp-idle", (litLights / totalLights) * 100) : nothing,
      tile(DEVICE_ICONS.contact, t("Open|openings"), String(openN), openN ? "--fp-open-door" : "--fp-idle"),
      hasPower ? tile(DEVICE_ICONS.power_meter, t("Power"), powerW >= 1000 ? `${(powerW / 1000).toFixed(1)} kW` : `${Math.round(powerW)} W`, powerW > 0 ? "--fp-on" : "--fp-idle", Math.min(100, powerW / 30), hasCost ? ` · ${costUnit}${cost.toFixed(2)}` : undefined) : nothing,
      temps.length ? tile(DEVICE_ICONS.temp, t("Temperature"), temps.length > 1 && Math.min(...temps) !== Math.max(...temps) ? `${Math.min(...temps).toFixed(1)}–${Math.max(...temps).toFixed(1)}${tempUnit}` : `${temps[0].toFixed(1)}${tempUnit}`, "--fp-dev-climate") : nothing,
      hasWater ? tile(DEVICE_ICONS.humidity, t("Water"), `${Math.round(water * 100) / 100}${waterUnit ? ` ${waterUnit}` : ""}`, "--fp-plant-thirsty") : nothing,
      hasGas ? tile(DEVICE_ICONS.boiler, t("Gas"), `${Math.round(gas * 100) / 100}${gasUnit ? ` ${gasUnit}` : ""}`, "--fp-dev-heater") : nothing,
      airIds.length ? airGaugeTile(airIds, state) : nothing,
    ];
    const fmtW = (w: number) => (Math.abs(w) >= 1000 ? `${(Math.abs(w) / 1000).toFixed(1)} kW` : `${Math.round(Math.abs(w))} W`);
    const solar = computeSolarSummary(c._layout, state, shown, all);
    const solarStrip = solar ? html`<div class="fp-solar-box">
      ${solar.gridW !== null || solar.solarW !== null ? html`<div class="fp-sol-row">
        <span class="fp-sol-lbl">${solar.gridW !== null ? (solar.gridW < 0 ? `${t("Export")} · ${fmtW(solar.gridW)}` : `${t("Import")} · ${fmtW(solar.gridW)}`) : t("Solar")}</span>
        ${solar.solarW !== null ? html`<span class="fp-sol-pill">${t("Solar")} ${fmtW(solar.solarW)}</span>` : nothing}
      </div>` : nothing}
      ${solar.gridW !== null ? (() => {
        const pct = Math.min(50, Math.round((Math.abs(solar.gridW) / 5000) * 50));
        const exp = solar.gridW < 0;
        return html`<div class="fp-sol-gauge" aria-hidden="true"><span class=${exp ? "fp-sol-exp" : "fp-sol-imp"} style=${exp ? `right:50%;width:${pct}%` : `left:50%;width:${pct}%`}></span><i class="fp-sol-mid"></i></div>`;
      })() : nothing}
      ${solar.selfConsumptionPct !== null ? html`<div class="fp-sol-sub"><span>${t("Self-consumed")}</span><span>${solar.selfConsumptionPct}%</span></div><div class="fp-gl-bar"><span style="width:${solar.selfConsumptionPct}%;background:var(--fp-dev-garden)"></span></div>` : nothing}
      ${solar.battery ? html`<div class="fp-sol-sub"><span>${t("Battery")} · ${solar.battery.socPct}%</span><span>${solar.battery.etaMin ? (solar.battery.state === "charging" ? t("Full in {time}", { time: formatEta(solar.battery.etaMin) }) : t("Empty in {time}", { time: formatEta(solar.battery.etaMin) })) : solar.battery.powerW !== null ? fmtW(solar.battery.powerW) : ""}</span></div><div class="fp-gl-bar"><span style="width:${solar.battery.socPct}%;background:${solar.battery.state === "charging" ? "var(--fp-dev-garden)" : solar.battery.state === "discharging" ? "var(--fp-warn)" : "var(--fp-idle)"}"></span></div>` : nothing}
    </div>` : nothing;
    return html`${litDimBar}${solarStrip}<div class="fp-glance" role="group" aria-label=${t("Overview")}>${tiles}</div>`;
  }

  function activePanel(c: FloorplanStudioCard) {
    if (!c._activeListVisible() || !c._layout) return null;
    const state = overviewStates(c);
    const opts = { plugWatts: plugThreshold(c._config.plug_watts), powerLinks: c._powerLinks(), formatState: c._format };
    const at = picked(c), floor = c._floor();
    const floorKey = pickedFloorKey(c), shown = c._floorKey();
    // S20.2: the panel's one subject is the picked room, else the selected floor, summed over its rooms by the same builder.
    const summary = at !== null && floor ? roomSummary(floor, at, state, opts) : floorKey && floor ? floorSummary(floor, state, opts) : null;
    if (summary && at === null && floorKey && !summary.name) summary.name = floorKey;
    // H2: in a heat mode the panel prints the number the plan prints (`roomHeat` drops faulty readings), not its own mean.
    const hk = c._heatKind(), heat = summary && at !== null && floor && hk !== "off" ? roomHeat(floor, at, hk, state) : null;
    if (summary && heat) summary[hk === "temperature" ? "temperature" : "humidity"] = heat.text;
    const scope = at === null && floorKey ? FLOOR_SCOPE : ROOM_SCOPE;
    const many = Object.keys(c._layout.floors).length > 1;
    // The scope: the picked room or floor while its filter is on; every floor under "Show all"; else the floor on show, or all.
    const all = summary ? !c._roomFilter : c._overviewAll || !many;
    const a = attentionOf(c) ?? { items: [], unavailable: [], floors: {} };
    const inScope = <T extends { floor: string; entity: string }>(list: T[]): T[] => (summary && c._roomFilter ? filterToRoom(list.filter((x) => x.floor === shown), summary) : all ? list : list.filter((x) => x.floor === shown));
    // S42.3: a room's own warning has no entity, so `filterToRoom` cannot see it; the picked room keeps it.
    const own = (it: AttentionItem) => at !== null && it.floor === shown && it.at.what === "room" && it.at.index === at;
    const attn: Attention = { items: summary && c._roomFilter ? a.items.filter((it) => own(it) || inScope([it]).length > 0) : inScope(a.items), unavailable: inScope(a.unavailable), floors: a.floors };
    // Only what Attention says about the same fact leaves Active (an open door, an unlocked lock). A low battery says
    // nothing about on or off: a lamp that is on and low is in both (S24.R6).
    const flagged = new Set(attn.items.filter((it) => it.kind !== "battery-low").map((it) => it.entity));
    const items = inScope(activeDevices(c._layout, state, opts)).filter((it) => !flagged.has(it.entity));
    const badge = all && many;
    const list = overviewList(c, attn, items, badge, summary && c._roomFilter ? scope.nothingOn : t("Nothing on"));
    const crumb = summary ? (shown ? floorTitle(c, shown) : "") : all && many ? t("All floors") : shown ? floorTitle(c, shown) : "";
    // S31.5: from 640 px it is the side sheet (a cell of the grid, a 52 px rail when folded); S31.8: under it, the bottom sheet.
    const side = c._frame === "side";
    const name = summary ? summary.name || scope.unnamed : t("Overview");
    const allLightIds = [...new Set(Object.values(c._layout.floors).flatMap((fl) => floorSummary(fl, state, opts).offEntities))];
    const noLightsOn = c._replayGuard().replaying() || allLightIds.length === 0;
    const lightsOffBtn = html`<button type="button" class="fp-alloff fp-ov-lights-off" ?disabled=${noLightsOn} title=${t(ALL_OFF_TITLE)} @click=${() => allOff(c, allLightIds)}>${t("Lights off")}</button>`;
    const allFloorsBtn = many ? html`<button type="button" class="fp-ov-scope" aria-pressed=${c._overviewAll ? "true" : "false"} @click=${() => toggleOverviewAll(c)}>${t("All floors")}</button>` : nothing;
    const legendBtn = !c._kiosk() ? html`<button type="button" class="fp-ov-legend" @click=${() => openLegend(c)}>${t("Legend")}</button>` : nothing;
    const topControls = (inHead: boolean) => html`<div class="fp-head-bar">
      <div class="fp-ov-search" data-slot="search"><fp-search .entries=${searchEntries(c)} .first=${c._favSet} label=${t("Search the plan")} placeholder=${t("Search rooms and devices")} @fp-pick=${(e: CustomEvent<SearchEntry>) => onSearchPick(c, e)}></fp-search></div>
      <div class="fp-ov-scopes">${lightsOffBtn}${floorOffButton(c)}${inHead ? nothing : allFloorsBtn}${legendBtn}</div>
      <div class="fp-ov-layers" data-slot="layers">${layerNote(c)}</div>
    </div>`;
    const content = () => {
      if (summary) return side ? roomSection(c, summary, list, attn.items.length + items.length, scope) : html`${quickRoomsBar(c, at, items)}${roomSection(c, summary, list, attn.items.length + items.length, scope)}`;
      const glance = glanceSection(c, state, items, attn, all);
      const cards: CardSpec[] = [];
      if (glance !== nothing) cards.push({ id: "summary", title: t("Overview"), body: () => glance });
      const hSc = homeScenesCard(c);
      if (hSc) cards.push(hSc);
      const fav = favouriteCard(c);
      if (fav) cards.push(fav);
      cards.push(...homeListCards(c, attn, items, badge, t("Nothing on")));
      return side ? renderCardDeck(c, "home", cards) : html`${quickRoomsBar(c, at, items)}${topControls(false)}${renderCardDeck(c, "home", cards)}`;
    };
    if (!side) return bottomSheet(c, name, crumb, summary !== null, chips(c, items, attn.items.length), content);
    const folded = c._activeCollapsed && !summary;
    const cls = ["fp-active", "fp-side", summary ? "fp-room-open" : folded ? "fp-rail" : ""].filter(Boolean).join(" ");
    if (folded) {
      const n = attn.items.length;
      return html`<div class=${cls} role="region" aria-label=${t("Overview")}>
          <button type="button" class="fp-rail-open" aria-label=${t("Open overview")} aria-expanded="false" title=${n ? t("Open overview, {alerts}", { alerts: tn("{n} alert", "{n} alerts", n) }) : t("Open overview")} @click=${() => toggleActiveCollapsed(c)}>▸${n ? html`<span class="fp-rail-count">${n}</span>` : nothing}</button>
        </div>`;
    }
    return html`<div class=${cls} role="region" aria-label=${name}>
        <div class="fp-active-head">
          ${summary ? html`<button type="button" class="fp-back" aria-label=${t("Back")} title=${t("Back")} @click=${() => back(c)}>←</button>` : nothing}
          <span class="fp-active-title">${t("Home")}${crumb ? html`<span class="fp-crumb"> › ${crumb}</span>` : nothing}</span>
          ${summary ? nothing : allFloorsBtn}
          <button type="button" class="fp-ov-dock" aria-label=${t("Dock")} title=${t("Dock")} @click=${() => cycleDock(c, summary ? "room" : "home")}>${dockMode === "left" ? "◧" : dockMode === "right" ? "◨" : "◫"}</button>
          <button type="button" class=${`fp-ov-reset${hasLevelCustomPrefs(windowCtxOf(c)) ? " fp-ov-custom" : ""}`} aria-label=${t("Reset view")} title=${t("Reset view")} @click=${() => { dockMode = "split"; resetPositions(c, summary ? "room" : "home"); }}>↺</button>
          ${summary
          ? nothing
          : html`<button
            type="button"
            class="fp-active-collapse"
            aria-label=${c._activeCollapsed ? t("Open overview") : t("Fold overview")}
            aria-expanded=${c._activeCollapsed ? "false" : "true"}
            @click=${() => toggleActiveCollapsed(c)}
          >${c._activeCollapsed ? "▸" : "▾"}</button>`}
          ${chips(c, items, attn.items.length)}
          ${summary ? nothing : topControls(true)}
        </div>
        <div class="fp-active-body">${content()}</div>
      </div>`;
  }

  /**
   * S31.8: the phone's sheet. A top row (Back, then the handle: the grabber, where we are, the counts) and a body that is the
   * level's content: the Overview, a floor or a room as the side sheet shows them, or the popup as the Device level. At peek the
   * body is `inert`, so nothing under the clipped edge takes a Tab. The handle is one button: a tap or Enter or Space cycles the
   * stops, a drag moves them (see the block comment above the class). Its name is "Overview" on every level, the spec's name; the
   * region around it is named for the level.
   */
  function bottomSheet(c: FloorplanStudioCard, name: string, crumb: string, deeper: boolean, chips: unknown, content: () => unknown) {
    const pop = c._popup && popupInSheet(c) ? c._popup.s : null;
    const peek = c._sheetStop === "peek" && !c._sheetDrag;
    const level = pop ? pop.name : name;
    const drag = c._sheetDrag;
    return html`<div class=${drag ? "fp-active fp-bottom fp-dragging" : "fp-active fp-bottom"} data-stop=${c._sheetStop} role="region" aria-label=${level} style=${drag ? `height:${drag.h}px` : ""}
        @pointerdown=${c._sheetGuard.down} @click=${c._sheetGuard.click}>
        <div class="fp-sheet-top">
          ${deeper || pop || c._sheetStop !== "peek" ? html`<button type="button" class="fp-back" aria-label=${t("Back")} title=${t("Back")} @click=${() => back(c)}>←</button>` : nothing}
          <button type="button" class="fp-handle" aria-label=${t("Overview")} aria-expanded=${c._sheetStop === "peek" ? "false" : "true"}
            @pointerdown=${c._onHandleDown} @pointermove=${c._onHandleMove} @pointerup=${c._onHandleUp} @pointercancel=${c._onHandleCancel}
            @click=${c._onHandleClick} @keydown=${c._onHandleKey}>
            <span class="fp-grab" aria-hidden="true"></span>
            <span class="fp-handle-line"><span class="fp-active-title">${pop ? pop.name : deeper ? name : html`${t("Home")}${crumb ? html`<span class="fp-crumb"> › ${crumb}</span>` : nothing}`}</span>${pop ? html` <span class="fp-ov-chips">${subjectText(c, pop)}</span>` : chips}</span>
          </button>
        </div>
        <div class="fp-active-body" ?inert=${peek}>${pop ? popupMarkup(c, true) : content()}</div>
      </div>`;
  }

  function toggleOverviewAll(c: FloorplanStudioCard): void {
    c._overviewAll = !c._overviewAll;
    c._saveActiveState();
    c.requestUpdate();
  }

  /** The search's entries: every device and linked piece (a card pinned to one floor still opens another floor's popup, as
   *  `_locate` does), and the floors and rooms this card can show. Cached by layout, whether states are known (names fall
   *  back to `friendly_name`) and the floors on offer, so the box indexes once per layout, not per keystroke or state update. */
  function searchEntries(c: FloorplanStudioCard): SearchEntry[] {
    const layout = c._layout;
    if (!layout) return [];
    const known = !!c._hass?.states, shown = c._floorKey() ?? "";
    const floors = [shown, ...(c._floorList() ?? []).map(([k]) => k)].join("\n");
    const m = c._searchMemo;
    if (m && m.layout === layout && m.known === known && m.floors === floors) return m.entries;
    const can = new Set(floors.split("\n"));
    const entries = layoutEntries(layout, c._hass?.states).filter((e) => e.kind === "device" || (e.floor !== undefined && can.has(e.floor)));
    c._searchMemo = { layout, known, floors, entries };
    return entries;
  }

  /** Enter or a click on a result. A device or piece is located as a row tap locates it (floor, centre, ring, popup beside the
   *  sheet). A floor is shown. A room shows its floor and opens its section, and the keyboard goes to the section's close
   *  button, since the search it came from is gone with the Overview. */
  function onSearchPick(c: FloorplanStudioCard, ev: CustomEvent<SearchEntry>): void {
    const e = ev.detail;
    if (!e || typeof e.floor !== "string") return;
    if (e.kind === "device" && typeof e.device === "number") {
      locate(c, { floor: e.floor, what: e.piece ? "piece" : "device", index: e.device }, ev.currentTarget instanceof Element ? ev.currentTarget : null);
    } else if (e.kind === "floor") {
      c._selectFloor(e.floor);
    } else if (e.kind === "room" && typeof e.room === "number") {
      c._selectFloor(e.floor);
      if (c._floorKey() !== e.floor) return;
      pickRoom(c, e.room);
      void c.updateComplete.then(() => c.shadowRoot?.querySelector<HTMLElement>(".fp-back, .fp-room-clear")?.focus());
    }
  }

  /** The note for a thing located under a hidden family, with Show for that family. The family chips themselves are the ⋯
   *  menu's Layers section since S31.6; this stays in the Overview, where the located thing was found. */
  function layerNote(c: FloorplanStudioCard) {
    const f = c._floor(), k = keptHere(c);
    if (!f || c._shows3d() || !k) return nothing;
    const hidden = c._hiddenLayers;
    return html`<p class="fp-layer-note" role="status">${t("Hidden by Layers: {layer}", { layer: layerWord(k.fam) })} <button type="button" @click=${() => c._setLayers(hidden.filter((x) => x !== k.fam))}>${t("Show")}</button></p>`;
  }

  return { activePanel };
}

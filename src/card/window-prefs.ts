// S151: Hierarchical floating window preferences (house -> floor -> area -> room -> device)
// plus border-snapping and push-below layout helpers for overlay cards and device popups.

export interface WindowCtx {
  /** Layout / house identifier (defaults to "default"). */
  house?: string | null;
  /** Floor key, or null/undefined when at house-wide ("All floors") level. */
  floor?: string | null;
  /** Home Assistant area id of the active room, if assigned. */
  area?: string | null;
  /** Room id (or fallback index string) when a room is selected. */
  room?: string | null;
  /** Device entity or popup subject key when a device popup is open. */
  device?: string | null;
}

export interface WindowPatch {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  z?: number;
  hidden?: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const WIN_PREFS_KEY = "fp-win-prefs-v1";
export const LEGACY_POS_KEY = "fp-ov-pos-v1";
export const LEGACY_HIDDEN_KEY = "fp-ov-hidden-v1";
export const DEFAULT_CARD_W = 320;
export const MIN_CARD_W = 200;
export const MIN_CARD_H = 110;
export const SNAP_DIST = 12;
export const SNAP_GAP = 8;

type Store = Record<string, Record<string, WindowPatch>>;
let cache: Store | null = null;
let legacyPosCache: Record<string, Record<string, { x: number; y: number; z?: number }>> | null = null;
let legacyHiddenCache: Record<string, string[]> | null = null;

/** Test helper to clear in-memory caches between isolated test cases. */
export function _resetWindowPrefsCache(): void {
  cache = null;
  legacyPosCache = null;
  legacyHiddenCache = null;
}

const clean = (v?: string | null): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
};

/**
 * Ordered hierarchy chain from least specific (house default) to most specific:
 * house -> floor -> area -> room -> device.
 * Any omitted intermediate level is skipped cleanly.
 */
export function contextChain(ctx: WindowCtx): string[] {
  const house = clean(ctx.house) ?? "default";
  const floor = clean(ctx.floor);
  const area = clean(ctx.area);
  const room = clean(ctx.room);
  const device = clean(ctx.device);

  const chain: string[] = [];
  let cur = `h:${house}`;
  chain.push(cur);
  if (floor) {
    cur = `${cur}/f:${floor}`;
    chain.push(cur);
  }
  if (area) {
    // Area sits between floor and room so an area customization applies to rooms in that area.
    chain.push(`${cur}/a:${area}`);
  }
  if (room) {
    cur = `${cur}/r:${room}`;
    chain.push(cur);
  }
  if (device) {
    chain.push(`${cur}/d:${device}`);
  }
  return chain;
}

/** Most specific storage key for `ctx` (where edits at the current level are written). */
export function contextKey(ctx: WindowCtx): string {
  const chain = contextChain(ctx);
  return chain[chain.length - 1];
}

function loadStore(): Store {
  if (!cache) {
    try {
      const raw = globalThis.localStorage?.getItem(WIN_PREFS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      cache = parsed && typeof parsed === "object" ? (parsed as Store) : {};
    } catch {
      cache = {};
    }
  }
  return cache;
}

function persistStore(next: Store): void {
  cache = next;
  try {
    globalThis.localStorage?.setItem(WIN_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked */
  }
}

function readLegacyPos(scope: "home" | "room", floor: string | null | undefined, id: string): WindowPatch | null {
  if (!legacyPosCache) {
    try {
      const raw = globalThis.localStorage?.getItem(LEGACY_POS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      legacyPosCache = parsed && typeof parsed === "object" ? (parsed as Record<string, Record<string, { x: number; y: number; z?: number }>>) : {};
    } catch {
      legacyPosCache = {};
    }
  }
  const fk = floor ? `${scope}:${floor}` : scope;
  const hit = legacyPosCache[fk]?.[id] ?? legacyPosCache[scope]?.[id];
  if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return null;
  const out: WindowPatch = { x: hit.x, y: hit.y };
  if (typeof hit.z === "number" && Number.isFinite(hit.z)) out.z = hit.z;
  return out;
}

function readLegacyHidden(scope: "home" | "room", floor: string | null | undefined, id: string): boolean | undefined {
  if (!legacyHiddenCache) {
    try {
      const raw = globalThis.localStorage?.getItem(LEGACY_HIDDEN_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      legacyHiddenCache = parsed && typeof parsed === "object" ? (parsed as Record<string, string[]>) : {};
    } catch {
      legacyHiddenCache = {};
    }
  }
  const fk = floor ? `${scope}:${floor}` : scope;
  const arr = Object.prototype.hasOwnProperty.call(legacyHiddenCache, fk) ? legacyHiddenCache[fk] : legacyHiddenCache[scope];
  if (!Array.isArray(arr)) return undefined;
  return arr.includes(id) ? true : undefined;
}

/**
 * Resolve effective window preferences for `windowId` in `ctx`.
 * Merges property-by-property from house -> floor -> area -> room -> device,
 * so each level inherits any property it did not explicitly customize.
 */
export function resolveWindowPref(ctx: WindowCtx, windowId: string, legacyScope?: "home" | "room"): WindowPatch {
  const out: WindowPatch = {};
  if (legacyScope) {
    const lp = readLegacyPos(legacyScope, ctx.floor, windowId);
    if (lp) Object.assign(out, lp);
    const lh = readLegacyHidden(legacyScope, ctx.floor, windowId);
    if (lh !== undefined) out.hidden = lh;
  }
  const store = loadStore();
  for (const key of contextChain(ctx)) {
    const p = store[key]?.[windowId];
    if (!p || typeof p !== "object") continue;
    if (typeof p.x === "number" && Number.isFinite(p.x)) out.x = p.x;
    if (typeof p.y === "number" && Number.isFinite(p.y)) out.y = p.y;
    if (typeof p.w === "number" && Number.isFinite(p.w) && p.w >= MIN_CARD_W) out.w = p.w;
    if (typeof p.h === "number" && Number.isFinite(p.h) && p.h >= MIN_CARD_H) out.h = p.h;
    if (typeof p.z === "number" && Number.isFinite(p.z)) out.z = p.z;
    if (typeof p.hidden === "boolean") out.hidden = p.hidden;
  }
  return out;
}

/** Save partial customization (`x`, `y`, `w`, `h`, `z`, `hidden`) at the most specific key of `ctx`. */
export function patchWindowPref(ctx: WindowCtx, windowId: string, patch: WindowPatch): void {
  const store = loadStore();
  const key = contextKey(ctx);
  const cur = store[key]?.[windowId] ?? {};
  const merged: WindowPatch = { ...cur };
  if (patch.x !== undefined && Number.isFinite(patch.x)) merged.x = Math.round(patch.x);
  if (patch.y !== undefined && Number.isFinite(patch.y)) merged.y = Math.round(patch.y);
  if (patch.w !== undefined && Number.isFinite(patch.w)) merged.w = Math.round(Math.max(MIN_CARD_W, patch.w));
  if (patch.h !== undefined && Number.isFinite(patch.h)) merged.h = Math.round(Math.max(MIN_CARD_H, patch.h));
  if (patch.z !== undefined && Number.isFinite(patch.z)) merged.z = Math.round(patch.z);
  if (typeof patch.hidden === "boolean") merged.hidden = patch.hidden;
  persistStore({ ...store, [key]: { ...(store[key] ?? {}), [windowId]: merged } });
}

/** Clear custom size (`w`, `h`) for a single window at the current level (e.g. double-click resize handle). */
export function resetWindowSize(ctx: WindowCtx, windowId: string): void {
  const store = loadStore();
  const key = contextKey(ctx);
  const cur = store[key]?.[windowId];
  if (!cur) return;
  const nextItem: WindowPatch = { ...cur };
  delete nextItem.w;
  delete nextItem.h;
  const nextScope = { ...(store[key] ?? {}) };
  if (Object.keys(nextItem).length) nextScope[windowId] = nextItem;
  else delete nextScope[windowId];
  const next = { ...store };
  if (Object.keys(nextScope).length) next[key] = nextScope;
  else delete next[key];
  persistStore(next);
}

/**
 * Reset customizations for the current level so it inherits from its parent.
 * If the current level already has no customizations, clears the nearest customized ancestor
 * (and legacy keys) so pressing Reset twice clears back to built-in defaults.
 */
export function resetWindowPrefs(ctx: WindowCtx, legacyScope?: "home" | "room"): void {
  const store = loadStore();
  const chain = contextChain(ctx);
  const next = { ...store };
  let removed = false;
  for (let i = chain.length - 1; i >= 0; i--) {
    if (next[chain[i]] && Object.keys(next[chain[i]]).length) {
      delete next[chain[i]];
      removed = true;
      break;
    }
  }
  if (removed) persistStore(next);
  if (legacyScope && !removed) {
    try {
      const raw = globalThis.localStorage?.getItem(LEGACY_POS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const fk = ctx.floor ? `${legacyScope}:${ctx.floor}` : legacyScope;
        delete parsed[fk];
        delete parsed[legacyScope];
        legacyPosCache = parsed as Record<string, Record<string, { x: number; y: number; z?: number }>>;
        globalThis.localStorage?.setItem(LEGACY_POS_KEY, JSON.stringify(parsed));
      }
    } catch { /* ignore */ }
  }
}

/** Highest persisted z-index across all saved windows. */
export function maxWindowZ(): number {
  let maxZ = 10;
  for (const sc of Object.values(loadStore())) {
    if (!sc || typeof sc !== "object") continue;
    for (const p of Object.values(sc)) {
      if (p && typeof p.z === "number" && p.z > maxZ) maxZ = p.z;
    }
  }
  return maxZ;
}

/** S157: whether the exact current level of `ctx` has custom window overrides (vs inheriting from parent/default). */
export function hasLevelCustomPrefs(ctx: WindowCtx): boolean {
  const rec = loadStore()[contextKey(ctx)];
  return Boolean(rec && Object.keys(rec).length > 0);
}

/** S157: compute docked column positions (Left or Right) for a list of cards with exact SNAP_GAP spacing. */
export function dockStackPositions(
  cards: readonly { id: string; h: number }[],
  side: "left" | "right",
  stageW: number,
  topY: number,
  cardW = DEFAULT_CARD_W,
): { id: string; x: number; y: number; w: number }[] {
  const x = side === "left" ? 10 : Math.max(10, Math.round(stageW - cardW - 10));
  let y = Math.round(topY);
  return cards.map((k) => {
    const pos = { id: k.id, x, y, w: cardW };
    y += Math.round(Math.max(40, k.h)) + SNAP_GAP;
    return pos;
  });
}

/** Snap a dragged window's `(x, y)` to sibling borders/edges and stage edges, returning optional visual snap guide coordinates. */
export function snapMove(moving: Rect, others: readonly Rect[], stage: { w: number; h: number }): { x: number; y: number; snapped: boolean; guideX?: number; guideY?: number } {
  const maxX = Math.max(8, stage.w - Math.min(moving.w, stage.w - 16) - 8);
  const maxY = Math.max(8, stage.h - 44);
  let bestX = moving.x, dxBest = SNAP_DIST + 1, guideX: number | undefined;
  let bestY = moving.y, dyBest = SNAP_DIST + 1, guideY: number | undefined;

  const tryX = (cand: number, guide: number) => {
    const d = Math.abs(cand - moving.x);
    if (d < dxBest) { dxBest = d; bestX = cand; guideX = guide; }
  };
  const tryY = (cand: number, guide: number) => {
    const d = Math.abs(cand - moving.y);
    if (d < dyBest) { dyBest = d; bestY = cand; guideY = guide; }
  };

  // Stage outer margins
  tryX(8, 8);
  tryX(stage.w - 8 - moving.w, stage.w - 8);
  tryY(8, 8);

  for (const o of others) {
    // Align left / right edges, or dock right / left with SNAP_GAP
    tryX(o.x, o.x);
    tryX(o.x + o.w - moving.w, o.x + o.w);
    tryX(o.x + o.w + SNAP_GAP, o.x + o.w + SNAP_GAP / 2);
    tryX(o.x - SNAP_GAP - moving.w, o.x - SNAP_GAP / 2);
    // Align top / bottom edges, or dock below / above with SNAP_GAP
    tryY(o.y, o.y);
    tryY(o.y + o.h - moving.h, o.y + o.h);
    tryY(o.y + o.h + SNAP_GAP, o.y + o.h + SNAP_GAP / 2);
    tryY(o.y - SNAP_GAP - moving.h, o.y - SNAP_GAP / 2);
  }

  return {
    x: Math.round(Math.max(8, Math.min(maxX, bestX))),
    y: Math.round(Math.max(8, Math.min(maxY, bestY))),
    snapped: dxBest <= SNAP_DIST || dyBest <= SNAP_DIST,
    ...(dxBest <= SNAP_DIST && guideX !== undefined ? { guideX: Math.round(guideX) } : {}),
    ...(dyBest <= SNAP_DIST && guideY !== undefined ? { guideY: Math.round(guideY) } : {}),
  };
}

/** Snap a resized window's `(w, h)` to sibling widths and borders, returning optional visual snap guide coordinates. */
export function snapResize(resizing: Rect, others: readonly Rect[], stage: { w: number; h: number }, minW = MIN_CARD_W, minH = MIN_CARD_H): { w: number; h: number; snapped: boolean; guideX?: number; guideY?: number } {
  const maxW = Math.max(minW, stage.w - resizing.x - 8);
  const maxH = Math.max(minH, stage.h - resizing.y - 8);
  let bestW = resizing.w, dwBest = SNAP_DIST + 1, guideX: number | undefined;
  let bestH = resizing.h, dhBest = SNAP_DIST + 1, guideY: number | undefined;

  const tryW = (cand: number, guide: number) => {
    const d = Math.abs(cand - resizing.w);
    if (d < dwBest) { dwBest = d; bestW = cand; guideX = guide; }
  };
  const tryH = (cand: number, guide: number) => {
    const d = Math.abs(cand - resizing.h);
    if (d < dhBest) { dhBest = d; bestH = cand; guideY = guide; }
  };

  tryW(DEFAULT_CARD_W, resizing.x + DEFAULT_CARD_W);
  for (const o of others) {
    // Match sibling width, flush right edge, or stop SNAP_GAP before sibling left edge
    tryW(o.w, resizing.x + o.w);
    tryW(o.x + o.w - resizing.x, o.x + o.w);
    tryW(o.x - SNAP_GAP - resizing.x, o.x - SNAP_GAP / 2);
    // Flush bottom edge, or stop SNAP_GAP above sibling top edge
    tryH(o.y + o.h - resizing.y, o.y + o.h);
    tryH(o.y - SNAP_GAP - resizing.y, o.y - SNAP_GAP / 2);
  }

  return {
    w: Math.round(Math.max(minW, Math.min(maxW, bestW))),
    h: Math.round(Math.max(minH, Math.min(maxH, bestH))),
    snapped: dwBest <= SNAP_DIST || dhBest <= SNAP_DIST,
    ...(dwBest <= SNAP_DIST && guideX !== undefined ? { guideX: Math.round(guideX) } : {}),
    ...(dhBest <= SNAP_DIST && guideY !== undefined ? { guideY: Math.round(guideY) } : {}),
  };
}

/**
 * When `expanded` grows downward from `prevBottom` to `expanded.y + expanded.h`,
 * push any horizontally overlapping sibling card snapped below it (and cascade down the stack).
 */
export function pushSnappedBelow(
  expandedId: string,
  expanded: Rect,
  prevBottom: number,
  siblings: readonly { id: string; rect: Rect }[],
  stageH: number,
): { id: string; y: number }[] {
  const newBottom = expanded.y + expanded.h;
  if (newBottom <= prevBottom + 1) return [];

  // Process siblings in top-to-bottom order so a vertical stack cascades cleanly.
  const list = siblings
    .filter((s) => s.id !== expandedId)
    .map((s) => ({ id: s.id, rect: { ...s.rect }, prevBottom: s.rect.y + s.rect.h }))
    .sort((a, b) => a.rect.y - b.rect.y);

  const moved = new Map<string, number>();
  // Queue of cards whose bottom moved down: { rect (new), prevBottom }
  const sources: { rect: Rect; prevBottom: number }[] = [{ rect: expanded, prevBottom }];

  for (const item of list) {
    let targetY = item.rect.y;
    for (const src of sources) {
      const overlapX = Math.min(src.rect.x + src.rect.w, item.rect.x + item.rect.w) - Math.max(src.rect.x, item.rect.x);
      if (overlapX <= 24) continue;
      const wasSnappedBelow = item.rect.y >= src.prevBottom - 4 && item.rect.y <= src.prevBottom + SNAP_GAP + SNAP_DIST;
      const nowCollides = item.rect.y >= src.rect.y && item.rect.y < src.rect.y + src.rect.h + SNAP_GAP;
      if (wasSnappedBelow || nowCollides) {
        const needed = Math.round(src.rect.y + src.rect.h + SNAP_GAP);
        if (needed > targetY) targetY = needed;
      }
    }
    const maxY = Math.max(8, stageH - 44);
    const clampedY = Math.min(maxY, targetY);
    if (clampedY > item.rect.y) {
      const oldBottom = item.rect.y + item.rect.h;
      item.rect.y = clampedY;
      moved.set(item.id, clampedY);
      sources.push({ rect: item.rect, prevBottom: oldBottom });
    }
  }

  return [...moved.entries()].map(([id, y]) => ({ id, y }));
}

export interface AttachedLink {
  id: string;
  parentId: string;
  gap: number;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);

/** Find the transitive chain of cards docked below `rootId`'s bottom border (top-to-bottom). */
export function findAttachedBelow(rootId: string, rootRect: Rect, siblings: readonly { id: string; rect: Rect }[]): AttachedLink[] {
  const sorted = siblings.filter((s) => s.id !== rootId).sort((a, b) => a.rect.y - b.rect.y);
  const parents = new Map<string, Rect>([[rootId, rootRect]]);
  const out: AttachedLink[] = [];
  for (const s of sorted) {
    let best: { parentId: string; gap: number; dist: number } | null = null;
    for (const [pid, pr] of parents) {
      if (overlap(pr.x, pr.x + pr.w, s.rect.x, s.rect.x + s.rect.w) <= 24) continue;
      const gap = s.rect.y - (pr.y + pr.h);
      const d = Math.abs(gap - SNAP_GAP);
      if (gap >= -4 && gap <= SNAP_GAP + SNAP_DIST && (!best || d < best.dist)) {
        best = { parentId: pid, gap: Math.max(0, Math.round(gap)), dist: d };
      }
    }
    if (best) {
      out.push({ id: s.id, parentId: best.parentId, gap: best.gap });
      parents.set(s.id, s.rect);
    }
  }
  return out;
}

/** Find the transitive chain of cards docked to the right of `rootId`'s right border (left-to-right). */
export function findAttachedRight(rootId: string, rootRect: Rect, siblings: readonly { id: string; rect: Rect }[]): AttachedLink[] {
  const sorted = siblings.filter((s) => s.id !== rootId).sort((a, b) => a.rect.x - b.rect.x);
  const parents = new Map<string, Rect>([[rootId, rootRect]]);
  const out: AttachedLink[] = [];
  for (const s of sorted) {
    let best: { parentId: string; gap: number; dist: number } | null = null;
    for (const [pid, pr] of parents) {
      if (overlap(pr.y, pr.y + pr.h, s.rect.y, s.rect.y + s.rect.h) <= 24) continue;
      const gap = s.rect.x - (pr.x + pr.w);
      const d = Math.abs(gap - SNAP_GAP);
      if (gap >= -4 && gap <= SNAP_GAP + SNAP_DIST && (!best || d < best.dist)) {
        best = { parentId: pid, gap: Math.max(0, Math.round(gap)), dist: d };
      }
    }
    if (best) {
      out.push({ id: s.id, parentId: best.parentId, gap: best.gap });
      parents.set(s.id, s.rect);
    }
  }
  return out;
}

/**
 * S156: Move cards attached to `rootId`'s bottom or right border along with that border
 * (down on expand/grow, up on collapse/shrink, right/left on width resize),
 * cascading transitively through docked chains.
 */
export function followAttachedBorders(
  rootId: string,
  prevRect: Rect,
  nextRect: Rect,
  siblings: readonly { id: string; rect: Rect }[],
  stage: { w: number; h: number },
  belowLinks?: readonly AttachedLink[],
  rightLinks?: readonly AttachedLink[],
): { id: string; x?: number; y?: number }[] {
  const rects = new Map<string, Rect>([[rootId, { ...nextRect }]]);
  for (const s of siblings) if (s.id !== rootId) rects.set(s.id, { ...s.rect });
  const updates = new Map<string, { x?: number; y?: number }>();

  const prevBottom = prevRect.y + prevRect.h;
  const nextBottom = nextRect.y + nextRect.h;
  const dy = nextBottom - prevBottom;
  if (Math.abs(dy) >= 1) {
    const chain = belowLinks ?? findAttachedBelow(rootId, prevRect, siblings);
    const maxY = Math.max(8, stage.h - 44);
    for (const link of chain) {
      const parent = rects.get(link.parentId), cur = rects.get(link.id);
      if (!parent || !cur) continue;
      const ny = Math.round(Math.max(8, Math.min(maxY, parent.y + parent.h + link.gap)));
      if (ny !== Math.round(cur.y)) {
        cur.y = ny;
        updates.set(link.id, { ...(updates.get(link.id) ?? {}), y: ny });
      }
    }
    // If growing downward, also push any non-attached sibling that is now collided with.
    if (dy > 0) {
      const curSibs = siblings.filter((s) => s.id !== rootId).map((s) => ({ id: s.id, rect: rects.get(s.id)! }));
      for (const u of pushSnappedBelow(rootId, nextRect, prevBottom, curSibs, stage.h)) {
        const cur = rects.get(u.id);
        if (cur && u.y > cur.y) {
          cur.y = u.y;
          updates.set(u.id, { ...(updates.get(u.id) ?? {}), y: u.y });
        }
      }
    }
  }

  const prevRight = prevRect.x + prevRect.w;
  const nextRight = nextRect.x + nextRect.w;
  if (Math.abs(nextRight - prevRight) >= 1) {
    const chain = rightLinks ?? findAttachedRight(rootId, prevRect, siblings);
    for (const link of chain) {
      const parent = rects.get(link.parentId), cur = rects.get(link.id);
      if (!parent || !cur) continue;
      const maxX = Math.max(8, stage.w - Math.min(cur.w, stage.w - 16) - 8);
      const nx = Math.round(Math.max(8, Math.min(maxX, parent.x + parent.w + link.gap)));
      if (nx !== Math.round(cur.x)) {
        cur.x = nx;
        updates.set(link.id, { ...(updates.get(link.id) ?? {}), x: nx });
      }
    }
  }

  return [...updates.entries()].map(([id, p]) => ({ id, ...p }));
}

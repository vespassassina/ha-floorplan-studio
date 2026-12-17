// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { themeExtras } from "../../src/core/ink";
import {
  DEFAULT_CARD_W,
  MIN_CARD_H,
  MIN_CARD_W,
  SNAP_GAP,
  WIN_PREFS_KEY,
  _resetWindowPrefsCache,
  contextChain,
  dockStackPositions,
  findAttachedBelow,
  findAttachedRight,
  followAttachedBorders,
  hasLevelCustomPrefs,
  patchWindowPref,
  pushSnappedBelow,
  resetWindowPrefs,
  resetWindowSize,
  resolveWindowPref,
  snapMove,
  snapResize,
} from "../../src/card/window-prefs";

describe("S151: hierarchical window preferences (house -> floor -> area -> room -> device)", () => {
  beforeEach(() => {
    localStorage.clear();
    _resetWindowPrefsCache();
  });

  it("builds the ordered hierarchy chain from house down to device", () => {
    expect(contextChain({ house: "villa", floor: "ground", area: "living_area", room: "living", device: "light.lamp" })).toEqual([
      "h:villa",
      "h:villa/f:ground",
      "h:villa/f:ground/a:living_area",
      "h:villa/f:ground/r:living",
      "h:villa/f:ground/r:living/d:light.lamp",
    ]);
  });

  it("inherits house defaults into floors, areas, rooms, and devices, with per-property overrides", () => {
    // House default
    patchWindowPref({ house: "main" }, "active", { x: 20, y: 80, w: 340, h: 300, hidden: false });

    // Uncustomized floor & room inherit everything from house
    expect(resolveWindowPref({ house: "main", floor: "first", area: "bed_area", room: "bedroom" }, "active")).toEqual({
      x: 20, y: 80, w: 340, h: 300, hidden: false,
    });

    // Floor overrides width only
    patchWindowPref({ house: "main", floor: "ground" }, "active", { w: 400 });
    expect(resolveWindowPref({ house: "main", floor: "ground", room: "kitchen" }, "active")).toEqual({
      x: 20, y: 80, w: 400, h: 300, hidden: false,
    });

    // Room overrides visibility only, keeping house x/y/h and floor w
    patchWindowPref({ house: "main", floor: "ground", room: "kitchen" }, "active", { hidden: true });
    expect(resolveWindowPref({ house: "main", floor: "ground", room: "kitchen" }, "active")).toEqual({
      x: 20, y: 80, w: 400, h: 300, hidden: true,
    });
    // Another room on the same floor stays visible
    expect(resolveWindowPref({ house: "main", floor: "ground", room: "living" }, "active").hidden).toBe(false);

    // Device popup inherits from house -> floor -> room and overrides only its own coordinates
    patchWindowPref({ house: "main", floor: "ground", room: "living" }, "popup", { w: 280, h: 220 });
    patchWindowPref({ house: "main", floor: "ground", room: "living", device: "light.sofa" }, "popup", { x: 140, y: 120 });
    expect(resolveWindowPref({ house: "main", floor: "ground", room: "living", device: "light.sofa" }, "popup")).toEqual({
      x: 140, y: 120, w: 280, h: 220,
    });

    // Second house stays completely isolated
    expect(resolveWindowPref({ house: "cabin", floor: "ground", room: "kitchen" }, "active")).toEqual({});
  });

  it("resets current level back to parent first, and clears parent on second reset", () => {
    patchWindowPref({ house: "main" }, "summary", { x: 12, y: 60, w: 320 });
    patchWindowPref({ house: "main", floor: "ground" }, "summary", { x: 500 });

    expect(resolveWindowPref({ house: "main", floor: "ground" }, "summary").x).toBe(500);

    // First reset clears floor override -> inherits house x: 12
    resetWindowPrefs({ house: "main", floor: "ground" });
    expect(resolveWindowPref({ house: "main", floor: "ground" }, "summary").x).toBe(12);

    // Second reset clears house default
    resetWindowPrefs({ house: "main", floor: "ground" });
    expect(resolveWindowPref({ house: "main", floor: "ground" }, "summary")).toEqual({});
  });

  it("resetWindowSize clears only width and height while preserving position and visibility", () => {
    const ctx = { house: "main", floor: "ground" };
    patchWindowPref(ctx, "active", { x: 30, y: 90, w: 420, h: 350, hidden: false });
    resetWindowSize(ctx, "active");
    expect(resolveWindowPref(ctx, "active")).toEqual({ x: 30, y: 90, hidden: false });
  });

  it("handles corrupt localStorage safely and ignores below-minimum sizes", () => {
    localStorage.setItem(WIN_PREFS_KEY, "{not-json");
    _resetWindowPrefsCache();
    expect(resolveWindowPref({ house: "default" }, "active")).toEqual({});

    localStorage.setItem(WIN_PREFS_KEY, JSON.stringify({
      "h:default": { active: { x: 10, y: Number.NaN, w: 50, h: 10 } },
    }));
    _resetWindowPrefsCache();
    expect(resolveWindowPref({ house: "default" }, "active")).toEqual({ x: 10 });
  });
});

describe("S151: overlay card border snapping and push-below cascade", () => {
  it("snaps dragged card edges flush with sibling edges and docks with SNAP_GAP", () => {
    const sibling = { x: 10, y: 100, w: DEFAULT_CARD_W, h: 180 };
    // Dragging near sibling's left edge (x=16) and right below sibling's bottom (100+180+8 = 288, drag at 294)
    const r = snapMove({ x: 16, y: 294, w: DEFAULT_CARD_W, h: 160 }, [sibling], { w: 1200, h: 800 });
    expect(r.snapped).toBe(true);
    expect(r.x).toBe(10);
    expect(r.y).toBe(100 + 180 + SNAP_GAP);

    // Docking to the right of sibling (10+320+8 = 338, drag at 344)
    const r2 = snapMove({ x: 344, y: 105, w: DEFAULT_CARD_W, h: 160 }, [sibling], { w: 1200, h: 800 });
    expect(r2.snapped).toBe(true);
    expect(r2.x).toBe(10 + DEFAULT_CARD_W + SNAP_GAP);
    expect(r2.y).toBe(100);
  });

  it("snaps resized width to match sibling width and enforces min/max bounds", () => {
    const sibling = { x: 10, y: 100, w: 360, h: 180 };
    const r = snapResize({ x: 10, y: 300, w: 353, h: 200 }, [sibling], { w: 1200, h: 800 });
    expect(r.snapped).toBe(true);
    expect(r.w).toBe(360);

    const minClamped = snapResize({ x: 10, y: 300, w: 50, h: 20 }, [], { w: 1200, h: 800 });
    expect(minClamped.w).toBe(MIN_CARD_W);
    expect(minClamped.h).toBe(MIN_CARD_H);
  });

  it("pushes cards snapped below down and cascades through a vertical stack without moving other columns", () => {
    const expanded = { x: 10, y: 100, w: 320, h: 240 }; // grew from prevBottom=140 to newBottom=340
    const siblings = [
      { id: "mid", rect: { x: 10, y: 148, w: 320, h: 120 } },   // snapped below top (140 + 8)
      { id: "bot", rect: { x: 10, y: 276, w: 320, h: 100 } },   // snapped below mid (148 + 120 + 8)
      { id: "right", rect: { x: 600, y: 148, w: 320, h: 120 } }, // different column -> untouched
    ];
    const updates = pushSnappedBelow("top", expanded, 140, siblings, 1000);
    expect(updates).toEqual([
      { id: "mid", y: 340 + SNAP_GAP },             // 348
      { id: "bot", y: 348 + 120 + SNAP_GAP },       // 476
    ]);
  });

  it("generates WCAG-AA ink tokens for underscored --fp-dev-access_point and --fp-warn", () => {
    const out = themeExtras("--fp-dev-access_point:#2c7fb8;--fp-warn:#f28c28;--fp-on-dark:#fff;--fp-on-light:#2b2a27", false);
    expect(out).toContain("--fp-dev-access_point-ink:#000");
    expect(out).toContain("--fp-warn-ink:#2b2a27");
  });

  it("S156: moves attached bottom cards down on expand and back up on collapse while ignoring unattached cards", () => {
    const stage = { w: 1200, h: 900 };
    const topOpen = { x: 10, y: 100, w: 320, h: 200 };
    const topCollapsed = { x: 10, y: 100, w: 320, h: 40 };
    const siblings = [
      { id: "mid", rect: { x: 10, y: 308, w: 320, h: 120 } },   // attached below top (300 + 8)
      { id: "bot", rect: { x: 10, y: 436, w: 320, h: 100 } },   // attached below mid (428 + 8)
      { id: "far", rect: { x: 10, y: 700, w: 320, h: 100 } },   // unattached (gap = 164px)
      { id: "side", rect: { x: 400, y: 308, w: 320, h: 120 } }, // different column
    ];

    // Collapse top -> mid & bot move UP with top's bottom border; far & side stay put
    const links = findAttachedBelow("top", topOpen, siblings);
    expect(links.map((l) => l.id)).toEqual(["mid", "bot"]);
    const onCollapse = followAttachedBorders("top", topOpen, topCollapsed, siblings, stage, links, []);
    expect(onCollapse).toEqual([
      { id: "mid", y: 140 + SNAP_GAP },             // 148
      { id: "bot", y: 148 + 120 + SNAP_GAP },       // 276
    ]);

    // Expand top back -> mid & bot move back DOWN with top's bottom border
    const collapsedSibs = [
      { id: "mid", rect: { x: 10, y: 148, w: 320, h: 120 } },
      { id: "bot", rect: { x: 10, y: 276, w: 320, h: 100 } },
      { id: "far", rect: { x: 10, y: 700, w: 320, h: 100 } },
      { id: "side", rect: { x: 400, y: 308, w: 320, h: 120 } },
    ];
    const onExpand = followAttachedBorders("top", topCollapsed, topOpen, collapsedSibs, stage);
    expect(onExpand).toEqual([
      { id: "mid", y: 300 + SNAP_GAP },             // 308
      { id: "bot", y: 308 + 120 + SNAP_GAP },       // 436
    ]);
  });

  it("S156: moves cards attached to the right border left and right when resizing width", () => {
    const stage = { w: 1400, h: 900 };
    const leftOrig = { x: 10, y: 100, w: 320, h: 200 };
    const sibs = [
      { id: "r1", rect: { x: 338, y: 100, w: 320, h: 200 } }, // attached right of left (330 + 8)
      { id: "r2", rect: { x: 666, y: 100, w: 320, h: 200 } }, // attached right of r1 (658 + 8)
    ];
    const rightLinks = findAttachedRight("left", leftOrig, sibs);
    expect(rightLinks.map((l) => l.id)).toEqual(["r1", "r2"]);

    // Grow wider (+60px)
    const wider = followAttachedBorders("left", leftOrig, { x: 10, y: 100, w: 380, h: 200 }, sibs, stage, [], rightLinks);
    expect(wider).toEqual([
      { id: "r1", x: 398 },
      { id: "r2", x: 726 },
    ]);

    // Shrink narrower (-40px)
    const narrower = followAttachedBorders("left", leftOrig, { x: 10, y: 100, w: 280, h: 200 }, sibs, stage, [], rightLinks);
    expect(narrower).toEqual([
      { id: "r1", x: 298 },
      { id: "r2", x: 626 },
    ]);
  });

  it("S157: returns snap guide coordinates, stacks docked columns, and reports per-level custom overrides", () => {
    const sibling = { x: 10, y: 100, w: DEFAULT_CARD_W, h: 180 };
    const m = snapMove({ x: 14, y: 292, w: DEFAULT_CARD_W, h: 140 }, [sibling], { w: 1200, h: 800 });
    expect(m.guideX).toBe(10);
    expect(m.guideY).toBe(284); // midpoint of the 8px gap between 280 and 288

    const stacked = dockStackPositions([{ id: "a", h: 120 }, { id: "b", h: 160 }], "right", 1200, 58);
    expect(stacked).toEqual([
      { id: "a", x: 1200 - DEFAULT_CARD_W - 10, y: 58, w: DEFAULT_CARD_W },
      { id: "b", x: 1200 - DEFAULT_CARD_W - 10, y: 58 + 120 + SNAP_GAP, w: DEFAULT_CARD_W },
    ]);

    localStorage.clear();
    _resetWindowPrefsCache();
    expect(hasLevelCustomPrefs({ house: "main", floor: "ground" })).toBe(false);
    patchWindowPref({ house: "main" }, "summary", { x: 10, y: 80 });
    expect(hasLevelCustomPrefs({ house: "main" })).toBe(true);
    expect(hasLevelCustomPrefs({ house: "main", floor: "ground" })).toBe(false);
  });
});

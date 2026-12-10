import { describe, expect, it } from "vitest";
import demo from "../../demo/layout.json";
import type { Layout } from "../../src/core/schema";
import { FloorplanStudioEditor } from "../../src/editor/editor-app";
import { addRoofFloor, applyRoofOverhang } from "../../src/editor/editor-actions";
import { applyShape } from "../../src/editor/draw";
import { viewBoxFor, FLOORPLAN_CSS, renderFloor } from "../../src/core/render";
import { FloorplanStudioCard } from "../../src/card/floorplan-studio-card";
import { menuSections } from "../../src/card/card-menu";
import { planOverlay } from "../../src/editor/editor-overlay";
import { onDown } from "../../src/editor/editor-pointer";
import { buildScene } from "../../src/core/scene";

const L = demo as unknown as Layout;

describe("S123: Studio contextmenu suppression, manual roof points, and underlying floor alignment", () => {
  it("prevents native contextmenu across the editor shadowRoot except inside text inputs", () => {
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    const canvasDiv = document.createElement("div");
    ed.renderRoot.appendChild(canvasDiv);
    const ev1 = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true });
    canvasDiv.dispatchEvent(ev1);
    expect(ev1.defaultPrevented).toBe(true);

    const inp = document.createElement("input");
    ed.renderRoot.appendChild(inp);
    const ev2 = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true });
    inp.dispatchEvent(ev2);
    expect(ev2.defaultPrevented).toBe(false);
    ed.remove();
  });

  it("clears draw/3D/moving/ruler when entering roofAddMode and renders points even with showCover=false", async () => {
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    ed.st.setLayout(structuredClone(L));
    ed.st.planLocked = false;
    ed.st.addFloor("Roof");
    ed.commit((f) => {
      f.outline = [[0, 0], [600, 0], [600, 400], [0, 400]];
      f.roof = { shape: "hip", pitch: 30, ridge: 0, overhang: 40, wallHeight: 0, ridgeHeight: 180, showCover: false, ridgePts: [], ridgeEdges: [], hipPts: [] };
    });
    await ed.updateComplete;

    // Simulate active draw mode + full 3D before clicking + Ridge (red)
    ed.open3d = true;
    ed.traceMove = true;
    ed.ctx().setRoofAddMode!("ridge");
    expect(ed.open3d).toBe(false);
    expect(ed.traceMove).toBe(false);
    expect(ed.roofAddMode).toBe("ridge");

    const svg = ed.svgEl!;
    ed.toSvg = (ev) => [ev.clientX, ev.clientY];
    onDown(ed, { button: 0, clientX: 200, clientY: 200, target: svg, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, pointerId: 1, preventDefault: () => {} } as unknown as PointerEvent);
    expect(ed.st.f.roof?.ridgePts?.length).toBe(1);

    ed.ctx().setRoofAddMode!("hip");
    onDown(ed, { button: 0, clientX: 100, clientY: 100, target: svg, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, pointerId: 1, preventDefault: () => {} } as unknown as PointerEvent);
    expect(ed.st.f.roof?.hipPts?.length).toBe(1);

    const ov = planOverlay(ed, 1);
    expect(ov).toContain('data-rrp="-1:0"');
    expect(ov).toContain('data-rhp="-1:0"');
    ed.remove();
  });

  it("S124: builds independent 3D roof faces per room section (e.g. L-shaped custom + flat section)", () => {
    const lay = structuredClone(L);
    lay.floors = {
      roof: {
        title: "Roof",
        outline: [[0, 0], [800, 0], [800, 600], [0, 600]],
        roof: { shape: "hip", ridgeHeight: 180, wallHeight: 0, ridgePts: [], ridgeEdges: [], hipPts: [] },
        rooms: [
          {
            id: "sec1",
            name: "Main L",
            area: "main_l",
            kind: "room",
            pts: [[0, 0], [500, 0], [500, 300], [300, 300], [300, 600], [0, 600]],
            wk: ["none", "none", "none", "none", "none", "none"],
            roof: {
              shape: "hip",
              ridgeHeight: 180,
              ridgePts: [[150, 150], [380, 150], [150, 450]],
              ridgeEdges: [[0, 1], [0, 2]],
              hipPts: [[0, 0], [500, 0], [500, 300], [300, 300], [300, 600], [0, 600]],
            },
          },
          {
            id: "sec2",
            name: "Flat wing",
            area: "flat_wing",
            kind: "room",
            pts: [[500, 0], [800, 0], [800, 600], [300, 600], [300, 300], [500, 300]],
            wk: ["none", "none", "none", "none", "none", "none"],
            roof: { shape: "flat" },
          },
        ],
        walls: [], stairs: [], doors: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [],
      },
    };
    const sc = buildScene(lay.floors.roof);
    const faces = sc.solids.filter((s) => s.id.startsWith("roof:wing:0:face:"));
    const flats = sc.solids.filter((s) => s.id === "roof:wing:1:flat");
    expect(faces.length).toBeGreaterThanOrEqual(4);
    expect(flats.length).toBe(1);
  });

  it("aligns roof outline from floor below even when floor below is rotated and offset", () => {
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    const lay = structuredClone(L);
    lay.floors.ground.rotation = 7.5;
    lay.floors.ground.offset = [120, -45];
    ed.st.setLayout(lay);
    ed.st.planLocked = false;
    ed.st.addFloor("Roof");
    ed.commit((f) => {
      f.roof = { shape: "hip", pitch: 30, ridge: 0, overhang: 40, wallHeight: 0, ridgeHeight: 180, ridgePts: [], ridgeEdges: [], hipPts: [] };
    });

    applyRoofOverhang(ed, 40);
    expect(ed.st.f.rotation).toBe(7.5);
    expect(ed.st.f.offset).toEqual([120, -45]);
    expect(ed.st.f.outline.length).toBe(0);
    expect(ed.st.f.rooms.length).toBe(1);
    expect(ed.st.f.rooms[0].pts.length).toBe(lay.floors.ground.outline.length);
    expect(ed.st.f.rooms[0].roof?.ridgePts).toEqual([]);
    expect(ed.st.f.rooms[0].roof?.topPts).toBeUndefined();
    ed.remove();
  });

  it("S127: auto roof and drawn roof sections do not auto-create ridge points or duplicate roofs", () => {
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    ed.st.setLayout(structuredClone(L));
    ed.st.planLocked = false;
    addRoofFloor(ed, 40);
    expect(ed.st.f.outline).toEqual([]);
    expect(ed.st.f.rooms.length).toBe(1);
    expect(ed.st.f.rooms[0].roof).toEqual({ shape: "hip", ridgePts: [], ridgeEdges: [], hipPts: [] });
    expect(ed.st.sel).toEqual({ t: "room", i: 0 });
    expect(planOverlay(ed, 1)).not.toContain("data-rh=");
    expect(buildScene(ed.st.f).solids.filter((s) => s.id.startsWith("roof:"))).toEqual([]);

    const drawn = applyShape(ed.st.f, ed.st.floor, { kind: "room", wall: "wall", pts: [[0, 0], [400, 0], [400, 300], [0, 300]] });
    const sec = drawn.floor.rooms[1];
    expect(sec.kind).toBe("structure");
    expect(sec.roof).toEqual({ shape: "hip", ridgePts: [], ridgeEdges: [], hipPts: [] });
    expect(sec.roof?.topPts).toBeUndefined();
    ed.remove();
  });

  it("S129: per-section roof height (pitched ridgeHeight and flat height) reflects in 3D scene solids", () => {
    const lay = structuredClone(L);
    lay.floors = {
      roof: {
        title: "Roof",
        outline: [],
        roof: { shape: "hip", ridgeHeight: 180, wallHeight: 0, ridgePts: [], ridgeEdges: [], hipPts: [] },
        rooms: [
          {
            id: "sec1",
            name: "Pitched",
            area: "pitched",
            kind: "structure",
            pts: [[0, 0], [400, 0], [400, 400], [0, 400]],
            wk: ["none", "none", "none", "none"],
            roof: {
              shape: "hip",
              ridgeHeight: 260,
              wallHeight: 25,
              ridgePts: [[120, 200], [280, 200]],
              ridgeEdges: [[0, 1]],
              hipPts: [[0, 0], [400, 0], [400, 400], [0, 400]],
            },
          },
          {
            id: "sec2",
            name: "Flat",
            area: "flat",
            kind: "structure",
            pts: [[400, 0], [700, 0], [700, 400], [400, 400]],
            wk: ["none", "none", "none", "none"],
            roof: { shape: "flat", height: 45, wallHeight: 30 },
          },
        ],
        walls: [], stairs: [], doors: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [],
      },
    };
    const sc = buildScene(lay.floors.roof);
    const pitchedFaces = sc.solids.filter((s) => s.id.startsWith("roof:wing:0:face:"));
    expect(pitchedFaces.length).toBeGreaterThanOrEqual(4);
    const maxZ = Math.max(...pitchedFaces.map((s) => (s.shape.type === "face" ? Math.max(...s.shape.pts.map((p) => p[2])) : 0)));
    expect(maxZ).toBe(285); // wallHeight 25 + ridgeHeight 260

    const flatSolid = sc.solids.find((s) => s.id === "roof:wing:1:flat");
    expect(flatSolid?.shape.type).toBe("prism");
    if (flatSolid?.shape.type === "prism") {
      expect(flatSolid.shape.z0).toBe(30);
      expect(flatSolid.shape.z1).toBe(75); // wallHeight 30 + height 45
    }
  });

  it("S126: enables resizable mini 3D preview on all floors in 2D mode and persists toggle", () => {
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    ed.st.setLayout(structuredClone(L));
    expect(ed.st.f.roof).toBeUndefined();
    expect(ed.open3d).toBe(false);
    expect(ed.showMini3d).toBe(false);
    ed.toggleMini3d(true);
    expect(ed.showMini3d).toBe(true);
    expect(localStorage.getItem("fp-mini3d-on-v1")).toBe("1");
    ed.toggleMini3d(false);
    expect(ed.showMini3d).toBe(false);
    expect(localStorage.getItem("fp-mini3d-on-v1")).toBe("0");
    ed.toggleMini3d(true);
    expect(ed.showMini3d).toBe(true);
    ed.remove();
  });

  it("S132: View > Floor above shows faint outline of the floor above without align mode", async () => {
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    const lay = structuredClone(L);
    ed.st.setLayout(lay);
    ed.st.setFloor("ground");
    await ed.updateComplete;

    const btn = ed.renderRoot.querySelector<HTMLButtonElement>("#ghostFloorAbove");
    expect(btn).not.toBeNull();
    expect(btn?.disabled).toBe(false);
    expect(ed.st.ghostFloorAbove).toBe(false);

    btn?.click();
    await ed.updateComplete;
    expect(ed.st.ghostFloorAbove).toBe(true);
    expect(localStorage.getItem("floorplan-studio:ghost-floor-above")).toBe("true");
    const svgHtml = ed.svgEl?.innerHTML ?? "";
    expect(svgHtml).toContain('class="ghost"');

    ed.st.setGhostFloorAbove(false);
    ed.remove();
  });

  it("S133: card exposes Device icons toggle near Labels and hides icons while keeping effects", async () => {
    if (!customElements.get("floorplan-studio-card")) customElements.define("floorplan-studio-card", FloorplanStudioCard);
    const card = new FloorplanStudioCard();
    document.body.appendChild(card);
    card.setConfig({ type: "custom:floorplan-studio-card", layout: structuredClone(L) } as never);
    await card.updateComplete;

    const secs = menuSections(card);
    const labelSec = secs.find((s) => s.items.some((i) => i.value === "labels"));
    expect(labelSec?.items.some((i) => i.value === "devicons" && i.checked === true)).toBe(true);
    expect(card._deviceIcons()).toBe(true);

    card._onMenuPick(new CustomEvent("fp-menu-pick", { detail: { value: "devicons" } }));
    await card.updateComplete;
    expect(card._deviceIcons()).toBe(false);
    expect(card.renderRoot.querySelector("svg")?.hasAttribute("data-hide-dev-icons")).toBe(true);
    expect(FLOORPLAN_CSS).toContain("[data-hide-dev-icons] .dev > :not(.cone){display:none}");
    card.remove();
  });

  it("S135/S136: road pavement renders and huge garden/road land does not pull focus off the building", () => {
    const lay = structuredClone(L);
    const f = structuredClone(lay.floors.ground);
    const baseFit = viewBoxFor(f, 60);
    f.rooms.push(
      { id: "land1", name: "Big Lawn", area: "big_lawn", kind: "garden", pts: [[-5000, -5000], [6000, -5000], [6000, 6000], [-5000, 6000]], wk: ["none", "none", "none", "none"] },
      { id: "road1", name: "Street", area: "street", kind: "road", pts: [[-5000, 6000], [6000, 6000], [6000, 6800], [-5000, 6800]], wk: ["none", "none", "none", "none"] },
    );
    const svg = renderFloor(f, { scale: 1 });
    expect(svg).toContain("room-road");
    const withLotFit = viewBoxFor(f, 60);
    expect(withLotFit).toEqual(baseFit);

    const sc = buildScene(f);
    expect(sc.bounds.min[0]).toBe(-5000);
    expect(sc.focusBounds).toBeDefined();
    expect(sc.focusBounds!.min[0]).toBeGreaterThan(-1000);
    expect(sc.focusBounds!.max[0]).toBeLessThan(2000);
  });
});

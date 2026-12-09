import { describe, expect, it, vi } from "vitest";
import demo from "../../demo/layout.json";
import { rotatedSceneCalls, validate, type Layout, type RoomScene } from "../../src/core";
import { FloorplanStudioEditor } from "../../src/editor/editor-app";
import { addDesignerLights, closeLightDesigner, focusAndPulseLight, openLightDesigner, saveLightDesignerScene, selectDesignerRoom, toggleDesignerLight } from "../../src/editor/light-designer";
import { FloorplanStudioCard } from "../../src/card/floorplan-studio-card";
import { menuSections } from "../../src/card/card-menu";
import { openMultiLight } from "../../src/card/card-dialogs";

const L = demo as unknown as Layout;

describe("S139: Light Scene Designer, Room Scene Manager, Animated Scenes, and Card Multi-Light Select", () => {
  it("validates animated scenes on Room, Floor, and Layout and rotates colours CW and CCW", () => {
    const lay = structuredClone(L);
    const animScene: RoomScene = {
      id: "scene-1",
      name: "Sunset Flow",
      items: [
        { entity: "light.a", on: true, brightness: 80, hs: [10, 90] },
        { entity: "light.b", on: true, brightness: 60, hs: [120, 80] },
        { entity: "light.c", on: true, brightness: 70, hs: [240, 85] },
      ],
      animation: { enabled: true, direction: "cw", interval: 5, transition: 4 },
    };
    lay.scenes = [structuredClone(animScene)];
    lay.floors.ground.scenes = [structuredClone(animScene)];
    lay.floors.ground.rooms[0].scenes = [structuredClone(animScene)];
    expect(validate(lay).ok).toBe(true);

    const cw1 = rotatedSceneCalls(animScene, 1);
    expect(cw1).toHaveLength(3);
    expect(cw1[0].data.entity_id).toBe("light.a");
    expect(cw1[0].data.hs_color).toEqual([240, 85]);
    expect(cw1[1].data.hs_color).toEqual([10, 90]);
    expect(cw1[2].data.hs_color).toEqual([120, 80]);
    expect(cw1[0].data.transition).toBe(4);

    const ccwScene: RoomScene = { ...animScene, animation: { enabled: true, direction: "ccw", interval: 5, transition: 3 } };
    const ccw1 = rotatedSceneCalls(ccwScene, 1);
    expect(ccw1[0].data.hs_color).toEqual([120, 80]);
    expect(ccw1[1].data.hs_color).toEqual([240, 85]);
    expect(ccw1[2].data.hs_color).toEqual([10, 90]);
  });

  it("opens Light Designer, selects room lights, pulses focused light twice, and saves to assigned room/floor/house", async () => {
    vi.useFakeTimers();
    const ed = new FloorplanStudioEditor();
    document.body.appendChild(ed);
    ed.st.setLayout(structuredClone(L));
    ed.st.planLocked = false;
    const calls: unknown[] = [];
    ed.writer = { callService: async (c: unknown) => { calls.push(c); } } as unknown as typeof ed.writer;
    await ed.updateComplete;

    ed.toggleLightDesigner();
    await ed.updateComplete;
    expect(ed.lightDesigner?.active).toBe(true);
    expect(ed.renderRoot.querySelector("#lightDesignerPanel")).not.toBeNull();

    // Clicking a room selects all lights in that room and pre-fills room assignment
    const roomIdx = ed.st.f.rooms.findIndex(() => ed.st.f.devices.some((d) => d.type === "light" && d.entity));
    expect(roomIdx).toBeGreaterThanOrEqual(0);
    selectDesignerRoom(ed, roomIdx);
    expect(ed.lightDesigner?.scope).toEqual({ kind: "room", floor: ed.st.floor, roomId: ed.st.f.rooms[roomIdx].id });

    // Add a light and pulse it twice
    const anyLight = ed.st.f.devices.find((d) => d.type === "light" && d.entity)!;
    addDesignerLights(ed, [anyLight.entity]);
    calls.length = 0;
    focusAndPulseLight(ed, anyLight.entity);
    vi.advanceTimersByTime(800);
    const flashes = calls.filter((c) => (c as { data?: { flash?: string } }).data?.flash === "short");
    expect(flashes.length).toBe(2);

    // Toggle off and back on
    toggleDesignerLight(ed, anyLight.entity);
    expect(ed.lightDesigner?.items.has(anyLight.entity)).toBe(false);
    toggleDesignerLight(ed, anyLight.entity);
    expect(ed.lightDesigner?.items.has(anyLight.entity)).toBe(true);

    // Save animated scene to assigned room
    ed.lightDesigner!.name = "Cozy Evening";
    ed.lightDesigner!.animation = { enabled: true, direction: "cw", interval: 8, transition: 5 };
    expect(saveLightDesignerScene(ed)).toBe(true);
    expect(ed.lightDesigner).toBeNull();
    const saved = ed.st.f.rooms[roomIdx].scenes?.find((s) => s.name === "Cozy Evening");
    expect(saved).toBeDefined();
    expect(saved?.animation?.enabled).toBe(true);
    expect(saved?.animation?.direction).toBe("cw");

    // Re-open in edit mode and close cleanly
    openLightDesigner(ed, { scope: { kind: "room", floor: ed.st.floor, roomId: ed.st.f.rooms[roomIdx].id }, scene: saved });
    expect(ed.lightDesigner?.editingId).toBe(saved?.id);
    closeLightDesigner(ed, false);
    expect(ed.lightDesigner).toBeNull();

    ed.remove();
    vi.useRealTimers();
  });

  it("exposes Select lights mode in card menu and opens multi-light popover state", async () => {
    if (!customElements.get("floorplan-studio-card")) customElements.define("floorplan-studio-card", FloorplanStudioCard);
    const card = new FloorplanStudioCard();
    document.body.appendChild(card);
    card.setConfig({ type: "custom:floorplan-studio-card", layout: structuredClone(L) } as never);
    await card.updateComplete;

    const secs = menuSections(card);
    const labelSec = secs.find((s) => s.items.some((i) => i.value === "labels"));
    expect(labelSec?.items.some((i) => i.value === "selectlights")).toBe(true);

    openMultiLight(card, ["light.a", "light.b"], 120, 140);
    expect(card._multiLight).toEqual({ entities: ["light.a", "light.b"], x: 120, y: 140 });
    card.remove();
  });

  it("S141: includes Scenes card toggle in home menu and Floor/House scenes validate cleanly", async () => {
    if (!customElements.get("floorplan-studio-card")) customElements.define("floorplan-studio-card", FloorplanStudioCard);
    const lay = structuredClone(L);
    lay.scenes = [{ id: "scene-h1", name: "All Warm", items: [{ entity: "light.a", on: true, brightness: 70, kelvin: 2700 }] }];
    lay.floors.ground.scenes = [{ id: "scene-f1", name: "Ground Glow", items: [{ entity: "light.a", on: true, brightness: 85, hs: [35, 80] }], animation: { enabled: true, direction: "cw", interval: 5 } }];
    expect(validate(lay).ok).toBe(true);

    const card = new FloorplanStudioCard();
    document.body.appendChild(card);
    card.setConfig({ type: "custom:floorplan-studio-card", layout: lay } as never);
    await card.updateComplete;
    const secs = menuSections(card);
    const cardsSec = secs.find((s) => s.items.some((i) => i.value === "card:home:summary"));
    expect(cardsSec?.items.some((i) => i.value === "card:home:scenes")).toBe(true);
    card.remove();
  });
});

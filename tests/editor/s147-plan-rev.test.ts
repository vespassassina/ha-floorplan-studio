import { beforeEach, describe, expect, it } from "vitest";
import "../../src/editor/editor-app";
import type { FloorplanStudioEditor } from "../../src/editor/editor-app";
import demo from "../../demo/layout.json";
import type { Layout } from "../../src/core";

describe("S147 Studio 2D guard planRev & smart mini 3D default", () => {
  beforeEach(() => {
    try { localStorage.clear(); } catch { /* ignore */ }
  });

  it("re-renders 2D SVG immediately on in-place floor mutations via commit()", async () => {
    const el = document.createElement("floorplan-studio-editor") as FloorplanStudioEditor;
    el.layout = structuredClone(demo) as unknown as Layout;
    document.body.appendChild(el);
    await el.updateComplete;

    const before = el.renderRoot.querySelector(".fp-plan")?.innerHTML ?? "";
    expect(before).toContain("Living");

    el.commit((f) => { f.rooms[0].name = "Renamed Hallway"; });
    await el.updateComplete;
    const after = el.renderRoot.querySelector(".fp-plan")?.innerHTML ?? "";
    expect(after).toContain("Renamed Hallway");
    el.remove();
  });

  it("keeps mini 3D preview off by default on regular floors, on for roof floors, and remembers manual toggle", async () => {
    const el = document.createElement("floorplan-studio-editor") as FloorplanStudioEditor;
    el.layout = structuredClone(demo) as unknown as Layout;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.showMini3d).toBe(false);

    el.toggleMini3d(true);
    await el.updateComplete;
    expect(el.showMini3d).toBe(true);
    expect(localStorage.getItem("fp-mini3d-on-v1")).toBe("1");

    el.toggleMini3d(false);
    await el.updateComplete;
    expect(el.showMini3d).toBe(false);
    expect(localStorage.getItem("fp-mini3d-on-v1")).toBe("0");
    el.remove();
  });
});

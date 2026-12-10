// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import "../../src/editor/editor-app";
import type { FloorplanStudioEditor } from "../../src/editor/editor-app";

describe("S150: plan <svg> stays the first <svg> in floorplan-studio-editor shadowRoot", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders toolbar and sidebar icons as CSS masks so shadowRoot.querySelector('svg') is the plan", async () => {
    const el = document.createElement("floorplan-studio-editor") as FloorplanStudioEditor;
    document.body.appendChild(el);
    await el.updateComplete;

    const firstSvg = el.shadowRoot?.querySelector("svg");
    expect(firstSvg).not.toBeNull();
    expect(firstSvg?.getAttribute("role")).toBe("img");
    expect(firstSvg?.getAttribute("aria-label") ?? "").toMatch(/^Floor plan,/);

    // Switch sidebar to Layers tab (which renders eye icons before the canvas in DOM order).
    el.sideTab = "layers";
    await el.updateComplete;

    const firstAfterLayers = el.shadowRoot?.querySelector("svg");
    expect(firstAfterLayers?.getAttribute("role")).toBe("img");
    expect(firstAfterLayers?.getAttribute("aria-label") ?? "").toMatch(/^Floor plan,/);
  });
});

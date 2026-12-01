import { describe, expect, it, vi } from "vitest";
import demo from "../../demo/layout.json";
import home from "../../demo/home.json";
import type { Layout } from "../../src/core/schema";
import { FloorplanStudioPanel } from "../../src/editor/panel";
import type { FloorplanStudioEditor } from "../../src/editor/editor-app";

// S3.2: the panel is the editor plus two websocket calls. Each test drives it through a stub `hass`, the same
// object Home Assistant hands a panel, and reads what the editor and the socket saw.
const L = demo as unknown as Layout;

type State = { state: string; attributes: Record<string, unknown>; last_changed?: string };
function stubHass(ws: (msg: { type: string; layout?: unknown }) => unknown, darkMode = false, states: Record<string, State> = {}, install: () => unknown = () => undefined) {
  return { callWS: vi.fn(async (msg) => ws(msg)), callService: vi.fn(async () => install()), themes: { darkMode }, states };
}
// What HACS publishes for this integration: entity `update.floorplan_studio_update`, release_url on the repository.
const UPDATE = (state = "on", extra: Record<string, unknown> = {}): State => ({
  state,
  attributes: { installed_version: "0.3.0", latest_version: "0.4.0", release_url: "https://github.com/vespassassina/ha-floorplan-studio/releases/v0.4.0", in_progress: false, ...extra },
});
const banner = (el: FloorplanStudioPanel) => el.shadowRoot!.querySelector(".update") as HTMLElement | null;
async function mount(hass: ReturnType<typeof stubHass>) {
  const el = new FloorplanStudioPanel();
  document.body.appendChild(el);
  el.hass = hass as never;
  await settle(el);
  return el;
}
const settle = async (el: FloorplanStudioPanel) => { for (let i = 0; i < 4; i++) { await el.updateComplete; await new Promise((r) => setTimeout(r, 0)); } };
const editorOf = (el: FloorplanStudioPanel) => el.shadowRoot!.querySelector("floorplan-studio-editor") as FloorplanStudioEditor | null;

describe("<floorplan-studio-panel>", () => {
  it("S37.1: the first-run choice is asked for only when nothing is stored", async () => {
    // `floorplan_studio/load` replies { layout: null } with no saved plan, { layout } otherwise (websocket.py ws_load).
    const none = await mount(stubHass(() => ({ layout: null })));
    expect(editorOf(none)!.firstRun).toBe(true);
    const some = await mount(stubHass(() => ({ layout: L })));
    expect(editorOf(some)!.firstRun).toBe(false);
  });

  it("S37.1: a state update after the first-run choice was taken does not bring it back", async () => {
    const hass = stubHass(() => ({ layout: null }));
    const el = await mount(hass);
    editorOf(el)!.firstRun = false; // Blank was clicked
    for (let i = 0; i < 3; i++) { el.hass = { ...hass, states: { "sensor.x": { state: String(i), attributes: {} } } } as never; await settle(el); }
    expect(editorOf(el)!.firstRun).toBe(false);
  });

  it("asks Home Assistant for the saved layout once, and the editor shows it", async () => {
    const hass = stubHass(() => ({ layout: L }));
    const el = await mount(hass);
    el.hass = { ...hass } as never; // HA sets hass on every state change
    await settle(el);
    expect(hass.callWS.mock.calls.filter(([m]) => m.type === "floorplan_studio/load")).toHaveLength(1);
    expect(editorOf(el)!.layout.floors.ground.rooms.length).toBe(L.floors.ground.rooms.length);
  });

  it("a state update from Home Assistant leaves the editor as the person left it: zoom, edits and undo survive", async () => {
    // HA sets `hass` on every state change, several times a second. Lit re-sets an object property on every render, so the
    // panel handing the stored layout down again would read as a fresh load: zoom reset, selection gone, edits reverted.
    const hass = stubHass(() => ({ layout: L }));
    const el = await mount(hass);
    const st = (editorOf(el) as unknown as { st: { views: Record<string, unknown>; floor: string; edit(fn: (f: { title?: string }) => void): boolean; layout: Layout; hist: unknown[]; planLocked: boolean } }).st;
    st.planLocked = false; // a plan with rooms opens fixed; this test is about state surviving, so it edits the plan
    st.views[st.floor] = { x: 1, y: 2, w: 300, h: 200 };
    st.edit((f) => { f.title = "Edited by hand"; });
    const undo = st.hist.length;
    for (let i = 0; i < 3; i++) { el.hass = { ...hass, states: { "sensor.x": { state: String(i), attributes: {} } } } as never; await settle(el); }
    expect(st.views[st.floor]).toEqual({ x: 1, y: 2, w: 300, h: 200 });
    expect(editorOf(el)!.layout.floors[st.floor].title).toBe("Edited by hand");
    expect(st.hist.length).toBe(undo);
  });

  it("File, Export bakes a live entity snapshot into the download when hass is connected (S6.7)", async () => {
    const hass = stubHass((m) => {
      if (m.type === "floorplan_studio/load") return { layout: L };
      if (m.type === "config/area_registry/list") return [{ area_id: "living", name: "Living" }];
      if (m.type === "config/entity_registry/list") return [{ entity_id: "light.lamp", area_id: "living" }];
      throw new Error("no");
    }, false, { "light.lamp": { state: "on", attributes: { friendly_name: "Lamp" } } });
    const el = await mount(hass);
    await settle(el);
    const ed = editorOf(el)!;
    let blob: Blob | undefined;
    if (!URL.createObjectURL) (URL as unknown as { createObjectURL: unknown }).createObjectURL = () => "";
    if (!URL.revokeObjectURL) (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = () => {};
    const createSpy = vi.spyOn(URL, "createObjectURL").mockImplementation((b: Blob | MediaSource) => { blob = b as Blob; return "blob:mock"; });
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    (ed as unknown as { exportJson(): void }).exportJson();
    expect(blob).toBeDefined();
    const text = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsText(blob!);
    });
    const out = JSON.parse(text);
    expect(Array.isArray(out.available)).toBe(true);
    expect(out.available.find((e: { entity: string }) => e.entity === "light.lamp")).toMatchObject({
      entity: "light.lamp", name: "Lamp", domain: "light", area: "living", areaName: "Living", placed: false,
    });
    createSpy.mockRestore();
    revokeSpy.mockRestore();
    clickSpy.mockRestore();
  });

  it("hands the editor what HA knows after the load, without re-loading the layout", async () => {
    const hass = stubHass((m) => {
      if (m.type === "floorplan_studio/load") return { layout: L };
      if (m.type === "config/area_registry/list") return [{ area_id: "living", name: "Living" }];
      if (m.type === "config/entity_registry/list") return [{ entity_id: "light.lamp", area_id: "living" }];
      throw new Error("no");
    }, false, { "light.lamp": { state: "on", attributes: { friendly_name: "Lamp" } } });
    const el = await mount(hass);
    await settle(el);
    const ed = editorOf(el)!;
    expect(ed.ha?.entities.find((e) => e.id === "light.lamp")).toMatchObject({ name: "Lamp", area: "living" });
    const st = (ed as unknown as { st: { views: Record<string, unknown>; floor: string } }).st;
    st.views[st.floor] = { x: 1, y: 2, w: 300, h: 200 };
    el.hass = { ...hass } as never; await settle(el);
    expect(st.views[st.floor]).toEqual({ x: 1, y: 2, w: 300, h: 200 }); // still the person's view
  });

  it("an area the editor wrote to Home Assistant survives the next state update (no repeat of the move prompt)", async () => {
    // offerAreaMove writes the area, then patches `ed.ha` locally (editor-ha.ts). The panel's own copy is still the old
    // one; pushing it again on every hass update undid the patch, so the mismatch note and the prompt came back.
    const hass = stubHass((m) => {
      if (m.type === "floorplan_studio/load") return { layout: L };
      if (m.type === "config/area_registry/list") return [{ area_id: "living", name: "Living" }, { area_id: "bedroom", name: "Bedroom" }];
      if (m.type === "config/entity_registry/list") return [{ entity_id: "light.lamp", area_id: "living" }];
      throw new Error("no");
    }, false, { "light.lamp": { state: "on", attributes: { friendly_name: "Lamp" } } });
    const el = await mount(hass);
    await settle(el);
    const ed = editorOf(el)!;
    const ha = ed.ha!;
    ed.ha = { ...ha, entities: ha.entities.map((e) => (e.id === "light.lamp" ? { ...e, area: "bedroom" } : e)) };
    for (let i = 0; i < 3; i++) { el.hass = { ...hass, states: { ...hass.states, "sensor.x": { state: String(i), attributes: {} } } } as never; await settle(el); }
    expect(ed.ha?.entities.find((e) => e.id === "light.lamp")?.area).toBe("bedroom");
  });

  it("with nothing saved yet, the editor opens on an empty layout and no error", async () => {
    const el = await mount(stubHass(() => ({ layout: null })));
    expect(el.shadowRoot!.textContent).not.toMatch(/could not|error/i);
    expect((editorOf(el) as unknown as { errors: string[] }).errors).toEqual([]); // the editor's own refusal list, not just the panel's text
    expect(editorOf(el)!.layout.version).toBe(2);
    expect(Object.keys(editorOf(el)!.layout.floors).length).toBeGreaterThan(0);
  });

  it("Save sends the layout to Home Assistant and tells the editor it is saved", async () => {
    const hass = stubHass((m) => (m.type === "floorplan_studio/load" ? { layout: L } : { ok: true }));
    const el = await mount(hass);
    const ed = editorOf(el)!;
    const done = vi.spyOn(ed, "saveDone");
    ed.dispatchEvent(new CustomEvent("save-request", { detail: L }));
    await settle(el);
    expect(hass.callWS).toHaveBeenCalledWith({ type: "floorplan_studio/save", layout: L });
    expect(done).toHaveBeenCalledWith(true, expect.any(String));
  });

  it("a refused save says why, and does not claim it saved", async () => {
    const el = await mount(stubHass((m) => { if (m.type === "floorplan_studio/save") throw { code: "unauthorized", message: "Unauthorized" }; return { layout: L }; }));
    const ed = editorOf(el)!;
    const done = vi.spyOn(ed, "saveDone");
    ed.dispatchEvent(new CustomEvent("save-request", { detail: L }));
    await settle(el);
    expect(done).toHaveBeenCalledWith(false, expect.stringContaining("Unauthorized"));
  });

  it("if the load fails, the panel says so and offers Retry instead of an editor that would overwrite the saved plan", async () => {
    let fail = true;
    const hass = stubHass(() => { if (fail) throw { code: "not_loaded", message: "Floorplan Studio is not set up." }; return { layout: L }; });
    const el = await mount(hass);
    expect(editorOf(el)).toBeNull();
    expect(el.shadowRoot!.textContent).toContain("Floorplan Studio is not set up.");
    fail = false;
    (el.shadowRoot!.querySelector("button") as HTMLButtonElement).click();
    await settle(el);
    expect(editorOf(el)).not.toBeNull();
  });

  it("the editor is given the demo home, so File, Load demo works on an empty plan", async () => {
    const el = await mount(stubHass(() => ({ layout: null })));
    // S36.2: Load demo puts in the home (three levels), not the fixture the other tests here pin.
    const given = editorOf(el)!.demo!;
    expect(Object.keys(given.floors)).toEqual(["basement", "ground", "first", "roof"]);
    expect(given.floors.ground.rooms.length).toBe((home as unknown as Layout).floors.ground.rooms.length);
  });

  it("shows live device state on the plan: a device wears its .on class, and turning it off in HA fades it back", async () => {
    // demo/layout.json's ground floor devices[0] is light-living (entity light.demo_living), so data-x="0".
    const hass = stubHass(() => ({ layout: L }), false, { "light.demo_living": { state: "on", attributes: {}, last_changed: new Date().toISOString() } });
    const el = await mount(hass);
    const dev = () => editorOf(el)!.shadowRoot!.querySelector('g[data-x="0"]')!;
    expect(dev().getAttribute("class")).toMatch(/\bon\b/);
    el.hass = { ...hass, states: { "light.demo_living": { state: "off", attributes: {}, last_changed: new Date().toISOString() } } } as never;
    await settle(el);
    expect(dev().getAttribute("class")).not.toMatch(/\bon\b/);
  });

  it("the editor follows Home Assistant's dark mode", async () => {
    const hass = stubHass(() => ({ layout: L }), true);
    const el = await mount(hass);
    expect(editorOf(el)!.haDark).toBe(true);
    el.hass = { ...hass, themes: { darkMode: false } } as never;
    await settle(el);
    expect(editorOf(el)!.haDark).toBe(false);
  });

  it("S42.5: the temperature fields follow HA's unit system, Celsius when it says nothing", async () => {
    // Shape from HA's frontend `HassConfig`: config.unit_system.temperature is the string "°C" or "°F".
    const hass = stubHass(() => ({ layout: L }));
    const el = await mount({ ...hass, config: { unit_system: { temperature: "°F" } } } as never);
    expect(editorOf(el)!.tempUnit).toBe("°F");
    el.hass = { ...hass, config: { unit_system: { temperature: "°C" } } } as never;
    await settle(el);
    expect(editorOf(el)!.tempUnit).toBe("°C");
    expect(editorOf(await mount(hass))!.tempUnit).toBe("°C");
  });

  describe("update banner", () => {
    const withUpdate = (states: Record<string, State>, install?: () => unknown) => stubHass(() => ({ layout: L }), false, states, install);

    it("shows nothing when HACS reports no update, or no entity exists (installed by hand)", async () => {
      expect(banner(await mount(withUpdate({})))).toBeNull();
      expect(banner(await mount(withUpdate({ "update.floorplan_studio_update": UPDATE("off") })))).toBeNull();
    });

    it("says which version is available, and offers Update and the release notes", async () => {
      const el = await mount(withUpdate({ "update.floorplan_studio_update": UPDATE() }));
      expect(banner(el)!.textContent).toContain("0.4.0");
      expect(banner(el)!.textContent).toContain("0.3.0");
      expect(banner(el)!.querySelector("a")!.getAttribute("href")).toContain("releases/v0.4.0");
      expect(banner(el)!.querySelector("button")).not.toBeNull();
    });

    it("finds the entity by its release URL when it was renamed, and ignores other integrations' updates", async () => {
      const el = await mount(withUpdate({
        "update.home_assistant_core_update": { state: "on", attributes: { installed_version: "1", latest_version: "2", release_url: "https://github.com/home-assistant/core/releases/2" } },
        "update.my_renamed_thing": UPDATE(),
      }));
      expect(banner(el)!.textContent).toContain("0.4.0");
      const other = await mount(withUpdate({ "update.home_assistant_core_update": { state: "on", attributes: { installed_version: "1", latest_version: "2", release_url: "https://github.com/home-assistant/core/releases/2" } } }));
      expect(banner(other)).toBeNull();
    });

    it("matches the release URL by its GitHub prefix, so a look-alike or a non-https URL gets no banner and no link", async () => {
      const bad = [
        "javascript:alert(1)//vespassassina/ha-floorplan-studio",
        "https://evil.example/vespassassina/ha-floorplan-studio/releases/v9",
        "https://github.com/evil/x?u=vespassassina/ha-floorplan-studio",
        "http://github.com/vespassassina/ha-floorplan-studio/releases/v9",
      ];
      for (const release_url of bad) {
        const el = await mount(withUpdate({ "update.x": UPDATE("on", { release_url }) }));
        expect(banner(el), release_url).toBeNull();
      }
      const good = await mount(withUpdate({ "update.x": UPDATE() }));
      expect(banner(good)!.querySelector("a")!.getAttribute("href")).toBe("https://github.com/vespassassina/ha-floorplan-studio/releases/v0.4.0");
    });

    it("Update calls HACS's install on that entity, then says to restart", async () => {
      const hass = withUpdate({ "update.floorplan_studio_update": UPDATE() });
      const el = await mount(hass);
      (banner(el)!.querySelector("button") as HTMLButtonElement).click();
      await settle(el);
      expect(hass.callService).toHaveBeenCalledWith("update", "install", { entity_id: "update.floorplan_studio_update" });
      expect(banner(el)!.textContent).toMatch(/restart/i);
      expect(banner(el)!.querySelector("button")).toBeNull(); // no second install
    });

    it("a failed install says why and keeps the button", async () => {
      const el = await mount(withUpdate({ "update.floorplan_studio_update": UPDATE() }, () => { throw { message: "Download failed" }; }));
      (banner(el)!.querySelector("button") as HTMLButtonElement).click();
      await settle(el);
      expect(banner(el)!.textContent).toContain("Download failed");
      expect(banner(el)!.querySelector("button")).not.toBeNull();
    });

    it("while HACS is installing, the button is off", async () => {
      const el = await mount(withUpdate({ "update.floorplan_studio_update": UPDATE("on", { in_progress: true }) }));
      expect((banner(el)!.querySelector("button") as HTMLButtonElement).disabled).toBe(true);
    });

    it("the editor is still there under the banner", async () => {
      const el = await mount(withUpdate({ "update.floorplan_studio_update": UPDATE() }));
      expect(editorOf(el)).not.toBeNull();
    });
  });

  // P1 (0.16.3): an open page keeps the old panel after an update. The panel asks the integration which version is installed
  // (`floorplan_studio/version`, shape copied from websocket.py: `{ "version": "<x.y.z>" }`) and compares it with its own build.
  describe("a stale page", () => {
    const asked = (installed: () => string) => stubHass((m) => (m.type === "floorplan_studio/version" ? { version: installed() } : { layout: L }));
    const staleBox = (el: FloorplanStudioPanel) => el.shadowRoot!.querySelector(".stale") as HTMLElement | null;
    const mountBuilt = async (hass: ReturnType<typeof stubHass>, built: string) => {
      const el = new FloorplanStudioPanel();
      (el as unknown as { built: string }).built = built;
      document.body.appendChild(el);
      el.hass = hass as never;
      await settle(el);
      return el;
    };

    it("shows nothing when the installed version is the one this page was built from", async () => {
      const el = await mountBuilt(asked(() => "0.16.3"), "0.16.3");
      expect(staleBox(el)).toBeNull();
    });

    it("shows a Reload banner when another version is installed, and the button reloads the page", async () => {
      const el = await mountBuilt(asked(() => "0.16.4"), "0.16.3");
      expect(staleBox(el)).not.toBeNull();
      expect(staleBox(el)!.textContent).toContain("0.16.4");
      expect(staleBox(el)!.textContent).toContain("0.16.3");
      const reload = vi.spyOn(el as unknown as { reload(): void }, "reload").mockImplementation(() => undefined);
      (staleBox(el)!.querySelector("button") as HTMLButtonElement).click();
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("refuses to save while stale, and says why", async () => {
      const hass = asked(() => "0.16.4");
      const el = await mountBuilt(hass, "0.16.3");
      const ed = editorOf(el)!;
      const saveDone = vi.spyOn(ed, "saveDone");
      ed.dispatchEvent(new CustomEvent("save-request", { detail: L }));
      await settle(el);
      expect(hass.callWS.mock.calls.filter(([m]) => m.type === "floorplan_studio/save")).toHaveLength(0);
      expect(saveDone).toHaveBeenCalledWith(false, expect.stringContaining("Reload"));
    });

    it("asks again when the page becomes visible, so a tab left open through an update is caught", async () => {
      let installed = "0.16.3";
      const el = await mountBuilt(asked(() => installed), "0.16.3");
      expect(staleBox(el)).toBeNull();
      installed = "0.16.4";
      document.dispatchEvent(new Event("visibilitychange"));
      await settle(el);
      expect(staleBox(el)).not.toBeNull();
    });

    it("a reply without a usable version, or a dev build, never claims the page is stale", async () => {
      const none = await mountBuilt(stubHass(() => ({ layout: L })), "0.16.3");
      expect(staleBox(none)).toBeNull();
      const dev = await mountBuilt(asked(() => "0.16.4"), "dev");
      expect(staleBox(dev)).toBeNull();
    });
  });

  it("S37.3: the editor knows the dashboard link, with a saved plan and without one", async () => {
    // "/" is routed by Home Assistant to the default dashboard; /lovelace/0 may not exist.
    for (const reply of [() => ({ layout: L }), () => ({ layout: null })]) {
      const el = await mount(stubHass(reply));
      expect(editorOf(el)!.getAttribute("dashboard-href")).toBe("/");
      el.remove();
    }
  });

  it("S71: autosaves dirty non-blank edits every 30 seconds and stops when clean or disconnected", async () => {
    vi.useFakeTimers();
    try {
      const hass = stubHass((m) => (m.type === "floorplan_studio/load" ? { layout: L } : { rev: 2 }));
      const el = new FloorplanStudioPanel();
      document.body.appendChild(el);
      el.hass = hass as never;
      for (let i = 0; i < 4; i++) { await el.updateComplete; await vi.advanceTimersByTimeAsync(0); }

      const saves = () => hass.callWS.mock.calls.filter(([m]) => m.type === "floorplan_studio/save");
      // Clean plan: 30s passes without saving.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(saves()).toHaveLength(0);

      // Make an edit: dirty plan autosaves at 30s and becomes clean.
      const ed = editorOf(el)!;
      ed.st.edit((f) => { f.title = "Edited"; });
      expect(ed.dirty).toBe(true);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(saves()).toHaveLength(1);
      expect(ed.dirty).toBe(false);

      // Next 30s with no new edits: no extra save.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(saves()).toHaveLength(1);

      // Disconnected panel stops autosaving even when dirty.
      ed.st.edit((f) => { f.title = "After remove"; });
      el.remove();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(saves()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

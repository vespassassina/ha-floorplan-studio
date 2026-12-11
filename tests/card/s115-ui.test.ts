import { describe, expect, it, beforeEach } from "vitest";
import { html, nothing, render } from "lit";
import demo from "../../demo/layout.json";
import type { Layout } from "../../src/core/schema";
import { liveOf } from "../../src/core/live";
import { FloorplanStudioCard } from "../../src/card/floorplan-studio-card";
import { energyDrawerView } from "../../src/card/energy";
import { roomScenes } from "../../src/core/room-scenes";
import { scenesTemplate } from "../../src/card/room-scenes-ui";
import { menuSections } from "../../src/card/card-menu";
import { pickRoom } from "../../src/card/card-overview";

const L = demo as unknown as Layout;

describe("S115: 3D badges, replay drawer SVG namespace, and movable collapsible sidebar cards", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("includes enabled room corner badges in liveOf for 3D overlay", () => {
    const lay = structuredClone(L);
    const fl = lay.floors.ground;
    fl.rooms[0].badges = { corner: "nw" };
    const live = liveOf(fl, { scale: 1, state: { "light.demo_living": { state: "on", attributes: {}, last_changed: "2026-12-01T10:00:00Z" } } }, Date.now());
    expect(live.rooms[0]?.badges?.length).toBeGreaterThan(0);
    expect(live.rooms[0]?.badges?.[0]?.path).toMatch(/^M/);
    expect(live.rooms[1]?.badges).toBeUndefined();
  });

  it("renders replay drawer lane paths inside the SVG namespace", () => {
    const host = document.createElement("div");
    const t0 = 1_700_000_000_000;
    const t1 = t0 + 4 * 3_600_000;
    const tpl = energyDrawerView(
      { html, nothing, t: (s) => s },
      {
        startMs: t0,
        endMs: t1,
        tMs: t0 + 2 * 3_600_000,
        onsets: [{ t: t0 + 1000 }, { t: t0 + 5000 }],
        onSeek: () => {},
      },
    );
    render(tpl, host);
    const path = host.querySelector("svg path.fp-rpd-bar");
    expect(path).toBeTruthy();
    expect(path!.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(path!.getAttribute("d")).toMatch(/^M/);
  });

  it("renders sidebar cards that collapse and reorder with localStorage persistence", async () => {
    const el = new FloorplanStudioCard();
    document.body.appendChild(el);
    const lay = structuredClone(L);
    el.setConfig({ layout: lay, active_list: true });
    el.hass = {
      states: {
        "light.demo_living": { state: "on", attributes: {}, last_changed: "2026-12-01T10:00:00Z" },
      },
      themes: { darkMode: false },
    } as never;
    for (let i = 0; i < 40 && !el.shadowRoot!.querySelector(".fp-ov-card"); i++) { await el.updateComplete; await new Promise((r) => setTimeout(r, 15)); }

    const cardsBefore = [...el.shadowRoot!.querySelectorAll(".fp-ov-card")].map((c) => c.getAttribute("data-card"));
    expect(cardsBefore[0]).toBe("summary");
    expect(cardsBefore[1]).toBe("active");

    // Collapse summary card
    const toggle = el.shadowRoot!.querySelector('.fp-ov-card[data-card="summary"] .fp-ov-card-toggle') as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.fp-ov-card[data-card="summary"] .fp-glance')).toBeNull();

    // Reorder summary card down
    const downBtn = el.shadowRoot!.querySelector('.fp-ov-card[data-card="summary"] .fp-ov-mv-b[aria-label="Move down"]') as HTMLButtonElement;
    downBtn.click();
    await el.updateComplete;
    const cardsAfter = [...el.shadowRoot!.querySelectorAll(".fp-ov-card")].map((c) => c.getAttribute("data-card"));
    expect(cardsAfter[0]).toBe("active");
    expect(cardsAfter[1]).toBe("summary");

    // Verify order persisted per floor in localStorage
    const saved = JSON.parse(localStorage.getItem("fp-ov-order-v1") ?? "{}");
    const homeOrder = saved["home:ground"] as string[];
    expect(homeOrder.indexOf("active")).toBeLessThan(homeOrder.indexOf("summary"));

    // S117 / S120: hide summary card via its × button, verify View menu Cards checkbox reflects it, and persist per floor
    const hideBtn = el.shadowRoot!.querySelector('.fp-ov-card[data-card="summary"] .fp-ov-hide') as HTMLButtonElement;
    hideBtn.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.fp-ov-card[data-card="summary"]')).toBeNull();
    const prefs = JSON.parse(localStorage.getItem("fp-win-prefs-v1") ?? "{}");
    expect(prefs["h:default/f:ground"]?.summary?.hidden).toBe(true);
    const cardsSec = menuSections(el).find((s) => s.label === "Cards");
    expect(cardsSec).toBeTruthy();
    expect(cardsSec!.items.find((i) => i.value === "card:home:summary")?.checked).toBe(false);
    expect(cardsSec!.items.find((i) => i.value === "card:home:active")?.checked).toBe(true);
    el.remove();
  });

  it("colors scene buttons from custom scene hs/kelvin and HA scene attributes", () => {
    const lay = structuredClone(L);
    const fl = lay.floors.ground;
    fl.rooms[0].scenes = [
      { id: "sunset", name: "Sunset", items: [{ entity: "light.demo_living", on: true, hs: [20, 90] }, { entity: "light.demo_kitchen", on: true, kelvin: 2200 }] },
    ];
    fl.rooms[0].haScenes = ["scene.relax"];
    const menu = roomScenes(fl, 0, {
      states: { "scene.relax": { state: "scening", attributes: { friendly_name: "Relax", rgb_color: [255, 160, 60] } } },
    });
    expect(menu.custom[0].colors?.length).toBe(2);
    expect(menu.ha[0].colors).toEqual(["rgb(255,160,60)"]);
    const host = document.createElement("div");
    render(scenesTemplate({ menu, asking: null, run: () => {}, cancel: () => {}, open: true, toggle: () => {} }), host);
    const customBtn = host.querySelector('button[data-scene="custom:sunset"]') as HTMLElement;
    expect(customBtn.getAttribute("style")).toContain("--fp-sc-bg:linear-gradient");
    expect(customBtn.querySelector(".fp-scene-dot")).toBeTruthy();
    const haBtn = host.querySelector('button[data-scene="ha:scene.relax"]') as HTMLElement;
    expect(haBtn.getAttribute("style")).toContain("rgb(255,160,60)");
  });

  it("S121: deduplicates scenes by normalized name and colors Hue/standard scene names", () => {
    const lay = structuredClone(L);
    const fl = lay.floors.ground;
    fl.rooms[0].name = "Living";
    fl.rooms[0].haScenes = ["scene.living_savanna_1", "scene.living_savanna_2"];
    const menu = roomScenes(fl, 0, {
      states: {
        "scene.living_savanna_1": { state: "scening", attributes: { friendly_name: "Living Savanna sunset" } },
        "scene.living_savanna_2": { state: "scening", attributes: { friendly_name: "Savanna sunset" } },
      },
    });
    expect(menu.ha.length).toBe(1);
    const host = document.createElement("div");
    render(scenesTemplate({ menu, asking: null, run: () => {}, cancel: () => {}, open: true, toggle: () => {} }), host);
    const btn = host.querySelector('button[data-scene^="ha:"]') as HTMLElement;
    expect(btn.getAttribute("style")).toContain("#ff6b35");
  });

  it("S121: renders Music card in room view and calls music_assistant.play_media", async () => {
    const el = new FloorplanStudioCard();
    document.body.appendChild(el);
    const lay = structuredClone(L);
    const calls: { domain: string; service: string; data: Record<string, unknown> }[] = [];
    // Ensure ground room 0 has a speaker device inside it
    const r0 = lay.floors.ground.rooms[0];
    const cx = r0.pts.reduce((a, p) => a + p[0], 0) / r0.pts.length;
    const cy = r0.pts.reduce((a, p) => a + p[1], 0) / r0.pts.length;
    lay.floors.ground.devices.push({ id: "sp1", type: "speaker", name: "Living Speaker", entity: "media_player.living_speaker", x: cx, y: cy });
    el.setConfig({ layout: lay, active_list: true });
    el.hass = {
      states: {
        "media_player.living_speaker": {
          state: "playing",
          attributes: { friendly_name: "Living Speaker", media_title: "Bohemian Rhapsody", media_artist: "Queen", volume_level: 0.4, source_list: ["Spotify", "Radio"] },
          last_changed: "2026-12-01T10:00:00Z",
        },
      },
      themes: { darkMode: true },
      callService: (domain: string, service: string, data: Record<string, unknown>) => { calls.push({ domain, service, data }); },
    } as never;
    pickRoom(el, 0);
    for (let i = 0; i < 40 && !el.shadowRoot!.querySelector(".fp-ov-card"); i++) { await el.updateComplete; await new Promise((r) => setTimeout(r, 15)); }

    const musicCard = el.shadowRoot!.querySelector('.fp-ov-card[data-card="music"]');
    expect(musicCard).toBeTruthy();
    expect(musicCard!.textContent).toContain("Bohemian Rhapsody");

    const input = musicCard!.querySelector(".fp-mu-in") as HTMLInputElement;
    input.value = "Daft Punk";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const go = musicCard!.querySelector(".fp-mu-go") as HTMLButtonElement;
    go.click();
    expect(calls.some((c) => c.domain === "music_assistant" && c.service === "play_media" && c.data.media_id === "Daft Punk")).toBe(true);
    el.remove();
  });
});

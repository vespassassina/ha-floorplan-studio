import { describe, it, expect } from "vitest";
import demo from "../../demo/layout.json";
import { DEVICE_TYPES, UNLINKED_TYPES, FURNITURE_SYMBOLS, ROOM_KINDS, type Layout, type Pt, type RoomKind, type WallKind } from "../../src/core/schema";
import { stairSteps } from "../../src/core";
import { DEVICE_ICONS } from "../../src/core/icons";
import { renderFloor, viewBoxFor, planPivot, rotateAbout, contentPoints, DEVICE_COLOURS, DEVICE_REACH, LIGHT_REACH, DOOR_ALERT_EXTRA, FLOORPLAN_CSS, type StateOverlay } from "../../src/core/render";

const L = demo as unknown as Layout;
const ground = L.floors.ground;
const st = (state: string, extra: Partial<StateOverlay[string]> = {}) => ({ state, attributes: {}, last_changed: "2026-09-19T10:00:00Z", ...extra });
const NOW = Date.parse("2026-09-19T10:00:05Z");
const base = { scale: 0.5, now: NOW, fade: 10 };

describe("renderFloor", () => {
  it("matches the snapshot for the demo ground floor without state", () => {
    expect(renderFloor(ground, { scale: 0.5 })).toMatchSnapshot();
  });

  it("S5.1: matches the snapshot for a floor carrying every FURNITURE_SYMBOLS symbol", () => {
    const f = { ...ground, furniture: FURNITURE_SYMBOLS.map((symbol, i) => ({ id: `f-${symbol}`, symbol, x: 100 + i * 150, y: 100, rot: 0, w: 80, h: 60 })) };
    expect(renderFloor(f, { scale: 0.5 })).toMatchSnapshot();
  });

  it("draws openings as erase lines and extras as dashed shapes with escaped names", () => {
    const f = structuredClone(ground);
    f.openings.push({ id: "o1", a: [100, 400], b: [200, 400] });
    f.extras.push({ id: "x1", name: "<b>shed</b>", a: [100, 450], b: [200, 520] }, { id: "x2", name: "path", a: [0, 0], b: [50, 0] });
    const html = renderFloor(f, base);
    // S8.9: an opening's stroke now matches the wall it erases (here a plain internal wall, 10 + OPENING_EXTRA).
    // Opus review of S8.11 (2026-09-26): OPENING_EXTRA widened from 2 to WALL_HALO_EXTRA + 2 (4), so 10 + 4 = 14.
    expect(html).toMatch(/<line class="opening" x1="100" y1="400" x2="200" y2="400" stroke-width="14"\/>/);
    expect(html).toMatch(/<rect class="extra" data-ex="\d+" x="100" y="450" width="100" height="70"\/>/);
    expect(html).toMatch(/<line class="extra" data-ex="\d+" x1="0" y1="0" x2="50" y2="0"\/>/);
    expect(html).toContain("&lt;b&gt;shed&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("paints stairs, openings and extras under the devices and the room names", () => {
    const f = structuredClone(ground);
    f.openings.push({ id: "o1", a: [100, 400], b: [200, 400] });
    f.extras.push({ id: "x1", name: "shed", a: [100, 450], b: [200, 520] });
    const html = renderFloor(f, { ...base, showNames: true });
    const firstDevice = html.indexOf("data-x=");
    const roomName = html.indexOf("data-rl="); // S23.1: a room name has no weight attribute of its own any more
    for (const under of ['data-s="0"', 'data-e="s0:0"', 'class="opening"', 'class="extra"', ">shed</text>"]) {
      const at = html.indexOf(under);
      expect(at, under).toBeGreaterThan(-1);
      expect(at, under).toBeLessThan(firstDevice);
      expect(at, under).toBeLessThan(roomName);
    }
  });

  it("paints an opening after the wall line and the room edge it covers, so the wall under it is not visible", () => {
    const f = structuredClone(ground);
    f.walls.push({ id: "w1", a: [100, 700], b: [300, 700], kind: "wall" });
    f.openings.push({ id: "o1", a: [150, 700], b: [250, 700] }, { id: "o2", a: [200, 400], b: [300, 400] });
    const html = renderFloor(f, base);
    const wall = html.indexOf('data-w="0"'), edge = html.indexOf('data-e="r0:2"'), o = [...html.matchAll(/<line class="opening"/g)].map((m) => m.index!);
    expect(wall).toBeGreaterThan(-1);
    expect(edge).toBeGreaterThan(-1);
    expect(o).toHaveLength(2);
    for (const at of o) { expect(at).toBeGreaterThan(wall); expect(at).toBeGreaterThan(edge); }
    expect(html.lastIndexOf('data-e="')).toBeLessThan(o[0]); // after every edge line
    expect(html.indexOf('data-d="0"')).toBeGreaterThan(o[1]); // and under the doors
  });

  it("draws one polygon per room, one group per device, two lines per door (S8.9: an invisible wider hit line, finding 3, plus the visible one)", () => {
    const html = renderFloor(ground, base);
    expect(html.match(/<polygon[^>]*data-r="/g)).toHaveLength(ground.rooms.length);
    expect(html.match(/<g[^>]*data-x="/g)).toHaveLength(ground.devices.length);
    expect(html.match(/<line[^>]*data-d="/g)).toHaveLength(ground.doors.length * 2);
  });

  it("marks a door open when its contact sensor is on", () => {
    const html = renderFloor(ground, { ...base, state: { "binary_sensor.demo_front_door": st("on") } });
    expect(html).toMatch(/<line[^>]*data-d="0"[^>]*class="[^"]*\bopen\b/);
    expect(html).not.toMatch(/<line[^>]*data-d="1"[^>]*class="[^"]*\bopen\b/);
  });

  it("marks a cover door open when the cover is open", () => {
    const html = renderFloor(ground, { ...base, state: { "cover.demo_garage_door": st("open") } });
    expect(html).toMatch(/<line[^>]*data-d="2"[^>]*class="[^"]*cover-open/);
  });

  it("Diego, 2026-09-28: a window's or glass door's own cover is curtains, not a security state, so opening it never colours the opening — only a plain door's or sealed opening's cover (a shutter/garage opener) does", () => {
    const f = structuredClone(ground);
    f.doors[1].cover = "cover.demo_patio_curtain"; // door 1 is "glass"
    const glassOpen = renderFloor(f, { ...base, state: { "cover.demo_patio_curtain": st("open") } });
    expect(glassOpen).not.toMatch(/data-d="2"[^>]*cover-open/);
    expect(glassOpen).not.toContain("cover-open");
    // removing the fix (kind check) would make this fail: the same state on the existing garage door (kind "door") still colours it
    const garageOpen = renderFloor(ground, { ...base, state: { "cover.demo_garage_door": st("open") } });
    expect(garageOpen).toMatch(/<line[^>]*data-d="2"[^>]*class="[^"]*cover-open/);
  });

  it("Diego, 2026-09-28: an unlocked attached smart lock marks the door/window open, same as a triggered contact sensor", () => {
    const f = structuredClone(ground);
    f.doors[1].locks = ["lock.demo_patio_door"]; // door 1 is "glass"
    const unlocked = renderFloor(f, { ...base, state: { "lock.demo_patio_door": st("unlocked") } });
    expect(unlocked).toMatch(/<line[^>]*data-d="1"[^>]*class="[^"]*\bopen\b/);
    expect(unlocked.match(/<line class="door-alert"[^>]*>/g)).toHaveLength(1);
    const locked = renderFloor(f, { ...base, state: { "lock.demo_patio_door": st("locked") } });
    expect(locked).not.toMatch(/<line[^>]*data-d="1"[^>]*class="[^"]*\bopen\b/);
  });

  it("gives a light that is on the on class", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on") } });
    expect(html).toMatch(/<g[^>]*data-x="1"[^>]*class="dev dev-light on"/);
    expect(html).toMatch(/<g[^>]*data-x="2"[^>]*class="dev dev-switch off"/);
  });

  it("S2.2: a lit light's own rgb_color sets --fp-dev-fill on its device group, none of it comes from the layout's device colours", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { rgb_color: [255, 0, 0] } }) } });
    expect(html).toMatch(/data-x="1"[^>]*style="[^"]*--fp-dev-fill:rgb\(255,0,0\)/);
  });

  it("S72: a light with no colour option (or in brightness/onoff/white mode) ignores rgb_color, and whiteOnly forces pure white", () => {
    for (const attrs of [
      { rgb_color: [255, 0, 0], supported_color_modes: ["onoff"] },
      { rgb_color: [255, 0, 0], supported_color_modes: ["brightness"] },
      { rgb_color: [255, 0, 0], supported_color_modes: ["color_temp"] },
      { rgb_color: [255, 0, 0], supported_color_modes: ["rgb", "brightness"], color_mode: "brightness" },
    ]) {
      const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: attrs }) } });
      expect(html.match(/<g[^>]*data-x="1"[^>]*>/)![0]).not.toContain("--fp-dev-fill");
      expect(html).not.toContain("--fp-aura:rgb(255,0,0)");
    }
    const whiteFloor = { ...ground, devices: ground.devices.map((d, i) => (i === 1 ? { ...d, whiteOnly: true as const } : d)) };
    const whiteHtml = renderFloor(whiteFloor, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { rgb_color: [255, 0, 0], supported_color_modes: ["rgb"] } }) } });
    expect(whiteHtml).toMatch(/data-x="1"[^>]*style="[^"]*--fp-dev-fill:#fff/);
    expect(whiteHtml).toContain("--fp-aura:#fff");
  });

  it("S2.2: with no rgb_color the group carries no --fp-dev-fill, so the CSS var(--fp-on) fallback applies", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on") } });
    const group = html.match(/<g[^>]*data-x="1"[^>]*>/)![0];
    expect(group).not.toContain("--fp-dev-fill");
  });

  it("S2.2: a malformed rgb_color (untrusted state) sets no --fp-dev-fill instead of throwing", () => {
    const bad = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { rgb_color: [255, 0] } }) } });
    expect(bad.match(/<g[^>]*data-x="1"[^>]*>/)![0]).not.toContain("--fp-dev-fill");
    const bad2 = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { rgb_color: "red" } }) } });
    expect(bad2.match(/<g[^>]*data-x="1"[^>]*>/)![0]).not.toContain("--fp-dev-fill");
  });

  it("S2.2: brightness sets --fp-dev-opacity as brightness/255, floored at 0.35", () => {
    const full = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { brightness: 255 } }) } });
    expect(full).toMatch(/data-x="1"[^>]*style="[^"]*--fp-dev-opacity:1"/);
    const dim = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { brightness: 0 } }) } }); // 0/255 would be 0, floored to 0.35
    expect(dim).toMatch(/data-x="1"[^>]*style="[^"]*--fp-dev-opacity:0\.35"/);
    const low = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { brightness: 10 } }) } }); // 10/255 ~= 0.04, under the floor
    expect(low).toMatch(/data-x="1"[^>]*style="[^"]*--fp-dev-opacity:0\.35"/);
  });

  it("S2.2: no brightness attribute sets no --fp-dev-opacity, so full opacity applies through the cascade", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on") } });
    expect(html.match(/<g[^>]*data-x="1"[^>]*>/)![0]).not.toContain("--fp-dev-opacity");
  });

  it("S2.2: a light that is off gets neither --fp-dev-fill nor --fp-dev-opacity, even with rgb_color/brightness set", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("off", { attributes: { rgb_color: [255, 0, 0], brightness: 10 } }) } });
    const group = html.match(/<g[^>]*data-x="1"[^>]*>/)![0];
    expect(group).not.toContain("--fp-dev-fill");
    expect(group).not.toContain("--fp-dev-opacity");
  });

  it("marks unavailable and unknown entities, lights and switches too (S23.5; supersedes 2026-10-06, which drew them off)", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_living": st("unavailable"), "light.demo_kitchen": st("unknown"), "switch.demo_tv_plug": st("unavailable"), "camera.demo_hall": st("unavailable") } });
    expect(html).toMatch(/data-x="0"[^>]*class="dev dev-light bound unavailable"/);
    expect(html).toMatch(/data-x="1"[^>]*class="dev dev-light unavailable"/);
    expect(html).toMatch(/data-x="3"[^>]*class="dev dev-plug unavailable"/);
    expect(html).toMatch(/data-x="6"[^>]*class="dev dev-camera unavailable"/);
  });

  describe("aura clip: a lamp's light stays in its own room", () => {
    const on = { "light.demo_kitchen": st("on") };
    const clipOf = (html: string) => {
      const id = /<circle class="aura"[^>]*clip-path="url\(#([^)]+)\)"/.exec(html)?.[1];
      if (!id) return null;
      return new RegExp(`<clipPath id="${id}"><polygon points="([^"]+)"/></clipPath>`).exec(html)?.[1] ?? null;
    };

    it("clips a lit lamp's aura to the polygon of the room it hangs in", () => {
      // Kitchen light (650,200) is in the Kitchen room, [500,0] [800,0] [800,400] [500,400]; a 150 cm circle would spill into the Living room.
      expect(clipOf(renderFloor(ground, { ...base, state: on }))).toBe("500,0 800,0 800,400 500,400");
    });

    it("leaves the aura unclipped for a lamp outside every room", () => {
      const f = structuredClone(ground);
      f.devices[1] = { ...f.devices[1], x: 2000, y: 2000 } as typeof f.devices[number];
      const html = renderFloor(f, { ...base, state: on });
      expect(html).toMatch(/<circle class="aura" cx="2000" cy="2000" r="150" mask="url\(#fp-lamp-falloff\)"\/>/);
      expect(html).not.toContain('<clipPath id="fp-aura-'); // S21.1: the demo camera now has a clip of its own (fp-cone-), so the lamp's is named
    });

    it("clips to the smallest room that holds the lamp, not a bigger one around it", () => {
      const f = structuredClone(ground);
      f.rooms.push({ id: "closet", name: "Closet", area: 1, kind: "room", pts: [[600, 150], [700, 150], [700, 250], [600, 250]], wk: ["i", "i", "i", "i"] } as unknown as typeof f.rooms[number]);
      expect(clipOf(renderFloor(f, { ...base, state: on }))).toBe("600,150 700,150 700,250 600,250");
    });

    it("2.5D: the clip is lifted with the lamp, so it still lines up with the aura it cuts", () => {
      const html = renderFloor(ground, { ...base, view: "2.5d", state: on });
      const c = /<circle class="aura" cx="([-\d.]+)" cy="([-\d.]+)"/.exec(html)!;
      const t = /<clipPath id="fp-aura-[^"]+" transform="translate\(([-\d.]+) ([-\d.]+)\)">/.exec(html);
      expect(+c[2], "the aura is lifted").toBeLessThan(200);
      expect(t, "a lifted clip carries the lift").not.toBeNull();
      expect(+t![1]).toBeCloseTo(+c[1] - 650, 1); // the lift differs from the aura's by the lamp's plan position; 2 roundings can differ by 0.01
      expect(+t![2]).toBeCloseTo(+c[2] - 200, 1);
    });

    it("ignores a zone: a lamp in the Reading corner clips to the room under it", () => {
      const f = structuredClone(ground);
      f.devices[0] = { ...f.devices[0], x: 400, y: 80 } as typeof f.devices[number];
      expect(clipOf(renderFloor(f, { ...base, state: { "light.demo_living": st("on") } }))).toBe("0,0 500,0 500,400 0,400");
    });
  });

  describe("S2.8: a lit lamp casts an aura", () => {
    it("draws one circle.aura of radius 150 (S8.13: 1.5x the old 100) at a lit light's centre", () => {
      const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on") } });
      expect(html).toMatch(/<circle class="aura" cx="650" cy="200" r="150"(?: clip-path="url\(#[^)]+\)")? mask="url\(#fp-lamp-falloff\)"\/>/);
    });

    it("draws no aura for a light that is off, unavailable or unknown", () => {
      const off = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("off") } });
      expect(off).not.toContain('class="aura"');
      const unavailable = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("unavailable") } });
      expect(unavailable).not.toContain('class="aura"');
      const unknown = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("unknown") } });
      expect(unknown).not.toContain('class="aura"');
      const none = renderFloor(ground, base);
      expect(none).not.toContain('class="aura"');
    });

    it("a light with rgb_color sets --fp-aura on its own circle through style", () => {
      const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on", { attributes: { rgb_color: [255, 0, 0] } }) } });
      expect(html).toMatch(/<circle class="aura" cx="650" cy="200" r="150"(?: clip-path="url\(#[^)]+\)")? mask="url\(#fp-lamp-falloff\)" style="--fp-aura:rgb\(255,0,0\)"\/>/);
    });

    it("a light with no rgb_color carries no --fp-aura, so the default CSS variable applies", () => {
      const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on") } });
      expect(html).toMatch(/<circle class="aura" cx="650" cy="200" r="150"(?: clip-path="url\(#[^)]+\)")? mask="url\(#fp-lamp-falloff\)"\/>/);
      expect(html).not.toContain("--fp-aura");
    });

    it("a bound light's aura follows the switch's on state but keeps the default colour (no rgb_color on the light entity itself)", () => {
      const html = renderFloor(ground, { ...base, state: { "switch.demo_living_relay": st("on") } }); // light.demo_living itself missing from state
      expect(html).toMatch(/<circle class="aura" cx="250" cy="200" r="150"(?: clip-path="url\(#[^)]+\)")? mask="url\(#fp-lamp-falloff\)"\/>/);
    });

    it("every aura is drawn before every device group, so overlapping auras never hide an icon", () => {
      const html = renderFloor(ground, { ...base, state: { "light.demo_living": st("on"), "light.demo_kitchen": st("on") } });
      const auras = [...html.matchAll(/<circle class="aura"/g)].map((m) => m.index!);
      const groups = [...html.matchAll(/<g[^>]*data-x="/g)].map((m) => m.index!);
      expect(auras).toHaveLength(2);
      expect(Math.max(...auras)).toBeLessThan(Math.min(...groups));
    });

    it("the aura is drawn after the rooms", () => {
      const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on") } });
      const lastRoom = html.lastIndexOf('data-r="');
      const aura = html.indexOf('class="aura"');
      expect(lastRoom).toBeGreaterThan(-1);
      expect(aura).toBeGreaterThan(lastRoom);
    });

    it("the .aura rule reads --fp-aura at .55 (times the lamp's brightness, S23.4), blends by theme kind (S23.8) and never catches the pointer", () => {
      expect(FLOORPLAN_CSS).toMatch(/\.aura\{fill:var\(--fp-aura\);fill-opacity:calc\(\.55 \* var\(--fp-dev-opacity,1\)\);mix-blend-mode:var\(--fp-glow-blend,normal\);pointer-events:none\}/);
      expect(FLOORPLAN_CSS).toContain("--fp-aura:#f0c419");
    });
  });

  it("S2.6: room_glow tints only the room a lit light sits in, by point-in-polygon of its x,y", () => {
    // light-living (device 0) sits at 250,200, inside room 0 (Living); light-kitchen (device 1) is off.
    const html = renderFloor(ground, { ...base, roomGlow: true, state: { "light.demo_living": st("on") } });
    expect(html).toMatch(/<polygon data-r="0" class="[^"]*\bglow\b[^"]*"/);
    for (let i = 1; i < ground.rooms.length; i++) expect(html).not.toMatch(new RegExp(`<polygon data-r="${i}" class="[^"]*\\bglow\\b`));
  });

  it("S2.6: with room_glow off (the default), a lit light gives no room the glow class", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_living": st("on") } });
    expect(html).not.toMatch(/\bglow\b/);
  });

  it("S2.6: a bound light counts by its own boundClassOf result, on through the switch alone still glows its room", () => {
    // light-living (device 0, in room 0) is already bound to switch.demo_living_relay in the demo layout; the
    // light's own entity is missing from state entirely, only the switch is on.
    const html = renderFloor(ground, { ...base, roomGlow: true, state: { "switch.demo_living_relay": st("on") } });
    expect(html).toMatch(/<polygon data-r="0" class="[^"]*\bglow\b[^"]*"/);
  });

  it("S2.6 Break it: a light outside every room glows nothing and throws nothing, same for a non-finite coordinate", () => {
    const f = structuredClone(ground);
    f.devices.push({ id: "stray", type: "light", entity: "light.stray", x: 5000, y: 5000 });
    f.devices.push({ id: "nan", type: "light", entity: "light.nan", x: NaN, y: 10 });
    expect(() =>
      renderFloor(f, { ...base, roomGlow: true, state: { "light.stray": st("on"), "light.nan": st("on") } }),
    ).not.toThrow();
    const html = renderFloor(f, { ...base, roomGlow: true, state: { "light.stray": st("on"), "light.nan": st("on") } });
    expect(html).not.toMatch(/\bglow\b/);
  });

  it("fades motion from last_changed over `fade` seconds", () => {
    const html = renderFloor(ground, { ...base, state: { "binary_sensor.demo_hall_motion": st("on") } });
    expect(html).toMatch(/data-x="5"[^>]*style="[^"]*--fp-fade:0\.5/);
    const early = renderFloor(ground, { ...base, now: NOW - 3000, state: { "binary_sensor.demo_hall_motion": st("on") } });
    expect(early).toMatch(/data-x="5"[^>]*style="[^"]*--fp-fade:0\.8/);
    const late = renderFloor(ground, { ...base, now: NOW + 60000, state: { "binary_sensor.demo_hall_motion": st("on") } });
    expect(late).toMatch(/data-x="5"[^>]*style="[^"]*--fp-fade:0[;"]/);
  });

  it("does not let a fixed motion colour override the fade while on", () => {
    expect(FLOORPLAN_CSS).not.toMatch(/\.dev-motion\.on path/);
  });

  it("survives an unreadable last_changed", () => {
    const html = renderFloor(ground, { ...base, state: { "binary_sensor.demo_hall_motion": st("on", { last_changed: "not a date" }) } });
    expect(html).not.toContain("NaN");
  });

  it("skips a device with non-finite coordinates", () => {
    const f = structuredClone(ground) as any;
    f.devices[0].x = NaN;
    const html = renderFloor(f, base);
    expect(html).not.toContain("NaN");
    expect(html.match(/<g[^>]*data-x="/g)).toHaveLength(ground.devices.length - 1);
  });

  it("escapes kind and type so a hostile layout cannot inject markup", () => {
    const f = structuredClone(ground) as any;
    f.rooms[0].kind = '"><script>x</script>';
    f.doors[0].kind = '"><script>x</script>';
    f.devices[0].type = '"><script>x</script>';
    expect(renderFloor(f, base)).not.toContain("<script>");
  });

  it("draws a door with no name", () => {
    const f = structuredClone(ground) as any;
    delete f.doors[0].name;
    expect(renderFloor(f, base)).not.toContain("undefined");
  });

  it("gives an empty outline a default view box", () => {
    const f = structuredClone(ground) as any;
    f.outline = [];
    const v = viewBoxFor(f);
    expect([v.x, v.y, v.w, v.h].every(Number.isFinite)).toBe(true);
  });

  it("shows temperature and humidity as labels with units", () => {
    const html = renderFloor(ground, { ...base, state: { "sensor.demo_living_temperature": st("21.5", { attributes: { unit_of_measurement: "°C" } }) } });
    expect(html).toContain("21.5\u202F°C");
  });

  it("G9: a formatter passed in decides the sensor's text; a non-number still reads the dash", () => {
    const fmt = (e: string) => (e === "sensor.demo_living_temperature" ? "21.5 °C (fmt)" : undefined);
    const state = { "sensor.demo_living_temperature": st("21.456789", { attributes: { unit_of_measurement: "°C" } }) };
    expect(renderFloor(ground, { ...base, state, formatState: fmt })).toContain("21.5 °C (fmt)");
    expect(renderFloor(ground, { ...base, state })).toContain("21.456789\u202F°C");
    expect(renderFloor(ground, { ...base, state: { "sensor.demo_living_temperature": st("unknown") }, formatState: () => "Unknown (fmt)" })).not.toContain("(fmt)");
  });

  it("S2.5: shows a humidity label with its unit", () => {
    const f = { ...ground, devices: [{ id: "h", type: "humidity", entity: "sensor.demo_bathroom_humidity", x: 100, y: 100 }] } as unknown as typeof ground;
    const html = renderFloor(f, { ...base, state: { "sensor.demo_bathroom_humidity": st("48", { attributes: { unit_of_measurement: "%" } }) } });
    expect(html).toContain("48\u202F%");
  });

  it("shows a dash for an unknown sensor value", () => {
    const html = renderFloor(ground, { ...base, state: { "sensor.demo_living_temperature": st("unknown") } });
    expect(html).toMatch(/class="val"[^>]*>–</);
  });

  it("S2.5 Break it: an unavailable humidity sensor also shows a dash, not the raw word", () => {
    const f = { ...ground, devices: [{ id: "h", type: "humidity", entity: "sensor.demo_bathroom_humidity", x: 100, y: 100 }] } as unknown as typeof ground;
    const html = renderFloor(f, { ...base, state: { "sensor.demo_bathroom_humidity": st("unavailable") } });
    expect(html).toMatch(/class="val"[^>]*>–</);
    expect(html).not.toContain("unavailable<");
  });

  it("renders a device whose entity is missing from state as off, without error", () => {
    const html = renderFloor(ground, { ...base, state: {} });
    expect(html).toMatch(/data-x="0"[^>]*class="dev dev-light bound off"/);
    expect(html).toMatch(/data-x="1"[^>]*class="dev dev-light off"/);
  });

  it("draws editor handles only in editor mode", () => {
    expect(renderFloor(ground, base)).not.toContain("data-h=");
    expect(renderFloor(ground, { ...base, editor: true })).toContain("data-h=");
  });

  // S24.6: Layers replaced the type filter; tests/core/layers.test.ts has the rest.
  it("hides a layer's devices and keeps the selected one", () => {
    const all = renderFloor(ground, base).match(/<g[^>]*data-x="/g)?.length ?? 0;
    const lights = ground.devices.filter((d) => d.type === "light").length;
    expect(lights).toBeGreaterThan(1); // or keeping one proves nothing
    expect(renderFloor(ground, { ...base, hiddenLayers: ["lights"] }).match(/<g[^>]*data-x="/g)?.length ?? 0).toBe(all - lights);
    const html = renderFloor(ground, { ...base, hiddenLayers: ["lights"], selection: { t: "dev", i: 0 } });
    expect(html.match(/<g[^>]*data-x="/g)).toHaveLength(all - lights + 1);
  });

  it("escapes names", () => {
    const f = structuredClone(ground);
    f.devices[0].name = "<b>x</b>";
    expect(renderFloor(f, { ...base, showNames: true })).not.toContain("<b>x</b>");
  });

  it("uses no literal hex colours", () => {
    const html = renderFloor(ground, { ...base, editor: true, showNames: true, state: { "light.demo_living": st("on") } });
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("zones and water", () => {
  const html = renderFloor(ground, { scale: 0.5 }); // no editor: the card draws the same
  const zi = ground.rooms.findIndex((r) => r.kind === "zone"), wi = ground.rooms.findIndex((r) => r.kind === "water");

  it("the demo has a Reading corner zone (area reading) inside the living room and a water pond", () => {
    expect(zi).toBeGreaterThan(-1);
    expect(wi).toBeGreaterThan(-1);
    expect(ground.rooms[zi]).toMatchObject({ name: "Reading corner", area: "reading" });
    expect(ground.rooms[wi]).toMatchObject({ kind: "water", area: "" }); // water is scenery, not an HA area
    for (const p of ground.rooms[zi].pts) expect(p[0] >= 0 && p[0] <= 500 && p[1] >= 0 && p[1] <= 400).toBe(true);
  });
  it("draws every zone edge dotted (class nw zn), never solid, with no editor handles", () => {
    const edges = html.match(new RegExp(`<line class="[^"]*" data-e="r${zi}:\\d+"`, "g")) ?? [];
    expect(edges).toHaveLength(ground.rooms[zi].pts.length);
    // Opus review of Sprint 23, S4: zn marks a zone, so the faint dash and the missing halo stay off a room's boundary.
    for (const e of edges) expect(e).toContain('class="e nw zn"');
    expect(html).toMatch(new RegExp(`<line class="eh nw zn" x1=`));
    expect(html).not.toContain("data-h=");
  });
  it("draws a zone edge dotted even if its wk says wall", () => {
    const f = structuredClone(ground);
    f.rooms[zi].wk = f.rooms[zi].wk.map((): WallKind => "wall");
    expect(renderFloor(f, { scale: 0.5 })).toContain(`<line class="e nw zn" data-e="r${zi}:0"`);
  });
  it("the zone has no fill and a small name label; the water has class water and the --fp-water fill", () => {
    expect(html).toMatch(new RegExp(`<polygon data-r="${zi}" class="room room-zone"`));
    expect(FLOORPLAN_CSS).toMatch(/\.room-zone:not\(\[fill\]\)\{[^}]*fill:none\}/);
    expect(html).toMatch(new RegExp(`<polygon data-r="${wi}" class="[^"]*\\bwater\\b[^"]*"`));
    expect(FLOORPLAN_CSS).toMatch(/--fp-water:#[0-9a-f]{3,8}/i);
    expect(FLOORPLAN_CSS).toMatch(/\.room-water:not\(\[fill\]\)\{[^}]*fill:var\(--fp-water\)/);
    // Too wide at 20 (scale 0.5) for a 120 zone: shrunk until it fits inside it, padding and all (S23.3), never under 12 (6k).
    const size = Number(html.match(/<text class="lbl zone"[^>]*font-size="([\d.]+)"[^>]*>Reading corner<\/text>/)![1]);
    expect(size).toBeLessThan(14.29);
    expect(size).toBeGreaterThanOrEqual(12);
  });
  it("puts no literal colour in the zone and water markup", () => {
    const mine = html.split("\n").filter((l) => new RegExp(`data-(r="(${zi}|${wi})"|e="r(${zi}|${wi}):)`).test(l)).join("\n");
    expect(mine).not.toMatch(/#[0-9a-f]{3,8}|rgb\(|fill="|stroke="/i);
  });
  it("escapes the name, area-free label and kind of zone and water", () => {
    const f = structuredClone(ground);
    f.rooms[zi].name = '"><script>x</script>';
    f.rooms[wi].name = '"><script>y</script>';
    f.rooms[wi].kind = '"><script>z</script>' as never;
    const out = renderFloor(f, { scale: 1, editor: true });
    expect(out).not.toContain("<script>");
    expect(out).toContain("&quot;&gt;&lt;script&gt;x");
  });
  it("the editor adds handles for zone corners", () => {
    const out = renderFloor(ground, { scale: 1, editor: true });
    expect(out).toContain(`data-h="r${zi}:0"`);
  });
});

describe("S8.13: brighter alerts, wider light", () => {
  const dev = (type: string, entity: string, x = 400, y = 300) => ({ id: `${type}-x`, type, entity, x, y });
  const draw = (devices: unknown[], state: StateOverlay) => renderFloor({ ...structuredClone(ground), devices } as never, { ...base, state });
  const group = (html: string) => html.match(/<g data-x="0"[^>]*>.*?<\/g>/s)![0];

  it("a lit lamp's aura is 1.5 times the old 100 cm, and a camera's cone keeps 100", () => {
    expect(LIGHT_REACH).toBe(150);
    expect(DEVICE_REACH).toBe(100);
    expect(draw([dev("light", "light.l")], { "light.l": st("on") })).toMatch(/<circle class="aura" cx="400" cy="300" r="150"(?: clip-path="url\(#[^)]+\)")? mask="url\(#fp-lamp-falloff\)"\/>/);
  });

  it("a triggered motion or contact sensor carries a ping ring under its disc; idle, off, unavailable or another type do not", () => {
    for (const type of ["motion", "contact"]) {
      const on = group(draw([dev(type, "binary_sensor.s")], { "binary_sensor.s": st("on") }));
      expect(on, type).toMatch(/<circle class="ping" cx="12" cy="12" r="16"\/><circle class="halo"/);
      for (const s of ["off", "unavailable", "unknown"]) expect(group(draw([dev(type, "binary_sensor.s")], { "binary_sensor.s": st(s) })), `${type} ${s}`).not.toContain("ping");
      expect(group(draw([dev(type, "binary_sensor.s")], {})), `${type} no state`).not.toContain("ping");
    }
    for (const type of ["light", "plug", "switch", "person", "radar"]) expect(group(draw([dev(type, "x.y")], { "x.y": st("on") })), type).not.toContain("ping");
  });

  it("an open door draws a wide alert line under its own line; a closed one or a cover door does not", () => {
    const open = renderFloor(ground, { ...base, state: { "binary_sensor.demo_front_door": st("on") } });
    const alert = open.match(/<line class="door-alert"[^>]*>/g) ?? [];
    expect(alert).toHaveLength(1);
    const w = Number(open.match(/<line data-d="0" class="door door-[^"]*"[^>]*stroke-width="([\d.]+)"/)![1]);
    expect(Number(alert[0]!.match(/stroke-width="([\d.]+)"/)![1])).toBe(w + DOOR_ALERT_EXTRA);
    expect(open.indexOf('class="door-alert"')).toBeLessThan(open.indexOf('<line data-d="0" class="door '));
    expect(renderFloor(ground, base)).not.toContain("door-alert");
    expect(renderFloor(ground, { ...base, state: { "cover.demo_garage_door": st("open") } })).not.toContain("door-alert");
  });

  it("the wider aura draws under walls, doors, furniture and names, so it never tints an open door's red line", () => {
    const html = renderFloor(ground, { ...base, state: { "light.demo_kitchen": st("on"), "binary_sensor.demo_front_door": st("on") } });
    const aura = html.indexOf('class="aura"');
    for (const mark of ['class="eh', 'class="door-alert"', "data-d=", "data-f=", 'class="lbl"']) {
      const at = html.indexOf(mark);
      expect(at, mark).toBeGreaterThan(-1);
      expect(aura, mark).toBeLessThan(at);
    }
  });

  it("the alert rules: a ping pulses in the sensor's own colour, a triggered disc is stronger than any other on disc, the door alert is contact red, and none take the pointer", () => {
    expect(FLOORPLAN_CSS).toMatch(/\.ping\{[^}]*stroke:var\(--fp-dev\)[^}]*pointer-events:none[^}]*animation:fp-ping/);
    // S23.4: every on disc is solid now, so a triggered one is set apart by its outline ring and the ping, not by a harder fill
    expect(FLOORPLAN_CSS).toMatch(/\.dev-motion\.on \.halo,\.dev-contact\.on \.halo\{stroke:var\(--fp-outline\);stroke-width:2\}/);
    expect(FLOORPLAN_CSS).toMatch(/\.door-alert\{stroke:var\(--fp-open-door\);[^}]*stroke-linecap:butt;[^}]*pointer-events:none/);
    expect(FLOORPLAN_CSS).toMatch(/prefers-reduced-motion:reduce\)\{\.ping,\.door-alert,\.wave,\.siren-ring\{animation:none\}/);
  });
});

describe("S10.3: a triggered vibration sensor turns its door red, solid, same as an open contact", () => {
  // Two <line data-d="i"> share the attribute (the invisible door-hit twin, finding 3, and the visible line); this
  // helper skips the hit line and returns the visible one's own class list.
  const doorHtml = (html: string, i: number) => [...html.matchAll(new RegExp(`<line data-d="${i}" class="([^"]*)"`, "g"))].map((m) => m[1]).find((c) => c !== "door-hit") ?? "";

  it("a vibration sensor on gives the door .alarm, not .open; unavailable/unknown/off give neither", () => {
    const f = structuredClone(ground);
    f.doors[0].vibration = ["binary_sensor.demo_front_vibration"];
    for (const s of [st("on")]) {
      const html = renderFloor(f, { ...base, state: { "binary_sensor.demo_front_vibration": s } });
      const cls = doorHtml(html, 0);
      expect(cls).toMatch(/\balarm\b/);
      expect(cls).not.toMatch(/\bopen\b/);
    }
    for (const s of [st("off"), st("unavailable"), st("unknown")]) {
      const html = renderFloor(f, { ...base, state: { "binary_sensor.demo_front_vibration": s } });
      expect(doorHtml(html, 0)).not.toMatch(/\balarm\b/);
    }
    // no state reported at all: still nothing
    expect(doorHtml(renderFloor(f, base), 0)).not.toMatch(/\balarm\b/);
  });

  it("a contact sensor on still gives .open, not .alarm, when the door has no vibration sensor", () => {
    const html = renderFloor(ground, { ...base, state: { "binary_sensor.demo_front_door": st("on") } });
    const cls = doorHtml(html, 0);
    expect(cls).toMatch(/\bopen\b/);
    expect(cls).not.toMatch(/\balarm\b/);
  });

  it("both a contact and a vibration sensor on: the door carries both classes, dashed (open wins the dash, CSS pair in editor.spec.ts), and only one alert line", () => {
    const f = structuredClone(ground);
    f.doors[0].vibration = ["binary_sensor.demo_front_vibration"];
    const html = renderFloor(f, { ...base, state: { "binary_sensor.demo_front_door": st("on"), "binary_sensor.demo_front_vibration": st("on") } });
    const cls = doorHtml(html, 0);
    expect(cls).toMatch(/\bopen\b/);
    expect(cls).toMatch(/\balarm\b/);
    expect(html.match(/<line class="door-alert"[^>]*>/g) ?? []).toHaveLength(1);
  });

  it("a vibrating-only door still draws exactly one pulsing door-alert line, same width rule as an open one", () => {
    const f = structuredClone(ground);
    f.doors[0].vibration = ["binary_sensor.demo_front_vibration"];
    const html = renderFloor(f, { ...base, state: { "binary_sensor.demo_front_vibration": st("on") } });
    const alert = html.match(/<line class="door-alert"[^>]*>/g) ?? [];
    expect(alert).toHaveLength(1);
    const visible = [...html.matchAll(/<line data-d="0" class="([^"]*)"[^>]*stroke-width="([\d.]+)"/g)].find((m) => m[1] !== "door-hit")!;
    expect(Number(alert[0]!.match(/stroke-width="([\d.]+)"/)![1])).toBe(Number(visible[2]) + DOOR_ALERT_EXTRA);
  });

  it("a closed, non-vibrating door draws no door-alert line and carries neither class", () => {
    const f = structuredClone(ground);
    f.doors[0].vibration = ["binary_sensor.demo_front_vibration"];
    const html = renderFloor(f, base);
    expect(html).not.toContain("door-alert");
    const cls = doorHtml(html, 0);
    expect(cls).not.toMatch(/\balarm\b/);
    expect(cls).not.toMatch(/\bopen\b/);
  });

  it("several vibration sensors on the same door: any one of them on is enough (S4.24's rule extended to vibration)", () => {
    const f = structuredClone(ground);
    f.doors[0].vibration = ["binary_sensor.a", "binary_sensor.b"];
    const html = renderFloor(f, { ...base, state: { "binary_sensor.a": st("off"), "binary_sensor.b": st("on") } });
    expect(doorHtml(html, 0)).toMatch(/\balarm\b/);
  });
});

describe("S9.4: a speaker radiates while it plays", () => {
  const dev = (type: string, entity: string, x = 400, y = 300) => ({ id: `${type}-x`, type, entity, x, y });
  const draw = (devices: unknown[], state: StateOverlay) => renderFloor({ ...structuredClone(ground), devices } as never, { ...base, state });
  const group = (html: string) => html.match(/<g data-x="0"[^>]*>.*?<\/g>/s)![0];
  // Opus review finding 8: the two arcs used to be <path> semicircles under transform-box:fill-box, each scaling
  // about its own bbox centre — a semicircle's bbox is only half as tall as it is wide, so its centre sits on the
  // circle's own diameter line, not at (12,12) where the halo and ping are centred. A <circle> at r=16 always has
  // a square bbox centred on (cx,cy), so scaling it about "center" is automatically concentric with the halo,
  // whatever arc `stroke-dasharray` (with `pathLength="100"` so "50 50" always means "half the circumference,
  // half gap" regardless of r) leaves visible.
  const WAVE = /<circle class="wave" cx="12" cy="12" r="16"[^>]*\/><circle class="wave w2" cx="12" cy="12" r="16"[^>]*\/><circle class="halo"/;

  it("a playing speaker or media device draws two staggered arcs before the halo, each a circle centred on the halo's own centre", () => {
    for (const type of ["speaker", "media"]) {
      const on = group(draw([dev(type, "media_player.s")], { "media_player.s": st("playing") }));
      expect(on, type).toMatch(WAVE);
      expect((on.match(/class="wave/g) ?? []).length, type).toBe(2);
      // The two arcs are opposite each other on the ring, not drawn on top of one another (finding 8's own ask).
      const offsets = [...on.matchAll(/class="wave[^"]*"[^>]*stroke-dashoffset="([^"]*)"/g)].map((m) => m[1]);
      expect(offsets, type).toEqual(["0", "50"]);
    }
  });

  it("paused, idle, off, on (not playing), unavailable, unknown or no state draws no arcs", () => {
    for (const type of ["speaker", "media"]) {
      for (const s of ["paused", "idle", "off", "on", "unavailable", "unknown"]) {
        expect(group(draw([dev(type, "media_player.s")], { "media_player.s": st(s) })), `${type} ${s}`).not.toContain("wave");
      }
      expect(group(draw([dev(type, "media_player.s")], {})), `${type} no state`).not.toContain("wave");
    }
  });

  it("no other device type draws arcs even while its entity reports playing", () => {
    for (const type of ["light", "tv", "plug", "switch", "person", "camera"]) {
      expect(group(draw([dev(type, "x.y")], { "x.y": st("playing") })), type).not.toContain("wave");
    }
  });

  it("a playing speaker or media device carries the on class and its own accent colour, never the idle catch-all", () => {
    for (const type of ["speaker", "media"]) {
      const on = group(draw([dev(type, "media_player.s")], { "media_player.s": st("playing") }));
      expect(on, type).toContain(` ${type === "speaker" ? "dev-speaker" : "dev-media"} on"`);
    }
    expect(DEVICE_COLOURS.speaker).toBe("#2c7fb8");
  });

  it("the wave rule pulses from the sensor's own colour, staggered, and holds still under reduced motion", () => {
    expect(FLOORPLAN_CSS).toMatch(/\.wave\{[^}]*stroke:var\(--fp-dev\)[^}]*pointer-events:none[^}]*animation:fp-wave/);
    expect(FLOORPLAN_CSS).toMatch(/\.wave\.w2\{animation-delay:\.8s\}/);
    expect(FLOORPLAN_CSS).toMatch(/prefers-reduced-motion:reduce\)\{\.ping,\.door-alert,\.wave,\.siren-ring\{animation:none\}\.ping,\.wave\{transform:scale\(calc\(1 \+ \.5\*var\(--fp-fx,1\)\)\);opacity:\.6\}/);
  });

  // Opus review finding 8: the wave is now a <circle>, like .ping — so, like .ping, it needs no ".dev.on path.wave"
  // specificity repeat any more (CLAUDE.md finding 10's own guard from S9.4): ".dev.on path" only ever matches a
  // <path> element, so a bare ".wave{fill:none}" at (0,1,0) was never actually competing with it once the tag
  // changed. The repeat is gone; this test would fail if it crept back in as dead weight or, worse, wrong.
  it("the wave rule needs no .dev.on path.wave repeat any more: .wave is a <circle>, .dev.on path can never match it", () => {
    expect(FLOORPLAN_CSS).not.toContain(".dev.on path.wave");
  });
});

describe("S9.3: a TV is a fixed blue in every theme", () => {
  const themeBlock = (theme: string) => FLOORPLAN_CSS.match(new RegExp(`data-theme="${theme}"\\](?:\\[data-mode="dark"\\])?[^{]*\\{([^}]*)\\}`))?.[1];

  it("every theme's block defines --fp-dev-tv as the same blue, except solarized's own Solarized blue", () => {
    const want: Record<string, string> = {
      blueprint: "#2c7fb8", midnight: "#2c7fb8", light: "#2c7fb8", slate: "#2c7fb8", terminal: "#2c7fb8", solarized: "#268bd2",
    };
    for (const [theme, hex] of Object.entries(want)) expect(themeBlock(theme), theme).toContain(`--fp-dev-tv:${hex}`);
  });

  it("the ha theme (light and dark) inherits the same fixed blue from its light/midnight base, since it maps no device colours of its own", () => {
    const light = FLOORPLAN_CSS.match(/data-theme="ha"\][^[][^{]*\{([^}]*)\}/)?.[1];
    const dark = FLOORPLAN_CSS.match(/data-theme="ha"\]\[data-mode="dark"\][^{]*\{([^}]*)\}/)?.[1];
    expect(light).toContain("--fp-dev-tv:#2c7fb8");
    expect(dark).toContain("--fp-dev-tv:#2c7fb8");
  });

  it("Opus review finding 11: solarized's --fp-dev-speaker is its own blue, #268bd2, matching --fp-dev-tv, not the generic #2c7fb8", () => {
    expect(themeBlock("solarized")).toContain("--fp-dev-speaker:#268bd2");
  });
});

describe("viewBoxFor", () => {
  it("wraps the outline with padding", () => {
    // S8.13: the demo ground floor's camera sits at 20,580, so its 100 cm cone widens the left and bottom past the
    // plain 60 cm pad; its lamps (250,200 and 650,200) reach 150 cm and stay inside the pad, so nothing else moves.
    // 0.12.14: the box is now 1040x750, not 940x740 — the garden and its pond (a `structuralPoints` fixture,
    // read: `viewBoxFor`'s own comment) sit outside the outline, to the right and below, so they widen the plain
    // pad on those sides even with no device near them.
    expect(viewBoxFor(ground, 60)).toEqual({ x: -80, y: -60, w: 1040, h: 750 });
  });
  it("defaults to 60 cm of padding, widened where a light or camera reaches past it", () => {
    expect(viewBoxFor(ground).x).toBe(-80);
  });

  it("S5.7: keeps the plain padding exactly when nothing on the floor reaches further", () => {
    const f = structuredClone(ground);
    f.devices = [];
    // 0.12.14: 1020x750, not 920x720 — the garden and pond widen the box on their own, with no device involved.
    expect(viewBoxFor(f, 60)).toEqual({ x: -60, y: -60, w: 1020, h: 750 });
  });

  it("S5.7: widens the padding so a lamp's aura, 20 cm inside the right wall, is never clipped", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", x: 780, y: 300 }];
    const v = viewBoxFor(f, 60);
    expect(v.x + v.w).toBeGreaterThanOrEqual(780 + LIGHT_REACH);
  });

  it("S5.7: widens the padding so a camera's cone, 20 cm inside the top wall, is never clipped", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "c1", type: "camera", entity: "camera.x", x: 400, y: 20 }];
    const v = viewBoxFor(f, 60);
    expect(v.y).toBeLessThanOrEqual(20 - DEVICE_REACH);
  });

  it("S8.13: pads only where a reach passes the plain pad: a lamp in the middle of the plan widens nothing", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", x: 400, y: 300 }];
    // 0.12.14: 1020x750 — the garden and pond's own base box (see "S5.7: keeps the plain padding" above), untouched.
    expect(viewBoxFor(f, 60)).toEqual({ x: -60, y: -60, w: 1020, h: 750 });
  });

  it("S8.13: a lamp by the left wall widens only the left side, by its whole 150 cm aura", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", x: 20, y: 300 }];
    // 0.12.14: 1090x750 — the same 70 cm the lamp always added to the left, on top of the wider 1020x750 base.
    expect(viewBoxFor(f, 60)).toEqual({ x: -130, y: -60, w: 1090, h: 750 });
  });

  it("S8.13: a turned plan pads the turned lamp, not the unturned one", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", x: 20, y: 300 }];
    const pivot: [number, number] = [400, 300];
    const v = viewBoxFor(f, 60, { deg: 90, pivot });
    const [lx, ly] = rotateAbout([20, 300], 90, pivot);
    expect(v.y).toBeLessThanOrEqual(ly - LIGHT_REACH);
    expect(v.x).toBeLessThanOrEqual(lx - 60);
  });

  it("S8.13 review: a light placed by a and b pads around the same centre its aura is drawn at", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", a: [10, 300], b: [30, 300] }] as never;
    expect(viewBoxFor(f, 60).x).toBeLessThanOrEqual(20 - LIGHT_REACH);
  });

  it("S8.13 review: a stray lamp far outside the plan does not shrink the house; it stays off view, as before", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", x: 1e6, y: 300 }];
    // 0.12.14: still the plain 1020x750 base — a stray device is excluded from `structuralPoints` (its own
    // comment) exactly as it was excluded from the outline before this fix, so it cannot balloon the view either.
    expect(viewBoxFor(f, 60)).toEqual({ x: -60, y: -60, w: 1020, h: 750 });
  });

  it("S5.7 break it: a light exactly on the wall, or the plan's only device, still gives a finite box with the whole circle inside", () => {
    const f = structuredClone(ground);
    f.devices = [{ id: "l1", type: "light", entity: "light.x", x: 800, y: 300 }];
    const v = viewBoxFor(f, 60);
    expect(Number.isFinite(v.x) && Number.isFinite(v.w) && Number.isFinite(v.y) && Number.isFinite(v.h)).toBe(true);
    expect(v.x + v.w).toBeGreaterThanOrEqual(800 + LIGHT_REACH);
    expect(v.x).toBeLessThanOrEqual(800 - LIGHT_REACH);
  });
});

describe("bound light", () => {
  const f = structuredClone(ground);
  const L1 = "light.demo_living", S1 = "switch.demo_living_relay";
  const g = (state: StateOverlay | undefined, floor = f) =>
    renderFloor(floor, { ...base, state }).match(/<g[^>]*data-x="\d+"[^>]*class="dev dev-light[^"]*"[^>]*>[^]*?<\/g>/g)!.find((s) => s.includes("Living"))!;
  const cls = (s: string) => /class="([^"]*)"/.exec(s)![1];

  it("uses the class token bound and shows both names in the title", () => {
    const html = g({});
    expect(cls(html)).toBe("dev dev-light bound off");
    expect(html).toContain("<title>light: Living light + switch.demo_living_relay</title>");
  });
  it("is on when the light is on and the switch is off", () => {
    expect(cls(g({ [L1]: st("on"), [S1]: st("off") }))).toBe("dev dev-light bound on");
  });
  it("is on when the light is off and the switch is on", () => {
    expect(cls(g({ [L1]: st("off"), [S1]: st("on") }))).toBe("dev dev-light bound on");
  });
  it("is off when both are off", () => {
    expect(cls(g({ [L1]: st("off"), [S1]: st("off") }))).toBe("dev dev-light bound off");
  });
  it("is unavailable when every present state is unavailable or unknown, else what the live one says (S23.5)", () => {
    expect(cls(g({ [L1]: st("unavailable"), [S1]: st("unknown") }))).toBe("dev dev-light bound unavailable");
    expect(cls(g({ [L1]: st("unavailable") }))).toBe("dev dev-light bound unavailable");
    expect(cls(g({ [L1]: st("unavailable"), [S1]: st("on") }))).toBe("dev dev-light bound on");
    expect(cls(g({ [L1]: st("unavailable"), [S1]: st("off") }))).toBe("dev dev-light bound off");
  });
  it("uses the one state that is present", () => {
    expect(cls(g({ [S1]: st("on") }))).toBe("dev dev-light bound on");
    expect(cls(g({ [L1]: st("on") }))).toBe("dev dev-light bound on");
  });
  it("escapes a hostile bound value", () => {
    const h = structuredClone(f);
    const d = h.devices.find((x) => x.id === "light-living") as any;
    d.bound = '<img src=x onerror=alert(1)>."';
    d.name = '"><b>';
    const html = renderFloor(h, { ...base, state: {} });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
  });
  it("leaves an unbound light unchanged", () => {
    const u = structuredClone(f);
    delete (u.devices.find((x) => x.id === "light-living") as any).bound;
    const html = renderFloor(u, { ...base, state: { [L1]: st("on") } });
    expect(html).toContain('class="dev dev-light on"');
    expect(html).toContain("<title>light: Living light</title>");
    expect(html).not.toContain("bound");
  });
  it("names the bound entity by friendly_name when known, else by its id", () => {
    expect(g({ [S1]: st("off", { attributes: { friendly_name: "Relay <1>" } }) })).toContain("<title>light: Living light + Relay &lt;1&gt;</title>");
  });
});

describe("zone paint order", () => {
  it("draws a zone polygon after the rooms even when it comes first in the array", () => {
    const f = structuredClone(ground);
    const zi = f.rooms.findIndex((r) => r.kind === "zone");
    f.rooms.unshift(...f.rooms.splice(zi, 1));
    const html = renderFloor(f, { scale: 0.5 });
    const at = (i: number) => html.indexOf(`<polygon data-r="${i}"`);
    expect(at(0)).toBeGreaterThan(at(1));
    expect(at(0)).toBeGreaterThan(at(2));
    expect(at(0)).toBeGreaterThan(at(3));
    expect(at(0)).toBeGreaterThan(-1);
  });
});

describe("nested room paint order", () => {
  const sq = (x: number, y: number, w: number): Pt[] => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]];
  const lay = (rooms: { name: string; pts: Pt[] }[]) => {
    const f = structuredClone(ground);
    f.rooms = rooms.map((r) => ({ kind: "garden" as RoomKind, ...r })) as unknown as typeof f.rooms;
    f.devices = []; f.stairs = []; f.furniture = []; f.walls = [];
    return f;
  };
  const at = (html: string, i: number) => html.indexOf(`<polygon data-r="${i}"`);

  it("paints a room inside a bigger one after it, even when it comes first in the array", () => {
    const html = renderFloor(lay([{ name: "House", pts: sq(100, 100, 100) }, { name: "Garden", pts: sq(0, 0, 400) }]), { scale: 0.5 });
    expect(at(html, 0)).toBeGreaterThan(at(html, 1));
    expect(at(html, 1)).toBeGreaterThan(-1);
  });
  it("keeps array order for rooms that are not nested, and for the already right order", () => {
    const side = renderFloor(lay([{ name: "A", pts: sq(0, 0, 100) }, { name: "B", pts: sq(200, 0, 100) }]), { scale: 0.5 });
    expect(at(side, 0)).toBeLessThan(at(side, 1));
    const ok = renderFloor(lay([{ name: "Garden", pts: sq(0, 0, 400) }, { name: "House", pts: sq(100, 100, 100) }]), { scale: 0.5 });
    expect(at(ok, 0)).toBeLessThan(at(ok, 1));
  });
  it("orders three levels by nesting, and a degenerate polygon does not throw", () => {
    const f = lay([{ name: "Pond", pts: sq(120, 120, 20) }, { name: "House", pts: sq(100, 100, 100) }, { name: "Garden", pts: sq(0, 0, 400) }]);
    const html = renderFloor(f, { scale: 0.5 });
    expect(at(html, 2)).toBeLessThan(at(html, 1));
    expect(at(html, 1)).toBeLessThan(at(html, 0));
    f.rooms[1].pts = [[100, 100], [200, 100]]; // a degenerate ring: no area, so it is never a parent or a child
    expect(() => renderFloor(f, { scale: 0.5 })).not.toThrow();
  });
});

describe("wall kinds", () => {
  const kinds = ["wall", "boundary", "external", "fence", "edge"] as const;
  const withWalls = () => {
    const f = structuredClone(ground);
    f.walls = kinds.map((kind, i) => ({ id: `w${i}`, a: [0, 500 + i * 20] as [number, number], b: [100, 500 + i * 20] as [number, number], kind }));
    return f;
  };
  const line = (html: string, i: number) => html.match(new RegExp(`<line class="([^"]*)" data-w="${i}"`))?.[1];

  it("gives each free wall the class of its kind; wall and boundary keep e and e nw", () => {
    const html = renderFloor(withWalls(), base);
    expect(kinds.map((_, i) => line(html, i))).toEqual(["e", "e nw", "e external", "e fence", "e edge"]);
  });
  it("styles the new kinds through --fp-wall-* variables that have defaults, and the markup holds no colour", () => {
    for (const k of ["external", "fence", "edge"]) {
      expect(FLOORPLAN_CSS).toMatch(new RegExp(`--fp-wall-${k}:#[0-9a-f]{3,8}`, "i"));
      expect(FLOORPLAN_CSS).toMatch(new RegExp(`\\.e\\.${k}\\{[^}]*stroke:var\\(--fp-wall-${k}\\)`));
    }
    expect(FLOORPLAN_CSS).toMatch(/\.e\.external\{[^}]*stroke-width:(\d+(\.\d+)?)/);
    expect(FLOORPLAN_CSS).toMatch(/\.e\.fence\{[^}]*stroke-dasharray:\d+ \d+ \d+ \d+/); // dash-dot
    const walls = renderFloor(withWalls(), base).split("\n").filter((l) => l.includes("data-w=")).join("\n");
    expect(walls).not.toMatch(/#[0-9a-f]{3,8}|rgb\(|stroke="|style=/i);
  });
  it("the external wall is thicker than a wall, the fence is thinner", () => {
    const w = (k: string) => +(FLOORPLAN_CSS.match(new RegExp(`\\.e\\.${k}\\{[^}]*stroke-width:([\\d.]+)`))?.[1] ?? NaN);
    const wall = +(FLOORPLAN_CSS.match(/\.e\{[^}]*stroke-width:([\d.]+)/)?.[1] ?? NaN);
    expect(w("external")).toBeGreaterThan(wall);
    expect(w("fence")).toBeLessThan(wall);
    expect(w("edge")).toBeLessThan(wall);
  });
  it("escapes a kind that skipped validation", () => {
    const f = withWalls();
    (f.walls[0] as any).kind = '"><script>alert(1)</script>';
    const html = renderFloor(f, base);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  // S8.9 part 1 (Opus review finding 17: an enumeration is a list of decisions, not a default). A plain internal wall
  // and the external wall got thicker (10 / 20 cm); boundary (drawn "nw"), fence and edge are unaffected (1.5 cm,
  // same as before) — pinning every kind here means a future kind fails until someone writes down its own thickness,
  // the same guard the review asked for on DEVICE_TYPES/RoomKind.
  it("S8.9: pins every WallKind's own line thickness", () => {
    // A boundary between rooms stays 1.5 cm. The 1 px hairline of S23.7 is a zone's alone (class zn; Opus review of Sprint 23, S4).
    const THICKNESS: Record<(typeof kinds)[number], number> = { wall: 10, boundary: 1.5, external: 20, fence: 1.5, edge: 1.5 };
    const html = renderFloor(withWalls(), base);
    kinds.forEach((k, i) => {
      const cls = line(html, i)!; // "e", "e nw", "e external", "e fence", "e edge"
      const w = +(FLOORPLAN_CSS.match(new RegExp(`\\.${cls.split(" ").join("\\.")}\\{[^}]*stroke-width:([\\d.]+)`))?.[1] ?? NaN);
      expect(w, k).toBe(THICKNESS[k]);
    });
  });
  it("S8.9: each wall's white halo (.eh) stays 2 cm wider than the wall itself, for both the plain and the external width", () => {
    const wall = +(FLOORPLAN_CSS.match(/\.e\{[^}]*stroke-width:([\d.]+)/)?.[1] ?? NaN);
    const ext = +(FLOORPLAN_CSS.match(/\.e\.external\{[^}]*stroke-width:([\d.]+)/)?.[1] ?? NaN);
    const halo = +(FLOORPLAN_CSS.match(/\.eh\{[^}]*stroke-width:([\d.]+)/)?.[1] ?? NaN);
    const haloExt = +(FLOORPLAN_CSS.match(/\.eh\.external\{[^}]*stroke-width:([\d.]+)/)?.[1] ?? NaN);
    expect(halo - wall).toBe(2);
    expect(haloExt - ext).toBe(2);
  });
});

describe("S8.9 part 2: a door or window takes the thickness of the wall it sits on", () => {
  // A tiny, walls-only floor (empty outline: renderFloor draws nothing for it, and it sits far enough from
  // nothing to ever tie with a real wall) so the wall a door snaps to is never ambiguous.
  const floor = () => ({
    title: "T", outline: [], rooms: [], stairs: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [],
    walls: [
      { id: "wi", a: [0, 0], b: [200, 0], kind: "wall" },
      { id: "we", a: [0, 200], b: [200, 200], kind: "external" },
    ],
    doors: [
      { id: "di", name: "Internal door", kind: "door", a: [50, 0], b: [140, 0] },
      { id: "de", name: "External door", kind: "door", a: [50, 200], b: [140, 200] },
    ],
  } as unknown as typeof ground);
  const widthOf = (html: string, i: number) => +(html.match(new RegExp(`data-d="${i}" class="door door-[^"]*"[^>]*stroke-width="(\\d+)"`))?.[1] ?? NaN);

  it("renders at 10 on an internal wall, at 20 on an external one", () => {
    const html = renderFloor(floor(), base);
    expect(widthOf(html, 0)).toBe(10);
    expect(widthOf(html, 1)).toBe(20);
  });
  it("a door on no wall at all is a plain internal one (10)", () => {
    const f = floor();
    f.walls = [];
    const html = renderFloor(f, base);
    expect(widthOf(html, 0)).toBe(10);
    expect(widthOf(html, 1)).toBe(10);
  });
  it("keeps the old fixed 22 cm click target regardless (finding 3): an invisible, same-position door-hit twin", () => {
    const html = renderFloor(floor(), base);
    for (const i of [0, 1]) {
      expect(html).toMatch(new RegExp(`<line data-d="${i}" class="door-hit" x1="[^"]+" y1="[^"]+" x2="[^"]+" y2="[^"]+" stroke-width="22"/>`));
    }
    // Opus review: door-hit is the draggable click target, but nothing said so to the pointer.
    expect(FLOORPLAN_CSS).toMatch(/\.door-hit\{stroke:transparent;pointer-events:stroke;cursor:move\}/);
  });
  it("a selected door/window is 8 cm wider than its own thickness on either kind of wall", () => {
    const html = renderFloor(floor(), { ...base, selection: { t: "door", i: 0 } });
    expect(widthOf(html, 0)).toBe(18); // 10 + 8
    const html2 = renderFloor(floor(), { ...base, selection: { t: "door", i: 1 } });
    expect(widthOf(html2, 1)).toBe(28); // 20 + 8
  });
});

describe("S8.9 defect 4 (Opus review): the widest coincident edge wins, not whichever nearestEdge kept on a tie", () => {
  const widthOf = (html: string, i: number) => +(html.match(new RegExp(`data-d="${i}" class="door door-[^"]*"[^>]*stroke-width="(\\d+)"`))?.[1] ?? NaN);
  const openingWidthOf = (html: string) => +(html.match(/class="opening"[^>]*stroke-width="(\d+)"/)?.[1] ?? NaN);

  it("an outline edge set to none, exactly under a room edge set to external, renders at 20 (the widest, not the first)", () => {
    // nearestEdge visits the outline before any room (polys() order), so on an exact-distance tie it used to keep
    // "none" (the outline) and miss the room's "external" sitting on the very same segment.
    const f = {
      title: "T", outline: [[0, 0], [200, 0], [200, 100], [0, 100]], owk: ["none", "wall", "wall", "wall"],
      rooms: [{ id: "r1", name: "R", area: "", kind: "room", pts: [[0, 0], [200, 0], [200, 50], [0, 50]], wk: ["external", "wall", "wall", "wall"] }],
      walls: [], doors: [{ id: "d0", name: "Door", kind: "door", a: [50, 0], b: [140, 0] }],
      stairs: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [],
    } as unknown as typeof ground;
    expect(widthOf(renderFloor(f, base), 0)).toBe(20);
  });

  it("two rooms sharing one edge, one wall and one external, renders at 20 (the widest of the two)", () => {
    const f = {
      title: "T", outline: [], rooms: [
        { id: "r1", name: "R1", area: "", kind: "room", pts: [[0, 0], [200, 0], [200, 100], [0, 100]], wk: ["wall", "wall", "wall", "wall"] },
        { id: "r2", name: "R2", area: "", kind: "room", pts: [[0, 0], [200, 0], [200, -100], [0, -100]], wk: ["external", "wall", "wall", "wall"] },
      ],
      walls: [], doors: [{ id: "d0", name: "Door", kind: "door", a: [50, 0], b: [140, 0] }],
      stairs: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [],
    } as unknown as typeof ground;
    expect(widthOf(renderFloor(f, base), 0)).toBe(20);
  });

  it("an outline external edge at y=0 and a room's own (thinner) edge at y=1 both count: a door drawn on the room's edge still renders at 20", () => {
    // The door sits exactly on the room's own wall (y=1, kind wall, distance 0) -- nearestEdge alone would have
    // returned "wall" (10). The outline's external edge one cm away is the same physical wall, drawn wider.
    const f = {
      title: "T", outline: [[0, 0], [200, 0], [200, 100], [0, 100]], owk: ["external", "wall", "wall", "wall"],
      rooms: [{ id: "r1", name: "R", area: "", kind: "room", pts: [[0, 1], [200, 1], [200, 50], [0, 50]], wk: ["wall", "wall", "wall", "wall"] }],
      walls: [], doors: [{ id: "d0", name: "Door", kind: "door", a: [50, 1], b: [140, 1] }],
      stairs: [], openings: [], extras: [], devices: [], furniture: [], unlinked: [],
    } as unknown as typeof ground;
    expect(widthOf(renderFloor(f, base), 0)).toBe(20);
  });

  it("an opening on an external wall renders at 24 (20 + OPENING_EXTRA), even with a narrower edge tied on distance", () => {
    // Same tie as the first test (outline "none" under a room's "external", exact same segment), but with an
    // opening instead of a door: the old tie-break kept the outline ("none", width 10, +2 = 12).
    // Opus review of S8.11 (2026-09-26): OPENING_EXTRA widened from 2 to WALL_HALO_EXTRA + 2 (4), so 20 + 4 = 24.
    const f = {
      title: "T", outline: [[0, 0], [200, 0], [200, 100], [0, 100]], owk: ["none", "wall", "wall", "wall"],
      rooms: [{ id: "r1", name: "R", area: "", kind: "room", pts: [[0, 0], [200, 0], [200, 50], [0, 50]], wk: ["external", "wall", "wall", "wall"] }],
      walls: [], doors: [], stairs: [], extras: [], devices: [], furniture: [], unlinked: [],
      openings: [{ id: "o0", a: [50, 0], b: [140, 0] }],
    } as unknown as typeof ground;
    expect(openingWidthOf(renderFloor(f, base))).toBe(24);
  });
});

describe("S8.11: an opening is a real hole, cut from the wall layer with a <mask>", () => {
  const withOpening = () => {
    const f = structuredClone(ground);
    f.openings.push({ id: "o1", a: [100, 400], b: [200, 400] });
    return f;
  };
  /** The id a `<g mask="url(#...)">` names, or undefined when there is none. */
  const wallGroupMaskId = (html: string) => html.match(/<g mask="url\(#([^")]+)\)">/)?.[1];
  /** The `<mask id="...">...</mask>` block that id names, or undefined. */
  const maskBlock = (html: string, id: string) => html.match(new RegExp(`<mask id="${id}"[^>]*>([\\s\\S]*?)</mask>`))?.[1];

  it("a floor with an opening wraps its wall lines in a <g mask> naming a <mask> with one black cut per opening", () => {
    const f = withOpening();
    f.openings.push({ id: "o2", a: [500, 0], b: [600, 0] }); // two openings now
    const html = renderFloor(f, base);
    const id = wallGroupMaskId(html);
    expect(id, html).toBeTruthy();
    const block = maskBlock(html, id!);
    expect(block, html).toBeTruthy();
    // A full-cover base (so untouched wall pixels stay visible) plus one black cut line per opening, and (S23.7) per
    // door or window drawn as a plan symbol: every door kind but sealed.
    expect(block).toMatch(/fill="white"/);
    expect([...block!.matchAll(/<line[^>]*stroke="black"[^>]*\/>/g)]).toHaveLength(f.openings.length + f.doors.filter((d) => d.kind !== "sealed").length);
  });

  it("every wall halo and stroke line (.eh/.e), including the external outline, sits inside the masked group", () => {
    const html = renderFloor(withOpening(), base);
    const id = wallGroupMaskId(html);
    const groupStart = html.indexOf(`<g mask="url(#${id})">`);
    const groupEnd = html.indexOf("</g>", groupStart);
    const group = html.slice(groupStart, groupEnd);
    expect(group).toContain('class="eh external"'); // the house perimeter
    expect(group).toContain('class="e external"');
    expect([...group.matchAll(/class="eh/g)].length).toBeGreaterThan(0);
    expect([...group.matchAll(/class="e /g)].length).toBeGreaterThan(0);
  });

  it("a floor with no openings draws its walls with no mask at all", () => {
    const html = renderFloor({ ...ground, doors: [] }, base); // no openings, and (S23.7) no doors, which cut the wall too
    expect(wallGroupMaskId(html)).toBeUndefined();
    expect(html).not.toContain("<mask");
  });

  it("the same floor rendered twice (two card instances showing one dashboard) mints the identical mask id and safely shares one <mask>, like two cards sharing one texture <pattern>", () => {
    const f = withOpening();
    const id1 = wallGroupMaskId(renderFloor(f, base));
    const id2 = wallGroupMaskId(renderFloor(f, base)); // a second, independent render of the very same floor
    expect(id1).toBeTruthy();
    expect(id1).toBe(id2);
  });

  it("two floors whose openings actually differ mint different mask ids, so one never references the other's cut", () => {
    const f1 = withOpening();
    const f2 = withOpening();
    f2.openings[f2.openings.length - 1].b = [300, 400]; // a different gap: same count, different geometry
    const id1 = wallGroupMaskId(renderFloor(f1, base));
    const id2 = wallGroupMaskId(renderFloor(f2, base));
    expect(id1).toBeTruthy();
    expect(id2).toBeTruthy();
    expect(id1).not.toBe(id2);
  });

  it("the cut's own stroke-width matches the opening's own erase-line width (the widest wall or halo it crosses)", () => {
    // A plain internal wall: 10 + OPENING_EXTRA = 14 (Opus review of S8.11, 2026-09-26: widened from +2 to +4),
    // same as the opening's own line.
    const f = withOpening();
    const html = renderFloor(f, base);
    const id = wallGroupMaskId(html)!;
    const block = maskBlock(html, id)!;
    expect(block).toMatch(/stroke="black" stroke-width="14"/);
  });
});

describe("renderFloor never throws on a layout that skipped validate (review S1.5, finding 5)", () => {
  for (const bad of [5, { a: 1 }, ["x", 2], null, undefined, true]) {
    it(`name and title fields = ${JSON.stringify(bad)}`, () => {
      const f: any = structuredClone(ground);
      f.rooms[0].name = bad; f.rooms[3].name = bad;
      f.stairs[0].name = bad; f.doors[0].name = bad; f.devices[0].name = bad;
      f.extras.push({ id: "x1", name: bad, a: [0, 0], b: [50, 50] });
      expect(() => renderFloor(f, { ...base, showNames: true })).not.toThrow();
    });
  }
  it("shows an object name as text, not markup", () => {
    const f: any = structuredClone(ground);
    f.extras.push({ id: "x1", name: ["<b>"], a: [0, 0], b: [50, 50] });
    const html = renderFloor(f, base);
    expect(html).toContain("&lt;b&gt;");
    expect(html).not.toContain("<b>");
  });
});

describe("garden and pavement (S1.14)", () => {
  it("draws room-garden and room-pavement, each with its own colour variable", () => {
    const html = renderFloor(ground, base);
    expect(html).toContain('class="room room-garden"');
    expect(html).toContain('class="room room-pavement"');
    expect(FLOORPLAN_CSS).toMatch(/\.room-garden:not\(\[fill\]\)\{[^}]*--fp-room-fill:var\(--fp-garden\)[^}]*\}/);
    expect(FLOORPLAN_CSS).toMatch(/\.room-terrace:not\(\[fill\]\)\{[^}]*--fp-room-fill:var\(--fp-terrace\)[^}]*\}/);
    expect(FLOORPLAN_CSS).toMatch(/\.room-pavement:not\(\[fill\]\)\{[^}]*--fp-room-fill:var\(--fp-pavement\)[^}]*\}/);
    expect(FLOORPLAN_CSS).not.toContain("--fp-outdoor");
    for (const [v, c] of [["garden", "#9db98a"], ["terrace", "#cdb094"], ["pavement", "#c9c6bf"]]) expect(FLOORPLAN_CSS).toContain(`--fp-${v}:${c}`);
  });
});

describe("fill is hatched (S1.15)", () => {
  const withFill = (n: number) => {
    const f = structuredClone(ground);
    for (let i = 0; i < n; i++) f.rooms.push({ id: `fill${i}`, name: `F${i}`, area: "", kind: "fill", pts: [[0, 0], [50, 0], [50, 50]], wk: ["wall", "wall", "wall"] });
    return f;
  };
  it("emits the hatch pattern first, once, and the class points at it", () => {
    const html = renderFloor(withFill(1), base);
    expect(html.startsWith('<defs><pattern id="fp-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">')).toBe(true);
    expect(html.match(/<defs>/g)).toHaveLength(1);
    expect(html).toContain('<rect width="12" height="12" fill="var(--fp-fill)"/>');
    expect(html).toContain('stroke="var(--fp-fill-line)"');
    expect(html).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(FLOORPLAN_CSS).toMatch(/\.room-fill\{[^}]*fill:url\(#fp-hatch\)\}/);
    expect(FLOORPLAN_CSS).toContain("--fp-fill:#c4c0b8");
    expect(FLOORPLAN_CSS).toContain("--fp-fill-line:#9a958b");
  });
  it("emits no defs on a floor without a fill room", () => {
    expect(renderFloor({ ...ground, doors: [] }, base)).not.toContain("<defs>"); // S23.7: a door's wall cut is a defs of its own
  });
  it("two fill rooms still emit one defs", () => {
    expect(renderFloor(withFill(2), base).match(/<defs>/g)).toHaveLength(1);
  });
});

describe("room colour (S1.16)", () => {
  it("puts fill on that polygon only, and leaves the class", () => {
    const f = structuredClone(ground);
    f.rooms[1].color = "#aabbcc";
    const html = renderFloor(f, base);
    expect(html.match(/<polygon data-r="\d+"[^>]* fill="#aabbcc"/g)).toHaveLength(1);
    expect(html).toContain('<polygon data-r="1" class="room room-room" fill="#aabbcc"');
    expect(html.match(/ fill="#aabbcc"/g)).toHaveLength(1);
  });
  it("wins over the class colour rules, except that fill keeps its hatch", () => {
    for (const k of ["garden", "pavement", "terrace", "water", "zone"])
      expect(FLOORPLAN_CSS).toMatch(new RegExp(`\\.room-${k}:not\\(\\[fill\\]\\)`));
    expect(FLOORPLAN_CSS).toContain(".room:not([fill]){--fp-room-fill:var(--fp-room-empty);fill:var(--fp-room-fill)}");
    expect(FLOORPLAN_CSS).toMatch(/\.room-fill\{[^}]*fill:url\(#fp-hatch\)\}/);
  });
  it("a hostile colour that skipped validate is not written into the markup", () => {
    const f = structuredClone(ground);
    f.rooms[0].color = '"><script>x</script>';
    expect(renderFloor(f, base)).not.toContain("script");
  });
  it("a fill room with a colour renders and still emits the hatch", () => {
    const f = structuredClone(ground);
    f.rooms.push({ id: "f1", name: "F", area: "", kind: "fill", pts: [[0, 0], [50, 0], [50, 50]], wk: ["wall", "wall", "wall"], color: "#aabbcc" });
    const html = renderFloor(f, base);
    expect(html).toContain("<defs>");
    expect(html).toContain('class="room room-fill" fill="#aabbcc"');
  });
});

describe("room edge kinds (S1.17)", () => {
  const kinds = ["wall", "boundary", "external", "fence", "edge"] as const;
  it("gives a room edge the class of its kind", () => {
    const f = structuredClone(ground);
    f.rooms[0].wk = [...kinds].slice(0, 4) as never;
    f.rooms[1].wk = ["edge", "wall", "wall", "wall"];
    const html = renderFloor(f, base);
    const cls = (id: string) => html.match(new RegExp(`<line class="([^"]*)" data-e="${id}"`))?.[1];
    expect([0, 1, 2, 3].map((i) => cls(`r0:${i}`))).toEqual(["e", "e nw", "e external", "e fence"]);
    expect(cls("r1:0")).toBe("e edge");
    // A room's boundary is not a zone: no zn on it or on its halo (Opus review of Sprint 23, S4).
    expect(html).not.toMatch(/class="eh? nw zn" data-e="r0:/);
  });
  it("a zone edge stays dotted whatever wk says, and a hostile kind is escaped", () => {
    const f = structuredClone(ground);
    const zi = f.rooms.findIndex((r) => r.kind === "zone");
    f.rooms[zi].wk = ["fence", "fence", "fence", "fence"];
    f.rooms[0].wk[0] = '"><script>x</script>' as never;
    const html = renderFloor(f, base);
    expect(html).toContain(`class="e nw zn" data-e="r${zi}:0"`);
    expect(html).not.toContain("<script>");
  });
});

describe("outline edge kinds (S1.52)", () => {
  const kinds = ["wall", "boundary", "external", "fence", "edge"] as const;
  it("gives the outline the class of its owk, external by default", () => {
    const html = renderFloor(ground, base);
    const cls = (i: number) => html.match(new RegExp(`<line class="([^"]*)" data-e="o:${i}"`))?.[1];
    expect([0, 1, 2, 3].every((i) => cls(i) === "e external")).toBe(true); // the demo's owk is external all round
  });
  it("takes any wall kind on the outline, same classes as a room edge", () => {
    const f = structuredClone(ground);
    f.owk = [...kinds].slice(0, 4) as never;
    const html = renderFloor(f, base);
    const cls = (i: number) => html.match(new RegExp(`<line class="([^"]*)" data-e="o:${i}"`))?.[1];
    expect([0, 1, 2, 3].map(cls)).toEqual(["e", "e nw", "e external", "e fence"]);
  });
  it("draws an outline edge of kind none as a guide only in the editor, not as a line", () => {
    const f = structuredClone(ground);
    f.owk = ["none", "external", "external", "external"];
    const card = renderFloor(f, base);
    expect(card).not.toContain('data-e="o:0"');
    const editor = renderFloor(f, { ...base, editor: true });
    expect(editor).toContain('class="e none" data-e="o:0"');
  });
  it("the demo's perimeter is external, not the wall default", () => {
    expect(ground.owk).toEqual(["external", "external", "external", "external"]);
  });
});

describe("theme (S2.12)", () => {
  it("wraps the plan in a data-theme group for a named theme, marks ha+dark, and writes nothing for an unknown name", () => {
    expect(renderFloor(ground, { ...base, theme: "blueprint" })).toContain('<g data-theme="blueprint">');
    expect(renderFloor(ground, { ...base, theme: "light" })).toContain('<g data-theme="light">');
    expect(renderFloor(ground, { ...base, theme: "ha" })).toContain('<g data-theme="ha">');
    expect(renderFloor(ground, { ...base, theme: "ha", dark: true })).toContain('<g data-theme="ha" data-mode="dark">');
    expect(renderFloor(ground, { ...base, theme: "light", dark: true })).not.toContain("data-mode"); // dark only means something to ha
    expect(renderFloor(ground, { ...base, theme: "dark" as never })).not.toContain("data-theme");
    expect(renderFloor(ground, base)).not.toContain("data-theme");
  });
  it("the default block is blueprint; light and ha override it, and ha maps only neutrals onto Home Assistant's variables, each with a fallback", () => {
    const tokenPairs = (css: string) => new Map((css.match(/--fp-[a-z-]+:[^;]+/g) ?? []).map((kv) => { const j = kv.indexOf(":"); return [kv.slice(0, j), kv.slice(j + 1).replace(/\}$/, "")]; }));
    const block = (sel: string) => FLOORPLAN_CSS.match(new RegExp(sel.replace(/[[\]().]/g, "\\$&") + "[^{]*\\{[^}]*\\}", "s"))?.[0] ?? "";
    const base_ = tokenPairs(FLOORPLAN_CSS.match(/:host,\.fp\{[^}]*\}/s)?.[0] ?? "");
    const light = tokenPairs(block(':host([data-theme="light"])'));
    // ha's un-themed neutrals fall back to midnight's fixed hexes, not to whatever the default theme (blueprint) currently is
    // (Diego's call, 2026-09-22: ha stays untouched by the new role-generated palettes).
    const midnight = tokenPairs(block(':host([data-theme="midnight"])'));
    const ha = tokenPairs(block(':host([data-theme="ha"])'));
    expect(new Set(light.keys())).toEqual(new Set(base_.keys())); // every token is defined by every theme
    for (const k of ["--fp-ink", "--fp-bg", "--fp-room", "--fp-wall", "--fp-disc", "--fp-outline", "--fp-measure", "--fp-wall-external"])
      expect(light.get(k), k).not.toBe(midnight.get(k)); // a light block copied from midnight would fail here
    for (const k of ["--fp-ink", "--fp-bg", "--fp-room", "--fp-wall", "--fp-measure"]) expect(ha.get(k), k).toMatch(/^var\(--[a-z-]+,[^)]+\)$/);
    for (const k of ["--fp-on", "--fp-danger", "--fp-warn", "--fp-primary"]) if (midnight.has(k)) expect(ha.get(k), k).toBe(midnight.get(k)); // meaning colours never follow the host's theme
  });
});

describe("device rotation (S1.23)", () => {
  const withRot = (rot?: number) => { const f = structuredClone(ground); if (rot !== undefined) (f.devices[0] as { rot?: number }).rot = rot; return renderFloor(f, base); };
  const group = (html: string) => html.match(/<g data-x="0"[^>]*>/)![0];

  it("turns the device group by rot about its centre and the icon back by the same amount", () => {
    const html = withRot(90);
    expect(group(html)).toMatch(/transform="translate\([^)]*\) scale\([^)]*\) rotate\(90 12 12\)"/);
    expect(html).toMatch(/<g data-x="0"[^>]*>(<title>[^<]*<\/title>)<g transform="rotate\(-90 12 12\)"><circle[^>]*\/><path d="[^"]*"\/><\/g><\/g>/);
  });

  it("a device with rot 0 renders byte-identical to one with no rot", () => {
    expect(withRot(0)).toBe(withRot());
    expect(withRot()).toBe(renderFloor(ground, base));
    expect(group(withRot())).not.toContain("rotate(");
  });

  it("does not touch the other devices", () => {
    const a = withRot(), b = withRot(45);
    expect(b.match(/<g data-x="[1-9]"[^>]*>/g)).toEqual(a.match(/<g data-x="[1-9]"[^>]*>/g));
  });
});

describe("stairs treads (S1.25)", () => {
  const withStairs = (t: object) => { const f = structuredClone(ground); Object.assign(f.stairs[0], t); return renderFloor(f, base); };
  const group = (html: string) => html.match(/<g data-s="0"[^>]*>[\s\S]*?<\/g>/)![0];
  const round = { shape: "round", dia: 200, inner: 60, steps: 12, pts: Array.from({ length: 24 }, (_, i): [number, number] => [Math.round(500 + 100 * Math.cos((i * Math.PI) / 12)), Math.round(400 + 100 * Math.sin((i * Math.PI) / 12))]) };

  it("wraps a straight flight in a group with its rotation about the box centre and draws steps - 1 treads across it", () => {
    const g = group(withStairs({ shape: "straight", steps: 99, rot: 30 })); // a stored count is ignored: the run gives 160 / 40 = 4
    expect(g).toContain('transform="rotate(30 740 500)"');
    const treads = [...g.matchAll(/<line class="tread" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"\/>/g)];
    expect(treads).toHaveLength(3);
    // the demo flight is 80 x 160: treads run across the 80 cm side, every 40 cm
    for (const [i, m] of treads.entries()) {
      expect([m[1], m[3]]).toEqual(["700", "780"]);
      expect(+m[2]).toBeCloseTo(420 + (i + 1) * 40, 1);
      expect(m[4]).toBe(m[2]);
    }
    expect(g).toContain('class="stairs room"');
  });
  it("draws the treads of a flight that is wider than long across its short side", () => {
    const g = group(withStairs({ pts: [[0, 0], [200, 0], [200, 50], [0, 50]] }));
    const treads = [...g.matchAll(/<line class="tread" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    expect(treads.map((m) => [m[1], m[2], m[3], m[4]])).toEqual([["40", "0", "40", "50"], ["80", "0", "80", "50"], ["120", "0", "120", "50"], ["160", "0", "160", "50"]]);
  });
  it("draws a round stair as one even-odd path with a hole, and 9 spokes (pi * 130 / 40 rounds to 10 steps) from the inner to the outer rim", () => {
    const g = group(withStairs(round));
    expect(g).toMatch(/<path class="stairs room" fill-rule="evenodd" d="M/);
    expect(g).not.toContain("<polygon");
    const spokes = [...g.matchAll(/<line class="tread" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"\/>/g)];
    expect(spokes).toHaveLength(9);
    for (const m of spokes) {
      expect(Math.hypot(+m[1] - 500, +m[2] - 400)).toBeCloseTo(30, 0);
      expect(Math.hypot(+m[3] - 500, +m[4] - 400)).toBeCloseTo(100, 0);
    }
  });
  it("a round stair with no inner draws no hole and its spokes start at the centre", () => {
    const g = group(withStairs({ ...round, inner: 0 }));
    expect(g).toMatch(/<path class="stairs room" fill-rule="evenodd" d="[^M]*M[^M]*Z"/);
    expect(g).toMatch(/class="tread" x1="500" y1="400"/);
  });
  it("draws edges with data-e only for an unrotated straight stair", () => {
    expect(withStairs({})).toContain('data-e="s0:0"');
    expect(withStairs({ rot: 30 })).not.toContain('data-e="s0:');
    expect(withStairs(round)).not.toContain('data-e="s0:');
  });
  it("the tread style exists", () => expect(FLOORPLAN_CSS).toMatch(/--fp-tread:#8b8578/));
  it("S1.50: the measure grid style exists: thin, non-scaling, brighter on the metre", () => {
    expect(FLOORPLAN_CSS).toContain("--fp-measure:#3a3a3a");
    expect(FLOORPLAN_CSS).toMatch(/\.mg\{stroke:var\(--fp-measure\);stroke-width:\.5;vector-effect:non-scaling-stroke\}/);
    expect(FLOORPLAN_CSS).toMatch(/\.mg\.m\{stroke-width:1\}/);
  });
  it("a stair that skipped migrate still draws (no shape, no steps)", () => {
    const f = structuredClone(ground) as any;
    delete f.stairs[0].shape; delete f.stairs[0].steps; delete f.stairs[0].rot;
    expect(group(renderFloor(f, base)).match(/class="tread"/g)).toHaveLength(3);
  });
});

describe("stairSteps (S1.44)", () => {
  const box = (w: number, h: number) => ({ pts: [[0, 0], [w, 0], [w, h], [0, h]] as [number, number][], shape: "straight" as const });
  it("is one per 40 cm of the long side, rounded, from 2 to 40", () => {
    expect(stairSteps(box(100, 300))).toBe(8); // 7.5 rounds up
    expect(stairSteps(box(300, 100))).toBe(8);
    expect(stairSteps(box(100, 100))).toBe(3); // 2.5 rounds up
    expect(stairSteps(box(60, 30))).toBe(2);
    expect(stairSteps(box(10, 10))).toBe(2);
    expect(stairSteps(box(5000, 100))).toBe(40);
  });
  it("uses the mean circumference of a round stair", () => {
    expect(stairSteps({ ...box(200, 200), shape: "round", dia: 200, inner: 80 })).toBe(11);
    expect(stairSteps({ ...box(200, 200), shape: "round", dia: 200 })).toBe(8);
  });
  it("survives rubbish points", () => { expect(stairSteps({ pts: [] as never, shape: "straight" })).toBe(2); });
});

describe("devices sit on top (S1.29)", () => {
  const html = renderFloor(ground, base);
  it("every device group comes after the last room name", () => {
    const lastName = html.lastIndexOf('<text class="lbl"');
    const firstDev = html.indexOf("<g data-x=");
    expect(lastName).toBeGreaterThan(-1);
    expect(firstDev).toBeGreaterThan(lastName);
  });
  it("the halo is a class, with no inline fill", () => {
    expect(html).toContain('<circle class="halo" cx="12" cy="12" r="16"/>'); // the icon is 12 out, the disc 3 more plus one
    expect(html).not.toContain("fill-opacity");
    // S23.4: off is the glyph alone; the disc stays painted (fill-opacity 0, not fill:none) so it still takes the click
    expect(FLOORPLAN_CSS).toMatch(/\.dev \.halo\{fill:var\(--fp-disc\);fill-opacity:0;stroke:none;stroke-width:1;vector-effect:non-scaling-stroke\}/);
    expect(FLOORPLAN_CSS).toContain("--fp-halo:#8b8578");
    expect(FLOORPLAN_CSS).toContain("--fp-disc:#fff");
    expect(FLOORPLAN_CSS).toContain("--fp-disc-alpha:.5");
    expect(FLOORPLAN_CSS).not.toMatch(/--fp-disc-alpha:(?!0?\.5[;},])/); // one value in every theme (Diego, 2026-09-23)
  });
  it("a device on a room-name spot draws after that name", () => {
    const room = ground.rooms.find((r) => r.name && r.kind !== "fill" && r.kind !== "zone")!;
    const cx = room.pts.reduce((s, p) => s + p[0], 0) / room.pts.length, cy = room.pts.reduce((s, p) => s + p[1], 0) / room.pts.length;
    const f = { ...ground, devices: [{ id: "d", type: "light", entity: "light.x", x: cx, y: cy }] } as unknown as typeof ground;
    const h = renderFloor(f, base);
    expect(h.indexOf("<g data-x=")).toBeGreaterThan(h.indexOf(`>${room.name}</text>`));
  });
  it("fix/heater-bar-under-icon: a heater's bar draws before its icon group, so the icon paints on top", () => {
    const f = { ...ground, devices: [{ id: "bar", type: "heater", entity: "climate.bar", a: [3000, 10], b: [3100, 10] }] } as unknown as typeof ground;
    const h = renderFloor(f, base);
    const bar = h.indexOf('data-xbar="0"'), icon = h.indexOf('data-x="0"');
    expect(bar).toBeGreaterThan(-1);
    expect(icon).toBeGreaterThan(-1);
    expect(bar).toBeLessThan(icon);
  });

  it("S2.5: the heater bar carries the on class only when hvac_action is heating", () => {
    const f = { ...ground, devices: [{ id: "bar", type: "heater", entity: "climate.bar", a: [3000, 10], b: [3100, 10] }] } as unknown as typeof ground;
    const heating = renderFloor(f, { ...base, state: { "climate.bar": st("heat", { attributes: { hvac_action: "heating" } }) } });
    expect(heating).toMatch(/<line data-xbar="0" class="heater on"/);
    const idle = renderFloor(f, { ...base, state: { "climate.bar": st("heat", { attributes: { hvac_action: "idle" } }) } });
    expect(idle).toMatch(/<line data-xbar="0" class="heater off"/);
    const noState = renderFloor(f, base);
    expect(noState).toMatch(/<line data-xbar="0" class="heater off"/);
  });
});

describe("outdoor sensors and the palette (S1.30)", () => {
  const room = (kind: string, pts: [number, number][]) => ({ id: kind, name: "", area: "", kind, pts, wk: pts.map(() => "boundary") });
  const dev = (type: string, x: number, y: number) => ({ id: `${type}-${x}`, type, entity: "sensor.x", x, y });
  const draw = (rooms: unknown[], devices: unknown[]) =>
    renderFloor({ ...ground, rooms, devices, doors: [], walls: [], openings: [], furniture: [], stairs: [], extras: [] } as unknown as typeof ground, base);
  const box = (x: number, y: number): [number, number][] => [[x, y], [x + 100, y], [x + 100, y + 100], [x, y + 100]];
  const classOfDev = (html: string, i: number) => html.match(new RegExp(`<g data-x="${i}" class="([^"]*)"`))![1].split(" ");

  it("a temp sensor inside a garden room gets outdoor; one in a normal room does not", () => {
    const html = draw([room("garden", box(0, 0)), room("room", box(300, 0))], [dev("temp", 50, 50), dev("temp", 350, 50)]);
    expect(classOfDev(html, 0)).toContain("outdoor");
    expect(classOfDev(html, 1)).not.toContain("outdoor");
  });
  it("a zone on top of the garden does not stop the sensor being outdoor", () => {
    const html = draw([room("garden", box(0, 0)), room("zone", box(20, 20))], [dev("humidity", 50, 50)]);
    expect(classOfDev(html, 0)).toContain("outdoor");
  });
  it("a device in no room gets no class and nothing throws", () => {
    const html = draw([room("garden", box(0, 0))], [dev("temp", 900, 900)]);
    expect(classOfDev(html, 0)).not.toContain("outdoor");
    expect(() => draw([], [dev("temp", 1, 1)])).not.toThrow();
  });
  it("a motion sensor keeps its own colour rule in the garden", () => {
    expect(classOfDev(draw([room("garden", box(0, 0))], [dev("motion", 50, 50)]), 0)).not.toContain("outdoor");
  });
  it("carries the palette", () => {
    const want: Record<string, string> = { light: "#e0a800", motion: "#d64545", contact: "#d64545", heater: "#e8801a", climate: "#e8801a", "ac-cool": "#2c7fb8", "ac-heat": "#e8801a", tv: "#2c7fb8", plug: "#2c7fb8", computer: "#2c7fb8", camera: "#4a4a48", garden: "#3f8f4f", person: "#1b9e77" };
    for (const [k, v] of Object.entries(want)) expect(FLOORPLAN_CSS).toContain(`--fp-dev-${k}:${v}`);
    expect(FLOORPLAN_CSS).toContain(".dev-camera path{fill:var(--fp-dev-camera)}");
    expect(FLOORPLAN_CSS).toContain(".dev.outdoor path{fill:var(--fp-dev-garden)}");
  });
});

describe("S2.9: a device wears its colour when it is on", () => {
  const dev = (type: string, entity: string, extra: Record<string, unknown> = {}) => ({ id: `${type}-x`, type, entity, x: 50, y: 50, ...extra });
  const draw = (devices: unknown[], state: StateOverlay) =>
    renderFloor({ ...ground, rooms: [], devices, doors: [], walls: [], openings: [], furniture: [], stairs: [], extras: [] } as unknown as typeof ground, { ...base, state });
  const classOfDev = (html: string, i = 0) => html.match(new RegExp(`<g data-x="${i}" class="([^"]*)"`))![1].split(" ");

  it("one CSS rule per type sets --fp-dev on .dev-<type>.on; switch and humidity fall back to --fp-idle", () => {
    const want: Record<string, string> = {
      light: "var(--fp-dev-light)", motion: "var(--fp-dev-motion)", contact: "var(--fp-dev-contact)", heater: "var(--fp-dev-heater)",
      climate: "var(--fp-dev-climate)", tv: "var(--fp-dev-tv)", plug: "var(--fp-dev-plug)", computer: "var(--fp-dev-computer)",
      switch: "var(--fp-idle)", humidity: "var(--fp-idle)", person: "var(--fp-dev-person)",
    };
    for (const [type, value] of Object.entries(want))
      expect(FLOORPLAN_CSS, type).toContain(`.dev-${type}.on{--fp-dev:${value}}`);
  });

  it("S23.4: on is a solid disc in --fp-dev (or the lamp's own colour) with the glyph in --fp-dev-ink", () => {
    expect(FLOORPLAN_CSS).toContain("g.dev.on path{fill:var(--fp-dev-ink,var(--fp-on-dark));fill-opacity:1}");
    expect(FLOORPLAN_CSS).toContain(".dev.on .halo{fill:var(--fp-dev-fill,var(--fp-dev));fill-opacity:1;stroke:none}");
  });

  it("a contact device carries the on class, and the old --fp-open override on .dev-contact.on path is gone (a second source of the same colour)", () => {
    expect(FLOORPLAN_CSS).not.toContain(".dev-contact.on path{fill:var(--fp-open)}");
    const html = draw([dev("contact", "binary_sensor.x")], { "binary_sensor.x": st("on") });
    expect(classOfDev(html)).toEqual(["dev", "dev-contact", "on", "needs-attention"]);
  });

  it("a door contact sensor (not a device icon) also draws red now, not the old orange --fp-open", () => {
    expect(FLOORPLAN_CSS).toContain(".door.open{stroke:var(--fp-open-door);stroke-dasharray:10 6}");
    expect(FLOORPLAN_CSS).toContain(".door.cover-open{stroke:var(--fp-open-door);stroke-dasharray:none}"); // a cover's own open state is unrelated to contact, is red like an open door (2026-10-04), and is never dashed
  });

  it("S9.1: --fp-open-door is red in every theme block: the contact red where it is red, a fixed red where the theme collapses to one accent", () => {
    for (const theme of ["blueprint", "midnight", "light", "slate", "terminal", "solarized"]) {
      const block = FLOORPLAN_CSS.match(new RegExp(`data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`))?.[1];
      const want = ["blueprint", "slate", "terminal"].includes(theme) ? "--fp-open-door:#d64545" : "--fp-open-door:var(--fp-dev-contact)";
      expect(block, theme).toContain(want);
    }
  });

  it("S9.1: a door that is both contact-open and cover-open (both classes) stays solid orange, not dashed — cover-open comes after open in the stylesheet and out-specifies nothing else, so source order decides", () => {
    const openIdx = FLOORPLAN_CSS.indexOf(".door.open{");
    const coverOpenIdx = FLOORPLAN_CSS.indexOf(".door.cover-open{");
    expect(openIdx).toBeGreaterThan(-1);
    expect(coverOpenIdx).toBeGreaterThan(openIdx);
  });

  it("S9.1: an open contact door's wide alert line also reads --fp-open-door, not --fp-dev-contact directly", () => {
    expect(FLOORPLAN_CSS).toContain("stroke:var(--fp-open-door);stroke-opacity:.45");
  });

  it("a motion device that is on carries the on class (its icon colour is still the fade rule, checked by its own CSS pair)", () => {
    const html = draw([dev("motion", "binary_sensor.m")], { "binary_sensor.m": st("on") });
    expect(classOfDev(html)).toEqual(["dev", "dev-motion", "on"]);
  });

  it("a tv, a plug and a computer that are on carry the on class; off does not", () => {
    for (const type of ["tv", "plug", "computer"]) {
      const on = draw([dev(type, `switch.${type}`)], { [`switch.${type}`]: st("on") });
      expect(classOfDev(on), type).toContain("on");
      const off = draw([dev(type, `switch.${type}`)], { [`switch.${type}`]: st("off") });
      expect(classOfDev(off), type).not.toContain("on");
    }
  });

  it("Opus review finding 1: a tv is on for any state other than off/standby/unavailable/unknown/no-state, not only 'on'", () => {
    const onStates = ["on", "playing", "paused", "idle"];
    for (const s of onStates) {
      const html = draw([dev("tv", "media_player.tv")], { "media_player.tv": st(s) });
      expect(classOfDev(html), s).toContain("on");
    }
    const offStates = ["off", "standby"];
    for (const s of offStates) {
      const html = draw([dev("tv", "media_player.tv")], { "media_player.tv": st(s) });
      expect(classOfDev(html), s).not.toContain("on");
    }
    // unavailable/unknown already carry their own "unavailable" class, not "on" — checked elsewhere; a missing
    // state (no entry in the overlay at all) must read off too.
    const noState = draw([dev("tv", "media_player.tv")], {});
    expect(classOfDev(noState)).not.toContain("on");
  });

  it("a wall switch that is on carries the on class, but its --fp-dev is --fp-idle, same as off", () => {
    const html = draw([dev("switch", "switch.hall")], { "switch.hall": st("on") });
    expect(classOfDev(html)).toContain("on");
    expect(FLOORPLAN_CSS).toContain(".dev-switch.on{--fp-dev:var(--fp-idle)}");
  });

  it("Break it: an unavailable light reads as unavailable, never on, whatever the colour rule says (S23.5)", () => {
    const html = draw([dev("light", "light.x")], { "light.x": st("unavailable") });
    expect(classOfDev(html)).toContain("unavailable");
    expect(classOfDev(html)).not.toContain("on");
  });
});

// The done-when says one row per type with its colour, and "grey on purpose" is a colour like any other. A type
// that nobody decided about falls through the catch-all and reads idle grey, which is indistinguishable on screen
// from a deliberate grey — the S2.9 verifier found media, cover and other sitting there while SPEC promised media
// an accent. This test makes every member of DEVICE_TYPES a decision someone had to write down.
describe("S2.9: every device type has a decided active colour", () => {
  const IDLE_ON_PURPOSE = ["switch", "humidity", "temp", "other", "camera", "battery", "inverter", "server", "access_point", "boiler", "car", "ups", "printer", "power_meter"]; // S2.13: these are monitored, not switched; the S4.25 four (speaker moved to its own on colour in S9.4) are unlinked-only types with no entity state to read, so never on
  it.each(DEVICE_TYPES)("%s either names its own --fp-dev or is idle on purpose", (t) => {
    if (t === "ac") return; // ac has two: .dev-ac.cool.on and .dev-ac.heat.on, tested below
    const rule = new RegExp(`\\.dev-${t}\\.on\\{--fp-dev:var\\((--fp-[a-z-]+)\\)\\}`);
    const m = FLOORPLAN_CSS.match(rule);
    if (IDLE_ON_PURPOSE.includes(t)) return; // the catch-all .dev.on{--fp-dev:var(--fp-idle)} covers these
    expect(m, `no .dev-${t}.on rule: it would read idle grey with no one having chosen that`).not.toBeNull();
    expect(FLOORPLAN_CSS).toContain(`${m![1]}:#`); // the variable it names is a real token, not a typo
  });
});

describe("S2.9: a room or a piece of furniture with an entity carries the on class", () => {
  const room = (kind: string, extra: Record<string, unknown> = {}) => ({ id: "r", name: "pond", area: "", kind, pts: [[0, 0], [100, 0], [100, 100], [0, 100]], wk: Array(4).fill("wall"), ...extra });
  const furn = (extra: Record<string, unknown> = {}) => ({ id: "f", symbol: "patio-wood", x: 50, y: 50, rot: 0, w: 100, h: 100, ...extra });
  const draw = (rooms: unknown[], furniture: unknown[], state: StateOverlay) =>
    renderFloor({ ...ground, rooms, devices: [], furniture, doors: [], walls: [], openings: [], stairs: [], extras: [] } as unknown as typeof ground, { ...base, state });
  const roomClass = (html: string) => html.match(/<polygon data-r="0" class="([^"]*)"/)![1].split(" ");
  const furnClass = (html: string) => html.match(/<g data-f="0" class="([^"]*)"/)![1].split(" ");

  it("a water room with entity on carries on; the same room without the entity does not", () => {
    const withEntity = draw([room("water", { entity: "switch.pond_pump" })], [], { "switch.pond_pump": st("on") });
    expect(roomClass(withEntity)).toEqual(["room", "room-water", "water", "on"]);
    const withoutEntity = draw([room("water")], [], { "switch.pond_pump": st("on") });
    expect(roomClass(withoutEntity)).toEqual(["room", "room-water", "water"]);
  });

  it("a room with an area is never tinted this way, even with an entity", () => {
    const withArea = draw([room("water", { entity: "switch.pond_pump", area: "garden" })], [], { "switch.pond_pump": st("on") });
    expect(roomClass(withArea)).not.toContain("on");
  });

  it("open and playing also count as on; off does not", () => {
    expect(roomClass(draw([room("zone", { entity: "cover.gate" })], [], { "cover.gate": st("open", { attributes: { device_class: "gate" } }) }))).toContain("on");
    expect(roomClass(draw([room("zone", { entity: "media_player.x" })], [], { "media_player.x": st("playing") }))).toContain("on");
    expect(roomClass(draw([room("zone", { entity: "cover.gate" })], [], { "cover.gate": st("closed") }))).not.toContain("on");
  });

  it("a piece of furniture with an entity carries the on class when its state is on; off, or no entity, does not", () => {
    const on = draw([], [furn({ entity: "switch.gate" })], { "switch.gate": st("on") });
    expect(furnClass(on)).toEqual(["furn", "on"]);
    const off = draw([], [furn({ entity: "switch.gate" })], { "switch.gate": st("off") });
    expect(furnClass(off)).toEqual(["furn"]);
    const noEntity = draw([], [furn()], { "switch.gate": st("on") });
    expect(furnClass(noEntity)).toEqual(["furn"]);
  });

  // S18.12: a tv, speaker or computer piece with an entity is tracking it: its group carries `data-linked`, idle or on. Per symbol, so a new symbol must be decided (finding 17).
  const linkedTag = (html: string) => /<g data-f="0"[^>]* data-linked[ >]/.test(html);
  it("S18.12 every furniture symbol is decided: only a tv, speaker, computer or car with an entity is linked", () => {
    for (const symbol of FURNITURE_SYMBOLS) {
      expect(linkedTag(draw([], [furn({ symbol, entity: "media_player.x" })], { "media_player.x": st("idle") })), `${symbol} with an entity`).toBe(["tv", "speaker", "computer", "car"].includes(symbol)); // S35.3: a car piece with an entity is linked too
      expect(linkedTag(draw([], [furn({ symbol })], {})), `${symbol} without one`).toBe(false);
    }
  });
  it("S18.12 a linked piece that is on keeps its on class, in 2D and in 2.5D", () => {
    const f = [furn({ symbol: "tv", entity: "media_player.x", w: 120, h: 10 })], state = { "media_player.x": st("playing") };
    expect(furnClass(draw([], f, state))).toEqual(["furn", "on"]);
    expect(linkedTag(draw([], f, state))).toBe(true);
    const solid = renderFloor({ ...ground, rooms: [], devices: [], furniture: f, doors: [], walls: [], openings: [], stairs: [], extras: [] } as unknown as typeof ground, { ...base, view: "2.5d", state });
    expect(solid.match(/<g data-f="0" class="([^"]*)"/)![1].split(" ")).toEqual(["furn", "on"]);
    expect(linkedTag(solid)).toBe(true);
  });

  // The ring pass is a second polygon over the walls, and it must never take a click. The pointer-events attribute
  // on the markup is not enough on its own: the editor sets .room{pointer-events:all}, and any author rule beats a
  // presentation attribute, so the ring needs a class of its own to outrank it.
  it("the ring is marked so no rule can make it a click target, and it carries no data-r", () => {
    const html = draw([room("water", { entity: "switch.pond_pump" })], [], { "switch.pond_pump": st("on") });
    const ring = html.match(/<polygon class="room on ring"[^>]*\/>/)![0];
    expect(ring).toContain('pointer-events="none"');
    expect(ring).not.toContain("data-r");
    expect(FLOORPLAN_CSS).toContain(".room.ring{pointer-events:none}");
    const off = draw([room("water", { entity: "switch.pond_pump" })], [], { "switch.pond_pump": st("off") });
    expect(off).not.toContain("ring");
  });
});

describe("camera cone (S1.31)", () => {
  const ci = ground.devices.findIndex((d) => d.type === "camera");
  const withRot = (rot?: number, scale = 0.5) => {
    const f = structuredClone(ground);
    if (rot !== undefined) (f.devices[ci] as { rot?: number }).rot = rot;
    return renderFloor(f, { ...base, scale });
  };
  const group = (html: string) => html.match(new RegExp(`<g data-x="${ci}"[\\s\\S]*?</g>`))![0];
  /** The cone's path in the device group's frame: centre, the two ends of the arc and its radius. */
  const cone = (html: string) => {
    const m = group(html).match(/<path class="cone" d="M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)A([\d.-]+) ([\d.-]+) 0 0 1 ([\d.-]+) ([\d.-]+)Z"(?: clip-path="url\(#[^)]+\)")?\/>/)!;
    const n = m.slice(1).map(Number);
    return { c: [n[0], n[1]], p1: [n[2], n[3]], p2: [n[6], n[7]], r: n[4] };
  };
  /** Bearing in degrees from +x, y down (clockwise), of a point about c after the group's rotation `rot`. */
  const bearing = (c: number[], p: number[], rot: number) => {
    const a = (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI + rot;
    return ((Math.round(a) + 540) % 360) - 180;
  };

  it("draws one cone, before the icon and inside the group, from the icon centre", () => {
    const g = group(withRot(90));
    expect(g.match(/class="cone"/g)).toHaveLength(1);
    expect(g.indexOf('class="cone"')).toBeLessThan(g.indexOf('class="halo"'));
    expect(cone(withRot(90)).c).toEqual([12, 12]);
  });

  it("at rot 90 spans 120 degrees about +x; with no rot it points up", () => {
    const a = cone(withRot(90));
    expect([bearing(a.c, a.p1, 90), bearing(a.c, a.p2, 90)]).toEqual([-60, 60]);
    const b = cone(withRot());
    expect([bearing(b.c, b.p1, 0), bearing(b.c, b.p2, 0)]).toEqual([-150, -30]); // up is -90
  });

  it("is 100 cm deep whatever the zoom: the radius in the scaled frame is 100 x scale", () => {
    expect(cone(withRot(undefined, 0.5)).r).toBe(50);
    expect(cone(withRot(undefined, 2)).r).toBe(200);
  });

  it("no other device type emits a cone, and the cone lets the pointer through", () => {
    expect(renderFloor(ground, base).match(/class="cone"/g)).toHaveLength(1);
    const f = structuredClone(ground);
    f.devices = f.devices.filter((d) => d.type !== "camera");
    expect(renderFloor(f, base)).not.toContain("cone");
    expect(FLOORPLAN_CSS).toMatch(/path\.cone\{[^}]*fill:var\(--fp-dev-camera\)[^}]*fill-opacity:var\(--fp-alpha\)[^}]*pointer-events:none/);
  });
});

describe("camera cone clip (S21.1): the cone stops at the walls of its room", () => {
  // One 400 x 300 room, a camera in it looking right (rot 90): its 100 cm cone would reach x = 350 from x = 250.
  const room = { id: "r", name: "Room", kind: "room", pts: [[0, 0], [300, 0], [300, 300], [0, 300]] };
  const cam = (x: number, y: number, rot = 90, id = "c") => ({ id, type: "camera", entity: `camera.${id}`, x, y, rot });
  const floor = (devices: unknown[], rooms: unknown[] = [room]) => ({ ...structuredClone(ground), outline: [[0, 0], [600, 0], [600, 300], [0, 300]], rooms, devices, walls: [], doors: [], openings: [], extras: [], stairs: [], furniture: [] }) as never;
  const draw = (devices: unknown[], o: object = {}, rooms?: unknown[]) => renderFloor(floor(devices, rooms), { ...base, ...o });
  /** `translate(a b)`, `scale(k)`, `rotate(r cx cy)` lists as a function of a point, applied right to left as SVG does. */
  const apply = (list: string, p: number[]) => {
    const ops = [...list.matchAll(/(translate|scale|rotate)\(([^)]*)\)/g)].map((m) => ({ f: m[1], a: m[2].split(/[ ,]+/).map(Number) }));
    return ops.reduceRight((q, { f, a }) => {
      if (f === "translate") return [q[0] + a[0], q[1] + a[1]];
      if (f === "scale") return [q[0] * a[0], q[1] * (a[1] ?? a[0])];
      const t = (a[0] * Math.PI) / 180, [cx, cy] = [a[1] ?? 0, a[2] ?? 0], dx = q[0] - cx, dy = q[1] - cy;
      return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)];
    }, p);
  };
  const coneRef = (html: string) => /<path class="cone"[^>]*clip-path="url\(#([^)]+)\)"/.exec(html)?.[1] ?? null;
  const clipOf = (html: string, id: string) => {
    for (const m of html.matchAll(/<clipPath id="([^"]+)" transform="([^"]+)"><polygon points="([^"]+)"\/><\/clipPath>/g)) if (m[1] === id) return { transform: m[2], pts: m[3].split(" ").map((q) => q.split(",").map(Number)) };
    return null;
  };
  const groupTransform = (html: string, i = 0) => new RegExp(`<g data-x="${i}"[^>]* transform="([^"]+)"`).exec(html)![1];

  it("clips the cone with an inline <clipPath> of the room it stands in, by a clip-path attribute and a unique id", () => {
    const html = draw([cam(250, 150)]);
    const id = coneRef(html);
    expect(id, "the cone names a clip").toMatch(/^fp-cone-[a-z0-9]+$/);
    expect(html.match(new RegExp(`<clipPath id="${id}"`, "g")), "defined once, in the same svg").toHaveLength(1);
    expect(clipOf(html, id!)!.pts).toEqual(room.pts);
    expect(html.indexOf(`<clipPath id="${id}"`), "defined before the group that uses it").toBeLessThan(html.indexOf('<g data-x="0"'));
  });

  it("the clip lines up with the plan: through the clip's transform and then the group's, a corner returns to the plan point", () => {
    for (const rot of [0, 90, 215]) for (const scale of [0.5, 2]) for (const turn of [undefined, { deg: 90, pivot: [300, 150] }]) {
      const html = draw([cam(250, 150, rot)], { scale, ...(turn ? { rotate: turn } : {}) });
      const c = clipOf(html, coneRef(html)!)!, g = groupTransform(html);
      for (const v of c.pts) {
        const back = apply(g, apply(c.transform, v));
        expect(back[0]).toBeCloseTo(v[0], 1);
        expect(back[1]).toBeCloseTo(v[1], 1);
      }
    }
  });

  it("2.5D: a lifted camera takes its clip up with it, as the aura's does", () => {
    const html = draw([{ ...cam(250, 150), z: 250 }], { view: "2.5d" });
    const c = clipOf(html, coneRef(html)!)!, g = groupTransform(html);
    const lifted = apply(g, [12, 12]); // where the icon centre is drawn, in plan units
    expect(lifted[1], "the camera is drawn above its floor point").toBeLessThan(150);
    const back = apply(g, apply(c.transform, [300, 0]));
    expect(back[0]).toBeCloseTo(300 + (lifted[0] - 250), 1);
    expect(back[1]).toBeCloseTo(0 + (lifted[1] - 150), 1);
  });

  it("a camera in no room keeps the free cone, and nothing is defined", () => {
    const html = draw([cam(450, 150)]);
    expect(html).toMatch(/<path class="cone" d="[^"]+"\/>/);
    expect(html).not.toContain("<clipPath");
  });

  // A wall is on the room's edge, and `inside` counts the north and west edge in, the south and east edge out. So the room is
  // found by a probe 15 cm ahead of the camera, in the way it looks: aiming out finds no room, aiming in finds this one.
  const WALLS: [string, number, number, number, number][] = [["north", 150, 0, 180, 0], ["east", 300, 150, 270, 90], ["south", 150, 300, 0, 180], ["west", 0, 150, 90, 270]];
  for (const [wall, x, y, rotIn, rotOut] of WALLS) {
    it(`on the ${wall} wall, aiming out keeps the free cone and aiming in clips to the room`, () => {
      const out = draw([cam(x, y, rotOut)]);
      expect(out).not.toContain("clip-path");
      expect(out).not.toContain("<clipPath");
      const inn = draw([cam(x, y, rotIn)]);
      expect(clipOf(inn, coneRef(inn)!)!.pts).toEqual(room.pts);
    });
  }

  it("on the wall two rooms share, the cone clips to the room it looks into", () => {
    const b = { ...room, id: "b", name: "B", pts: [[300, 0], [600, 0], [600, 300], [300, 300]] };
    const toB = draw([cam(300, 150, 90)], {}, [room, b]), toA = draw([cam(300, 150, 270)], {}, [room, b]);
    expect(clipOf(toB, coneRef(toB)!)!.pts).toEqual(b.pts);
    expect(clipOf(toA, coneRef(toA)!)!.pts).toEqual(room.pts);
  });

  it("a zone is not a room: the clip is the room under it", () => {
    const zone = { id: "z", name: "Z", kind: "zone", pts: [[200, 100], [290, 100], [290, 200], [200, 200]] };
    const html = draw([cam(250, 150)], {}, [room, zone]);
    expect(clipOf(html, coneRef(html)!)!.pts).toEqual(room.pts);
  });

  it("two cameras in two rooms get two ids; two in one room share a definition that is the same text", () => {
    const b = { ...room, id: "b", pts: [[300, 0], [600, 0], [600, 300], [300, 300]] };
    const two = draw([cam(250, 150, 90, "a"), cam(550, 150, 90, "b")], {}, [room, b]);
    const ids = [...two.matchAll(/<path class="cone"[^>]*clip-path="url\(#([^)]+)\)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(two.match(new RegExp(`<clipPath id="${id}"`, "g"))).toHaveLength(1);
    const same = draw([cam(100, 100, 90, "a"), cam(100, 100, 90, "b")]);
    const sameIds = [...same.matchAll(/<path class="cone"[^>]*clip-path="url\(#([^)]+)\)"/g)].map((m) => m[1]);
    expect(sameIds[0]).toBe(sameIds[1]); // same id means same definition; a duplicate id in one svg is harmless then
  });

  it("no CSS rule sets clip-path on the cone, so the attribute is not outranked (finding 18)", () => {
    expect(FLOORPLAN_CSS).not.toMatch(/clip-path/);
  });
});

describe("the cone has its own alpha, the disc another (fix/cone-length, S1.45)", () => {
  it("--fp-alpha is 25 % and the cone reads it; the disc reads --fp-disc-alpha; no other opacity literal is left", () => {
    expect(FLOORPLAN_CSS).toContain("--fp-alpha:.25");
    expect(FLOORPLAN_CSS).not.toMatch(/\.dev \.halo\{[^}]*--fp-alpha/);
    expect(FLOORPLAN_CSS).toMatch(/path\.cone\{[^}]*fill-opacity:var\(--fp-alpha\)/);
    expect(FLOORPLAN_CSS).not.toMatch(/fill-opacity:\.(33|5)\b/);
  });
});

describe("plan rotation (S1.33)", () => {
  const pivot = planPivot(L);
  const turned = (deg: number, f = ground, o: object = {}) => renderFloor(f, { ...base, rotate: { deg, pivot }, ...o });

  it("planPivot is the centre of the box round every outline, and the origin with none", () => {
    expect(pivot).toEqual([400, 300]);
    const l = structuredClone(L);
    l.floors.first.outline = [[0, 0], [1600, 0], [1600, 200]]; // wider than the ground floor: the pivot follows both
    expect(planPivot(l)).toEqual([800, 300]);
    for (const f of Object.values(l.floors)) f.outline = [];
    expect(planPivot(l)).toEqual([0, 0]);
  });

  it("wraps everything in one group turned about the pivot, and rotate 0 or none changes nothing", () => {
    const html = turned(90);
    expect(html.startsWith('<g class="plan-turn" transform="rotate(90 400 300)">')).toBe(true);
    expect(html.endsWith("</g>")).toBe(true);
    expect(turned(0)).toBe(renderFloor(ground, base));
    expect(turned(360)).toBe(renderFloor(ground, base));
    expect(renderFloor(ground, { ...base, rotate: undefined })).toBe(renderFloor(ground, base));
  });

  it("turns every text back about its own anchor, by the opposite angle", () => {
    const html = turned(90, ground, { showNames: true, state: { "sensor.demo_living_temperature": st("21.5", { attributes: { unit_of_measurement: "°C" } }) } });
    const texts = html.match(/<text [^>]*>/g)!;
    expect(texts.length).toBeGreaterThan(8);
    for (const t of texts) {
      const x = t.match(/ x="([^"]+)"/)![1], y = t.match(/ y="([^"]+)"/)![1];
      expect(t, t).toContain(`transform="rotate(-90 ${x} ${y})"`);
    }
    expect(renderFloor(ground, base).match(/<text [^>]*transform=/)).toBeNull(); // not at rotate 0
    expect(turned(45).match(/<text [^>]*>/g)!.every((t) => t.includes("rotate(-45 "))).toBe(true);
  });

  it("keeps every icon upright: the group turns by rot, the icon back by rot plus the plan angle; the cone is not turned back", () => {
    const f = structuredClone(ground);
    const ci = f.devices.findIndex((d) => d.type === "camera");
    (f.devices[ci] as { rot?: number }).rot = 30;
    const html = turned(90, f);
    expect(html).toMatch(/rotate\(30 12 12\)"><title>[^<]*<\/title><path class="cone"[^>]*\/><g transform="rotate\(-120 12 12\)"><circle/);
    // a device with no rot of its own: the icon alone takes the plan angle back
    expect(html).toMatch(/<g data-x="0"[^>]*><title>[^<]*<\/title><g transform="rotate\(-90 12 12\)"><circle/);
    // a full turn in total needs no wrapper
    (f.devices[ci] as { rot?: number }).rot = 270;
    expect(turned(90, f)).toMatch(new RegExp(`<g data-x="${ci}"[^>]*><title>[^<]*</title><path class="cone"[^>]*/><circle`));
  });

  it("draws the same shapes: every stored coordinate in the markup is the one it is without a turn", () => {
    // Label text and leader lines are placed in the screen frame, so a narrow room can send a name outside when turned
    // and not when flat (2026-10-02); the shapes are what must not move.
    const coords = (h: string) => h.replace(/<text [^>]*>[^<]*<\/text>|<line class="lbl-leader"[^>]*\/>/g, "").match(/ (?:points|x1|y1|x2|y2|cx|cy)="[^"]*"/g);
    expect(coords(turned(90))).toEqual(coords(renderFloor(ground, base)));
    expect(coords(turned(90))!.length).toBeGreaterThan(50);
  });

  it("viewBoxFor at 90 on a wide outline is tall, at 45 it is the box of the turned corners, at 0 or none unchanged", () => {
    const f = structuredClone(ground);
    f.outline = [[0, 0], [1000, 0], [1000, 200], [0, 200]];
    // pure padding/rotation geometry: no rooms, walls, furniture or devices of `ground`'s own left over to widen
    // the box past this outline (0.12.14: `viewBoxFor` now bounds on all of those, not the outline alone).
    f.rooms = []; f.stairs = []; f.walls = []; f.doors = []; f.openings = []; f.extras = []; f.furniture = []; f.unlinked = []; f.devices = [];
    const flat = viewBoxFor(f, 0);
    expect(flat).toEqual({ x: 0, y: 0, w: 1000, h: 200 });
    const piv: [number, number] = [500, 100];
    const tall = viewBoxFor(f, 0, { deg: 90, pivot: piv });
    expect(tall.w).toBeCloseTo(200); expect(tall.h).toBeCloseTo(1000);
    expect(tall.x + tall.w / 2).toBeCloseTo(500); expect(tall.y + tall.h / 2).toBeCloseTo(100); // turned about its own centre: the centre stays
    const d = viewBoxFor(f, 0, { deg: 45, pivot: piv });
    expect(d.w).toBeCloseTo((1000 + 200) / Math.SQRT2);
    expect(viewBoxFor(f, 0, { deg: 0, pivot: piv })).toEqual(flat);
    expect(viewBoxFor(f, 60)).toEqual(viewBoxFor(f, 60, undefined));
  });

  it("rotateAbout: a quarter turn clockwise on screen takes the top of a plan to the right", () => {
    const p = rotateAbout([0, -10], 90, [0, 0]);
    expect(p[0]).toBeCloseTo(10); expect(p[1]).toBeCloseTo(0);
    expect(rotateAbout([5, 5], 360, [1, 1])[0]).toBeCloseTo(5);
  });
});

describe("device colours (S1.36)", () => {
  it("without colors the output is the same as before: no wrapper, no style", () => {
    expect(renderFloor(ground, { scale: 0.5, colors: undefined })).toBe(renderFloor(ground, { scale: 0.5 }));
    expect(renderFloor(ground, { scale: 0.5, colors: {} })).toBe(renderFloor(ground, { scale: 0.5 }));
    expect(renderFloor(ground, { scale: 0.5 })).not.toContain("--fp-dev-");
  });
  it("puts each chosen colour in one style as --fp-dev-<type>, around the drawing", () => {
    const html = renderFloor(ground, { scale: 0.5, colors: { light: "#aabbcc", camera: "#112233" } });
    // S23.4: each with its glyph ink, through a token (black or white for a colour no theme chose)
    expect(html.startsWith('<g class="dev-colours" style="--fp-dev-light:#aabbcc;--fp-dev-light-ink:var(--fp-pure-black);--fp-dev-camera:#112233;--fp-dev-camera-ink:var(--fp-pure-white)">')).toBe(true);
    expect(html.endsWith("</g>")).toBe(true);
    expect(renderFloor(ground, { scale: 0.5 })).toBe(html.slice(html.indexOf(">") + 1, -4)); // the rest is unchanged
  });
  it("skips what is not a device type or #rrggbb, so nothing untrusted reaches the attribute", () => {
    const html = renderFloor(ground, { scale: 0.5, colors: { fridge: "#aabbcc", light: 'red;" onload="x', tv: "#abcdef" } as any });
    expect(html).toContain('style="--fp-dev-tv:#abcdef;--fp-dev-tv-ink:var(--fp-pure-black)"');
    expect(html).not.toContain("fridge"); expect(html).not.toContain("onload");
    expect(renderFloor(ground, { scale: 0.5, colors: { light: "nope" } as any })).toBe(renderFloor(ground, { scale: 0.5 }));
  });
  const LIGHT_BLOCK = FLOORPLAN_CSS.match(/:host\(\[data-theme="light"\]\)[^{]*\{[^}]*\}/s)?.[0] ?? "";
  it("DEVICE_COLOURS gives every device type a #rrggbb default that matches the palette variables", () => {
    for (const t of DEVICE_TYPES) expect(DEVICE_COLOURS[t], t).toMatch(/^#[0-9a-f]{6}$/);
    expect(DEVICE_COLOURS.light).toBe("#e0a800");
    expect(FLOORPLAN_CSS).toContain(`--fp-dev-camera:${DEVICE_COLOURS.camera}`);
    // The editor's colour picker offers DEVICE_COLOURS[t] as the default, so a type whose palette variable says
    // one thing while this map says another shows the user a swatch the plan will not draw. Check every type that
    // has a variable of its own, not just the two that were spot-checked here before.
    for (const t of DEVICE_TYPES) {
      // the light block: DEVICE_COLOURS are the light palette, and a few types (camera) have a lighter value on blueprint
      const v = LIGHT_BLOCK.match(new RegExp(`--fp-dev-${t}:(#[0-9a-f]{6})`));
      if (v) expect(DEVICE_COLOURS[t], t).toBe(v[1]);
    }
  });
});

describe("contentPoints (S1.49)", () => {
  it("has the outline, every room, stairs, wall, device and piece of furniture, also those outside the outline", () => {
    const f = structuredClone(ground);
    f.devices.push({ id: "far", type: "temp", entity: "sensor.far", x: 2000, y: -300 } as any);
    f.devices.push({ id: "bar", type: "heater", entity: "climate.bar", a: [3000, 10], b: [3100, 10] } as any);
    const pts = contentPoints(f), has = (p: [number, number]) => pts.some((q) => q[0] === p[0] && q[1] === p[1]);
    for (const p of f.outline) expect(has(p)).toBe(true);
    for (const r of f.rooms) for (const p of r.pts) expect(has(p)).toBe(true);
    for (const t of f.stairs) for (const p of t.pts) expect(has(p)).toBe(true);
    expect(has([2000, -300])).toBe(true);
    expect(has([3000, 10]) && has([3100, 10])).toBe(true);
  });
  it("is empty for a floor with nothing on it, and never contains a non-number", () => {
    expect(contentPoints({ title: "E", outline: [], rooms: [], walls: [], doors: [], openings: [], extras: [], stairs: [], furniture: [], devices: [] } as any)).toEqual([]);
    const f = structuredClone(ground);
    (f.devices[0] as any).x = NaN;
    expect(contentPoints(f).every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).toBe(true);
  });
});

describe("S1.35b: a white twin under every edge", () => {
  it("draws one line.eh per room edge and free wall, all before every line.e, without data attributes", () => {
    const f = structuredClone(ground);
    f.walls.push({ id: "w1", a: [100, 700], b: [300, 700], kind: "fence" });
    const html = renderFloor(f, base);
    const twins = [...html.matchAll(/<line class="eh[^"]*"[^>]*>/g)];
    const edges = [...html.matchAll(/<line class="e(?: nw zn| nw| external| fence| edge)?" data-[ew]=[^>]*>/g)];
    // S23.7: an outdoor kind's boundary edge draws no line at all
    const outdoor = (r: (typeof f.rooms)[number], i: number) => ["garden", "terrace", "pavement", "water"].includes(r.kind) && r.wk[i] === "boundary";
    const n = f.outline.length + f.rooms.reduce((s, r) => s + r.pts.filter((_, i) => !outdoor(r, i)).length, 0) + f.walls.length;
    expect(twins).toHaveLength(n);
    expect(edges).toHaveLength(n);
    expect(twins.every((m) => !m[0].includes("data-"))).toBe(true);
    expect(Math.max(...twins.map((m) => m.index!))).toBeLessThan(Math.min(...edges.map((m) => m.index!)));
    expect(html).toContain('class="eh fence"');
  });
  it("gives the twin the colour --fp-outline and the stairs edges none", () => {
    expect(FLOORPLAN_CSS).toContain("--fp-outline:#fff");
    expect(renderFloor(ground, base).match(/class="e se"/g)?.length).toBeGreaterThan(0);
    expect(renderFloor(ground, base)).not.toMatch(/class="eh se"/);
  });
});

describe("S1.42: a device never hides a room name", () => {
  const k = 2; // scale 0.5
  const floor = (kind: "room" | "zone", devs: [number, number][], filter?: string) => {
    const f = structuredClone(ground);
    f.rooms = [{ id: "r", name: "Lounge", kind, area: "", pts: [[0, 0], [400, 0], [400, 200], [0, 200]] } as never];
    f.devices = devs.map(([x, y], i) => ({ id: `d${i}`, type: "light", entity: `light.d${i}`, x, y }) as never);
    f.doors = []; f.stairs = []; f.walls = []; f.furniture = [];
    return renderFloor(f, { scale: 0.5, ...(filter ? { filter: filter as never } : {}) });
  };
  const nameY = (html: string) => Number(html.match(/<text class="lbl(?: zone)?"[^>]* y="([\d.-]+)"[^>]*>Lounge</)![1]);
  const cy = 100;

  it("stays put with no device near", () => { expect(nameY(floor("room", []))).toBe(cy); expect(nameY(floor("room", [[20, 20]]))).toBe(cy); });
  // S23.3 replaced the five fixed rows (centroid, 32k and 64k below and above) with a search round the centroid that
  // also steps sideways and shrinks before it gives up; a covered room gets a tag. These pin what a reader sees: the
  // name leaves the icon, stays in the room, and goes to the nearest free spot.
  const nameAt = (html: string) => { const m = html.match(/<text class="lbl[^"]*"[^>]* x="([\d.-]+)" y="([\d.-]+)"[^>]*font-size="([\d.]+)"[^>]*>Lounge</)!; return [Number(m[1]), Number(m[2]), Number(m[3])]; };
  const nameBox = (html: string) => { const [x, y, s] = nameAt(html), w = 6 * 0.6 * s; return [x - w / 2, y - 0.75 * s, w, s]; };
  const offDiscs = (html: string, devs: [number, number][]) => {
    const [x, y, w, h] = nameBox(html);
    expect(x >= 0 && x + w <= 400 && y >= 0 && y + h <= 200, `in the room: ${[x, y, w, h].map(Math.round)}`).toBe(true);
    for (const [dx, dy] of devs) expect(x < dx + 16 * k && dx - 16 * k < x + w && y < dy + 16 * k && dy - 16 * k < y + h, `on the icon at ${dx},${dy}`).toBe(false);
  };
  it("moves off a device that sits on the centroid, to the nearest free spot: beside it, 48k across", () => {
    const html = floor("room", [[200, 100]]);
    offDiscs(html, [[200, 100]]);
    expect(nameAt(html).slice(0, 2)).toEqual([200 + 48 * k, cy]);
  });
  it("moves off a column of five devices through the centroid, where the old rows kept it on one", () => {
    const five: [number, number][] = [[200, 100], [200, 100 + 32 * k], [200, 100 - 32 * k], [200, 100 + 64 * k], [200, 100 - 64 * k]];
    offDiscs(floor("room", five), five);
    expect(floor("room", five)).not.toContain("lbl-on");
  });
  it("moves off a row of devices across the centroid, above or below it", () => {
    const row: [number, number][] = [40, 120, 200, 280, 360].map((x) => [x, 100]);
    offDiscs(floor("room", row), row);
  });
  // S7.15: a door is an obstacle too (the demo's "Garden pond" sat across the garage door). A door's box is its
  // line widened by half its 22-unit stroke on every side.
  const withDoor = (a: [number, number], b: [number, number]) => {
    const f = structuredClone(ground);
    f.rooms = [{ id: "r", name: "Lounge", kind: "room", area: "", pts: [[0, 0], [400, 0], [400, 200], [0, 200]] } as never];
    f.devices = []; f.stairs = []; f.walls = []; f.furniture = [];
    f.doors = [{ id: "d", name: "Door", kind: "door", a, b } as never];
    return renderFloor(f, { scale: 0.5 });
  };
  it("S7.15: moves off a door that runs through the centroid", () => {
    const [x, , w] = nameBox(withDoor([200, 60], [200, 150]));
    expect(x > 211 || x + w < 189, `name ${x}..${x + w} across the door`).toBe(true);
  });
  it("S7.15: a door whose stroke just reaches the name's box counts, one 1 unit further does not", () => {
    // The name box at the centroid spans y 83.5..105.5 (22 tall, baseline 0.75 down). A horizontal door at y 116 with
    // stroke 22 reaches up to 105 and overlaps; at y 117 its edge only touches the box, which does not count.
    expect(nameAt(withDoor([100, 116], [300, 116])).slice(0, 2)).not.toEqual([200, cy]);
    expect(nameAt(withDoor([100, 117], [300, 117])).slice(0, 2)).toEqual([200, cy]);
  });
  it("S7.15: a door far from the name leaves it at the centroid", () => { expect(nameY(withDoor([50, 190], [350, 190]))).toBe(cy); });
  it("a zone follows the same search with its smaller size", () => {
    const one = floor("zone", [[200, 100]]);
    offDiscs(one, [[200, 100]]);
    expect(nameAt(one)[2]).toBe(10 * k);
  });
  it("counts only devices the filter draws", () => { expect(nameY(floor("room", [[200, 100]], "heater"))).toBe(cy); });
  it("a device far to the side does not move the name", () => { expect(nameY(floor("room", [[380, 100]]))).toBe(cy); });
});

describe("S1.46: one text style", () => {
  it("every text class is dark grey with the white outline; no black, no dark-only rule", () => {
    expect(FLOORPLAN_CSS).toContain("--fp-text:#3a3a3a");
    expect(FLOORPLAN_CSS).toMatch(/\.val,\.lbl\{fill:var\(--fp-text\);paint-order:stroke;stroke:var\(--fp-outline\);stroke-width:3;stroke-linejoin:round\}/);
    expect(FLOORPLAN_CSS).not.toMatch(/\.(val|lbl)[^{]*\{[^}]*fill:var\(--fp-ink\)/);
    expect(FLOORPLAN_CSS).not.toMatch(/\.lbl[^{]*\{[^}]*stroke:var\(--fp-bg\)/);
  });
  it("no text carries its own fill", () => {
    const f = structuredClone(ground);
    f.extras.push({ id: "x", name: "Shed", a: [0, 0], b: [10, 10] } as never);
    for (const m of renderFloor(f, base).matchAll(/<text [^>]*>/g)) expect(m[0]).not.toMatch(/ fill=/);
  });
});

describe("S1.47: an edge of kind none", () => {
  const withNone = () => { const f = structuredClone(ground); f.rooms[0].wk[1] = "none"; return f; };
  const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
  it("draws no line and no twin on the card", () => {
    const a = renderFloor(ground, base), b = renderFloor(withNone(), base);
    expect(count(b, /<line class="e[ "][^>]*data-e/g)).toBe(count(a, /<line class="e[ "][^>]*data-e/g) - 1);
    expect(count(b, /<line class="eh/g)).toBe(count(a, /<line class="eh/g) - 1);
    expect(b).not.toContain('data-e="r0:1"');
  });
  it("the editor keeps a faint guide with data-e, so the edge can be picked again, and no twin", () => {
    const b = renderFloor(withNone(), { ...base, editor: true });
    expect(b).toContain('<line class="e none" data-e="r0:1"');
    expect(FLOORPLAN_CSS).toMatch(/\.e\.none\{[^}]*stroke-dasharray/);
  });
});

describe("an air conditioner shows what it is doing (S2.10)", () => {
  const ac = { id: "ac1", type: "ac", entity: "climate.ac", x: 100, y: 100 };
  const fl = { ...ground, devices: [ac] } as never;
  const draw = (state: string, attributes: Record<string, unknown> = {}) =>
    renderFloor(fl, { ...base, state: { "climate.ac": { state, attributes, last_changed: "2026-01-01T00:00:00Z" } } as never });
  const cls = (svg: string) => svg.match(/class="(dev dev-ac[^"]*)"/)?.[1];
  it.each([
    ["cooling", "cool", "dev dev-ac cool on"], ["heating", "heat", "dev dev-ac heat on"],
  ])("hvac_action %s draws %s", (a, state, want) => { expect(cls(draw(state, { hvac_action: a }))).toBe(want); });
  it("hvac_action idle is grey even when the mode is cool", () => { expect(cls(draw("cool", { hvac_action: "idle" }))).toBe("dev dev-ac off"); });
  it("with no hvac_action, state cool is blue, heat is orange, fan_only is on without a tint (the wind blows), dry is grey", () => {
    expect(cls(draw("cool"))).toBe("dev dev-ac cool on");
    expect(cls(draw("heat"))).toBe("dev dev-ac heat on");
    expect(cls(draw("fan_only"))).toBe("dev dev-ac on"); // Opus review: the wind blows on fan_only, so the icon is on too
    expect(cls(draw("dry"))).toBe("dev dev-ac off");
  });
  it("break it: off wins over a stale hvac_action of cooling", () => { expect(cls(draw("off", { hvac_action: "cooling" }))).toBe("dev dev-ac off"); });
  it("unavailable is unavailable, and a missing entity draws grey without throwing", () => {
    expect(cls(draw("unavailable", { hvac_action: "cooling" }))).toBe("dev dev-ac unavailable");
    expect(cls(renderFloor(fl, { ...base, state: {} as never }))).toBe("dev dev-ac off");
  });
  it("the two colour rules exist and name real tokens", () => {
    expect(FLOORPLAN_CSS).toContain(".dev-ac.cool.on{--fp-dev:var(--fp-dev-ac-cool)}");
    expect(FLOORPLAN_CSS).toContain(".dev-ac.heat.on{--fp-dev:var(--fp-dev-ac-heat)}");
  });
});

describe("unlinked appliances (S4.25)", () => {
  const heater = { id: "u1", type: "heater" as const, x: 200, y: 200, rot: 0, scale: 1 };
  const fl = { ...ground, unlinked: [heater] } as never;

  it("draws one g[data-u] group per unlinked item, class 'dev unl', with the icon path for its type", () => {
    const html = renderFloor(fl, base);
    expect(html.match(/<g[^>]*data-u="/g)).toHaveLength(1);
    const group = html.match(/<g data-u="0"[^>]*>[^]*?<\/g>/)![0];
    expect(group).toContain('class="dev unl"');
    expect(group).toContain(DEVICE_ICONS.heater);
  });

  it("never carries .on: an unlinked item has no entity state to read", () => {
    const html = renderFloor(fl, base);
    expect(html.match(/<g data-u="0"[^>]*>/)![0]).not.toContain(" on");
  });

  it("carries .sel when it is the current selection, mirroring a device", () => {
    const sel = renderFloor(fl, { ...base, selection: { t: "unl", i: 0 } });
    expect(sel.match(/<g data-u="0"[^>]*>/)![0]).toContain("dev unl sel");
    const none = renderFloor(fl, { ...base, selection: { t: "dev", i: 0 } });
    expect(none.match(/<g data-u="0"[^>]*>/)![0]).not.toContain("sel");
  });

  it("a per-instance color becomes --fp-dev-fill; a malformed one is dropped, not thrown on", () => {
    const coloured = { ...ground, unlinked: [{ ...heater, color: "#ff0000" }] } as never;
    expect(renderFloor(coloured, base)).toMatch(/data-u="0"[^>]*style="[^"]*--fp-dev-fill:#ff0000/);
    const bad = { ...ground, unlinked: [{ ...heater, color: "red" }] } as never;
    expect(renderFloor(bad, base).match(/<g data-u="0"[^>]*>/)![0]).not.toContain("--fp-dev-fill");
  });

  it("scale changes the group's transform scale, distinct from the plan's own k", () => {
    const small = renderFloor({ ...ground, unlinked: [{ ...heater, scale: 0.25 }] } as never, base);
    const big = renderFloor({ ...ground, unlinked: [{ ...heater, scale: 4 }] } as never, base);
    const scaleOf = (svg: string) => Number(svg.match(/<g data-u="0"[^>]*>/)![0].match(/scale\(([\d.]+)\)/)![1]);
    expect(scaleOf(big)).toBeCloseTo(scaleOf(small) * 16, 3); // 4 / 0.25 = 16x
  });

  it("rot turns the glyph itself, unlike a device's icon which counter-turns to stay upright (asymmetric check, not [1,0])", () => {
    const html = renderFloor({ ...ground, unlinked: [{ ...heater, rot: 33 }] } as never, base);
    const group = html.match(/<g data-u="0"[^>]*>[^]*?<\/g>/)![0];
    expect(group).toContain('rotate(33 12 12)');
    expect(group).not.toContain("rotate(-33 12 12)"); // no counter-turn: the icon visibly rotates, like furniture
  });

  it("attached does not change the class: it is reference-only, never state (Opus finding 12 discipline)", () => {
    const withAttach = { ...ground, unlinked: [{ ...heater, attached: ["light.a"] }] } as never;
    expect(renderFloor(withAttach, base).match(/<g data-u="0"[^>]*>/)![0]).toBe(renderFloor(fl, base).match(/<g data-u="0"[^>]*>/)![0]);
  });

  it("a non-finite x or y is skipped without throwing", () => {
    const bad = { ...ground, unlinked: [{ ...heater, x: NaN }] } as never;
    expect(() => renderFloor(bad, base)).not.toThrow();
    expect(renderFloor(bad, base).match(/<g[^>]*data-u="/g)).toBeNull();
  });

  it("every UNLINKED_TYPES member has a real icon (finding 17: a union member is a decision, not a default)", () => {
    for (const t of UNLINKED_TYPES) expect(DEVICE_ICONS[t], t).toBeTruthy();
  });

  it("every DEVICE_TYPES member is decided for the Unlinked device menu, and fan is offered (spec X1: a fan with no entity is still a drawing)", () => {
    // Types a person does not place as a drawing: they need an entity to mean anything (sensors, relays, locks, people...).
    const NOT_OFFERED = ["switch", "plug", "temp", "humidity", "motion", "contact", "camera", "climate", "media", "cover", "lock", "vibration", "other", "person", "radar", "vacuum", "siren", "alarm", "access_point", "screen", "air_quality", "smoke"];
    for (const t of DEVICE_TYPES) expect((UNLINKED_TYPES as readonly string[]).includes(t) !== NOT_OFFERED.includes(t), `${t} is in exactly one list`).toBe(true);
    expect(UNLINKED_TYPES).toContain("fan");
  });

  it("the CSS fill override rule exists and names --fp-dev-fill with an idle fallback", () => {
    expect(FLOORPLAN_CSS).toContain(".dev.unl path{fill:var(--fp-dev-fill,var(--fp-idle))}");
  });

  it("counts toward contentPoints, so Re-center reaches it", () => {
    expect(contentPoints(fl).some((p) => p[0] === 200 && p[1] === 200)).toBe(true);
  });
});

describe("S7.1: labels never overprint each other", () => {
  type Box = [number, number, number, number]; // x, y, w, h in the screen frame, plan units
  const unesc = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  // Written out here on purpose, not imported from render.ts: the brief's estimate, len x 0.6 x size wide by size tall,
  // the baseline 0.75 of the size below the top. A device icon is its halo, a 16k disc about the icon centre, as a square.
  const boxesOf = (html: string, rotate?: { deg: number; pivot: Pt }) => {
    const scr = (p: Pt): Pt => (rotate ? rotateAbout(p, rotate.deg, rotate.pivot) : p);
    // S25.3: a room badge's numbers (class rb-t) are not labels; tests/core/rollup.test.ts places them.
    const texts = [...html.matchAll(/<text ((?:(?!class="rb-t")[^>])*)>([^<]*)<\/text>/g)].map((m) => {
      const a = (n: string) => Number(m[1].match(new RegExp(` ${n}="([^"]+)"`))![1]);
      const size = a("font-size"), s = unesc(m[2]), w = s.length * 0.6 * size, [x, y] = scr([a("x"), a("y")]);
      return { s, box: [x - w / 2, y - 0.75 * size, w, size] as Box };
    });
    // S7.8: a person's translate is a CSS transform in its style (px units, a comma); every other icon's is the attribute.
    const discs = [...html.matchAll(/<g data-[xu]="\d+"[^>]*(?: transform="|transform:)translate\(([-\d.]+)(?:px)?[ ,]([-\d.]+)(?:px)?\) scale\(([\d.]+)\)/g)].map((m) => {
      const s = Number(m[3]), [x, y] = scr([Number(m[1]) + 12 * s, Number(m[2]) + 12 * s]);
      return [x - 16 * s, y - 16 * s, 32 * s, 32 * s] as Box;
    });
    // S7.15: a door is its line widened by half its stroke, in the screen frame (a turned door's box is the box of its
    // turned endpoints, so it is a little generous off-axis, which only makes the check stricter). S8.9: only the
    // visible door line, not its invisible wider "door-hit" click-target twin (finding 3) — same position, so
    // counting both would only double-count, not change any answer, but the length assertions below want one each.
    const doors = [...html.matchAll(/<line data-d="\d+" class="(?!door-hit")[^"]*"[^>]* x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" stroke-width="(\d+)"/g)].map((m) => {
      const [x1, y1] = scr([Number(m[1]), Number(m[2])]), [x2, y2] = scr([Number(m[3]), Number(m[4])]), h = Number(m[5]) / 2;
      return [Math.min(x1, x2) - h, Math.min(y1, y2) - h, Math.abs(x2 - x1) + 2 * h, Math.abs(y2 - y1) + 2 * h] as Box;
    });
    return { texts, discs, doors };
  };
  const EPS = 0.05; // num() rounds every coordinate to 0.01
  const meet = (a: Box, b: Box) => a[0] < b[0] + b[2] - EPS && b[0] < a[0] + a[2] - EPS && a[1] < b[1] + b[3] - EPS && b[1] < a[1] + a[3] - EPS;
  const clashes = (html: string, rotate?: { deg: number; pivot: Pt }) => {
    const { texts, discs, doors } = boxesOf(html, rotate), out: string[] = [];
    texts.forEach((t, i) => {
      for (const u of texts.slice(i + 1)) if (meet(t.box, u.box)) out.push(`"${t.s}" on "${u.s}"`);
      discs.forEach((d, j) => { if (meet(t.box, d)) out.push(`"${t.s}" on icon ${j}`); });
      doors.forEach((d, j) => { if (meet(t.box, d)) out.push(`"${t.s}" on door ${j}`); });
    });
    return out;
  };
  const bare = (f: typeof ground) => { f.doors = []; f.stairs = []; f.walls = []; f.furniture = []; return f; };
  // Every value the demo can show, with units, so the value boxes are as wide as they get on a card.
  const STATE: StateOverlay = {
    "sensor.demo_living_temperature": st("23.5", { attributes: { unit_of_measurement: "°C" } }),
    "sensor.demo_bedroom_temperature": st("19", { attributes: { unit_of_measurement: "°C" } }),
    "sensor.demo_bathroom_humidity": st("54", { attributes: { unit_of_measurement: "%" } }),
    "light.demo_living": st("on"), "light.demo_kitchen": st("on"), "binary_sensor.demo_hall_motion": st("on"),
  };
  const pivot = planPivot(L);

  // Scale 1 is the card; 0.5 is the editor zoomed out, where the text is twice as big against the plan.
  for (const name of ["ground", "first"] as const)
    for (const scale of [1, 0.5])
      for (const deg of [0, 90])
        it(`the demo's ${name} floor at scale ${scale}, turned ${deg}: no text on another text, on an icon or on a door`, () => {
          const rotate = deg ? { deg, pivot } : undefined;
          const f = L.floors[name];
          const html = renderFloor(f, { scale, now: NOW, state: STATE, rotate });
          const { texts, discs, doors } = boxesOf(html, rotate);
          expect(texts.length).toBe(f.rooms.filter((r) => r.name && r.kind !== "fill").length + f.devices.filter((d) => d.type === "temp" || d.type === "humidity").length);
          expect(discs.length).toBe(f.devices.length);
          expect(doors.length).toBe(f.doors.length);
          expect(clashes(html, rotate)).toEqual([]);
        });

  it("two tiny neighbouring zones whose names meet at the centroid end up on different rows", () => {
    const f = bare(structuredClone(ground));
    const wk = ["boundary", "boundary", "boundary", "boundary"];
    f.rooms = [
      // 60 wide each, 40 apart: each name fits its zone (a 40 wide one would send it outside, 2026-10-02) and they meet
      { id: "a", name: "Reading nook", kind: "zone", area: "", pts: [[0, 0], [60, 0], [60, 40], [0, 40]], wk },
      { id: "b", name: "Music stand", kind: "zone", area: "", pts: [[40, 0], [100, 0], [100, 40], [40, 40]], wk },
    ] as never;
    f.devices = [];
    const html = renderFloor(f, { scale: 1 });
    const y = (n: string) => Number(html.match(new RegExp(`<text class="lbl zone"[^>]* y="([\\d.-]+)"[^>]*>${n}<`))![1]);
    expect(y("Reading nook")).toBe(20); // the first keeps its centroid
    expect(Math.abs(y("Music stand") - 20)).toBeGreaterThanOrEqual(10); // at least a whole row (size 10) away
    expect(clashes(html)).toEqual([]);
  });

  it("a room name, a zone label and a sensor value on one spot all get a place of their own", () => {
    const f = bare(structuredClone(ground));
    f.rooms = [
      { id: "r", name: "Study", kind: "room", area: "", pts: [[0, 0], [200, 0], [200, 200], [0, 200]], wk: ["wall", "wall", "wall", "wall"] },
      { id: "z", name: "Desk corner", kind: "zone", area: "", pts: [[0, 0], [200, 0], [200, 200], [0, 200]], wk: ["boundary", "boundary", "boundary", "boundary"] },
    ] as never;
    f.devices = [{ id: "t", type: "temp", entity: "sensor.t", x: 100, y: 150 }] as never;
    const html = renderFloor(f, { scale: 1, now: NOW, state: { "sensor.t": st("21.5", { attributes: { unit_of_measurement: "°C" } }) } });
    expect(html).toMatch(/<text class="lbl" x="100" y="100"[^>]*>Study</); // the name goes first and keeps its centroid
    for (const t of [">Desk corner<", ">21.5\u202F°C<"]) expect(html).toContain(t);
    expect(clashes(html)).toEqual([]);
  });

  it("a sensor value tries below its icon, then above, then to the right", () => {
    const f = bare(structuredClone(ground));
    f.rooms = [];
    const t = { id: "t", type: "temp", entity: "sensor.t", x: 100, y: 100 };
    const sw = (id: string, y: number) => ({ id, type: "switch", entity: `switch.${id}`, x: 100, y });
    const valAt = (devs: object[]) => {
      const html = renderFloor({ ...f, devices: devs } as never, { scale: 1, now: NOW, state: { "sensor.t": st("7") } });
      expect(clashes(html)).toEqual([]);
      const m = html.match(/<text class="val" x="([\d.-]+)" y="([\d.-]+)"/)!;
      return [Number(m[1]), Number(m[2])];
    };
    const below = valAt([t]);
    expect(below[0]).toBe(100); expect(below[1]).toBeGreaterThan(116);
    const above = valAt([t, sw("s", 140)]);
    expect(above[0]).toBe(100); expect(above[1]).toBeLessThan(84);
    const right = valAt([t, sw("s", 140), sw("u", 60)]);
    expect(right[0]).toBeGreaterThan(116); expect(Math.abs(right[1] - 100)).toBeLessThan(8);
  });

  it("break it: a name longer than its room still draws, whole, at the centroid", () => {
    const f = bare(structuredClone(ground));
    const long = "Storage and laundry!"; // 20 characters in a 100 cm store room: about 168 cm of text
    f.rooms = [{ id: "s", name: long, kind: "room", area: "", pts: [[0, 0], [100, 0], [100, 100], [0, 100]], wk: ["wall", "wall", "wall", "wall"] }] as never;
    f.devices = [];
    expect(renderFloor(f, { scale: 1 })).toMatch(new RegExp(`<text class="lbl" x="50" y="50"[^>]*>${long}<`));
  });

  it("break it: with every spot in the room taken, the name is a tag on top, the one documented overlap (S23.3)", () => {
    const f = bare(structuredClone(ground));
    f.rooms = [{ id: "s", name: "Store", kind: "room", area: "", pts: [[0, 0], [100, 0], [100, 100], [0, 100]], wk: ["wall", "wall", "wall", "wall"] }] as never;
    f.devices = [10, 30, 50, 70, 90].flatMap((x) => [10, 30, 50, 70, 90].map((y) => ({ id: `d${x}-${y}`, type: "switch", entity: `switch.d${x}_${y}`, x, y }))) as never;
    const html = renderFloor(f, { scale: 1 });
    expect(html).toMatch(/<text class="lbl lbl-on" [^>]*>Store</);
    const out = clashes(html);
    expect(out.length).toBeGreaterThan(0);
    for (const c of out) expect(c).toMatch(/^"Store" on icon \d+$/);
  });

  // 2026-10-02: small rooms. A name wider than its room shrinks (floor 7k) and, when even that is too wide, goes
  // outside with a leader line; a name is also kept off a smaller room drawn inside its own (Garden / Garden pond).
  const sq = (w: number, h = 100): Pt[] => [[0, 0], [w, 0], [w, h], [0, h]];
  const roomLayout = (name: string, w: number, kind = "room") => {
    const f = bare(structuredClone(ground));
    f.rooms = [{ id: "s", name, kind, area: "", pts: sq(w), wk: ["wall", "wall", "wall", "wall"] }] as never;
    f.devices = [];
    return f;
  };
  const labelOf = (html: string, name: string) => {
    const m = html.match(new RegExp(`<text class="lbl[^"]*" x="([\\d.-]+)" y="([\\d.-]+)"[^>]* font-size="([\\d.]+)"[^>]*>${name}<`))!;
    return { x: Number(m[1]), y: Number(m[2]), size: Number(m[3]) };
  };

  for (const scale of [1, 0.5])
    it(`the demo's Garden name stays off the pond inside it, and the pond's name, wider than the pond, goes out on a leader (scale ${scale})`, () => {
      const f = L.floors.ground, k = 1 / scale;
      const html = renderFloor(f, { scale, now: NOW, state: STATE });
      const pond = f.rooms.find((r) => r.name === "Garden pond")!;
      const g = labelOf(html, "Garden"), p = labelOf(html, "Garden pond");
      const inside = (x: number, y: number, poly: Pt[]) => poly.reduce((c, a, i) => { const b = poly[(i + poly.length - 1) % poly.length]; return (a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !c : c; }, false);
      expect(inside(g.x, g.y, pond.pts as Pt[])).toBe(false);
      expect(p.size).toBeCloseTo(7 * k, 5); // shrunk to the floor
      expect(html).toContain('class="lbl-leader"');
      expect(clashes(html)).toEqual([]);
      // and the leader line does not run across another name
      const m = html.match(/<line class="lbl-leader"[^>]* x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/)!;
      const seg: Box = [Math.min(+m[1], +m[3]) - 0.5, Math.min(+m[2], +m[4]), 1, Math.abs(+m[4] - +m[2])];
      for (const t of boxesOf(html).texts) if (t.s !== "Garden pond") expect(meet(seg, t.box), `leader on "${t.s}"`).toBe(false);
    });

  it("a name longer than its room shrinks, stays above the floor, draws whole and needs no leader", () => {
    const html = renderFloor(roomLayout("Utility room", 60), { scale: 1 }); // 12 characters: 86 wide at 12, the room is 60
    const t = labelOf(html, "Utility room");
    expect(t.size).toBeLessThan(12);
    expect(t.size).toBeGreaterThanOrEqual(7);
    expect(t.x).toBe(30);
    expect(t.size * 0.6 * 12).toBeLessThanOrEqual(60 + 0.05); // it now fits the room
    expect(html).not.toContain("lbl-leader");
  });

  it("a name that fits keeps its full size", () => {
    const t = labelOf(renderFloor(roomLayout("Store", 100), { scale: 1 }), "Store");
    expect(t.size).toBe(12); // S23.1: a room name is 12
  });

  it("a zone label shrinks to 6k at the least", () => {
    const t = labelOf(renderFloor(roomLayout("Reading nook", 40, "zone"), { scale: 1 }), "Reading nook");
    expect(t.size).toBe(6);
  });

  it("a name too wide even at the floor goes just outside its room on a leader line, whole, at the floor size", () => {
    const html = renderFloor(roomLayout("Utility room", 40), { scale: 1 }); // 12 x 0.6 x 7 = 50 wide in a 40 room
    const t = labelOf(html, "Utility room");
    expect(t.size).toBe(7);
    expect(t.y < 0 || t.y > 100 + 7).toBe(true); // above or below the 100 cm room, not in it
    const m = html.match(/<line class="lbl-leader"[^>]* x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/)!;
    expect(m).not.toBeNull();
    expect([Number(m[1]), Number(m[2])]).toEqual([20, 50]); // from the room's anchor
    expect(html.indexOf("lbl-leader")).toBeLessThan(html.indexOf(">Utility room<")); // under the text
    expect(clashes(html)).toEqual([]);
  });

  it("break it: a name wider than its room never carries markup out of the text", () => {
    const html = renderFloor(roomLayout('"><script>x', 30), { scale: 1 });
    expect(html).not.toContain("<script>");
    expect(html).toContain("lbl-leader");
  });
});

describe("renderFloor: trace image (S7.11)", () => {
  const SRC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
  const traced = (t: Partial<NonNullable<Layout["floors"][string]["trace"]>> = {}) =>
    ({ ...structuredClone(ground), trace: { src: SRC, x: 10, y: -20, w: 500, rot: 90, alpha: 0.3, on: true, ...t } });

  it("with trace: true draws <image class=\"trace\"> first, with href, x, y, width, opacity and transform", () => {
    const html = renderFloor(traced(), { scale: 0.5, trace: true });
    expect(html.startsWith('<image class="trace"')).toBe(true);
    const img = html.slice(0, html.indexOf("/>") + 2);
    expect(img).toContain(`href="${SRC}"`);
    expect(img).toContain('x="10"');
    expect(img).toContain('y="-20"');
    expect(img).toContain('width="500"');
    expect(img).toContain('opacity="0.3"');
    expect(img).toContain('transform="rotate(90 10 -20)"');
    expect(html.match(/<image/g)).toHaveLength(1);
  });

  it("stays first inside a turned plan and inside a theme group", () => {
    const html = renderFloor(traced(), { scale: 0.5, trace: true, theme: "light", rotate: { deg: 90, pivot: [0, 0] } });
    expect(html).toMatch(/^<g data-theme="light"><g class="plan-turn"[^>]*><image class="trace"/);
  });

  it("draws nothing without the option, with the option false, or with on: false", () => {
    expect(renderFloor(traced(), { scale: 0.5 })).not.toContain("<image");
    expect(renderFloor(traced(), { scale: 0.5, trace: false })).not.toContain("<image");
    expect(renderFloor(traced({ on: false }), { scale: 0.5, trace: true })).not.toContain("<image");
    expect(renderFloor(traced(), { scale: 0.5 })).toBe(renderFloor(ground, { scale: 0.5 }));
  });

  it("draws nothing for an untrusted src that validate would refuse, and never lets a quote out", () => {
    for (const src of [`${SRC}"><script>alert(1)</script>`, "javascript:alert(1)", "data:image/svg+xml;base64,PHN2Zz4="]) {
      const html = renderFloor(traced({ src }), { scale: 0.5, trace: true });
      expect(html, src).not.toContain("<image");
      expect(html, src).not.toContain("<script");
    }
    expect(renderFloor(traced({ w: 0 }), { scale: 0.5, trace: true })).not.toContain("<image");
    expect(renderFloor(traced({ x: NaN }), { scale: 0.5, trace: true })).not.toContain("<image");
  });
});

describe("S7.6 night", () => {
  const nightRows = (html: string) => [...html.matchAll(/<polygon data-night="(\d+)" class="room-night( out)?( lit)?"/g)].map((m) => [Number(m[1]), !!m[3]] as const);
  const outRows = (html: string) => [...html.matchAll(/<polygon data-night="(\d+)" class="room-night( out)?( lit)?"/g)].filter((m) => m[2]).map((m) => Number(m[1]));

  it("sets class night on the root, with or without a plan theme", () => {
    expect(renderFloor(ground, { ...base, night: true })).toMatch(/^<g class="night">/);
    expect(renderFloor(ground, { ...base, night: true, theme: "light" })).toMatch(/^<g data-theme="light" class="night">/);
  });

  it("without night draws no overlay and no night class", () => {
    const html = renderFloor(ground, { ...base, theme: "light", state: { "light.demo_living": st("on") } });
    expect(html).not.toMatch(/room-night|class="night"/);
  });

  it("draws one overlay per room, outdoor kinds included, none for the zone or the stairs", () => {
    // ground: 0 Living, 1 Kitchen, 2 Hall (room), 3 Reading corner (zone), 4 Garden, 5 Pavement, 6 Garden pond (water); one staircase.
    const rows = nightRows(renderFloor(ground, { ...base, night: true }));
    expect(rows.map((r) => r[0])).toEqual([0, 1, 2, 4, 5, 6]);
    expect(rows.every((r) => !r[1])).toBe(true);
  });

  it("marks lit exactly the rooms with an on light inside them", () => {
    const rows = nightRows(renderFloor(ground, { ...base, night: true, state: { "light.demo_kitchen": st("on"), "light.demo_living": st("off") } }));
    expect(rows.filter((r) => r[1]).map((r) => r[0])).toEqual([1]);
    // a bound light that is on through its switch alone counts, as it does for room_glow
    const bound = nightRows(renderFloor(ground, { ...base, night: true, state: { "switch.demo_living_relay": st("on") } }));
    expect(bound.filter((r) => r[1]).map((r) => r[0])).toEqual([0]);
  });

  it("the overlay sits over the room fills and stairs, under the walls and devices", () => {
    const html = renderFloor(ground, { ...base, night: true });
    const firstNight = html.indexOf('class="room-night'), lastRoom = html.lastIndexOf("<polygon data-r="), stairs = html.lastIndexOf("<g data-s="), wall = html.indexOf('<line class="eh'), dev = html.indexOf("<g data-x=");
    expect(firstNight).toBeGreaterThan(lastRoom);
    expect(firstNight).toBeGreaterThan(stairs);
    expect(firstNight).toBeLessThan(wall);
    expect(firstNight).toBeLessThan(dev);
  });

  it("every room kind is a decision: overlaid or not", () => {
    const decided: Record<RoomKind, boolean> = { room: true, garden: true, pavement: true, road: true, fill: true, terrace: true, water: true, structure: false, zone: false };
    for (const kind of ROOM_KINDS) {
      const f = structuredClone(ground);
      f.rooms = [{ id: "k", name: "K", area: "", kind, pts: [[0, 0], [100, 0], [100, 100], [0, 100]], wk: Array(4).fill(kind === "zone" ? "boundary" : "wall") }];
      expect(nightRows(renderFloor(f, { ...base, night: true })).length, kind).toBe(decided[kind] ? 1 : 0);
    }
  });

  it("marks the outdoor kinds `out` so they get moonlight instead of the veil; every kind decided", () => {
    // ground: 4 Garden, 5 Pavement, 6 Garden pond (water) are outdoors; 0..2 are rooms.
    expect(outRows(renderFloor(ground, { ...base, night: true }))).toEqual([4, 5, 6]);
    const decided: Record<RoomKind, boolean> = { room: false, garden: true, pavement: true, road: true, fill: false, terrace: true, water: true, structure: false, zone: false };
    for (const kind of ROOM_KINDS) {
      const f = structuredClone(ground);
      f.rooms = [{ id: "k", name: "K", area: "", kind, pts: [[0, 0], [100, 0], [100, 100], [0, 100]], wk: Array(4).fill(kind === "zone" ? "boundary" : "wall") }];
      const html = renderFloor(f, { ...base, night: true });
      expect(outRows(html).length, kind).toBe(decided[kind] && kind !== "structure" && kind !== "zone" ? 1 : 0);
    }
  });

  it("an outdoor room with a light on keeps both marks: out and lit", () => {
    const f = structuredClone(ground);
    const g = f.rooms.findIndex((r) => r.kind === "garden");
    f.devices.push({ id: "lamp", type: "light", entity: "light.garden_lamp", x: f.rooms[g].pts[0][0] + 5, y: f.rooms[g].pts[0][1] + 5 });
    const html = renderFloor(f, { ...base, night: true, state: { "light.garden_lamp": st("on") } });
    expect(html).toContain(`<polygon data-night="${g}" class="room-night out lit"`);
  });

  it("Break it: a light outside every room, or at a non-finite point, lights nothing and throws nothing", () => {
    const f = structuredClone(ground);
    f.devices.push({ id: "stray", type: "light", entity: "light.stray", x: 5000, y: 5000 });
    f.devices.push({ id: "nan", type: "light", entity: "light.nan", x: NaN, y: 10 });
    const html = renderFloor(f, { ...base, night: true, state: { "light.stray": st("on"), "light.nan": st("on") } });
    expect(nightRows(html).length).toBe(6);
    expect(nightRows(html).filter((r) => r[1])).toEqual([]);
  });

  it("the stylesheet fills the overlay with --fp-night, clears a lit one, and never takes a click", () => {
    expect(FLOORPLAN_CSS).toContain(".night .room-night{fill:var(--fp-night)}");
    expect(FLOORPLAN_CSS).toContain(".night .room-night.lit{fill:none}");
    expect(FLOORPLAN_CSS).toContain(".room-night{fill:none;pointer-events:none}");
    expect(FLOORPLAN_CSS).toContain(".night .room-night.out:not(.lit){fill:var(--fp-moon)}");
  });
});

describe("S7.8: people on the plan", () => {
  // The demo ground floor without its devices: the positions below are the room's own, with no other icon to avoid.
  const empty = { ...structuredClone(ground), devices: [] as typeof ground.devices };
  const n0 = 0;
  const P = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "person", entity: `person.${id}`, x: 200, y: 520, ...extra });
  const draw = (people: unknown[], state: StateOverlay, f0 = empty) => renderFloor({ ...structuredClone(f0), devices: [...f0.devices, ...people] } as never, { ...base, state });
  const openTag = (html: string, i = n0) => html.match(new RegExp(`<g data-x="${i}"[^>]*>`))![0];
  const groupOf = (html: string, i = n0) => { const s = html.indexOf(openTag(html, i)); return html.slice(s, html.indexOf('<g data-x="', s + 5) > 0 ? html.indexOf('<g data-x="', s + 5) : undefined); };
  const classesOf = (html: string, i = n0) => openTag(html, i).match(/class="([^"]*)"/)![1].split(" ");
  /** The icon's centre, from its translate (attribute or CSS) plus half the 24-unit glyph box times its scale. */
  const centreOf = (html: string, i = n0): Pt => {
    const m = openTag(html, i).match(/translate\((-?[\d.]+)(?:px)?[ ,]+(-?[\d.]+)(?:px)?\) scale\(([\d.]+)\)/)!;
    const k = Number(m[3]);
    return [Number(m[1]) + 12 * k, Number(m[2]) + 12 * k];
  };
  const near = (a: Pt, b: Pt) => { expect(a[0]).toBeCloseTo(b[0], 1); expect(a[1]).toBeCloseTo(b[1], 1); };
  const inRect = (p: Pt, x0: number, y0: number, x1: number, y1: number) => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1;

  it("home is full and on; not_home or any other zone is away and not on", () => {
    const home = classesOf(draw([P("a")], { "person.a": st("home") }));
    expect(home).toEqual(expect.arrayContaining(["dev-person", "on", "home"]));
    expect(home).not.toContain("away");
    for (const s of ["not_home", "Work"]) {
      const c = classesOf(draw([P("a")], { "person.a": st(s) }));
      expect(c, s).toContain("away");
      expect(c, s).not.toContain("on");
      expect(c, s).not.toContain("home");
    }
  });

  it("unavailable and unknown read as every other device: unavailable, neither home nor away", () => {
    for (const s of ["unavailable", "unknown"]) {
      const c = classesOf(draw([P("a")], { "person.a": st(s) }));
      expect(c, s).toContain("unavailable");
      expect(c, s).not.toContain("home");
      expect(c, s).not.toContain("away");
    }
  });

  it("away draws an away mark inside the icon group; home does not", () => {
    expect(groupOf(draw([P("a")], { "person.a": st("not_home") }))).toContain('class="away-mark"');
    expect(groupOf(draw([P("a")], { "person.a": st("home") }))).not.toContain("away-mark");
  });

  it("with no room sensor the icon stays where it was placed", () => {
    near(centreOf(draw([P("a")], { "person.a": st("home") })), [200, 520]);
  });

  it("a room sensor whose state names Kitchen moves the icon to the kitchen's centroid", () => {
    near(centreOf(draw([P("a", { room: "sensor.a_room" })], { "person.a": st("home"), "sensor.a_room": st("Kitchen") })), [650, 200]);
  });

  it("break it: the kitchen light sits at the centroid; the person moves beside it, inside the kitchen, never over it", () => {
    const n = ground.devices.length;
    const html = draw([P("a", { room: "sensor.r" })], { "person.a": st("home"), "sensor.r": st("Kitchen") }, ground);
    const p = centreOf(html, n);
    expect(Math.hypot(p[0] - 650, p[1] - 200)).toBeGreaterThanOrEqual(64); // 32k at k = 2: the two discs do not touch
    expect(inRect(p, 500, 0, 800, 400)).toBe(true);
    near(centreOf(html, 1), [650, 200]); // the light itself never moves
  });

  it("area_id and area attributes match too, case-insensitively", () => {
    near(centreOf(draw([P("a", { room: "sensor.r" })], { "person.a": st("home"), "sensor.r": st("on", { attributes: { area_id: "kitchen" } }) })), [650, 200]);
    near(centreOf(draw([P("a", { room: "sensor.r" })], { "person.a": st("home"), "sensor.r": st("on", { attributes: { area: "KITCHEN" } }) })), [650, 200]);
  });

  it("a room's area is matched before any room's name", () => {
    const f = structuredClone(empty);
    f.rooms[0].area = "kitchen"; // Living now carries the HA area "kitchen"; the room named Kitchen another one
    f.rooms[1].area = "cucina";
    near(centreOf(draw([P("a", { room: "sensor.r" })], { "person.a": st("home"), "sensor.r": st("kitchen") }, f)), [250, 200]);
  });

  it("two people in one room have different spots, both inside the room, their discs apart", () => {
    const html = draw([P("a", { room: "sensor.ra" }), P("b", { room: "sensor.rb" })], { "person.a": st("home"), "person.b": st("home"), "sensor.ra": st("Kitchen"), "sensor.rb": st("Kitchen") });
    const a = centreOf(html, n0), b = centreOf(html, n0 + 1);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(64); // two 16k discs at scale 0.5, k = 2
    for (const p of [a, b]) expect(inRect(p, 500, 0, 800, 400)).toBe(true);
  });

  it("break it: five people in one room all get their own spot", () => {
    const people = [0, 1, 2, 3, 4].map((i) => P(`p${i}`, { room: `sensor.r${i}` }));
    const state: StateOverlay = {};
    for (let i = 0; i < 5; i++) { state[`person.p${i}`] = st("home"); state[`sensor.r${i}`] = st("Kitchen"); }
    const html = draw(people, state);
    const cs = people.map((_, i) => centreOf(html, n0 + i));
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(Math.hypot(cs[i][0] - cs[j][0], cs[i][1] - cs[j][1])).toBeGreaterThanOrEqual(64);
  });

  it("an unmatched room, not_home, unknown, unavailable or a missing sensor keeps the placed spot", () => {
    for (const s of ["Garage", "not_home", "unknown", "unavailable", ""])
      near(centreOf(draw([P("a", { room: "sensor.r" })], { "person.a": st("home"), "sensor.r": st(s) })), [200, 520]);
    near(centreOf(draw([P("a", { room: "sensor.r" })], { "person.a": st("home") })), [200, 520]);
  });

  it("a person who moved is placed at the room, so the room's name moves off the icon", () => {
    const f = structuredClone(ground);
    f.doors = []; f.stairs = []; f.walls = []; f.furniture = []; f.devices = [];
    f.rooms = [{ id: "d", name: "Den", kind: "room", area: "", pts: [[0, 0], [400, 0], [400, 400], [0, 400]], wk: ["wall", "wall", "wall", "wall"] }] as never;
    const nameAt = (html: string) => html.match(/<text class="lbl" x="([\d.-]+)" y="([\d.-]+)"[^>]*>Den</)!.slice(1).join(",");
    const person = [{ id: "a", type: "person", entity: "person.a", x: 50, y: 50, room: "sensor.r" }];
    expect(nameAt(draw(person, { "person.a": st("home") }, f))).toBe("200,200");
    expect(nameAt(draw(person, { "person.a": st("home"), "sensor.r": st("Den") }, f))).not.toBe("200,200");
  });

  it("the icon's position is a CSS transform, so the class rule's transition can animate a move", () => {
    const g = openTag(draw([P("a")], { "person.a": st("home") }));
    expect(g).toMatch(/style="[^"]*transform:translate\(-?[\d.]+px,-?[\d.]+px\) scale\([\d.]+\)/);
    expect(g).not.toMatch(/ transform="/);
    expect(FLOORPLAN_CSS).toContain(".dev-person{transition:transform .6s ease}");
    expect(FLOORPLAN_CSS).toContain(".dev-person.away{opacity:.35}");
  });

  it("break it: a person's names are escaped like any other device", () => {
    const html = draw([P("a", { name: '"><script>' })], { "person.a": st("home") });
    expect(html).not.toContain("<script>");
  });
});

describe("S7.9: mmWave radar targets", () => {
  // The demo ground floor without its devices, same approach as S7.8's people tests: predictable positions, no other icon in the way.
  const empty = { ...structuredClone(ground), devices: [] as typeof ground.devices };
  const R = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "radar", entity: `binary_sensor.${id}`, x: 200, y: 300, ...extra });
  const draw = (radars: unknown[], state: StateOverlay, f0 = empty) => renderFloor({ ...structuredClone(f0), devices: [...f0.devices, ...radars] } as never, { ...base, state });
  const targets = (html: string) => [...html.matchAll(/<circle class="target" cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"\/>/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as const);

  it("a target at x=0, y=2000mm with rot 90 draws 200cm screen-right of the icon (the brief's own example)", () => {
    const html = draw([R("r", { rot: 90, targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("0"), "sensor.ty": st("2000") });
    const [[cx, cy]] = targets(html);
    expect(cx).toBeCloseTo(200 + 200, 1); // 200cm to the right of the icon's own x=200
    expect(cy).toBeCloseTo(300, 1); // same height: rot 90 turns "ahead" from up to right
  });

  it("rot 0: forward (y) is screen-up, right (x) is screen-right, asymmetric values so an axis swap would fail", () => {
    const html = draw([R("r", { targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("500"), "sensor.ty": st("1500") }); // x=50cm right, y=150cm ahead
    const [[cx, cy]] = targets(html);
    expect(cx).toBeCloseTo(200 + 50, 1);
    expect(cy).toBeCloseTo(300 - 150, 1); // "ahead" moves up (smaller y)
  });

  it("a non-numeric or unavailable reading draws nothing for that pair; a missing sensor too", () => {
    for (const bad of [st("unavailable"), st("unknown"), st("not-a-number")]) {
      const html = draw([R("r", { targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("100"), "sensor.ty": bad });
      expect(targets(html), bad.state).toHaveLength(0);
    }
    const html = draw([R("r", { targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("100") }); // sensor.ty missing entirely
    expect(targets(html)).toHaveLength(0);
  });

  it("Opus review 2026-09-25: an empty slot reads 0/0 (what an LD2450 reports for no target) and draws nothing; a blank state draws nothing", () => {
    const one = (x: string, y: string) => targets(draw([R("r", { targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st(x), "sensor.ty": st(y) }));
    expect(one("0", "0")).toHaveLength(0); // Number("0") is finite, so without the rule a dot sat on the sensor itself
    expect(one("", "")).toHaveLength(0); // Number("") is 0, same trap
    expect(one(" ", "100")).toHaveLength(0); // Number(" ") is 0 too
    expect(one("0", "100")).toHaveLength(1); // a target straight ahead is a target
    expect(one("100", "0")).toHaveLength(1);
  });

  it("three targets draw three dots", () => {
    const html = draw([R("r", { targets: [{ x: "sensor.t0x", y: "sensor.t0y" }, { x: "sensor.t1x", y: "sensor.t1y" }, { x: "sensor.t2x", y: "sensor.t2y" }] })], {
      "sensor.t0x": st("50"), "sensor.t0y": st("50"), "sensor.t1x": st("100"), "sensor.t1y": st("0"), "sensor.t2x": st("-100"), "sensor.t2y": st("0"),
    });
    expect(targets(html)).toHaveLength(3);
  });

  it("break it: twenty pairs draw twenty dots, nothing caps the count", () => {
    const pairs = Array.from({ length: 20 }, (_, i) => ({ x: `sensor.t${i}x`, y: `sensor.t${i}y` }));
    const state: StateOverlay = {};
    for (let i = 0; i < 20; i++) { state[`sensor.t${i}x`] = st(String((i + 1) * 10)); state[`sensor.t${i}y`] = st(String((i + 1) * 5)); } // i+1: 0/0 is an empty slot since the 2026-09-25 review
    expect(targets(draw([R("r", { targets: pairs })], state))).toHaveLength(20);
  });

  it("a target outside the floor's own outline is skipped, not clamped to the edge", () => {
    // The ground floor's outline is [[0,0],[800,0],[800,600],[0,600]]; forward (rot 0, y) from an icon at y=100 by 5m (500cm) lands at y=-400, outside.
    const html = draw([R("r", { x: 100, y: 100, targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("0"), "sensor.ty": st("5000") });
    expect(targets(html)).toHaveLength(0);
  });

  it("the outline check discriminates, not just always hides: the same sensor a little closer lands in bounds and is drawn", () => {
    const html = draw([R("r", { x: 100, y: 100, targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("0"), "sensor.ty": st("5000") });
    expect(targets(html)).toHaveLength(0); // 500cm ahead of y=100: outside
    const inBounds = draw([R("r", { x: 100, y: 100, targets: [{ x: "sensor.tx", y: "sensor.ty" }] })], { "sensor.tx": st("0"), "sensor.ty": st("-500") }); // 50cm behind: y=150, inside
    expect(targets(inBounds)).toHaveLength(1);
  });

  it("a target's own colour comes from --fp-dev-radar, and it takes no clicks", () => {
    expect(FLOORPLAN_CSS).toContain(".target{fill:var(--fp-dev-radar);stroke:var(--fp-outline);stroke-width:1;vector-effect:non-scaling-stroke;pointer-events:none}");
  });

  it("a radar with a presence entity wears the on class and --fp-dev-radar like any other device", () => {
    expect(FLOORPLAN_CSS).toContain(".dev-radar.on{--fp-dev:var(--fp-dev-radar)}");
    const html = draw([R("r")], { "binary_sensor.r": st("on") });
    const cls = html.match(/<g data-x="0" class="([^"]*)"/)![1].split(" ");
    expect(cls).toEqual(expect.arrayContaining(["dev-radar", "on"]));
  });
});

describe("S7.10: a vacuum's four states", () => {
  const empty = { ...structuredClone(ground), devices: [] as typeof ground.devices };
  const V = (extra: Record<string, unknown> = {}) => ({ id: "v", type: "vacuum", entity: "vacuum.v", x: 200, y: 300, ...extra });
  const draw = (state: StateOverlay) => renderFloor({ ...structuredClone(empty), devices: [V()] } as never, { ...base, state });
  const classOfDev = (html: string) => html.match(/<g data-x="0" class="([^"]*)"/)![1].split(" ");

  it("docked, idle and paused all read idle grey (off), never on", () => {
    for (const s of ["docked", "idle", "paused"]) {
      const cls = classOfDev(draw({ "vacuum.v": st(s) }));
      expect(cls, s).not.toContain("on");
      expect(cls, s).not.toContain("danger");
      expect(cls, s).not.toContain("spin");
    }
  });

  it("cleaning is active and spins; returning is active but does not spin", () => {
    const cleaning = classOfDev(draw({ "vacuum.v": st("cleaning") }));
    expect(cleaning).toContain("on");
    expect(cleaning).toContain("spin");
    const returning = classOfDev(draw({ "vacuum.v": st("returning") }));
    expect(returning).toContain("on");
    expect(returning).not.toContain("spin");
  });

  it("error is its own danger class, not on and not off", () => {
    const cls = classOfDev(draw({ "vacuum.v": st("error") }));
    expect(cls).toContain("danger");
    expect(cls).not.toContain("on");
    expect(cls).not.toContain("off");
  });

  it("unavailable and unknown get the standard unavailable treatment", () => {
    for (const s of ["unavailable", "unknown"]) {
      const cls = classOfDev(draw({ "vacuum.v": st(s) }));
      expect(cls, s).toContain("unavailable");
      expect(cls, s).not.toContain("on");
    }
  });

  it("Break it: cleaning without the fix would read idle grey like docked — asymmetric check that on and spin both fire", () => {
    expect(FLOORPLAN_CSS).toContain(".dev-vacuum.on{--fp-dev:var(--fp-dev-vacuum)}");
    expect(FLOORPLAN_CSS).toMatch(/\.dev-vacuum\.spin path\{[^}]*animation:fp-spin 4s linear infinite/);
  });
});

describe("0.12.16: room names sit inside their room, small and half transparent", () => {
  const bare = (f: typeof ground) => { f.doors = []; f.stairs = []; f.walls = []; f.furniture = []; return f; };
  const inside = (p: Pt, poly: Pt[]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > p[1]) !== (poly[j][1] > p[1]) && p[0] < ((poly[j][0] - poly[i][0]) * (p[1] - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
  const ell: Pt[] = [[0, 0], [300, 0], [300, 50], [50, 50], [50, 300], [0, 300]]; // the vertex mean (117, 117) is outside it
  const at = (html: string, name: string): Pt => { const m = html.match(new RegExp(`<text class="lbl[^"]*" x="([\\d.-]+)" y="([\\d.-]+)"[^>]*>${name}<`))!; return [Number(m[1]), Number(m[2]) - 8]; };
  const mk = (pts: Pt[], kind: string) => { const f = bare(structuredClone(ground)); f.rooms = [{ id: "r", name: "Laundry", kind, area: "", pts, wk: pts.map(() => "wall") }] as never; f.devices = []; return f; };
  it("an L-shaped room keeps its name inside the L, with or without an icon in the way", () => {
    for (const kind of ["room", "zone"]) {
      const html = renderFloor(mk(ell, kind), { scale: 1 });
      expect(inside(at(html, "Laundry"), ell), kind).toBe(true);
    }
    const f = mk(ell, "room"); f.devices = [{ id: "l", type: "light", entity: "light.a", x: 25, y: 25 }] as never;
    expect(inside(at(renderFloor(f, { scale: 1 }), "Laundry"), ell)).toBe(true);
  });
  it("S23.1: a room name is 12, a zone name 10 (times the scale), and neither is faded", () => {
    const html = renderFloor(mk([[0, 0], [200, 0], [200, 200], [0, 200]], "room"), { scale: 1 });
    expect(html).toMatch(/<text class="lbl"[^>]*font-size="12"[^>]*>Laundry</);
    const zone = renderFloor(mk([[0, 0], [200, 0], [200, 200], [0, 200]], "zone"), { scale: 1 });
    expect(zone).toMatch(/<text class="lbl zone"[^>]*font-size="10"[^>]*>Laundry</);
    for (const h of [html, zone]) expect(h).not.toMatch(/<text class="lbl[^>]*opacity=/);
  });
});

describe("a speaker or TV object linked to a media player shows its state", () => {
  const floorWith = (type: string, attached?: string[]) => ({ ...ground, unlinked: [{ id: "u1", type, name: "Obj", x: 100, y: 100, rot: 0, scale: 1, ...(attached ? { attached } : {}) }] }) as unknown as typeof ground;
  const st = (entity: string, state: string) => ({ state: { [entity]: { state, attributes: {} } } }) as unknown as Partial<StateOverlay>;
  const html = (type: string, attached: string[] | undefined, state?: [string, string]) => renderFloor(floorWith(type, attached), { ...base, ...(state ? st(state[0], state[1]) : {}) } as never);
  it.each(["speaker", "tv"])("a %s whose player is playing draws two waves and carries on", (type) => {
    const out = html(type, ["media_player.living"], ["media_player.living", "playing"]);
    expect(out.match(/class="wave/g)).toHaveLength(2);
    expect(out).toMatch(/data-u="0" class="dev unl[^"]*\bon\b/);
  });
  it("paused, idle, off or unknown: no waves, not on", () => {
    for (const s of ["paused", "idle", "off", "unavailable"]) {
      const out = html("speaker", ["media_player.living"], ["media_player.living", s]);
      expect(out, s).not.toContain('class="wave');
      expect(out, s).not.toMatch(/data-u="0" class="dev unl[^"]*\bon\b/);
    }
    expect(html("speaker", ["media_player.living"])).not.toContain('class="wave');
  });
  it("only a speaker or a TV, and only with a media_player attached, reacts", () => {
    expect(html("heater", ["media_player.living"], ["media_player.living", "playing"])).not.toContain('class="wave');
    expect(html("speaker", ["sensor.noise"], ["sensor.noise", "playing"])).not.toContain('class="wave');
  });
});

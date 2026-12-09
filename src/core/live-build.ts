// What the live state says about one floor, as plain JSON for the card's 3D view (S12.5). Every decision here is the 2D
// plan's own: this file only calls the helpers renderFloor calls (classOf, deviceMarkup, doorStateOf, motionRooms, roomAt,
// roomReadout), so the two views cannot disagree about which room is lit, which door is open or what an icon wears.
// The 3D chunk imports nothing from core, so it gets this object and draws it. A layout is untrusted (CLAUDE.md finding 1):
// nothing here throws, and a piece that cannot be read is null.
import { debugOnce } from "./debug-once";
import type { DoorState } from "./door-state";
import type { RenderOpts } from "./render";
import type { Device, Floor, Furniture, Pt } from "./schema";

// Like scene-build.ts, this file imports nothing from core at run time: the 3D chunk holds it and the card hands it the 2D
// plan's own helpers (`LiveDeps`, core/three-deps.ts), so there is one copy of them in the page.
type Render = typeof import("./render");
export type LiveDeps = Pick<Render, "acMode" | "attachedTest" | "heatedRooms" | "classOf" | "deviceMarkup" | "lightFill" | "lightOpacity" | "MOTION_PULSE_S" | "MOTION_PULSES" | "motionRooms" | "personRoom" | "pieceOn" | "polyCentre" | "roomAt" | "roomReadout" | "ROOM_OWNS">
  & Pick<typeof import("./camera-thumb"), "thumbBox" | "thumbUrl"> & Pick<typeof import("./solids"), "pieceDevice" | "bodyAir"> & Pick<typeof import("./car-status"), "carStatus"> & Pick<typeof import("./link"), "linkedStatus"> & Pick<typeof import("./door-state"), "doorStateOf"> & Pick<typeof import("./schema"), "fxScale">
  & Pick<typeof import("./air-quality"), "roomHazards"> & Pick<typeof import("./power"), "wattsOf"> & Pick<typeof import("./vacuum-map"), "vacuumLiveAt">
  & Partial<Pick<typeof import("./room-badges"), "badgeInfo" | "BADGE_ICON_PATH">>;

export interface LiveLight { device: number; room: number; at: Pt; /** The lamp's own CSS colour, or null for the theme's light colour. */ rgb: string | null; /** 0..1 */ level: number; /** S14.3: the lamp's effect size as a fraction; absent at 100 %, so a layout that never sets it gives the same JSON as before. */ scale?: number; /** S62: optional lamp kind & emission parameters. */ lamp?: Device["lamp"] & { rot?: number } }
export interface LiveDevice {
  type: string;
  /** The classes of the icon group (`dev dev-light on`), the same string the plan writes. */
  klass: string;
  /** Custom properties of the icon group (`--fp-dev-fill:...;--fp-fade:...`). */
  style: string;
  /** The inner markup of the icon: rings, halo, glyph. Built from the inlined icon table, never from the layout. */
  icon: string;
  name: string;
  /** A sensor's reading as the plan prints it ("21.5 °C", "–"), or "". */
  value: string;
  /** `on`, `off`, `unavailable` or `danger`. */
  state: string;
  /** A speaker or media device that is playing. */
  playing: boolean;
  /** A person's room sensor names a room: the centre of that room, else absent (the device's own point). */
  at?: Pt;
  /** S16.3: a camera's thumbnail: the picture url and its box in pixels, from the icon's centre (the overlay draws it, and keeps it on the view). */
  thumb?: { url: string; x: number; y: number; w: number; h: number };
}
/**
 * A linked furniture piece: `on` by the rule of the device of its type (`pieceOn`). A car piece (S35.5) adds what its entities say
 * (`carStatus`): away from its tracker, charging, an alert (an unlocked lock, an open door), and the level in whole percent or null.
 */
export interface LivePiece { on: boolean; away?: boolean; charging?: boolean; alert?: boolean; level?: number | null; /** B53.11: a plant below its threshold. */ thirsty?: boolean; /** The main entity is dead and nothing else keeps the car "on": the plan's gone mark. */ gone?: boolean; /** S100: live solar production in watts for a linked solar-panel fixture. */ solarW?: number }
export interface LiveRoomBadge { kind: string; on: boolean; tone?: "" | "heat" | "cool"; path: string }
export interface LiveRoom { name: string; at: Pt; readout: string; motion: { radar: boolean; on: boolean; v: number; pulseAge: number | null } | null; /** S100: room hazard warnings (bad air quality / smoke detected), matching 2D. */ airBad?: boolean; smoke?: boolean; /** S115: enabled room corner badges, matching 2D. */ badges?: LiveRoomBadge[] }
export interface Live3D {
  night: boolean; labels: boolean; names: boolean;
  /** S133/S134: when true, hides floating 2D device icons in 3D overlay while keeping 3D meshes and effects visible. */
  hideDeviceIcons?: boolean;
  /** S38.3: `RenderOpts.sun` passed straight through; the view works out the direction. Absent when the card gave none, so the JSON of a floor with no sun is what it was. */
  sun?: { azimuth: number; elevation: number; north?: number } | null;
  /** S82: `RenderOpts.weather` condition string passed straight through to 3D weather atmosphere. */
  weather?: string;
  /** How many times a tripped room's edge pulses, and how long one pulse is in seconds: the plan's own figures. */
  pulse: [number, number];
  lights: LiveLight[];
  /** B54.4: indices of the rooms warmed from below (`heatedRooms`, the 2D plan's rule); the view tints their floors. */
  heated: number[];
  doors: (DoorState | null)[];
  /** Per device index; null for a room's own sensor (it draws no icon of its own, DECISIONS S11.1). */
  devices: (LiveDevice | null)[];
  /** Per furniture index; null for a piece that is not linked (it has no state of its own to show). */
  pieces: (LivePiece | null)[];
  rooms: (LiveRoom | null)[];
  /** S142: active vacuum cleaning trails in floorplan cm (drawn on the 3D floor). */
  vacTrails?: Pt[][];
}

/** `liveOf`, bound to the 2D plan's helpers. The 3D chunk builds one per view; `core/live.ts` binds the real ones for the tests. */
export function makeLiveOf(d: LiveDeps): (floor: Floor, o: RenderOpts, now: number) => Live3D {
  const { acMode, attachedTest, heatedRooms, classOf, deviceMarkup, lightFill, lightOpacity, MOTION_PULSE_S, MOTION_PULSES, motionRooms, personRoom, pieceDevice, bodyAir, pieceOn, polyCentre, roomAt, roomReadout, ROOM_OWNS, doorStateOf, fxScale, carStatus, thumbBox, thumbUrl, linkedStatus, roomHazards, wattsOf, vacuumLiveAt, badgeInfo, BADGE_ICON_PATH } = d;
  const isPt = (p: unknown): p is Pt => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const ringOf = (r: { pts?: unknown } | null | undefined): Pt[] | null => (r && Array.isArray(r.pts) && r.pts.length >= 3 && r.pts.every(isPt) ? (r.pts as Pt[]) : null);
  const list = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

  function liveOf(floor: Floor, o: RenderOpts, now: number): Live3D {
    const f = (typeof floor === "object" && floor !== null ? floor : {}) as Floor;
    const devices = list<Device>(f.devices), rooms = list<Floor["rooms"][number]>(f.rooms);
    // The helpers read `r.temps` and `d.type` without a guard, so a slot that is not an object becomes an inert one of the same index.
    const solid = <T>(x: T, dummy: unknown): T => (typeof x === "object" && x !== null ? x : (dummy as T));
    const safe = { ...f, devices: devices.map((d) => solid(d, { type: "other", entity: "" })), rooms: rooms.map((r) => solid(r, { kind: "structure", pts: null })), doors: list(f.doors).map((d) => solid(d, { kind: "door" })) } as Floor;
    const isAttached = attachedTest(safe);
    const lights: LiveLight[] = [], out: (LiveDevice | null)[] = [], vacTrails: Pt[][] = [];
    devices.forEach((d, i) => {
      out.push(null);
      try {
        if (typeof d !== "object" || d === null || isAttached(d)) return;
        const p = d as { x?: number; y?: number; a?: Pt; b?: Pt };
        const at: Pt | null = isPt([p.x, p.y]) ? [p.x as number, p.y as number] : isPt(p.a) && isPt(p.b) ? [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] : null;
        if (!at) return;
        const { cls, base, style, icon, s } = deviceMarkup(safe, d, o, now, at);
        const bound = d.type === "light" && d.bound ? " bound" : "";
        const ac = d.type === "ac" || bodyAir(d) ? ` ${acMode(d, o) ?? ""}`.trimEnd() : "";
        let value = "";
        if ((d.type === "temp" || d.type === "humidity") && s) {
          const bad = !/^-?\d+(\.\d+)?$/.test(s.state.trim()) || !Number.isFinite(Number(s.state));
          value = bad ? "–" : (d.entity && o.formatState?.(d.entity)) || s.state + (typeof s.attributes.unit_of_measurement === "string" ? `\u202F${s.attributes.unit_of_measurement}` : ""); // S23.1: as render.ts
        }
        const where = d.type === "person" ? personRoom(d, rooms, o) : -1, ring = where >= 0 ? ringOf(rooms[where]) : null;
        const vl = d.type === "vacuum" && d.vacuumMap ? vacuumLiveAt(d, o.state, o.vacTrails) : null;
        if (vl && vl.trail.length >= 2) vacTrails.push(vl.trail);
        const moveAt = ring ? polyCentre(ring) : (vl?.pos ?? null);
        const ct = o.camThumb, url = ct && ct.on === true && d.type === "camera" && !ct.failed?.has(d.entity) ? thumbUrl(o.state?.[d.entity], ct.bust) : null;
        out[i] = { type: String(d.type), klass: `dev dev-${d.type}${ac}${bound} ${cls}`, style: style.join(";"), icon, name: String(d.name ?? d.id ?? ""), value, state: base, playing: (d.type === "speaker" || d.type === "media") && s?.state === "playing", ...(moveAt ? { at: moveAt } : {}), ...(url ? { thumb: { url, ...thumbBox([0, 0], ct!, 1) } } : {}) };
        if (d.type === "light" && base === "on") {
          const st = o.state?.[d.entity];
          const rot = typeof d.rot === "number" && Number.isFinite(d.rot) ? d.rot : undefined;
          lights.push({ device: i, room: roomAt(safe, at), at, rgb: lightFill(st, d), level: lightOpacity(st) ?? 1, ...(fxScale(d) !== 1 ? { scale: fxScale(d) } : {}), ...(d.lamp ? { lamp: { ...d.lamp, ...(rot !== undefined ? { rot } : {}) } } : {}) });
        }
      } catch (e) { debugOnce("3D live state: a device could not be read and draws nothing", e); }
    });
    // Same plug rule as the 2D plan (`renderFloor`): a plug's switch keeps the plug's own reading.
    const plugs = new Map(devices.filter((d) => typeof d === "object" && d !== null && d.type === "plug" && d.entity).map((d) => [d.entity, d]));
    const pieces = list<Furniture>(f.furniture).map((m, i): LivePiece | null => {
      try {
        if (typeof m === "object" && m !== null && m.symbol === "solar-panel" && typeof m.entity === "string" && m.entity) {
          const w = wattsOf(o.state?.[m.entity]);
          return w !== null && w > 0 ? { on: true, solarW: Math.round(w) } : { on: false };
        }
        const pd = typeof m === "object" && m !== null ? pieceDevice(m) : null;
        if (!pd) return null;
        const on = pieceOn(o, m, plugs);
        // B53.11: a linked plant glows when thirsty; a linked appliance with a door open or an error wears the alert colour; a robot out cleaning fades (`away`; the car badge needs a car-roof anchor, so a robot gets none).
        const lk = linkedStatus(pd, o.state as never);
        if (lk) return { on, ...(lk.status.thirsty ? { thirsty: true } : {}), ...(lk.status.alert ? { alert: true } : {}), ...(lk.status.away ? { away: true } : {}) };
        if (m.symbol !== "car") return { on };
        const c = carStatus(m, o.state as never);
        return { on, away: c.place === "away", charging: c.charging, alert: c.alert, level: c.level, ...(classOf(pd, o) === "unavailable" ? { gone: true } : {}) };
      } catch (e) { debugOnce(`3D live state: furniture ${i} could not be read`, e); return null; }
    });
    const doors = list<Floor["doors"][number]>(f.doors).map((d) => { try { return typeof d === "object" && d !== null ? doorStateOf(d, o.state) : null; } catch (e) { debugOnce("3D live state: a door could not be read", e); return null; } });
    let motion: ReturnType<typeof motionRooms> = { triggered: new Map(), pulsing: new Map() };
    try { motion = motionRooms(safe, o, now); } catch (e) { debugOnce("3D live state: the motion edges could not be worked out", e); }
    let heated: number[] = [];
    try { heated = [...heatedRooms(safe, o.state)].sort((a, b) => a - b); } catch (e) { debugOnce("3D live state: underfloor heating could not be read", e); }
    let hazards = new Map<number, { airBad: boolean; smoke: boolean }>();
    try { hazards = roomHazards(safe, o.state, roomAt); } catch (e) { debugOnce("3D live state: room hazards could not be read", e); }
    const liveRooms = rooms.map((r, i): LiveRoom | null => {
      try {
        const p = ringOf(r);
        if (!p || typeof r !== "object") return null;
        const m = motion.triggered.get(i), owns = ROOM_OWNS[r.kind], hz = hazards.get(i);
        const corner = r.badges?.corner;
        const badges = owns && badgeInfo && BADGE_ICON_PATH && (corner === "nw" || corner === "ne" || corner === "sw" || corner === "se")
          ? badgeInfo(safe, i, { state: o.state, now, plugWatts: o.plugWatts }).map((b) => ({ kind: b.kind, on: b.on, ...(b.tone ? { tone: b.tone } : {}), path: BADGE_ICON_PATH[b.kind] ?? "" }))
          : [];
        return { name: typeof r.name === "string" && r.kind !== "structure" ? r.name : "", at: polyCentre(p), readout: owns ? roomReadout(r, o.state) : "", motion: m ? { radar: m.radar, on: m.on, v: m.v, pulseAge: motion.pulsing.get(i) ?? null } : null, ...(hz?.airBad ? { airBad: true } : {}), ...(hz?.smoke ? { smoke: true } : {}), ...(badges.length ? { badges } : {}) };
      } catch (e) { debugOnce("3D live state: a room could not be read", e); return null; }
    });
    return { pulse: [MOTION_PULSES, MOTION_PULSE_S], night: !!o.night, labels: o.labels !== false, names: !!o.showNames, ...(o.sun ? { sun: o.sun } : {}), ...(o.weather ? { weather: o.weather } : {}), lights, heated, doors, devices: out, pieces, rooms: liveRooms, ...(vacTrails.length ? { vacTrails } : {}) };
  }
  return liveOf;
}

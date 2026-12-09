// The two light effects the live state draws on a floor (S12.5): the pool of a lit lamp and the motion edge of a room.
// Both are flat meshes just above the room's floor, owned here so view3d.ts keeps the scene and the pointer. Frame of the
// inputs: the plan's, cm; the meshes are in three.js' (x, up, planY). Nothing is imported from core (see palette.ts).
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, type Scene } from "three";
import { inPoly, MAX_POOLS, type Poly, type Rgb } from "./light";
import { insetBand } from "./ring";

/** cm. How far a lamp's pool reaches over a floor that has room for it; a wall cuts it short. */
export const POOL_REACH = 220;
const RAYS = 28, RINGS = 5, CLIP_STEPS = 7;
/** cm above the floor's top: clear of it for the depth buffer at any distance a house is seen from, below a skirting. */
const POOL_LIFT = 0.6, RING_LIFT = 1;
/** cm. The motion edge: a band this far in from the room's outline (past the wall), this wide. */
export const EDGE_FROM = 12, EDGE_TO = 22;

export interface LampPool { kind: string; length?: number; rot?: number; angle?: number; reach?: number }
export interface PoolSpec { at: readonly [number, number]; z: number; base: Poly; rgb: Rgb; level: number; room: number; boost: number; /** S14.3: the lamp's effect size as a fraction (1 = 100 %); the pool reaches `POOL_REACH` times it. */ scale?: number; lamp?: LampPool }

/** `MAX_POOLS` flat discs of light, made once and moved: a lamp that turns on or off changes numbers, never the scene's children. */
export function createPools(scene: Scene) {
  const n = 1 + RAYS * RINGS, index: number[] = [];
  for (let r = 0; r < RAYS; r++) {
    const a = 1 + r, b = 1 + ((r + 1) % RAYS);
    index.push(0, a, b);
    for (let k = 1; k < RINGS; k++) { const a0 = 1 + k * RAYS - RAYS + r, a1 = a0 + RAYS, b0 = 1 + k * RAYS - RAYS + ((r + 1) % RAYS), b1 = b0 + RAYS; index.push(a0, a1, b1, a0, b1, b0); }
  }
  const slots = Array.from({ length: MAX_POOLS }, () => {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(n * 3), 3));
    geo.setIndex(index);
    const mat = new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide });
    const mesh = new Mesh(geo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false; // the vertices move; a stale bounding sphere would cull a pool that is on screen
    mesh.renderOrder = 2;
    scene.add(mesh);
    return { mesh, geo, mat, key: "", room: -1, colour: "#000000", strength: 0, reach: POOL_REACH, extent: 0 };
  });
  return {
    /** Puts the lamps in the slots, nearest first; the slots left over are hidden. Only a slot whose lamp changed is touched. */
    set(specs: readonly PoolSpec[]) {
      slots.forEach((s, i) => {
        const p = specs[i];
        if (!p) { s.mesh.visible = false; s.key = ""; s.room = -1; return; }
        const scale = p.scale ?? 1, key = JSON.stringify([p.at, p.z, p.room, p.rgb, p.level, p.boost, p.base, scale, p.lamp ?? null]);
        s.mesh.visible = true;
        s.room = p.room;
        if (key === s.key) return;
        s.key = key;
        const pos = s.geo.getAttribute("position") as BufferAttribute, col = s.geo.getAttribute("color") as BufferAttribute;
        const lk = p.lamp, kind = lk?.kind;
        const strength = (kind === "street" ? 0.28 : 0.5) * Math.max(0, Math.min(1, p.level)) * p.boost, y = p.z + POOL_LIFT;
        pos.setXYZ(0, p.at[0], y, p.at[1]);
        col.setXYZ(0, p.rgb[0] * strength, p.rgb[1] * strength, p.rgb[2] * strength);
        const baseReach = kind === "desk" ? POOL_REACH * 0.7 : kind === "ceiling" ? POOL_REACH * 1.1 : kind === "pole" ? POOL_REACH * 1.4 : kind === "spot" ? POOL_REACH * 0.35 : kind === "flood" ? (lk?.reach ?? 300) : kind === "street" ? (lk?.reach ?? 450) : POOL_REACH;
        const reach = baseReach * scale;
        const floodAng = kind === "flood" ? Math.min(160, Math.max(15, lk?.angle ?? 60)) * (Math.PI / 180) : 0;
        const floodStart = (-90 + (lk?.rot ?? 0)) * (Math.PI / 180) - floodAng / 2;
        const stripRot = ((lk?.rot ?? 0) * Math.PI) / 180, stripHalf = Math.max(10, (lk?.length ?? 150) / 2), stripRad = 55 * scale;
        let extent = 0;
        for (let r = 0; r < RAYS; r++) {
          if (kind === "flood" && r === RAYS - 1) {
            for (let k = 1; k <= RINGS; k++) {
              const v = 1 + (k - 1) * RAYS + r;
              pos.setXYZ(v, p.at[0], y, p.at[1]);
              col.setXYZ(v, 0, 0, 0);
            }
            continue;
          }
          const ang = kind === "flood" ? floodStart + (r / (RAYS - 2)) * floodAng : (r / RAYS) * Math.PI * 2;
          const dx = Math.cos(ang), dy = Math.sin(ang);
          let rayReach = reach;
          if (kind === "strip") {
            const rel = ang - stripRot, ca = Math.abs(Math.cos(rel)), sa = Math.abs(Math.sin(rel));
            rayReach = Math.min(stripHalf / Math.max(0.05, ca) + stripRad * 0.4, stripRad / Math.max(0.05, sa));
          }
          // The wall stops the light: the ray is shortened until its end lies in the room (exact for a room the lamp sees whole).
          let t = 1;
          if (!inPoly(p.base, p.at[0] + dx * rayReach, p.at[1] + dy * rayReach)) {
            let lo = 0, hi = 1;
            for (let c = 0; c < CLIP_STEPS; c++) { const m = (lo + hi) / 2; if (inPoly(p.base, p.at[0] + dx * rayReach * m, p.at[1] + dy * rayReach * m)) lo = m; else hi = m; }
            t = lo;
          }
          for (let k = 1; k <= RINGS; k++) {
            const f = k / RINGS, len = rayReach * t * f, v = 1 + (k - 1) * RAYS + r;
            const fall = (kind === "spot" ? Math.pow(1 - f, 3) : kind === "street" ? Math.pow(1 - f, 2.8) : (1 - f) * (1 - f)) * strength;
            pos.setXYZ(v, p.at[0] + dx * len, y, p.at[1] + dy * len);
            if (len > extent) extent = len;
            col.setXYZ(v, p.rgb[0] * fall, p.rgb[1] * fall, p.rgb[2] * fall);
          }
        }
        pos.needsUpdate = true;
        col.needsUpdate = true;
        s.colour = `#${new Color(p.rgb[0], p.rgb[1], p.rgb[2]).getHexString()}`;
        s.strength = strength;
        s.reach = reach;
        s.extent = extent;
      });
    },
    info: () => slots.map((s) => ({ room: s.room, visible: s.mesh.visible, colour: s.colour, opacity: s.strength, reach: s.reach, extent: s.extent })),
    visible: () => slots.filter((s) => s.mesh.visible).length,
    dispose() { for (const s of slots) { scene.remove(s.mesh); s.geo.dispose(); s.mat.dispose(); } },
  };
}

/** One band per room along the inside of its outline, made the first time the room needs it and kept until the floor changes. */
export function createRings(scene: Scene) {
  const rings = new Map<number, { mesh: Mesh; mat: MeshBasicMaterial; base: Poly; z: number; colour: string }>();
  return {
    /** Shows the room's edge in `colour` at `opacity` (0..1), or hides it (`null`). A room whose band cannot be made shows nothing. */
    set(room: number, base: Poly, z: number, to: { colour: Color; opacity: number } | null) {
      let r = rings.get(room);
      if (!r) {
        if (!to) return;
        const flat = insetBand(base as number[][], EDGE_FROM, EDGE_TO), pos = new Float32Array((flat.length / 2) * 3);
        for (let i = 0; i < flat.length / 2; i++) { pos[i * 3] = flat[i * 2]; pos[i * 3 + 1] = z + RING_LIFT; pos[i * 3 + 2] = flat[i * 2 + 1]; }
        const geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(pos, 3));
        const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
        const mesh = new Mesh(geo, mat);
        mesh.renderOrder = 3;
        mesh.visible = false;
        scene.add(mesh);
        rings.set(room, (r = { mesh, mat, base, z, colour: "#000000" }));
      }
      r.mesh.visible = !!to && r.mesh.geometry.getAttribute("position").count > 0;
      if (!to) return;
      r.mat.color.copy(to.colour);
      r.mat.opacity = Math.max(0, Math.min(1, to.opacity));
      r.colour = `#${to.colour.getHexString()}`;
    },
    info: (rooms: readonly number[]) => rooms.map((room) => { const r = rings.get(room); return { room, visible: !!r?.mesh.visible, opacity: r?.mesh.visible ? r.mat.opacity : 0, colour: r?.colour ?? "#000000" }; }),
    /** Removes every band. `free` takes each material; the view passes one that may keep it, so its shader program is not compiled again (S22.F1). */
    dispose(free: (m: MeshBasicMaterial) => void = (m) => m.dispose()) { for (const r of rings.values()) { scene.remove(r.mesh); r.mesh.geometry.dispose(); free(r.mat); } rings.clear(); },
  };
}

/** S142: 3D vacuum cleaning trails rendered just above the floor as crisp polylines. */
export function createTrails(scene: Scene) {
  let lines: Line[] = [];
  let key = "";
  const clear = () => {
    for (const l of lines) { scene.remove(l); l.geometry.dispose(); (l.material as LineBasicMaterial).dispose(); }
    lines = [];
    key = "";
  };
  return {
    set(trails: readonly (readonly [number, number][])[], z: number, colour: Color) {
      const nextKey = trails.length ? `${z}|${colour.getHexString()}|${JSON.stringify(trails)}` : "";
      if (nextKey === key) return;
      clear();
      key = nextKey;
      for (const pts of trails) {
        if (pts.length < 2) continue;
        const pos = new Float32Array(pts.length * 3);
        for (let i = 0; i < pts.length; i++) { pos[i * 3] = pts[i][0]; pos[i * 3 + 1] = z + 2; pos[i * 3 + 2] = pts[i][1]; }
        const geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(pos, 3));
        const mat = new LineBasicMaterial({ color: colour, transparent: true, opacity: 0.78, depthWrite: false });
        const line = new Line(geo, mat);
        line.renderOrder = 4;
        scene.add(line);
        lines.push(line);
      }
    },
    dispose: clear,
  };
}

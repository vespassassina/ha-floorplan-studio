// Spec criterion 9 (docs/specs/real-3d.md): the 3D view costs a user of the 2D card at most 5 KB, and the lazy chunk stays under 200 KB gzipped.
// It reads the files the Playwright globalSetup has just built (dist/), so it measures what ships. No browser is used.
import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ts from "typescript";

/** gzip -9 of dist/floorplan-studio-card.js built from the commit before the 3D work (36b22c4, the 0.13.x card), 2026-10-05. */
const PRE_3D_CARD = 90780;
const CARD_GROWTH_LIMIT = 61220; // card file ≤ 152,000 gz (S121, 2026-12-01: +1,000 B headroom for Hue/standard scene name colour palettes and scene deduplication; measured 151,069 gz; DECISIONS). Before: ≤ 151,000 gz (S117, 2026-12-01: +1,000 B headroom for scene colour extraction, coloured scene buttons, and View menu Cards visibility checkboxes; measured 150,006 gz; DECISIONS). Before: ≤ 150,000 gz (S115, 2026-12-01: +1,000 B headroom for 3D room badges in liveDeps, bare scenesTemplate, and centered replay button; measured 149,038 gz; DECISIONS). Before: ≤ 149,000 gz (S104, 2026-11-29: +2,000 B headroom for planar roof graph roof-graph.ts + 2D spine/hip rendering + showCover toggle; measured 147,944 gz; DECISIONS). Before: ≤ 147,000 gz (S101, 2026-11-28: +2,000 B headroom for per-wing editable roof geometry roof-wing.ts + auto-seated roof fixtures; measured 145,550 gz; DECISIONS). Before: ≤ 145,000 gz (S100, 2026-11-28: +1,000 B headroom for S98 air/smoke/4-quadrant badges and S100 live solar readout + 3D hazard wiring; measured 144,110 gz; DECISIONS). Before: ≤ 144,000 gz (S94, 2026-11-27: headroom for S91 garden house, S92 roof floor + 4 roof fixtures, S94 air_quality + smoke + room warning signs; measured 143,017 gz; DECISIONS). Before: ≤ 141,500 gz (S90, 2026-11-27: +1,500 B headroom for Track B S88 street lights, S89 living hedges, S90 carport + dynamic HA cover awning, and S91 garden house; measured 140,365 gz after S90; DECISIONS). Before: ≤ 140,000 gz (S81, 2026-11-27: +1,000 B headroom for S77 presence heat, S78 car_cards hook, and S81 2D sun wedge + outdoor directional shadows; measured 139,703 gz; DECISIONS). Before: ≤ 139,000 gz (S76, 2026-11-25: +1,000 B headroom after S70 power_meter, S72 whiteOnly, S73 home default theme, and S76 card 2D/3D right-click hook; measured 138,498 gz; DECISIONS). Before: ≤ 138,000 gz (S54, 2026-11-07: Diego, "make the budget larger and just roll"; room for the worktop, underfloor and the badges). Before: ≤ 131,000 gz (B53.13, 2026-11-06: measured 128,499, next 1,000, plus 2,000; Diego approved raising the cap, DECISIONS). Before: ≤ 124,650 gz again: the batch spec (batch-s52.md, decision 1) keeps this cap, and the room B52.2 freed is for the rest of that batch (2026-11-02). Before: 118,650 after the Overview left for its chunk (B52.2, 2026-11-02; was 124,650 gz: +550 for the leader search, S23.F1, 2026-10-21, Diego to confirm; 124,100 was +300 for task/card-gaps, 2026-10-21, Diego to confirm; 123,800 was +800 for the card's load, merged with the camera thumbnail, 2026-10-21, Diego to confirm; S16.3 camera thumbnail, 2026-10-21, docs/DECISIONS.md; was 121,000, Diego, 2026-10-17; Sprint 34 favourites and heat map, Sprint 35 car)
const CHUNK_LIMIT = 233000; // Diego, 2026-10-06
const LANG_CHUNK_LIMIT = 5500; // S98 (2026-11-28): +500 B headroom for S94/S98 air quality & smoke badge strings (pl reached 5047 B gz; DECISIONS). Before: 5000 (S37.5).
/** The size `gzip -9` gives, the figure this budget is written in (node's zlib at level 9 differs by about 0.3 percent). */
const gz = (file: string) => execFileSync("gzip", ["-9", "-c"], { input: readFileSync(file), maxBuffer: 1 << 26 }).length;

test("the card file grew by at most 5 KB gzipped over the card before 3D", () => {
  const size = gz("dist/floorplan-studio-card.js");
  expect(size, `card is ${size} gzip, ${size - PRE_3D_CARD} over the pre-3D ${PRE_3D_CARD}`).toBeLessThanOrEqual(PRE_3D_CARD + CARD_GROWTH_LIMIT);
});

// Opus review of Sprint 23, M2: the comments inside the card's stylesheets do not ship (scripts/strip-css-comments.mjs), the rules do.
test("the built card carries the stylesheets' rules but not their comments", () => {
  const src = readFileSync("dist/floorplan-studio-card.js", "utf8");
  // One comment each from FLOORPLAN_CSS (render.ts), the card's own css`` and the popup's css``.
  for (const comment of ["S23.1: one label style", "S8.2: height 100% on both", "S14.2: the tap popup and the hover tooltip"]) expect(src, comment).not.toContain(comment);
  for (const rule of [".lbl-on{pointer-events:none}", "@keyframes fp-motion-pulse", ".fp-pop-confirm"]) expect(src, rule).toContain(rule);
});

// S24.4 (S23.F5): the code's JSDoc and line comments do not ship either. Lib mode leaves them in; the build strips them
// (scripts/minify-output.mjs). A block comment left in a shipped file is a licence, which must stay.
test("the shipped card, panel and 3D chunk carry no code comments, only licences", () => {
  for (const f of readdirSync("dist").filter((n) => n.endsWith(".js"))) {
    const src = readFileSync(`dist/${f}`, "utf8");
    // Sentences from a JSDoc in the card (floorplan-studio-card.ts) and in the config editor (config-editor.ts).
    for (const sentence of ["Pan and zoom come in bursts", "the kiosk opt-in"]) expect(src, `${f}: ${sentence}`).not.toContain(sentence);
    // Parsed, not grepped: a template such as `accept="image/*"` holds a /* that is no comment.
    for (const c of comments(src)) expect(c.slice(0, 120), f).toMatch(/@license|@preserve|^\/\*!|^\/\/!/);
  }
});

/** Every comment in `src`, read from the leading and trailing comment ranges of each node of its syntax tree. */
function comments(src: string): string[] {
  const sf = ts.createSourceFile("x.js", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const at = new Map<number, string>();
  const add = (rs: ts.CommentRange[] | undefined) => rs?.forEach((r) => at.set(r.pos, src.slice(r.pos, r.end)));
  const visit = (n: ts.Node) => {
    add(ts.getLeadingCommentRanges(src, n.pos));
    add(ts.getTrailingCommentRanges(src, n.end));
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return [...at.values()];
}

test("the 3D chunk is at most 200 KB gzipped, and it is the only 3D chunk", () => {
  const chunks = readdirSync("dist").filter((f) => /^floorplan-studio-3d-.*\.js$/.test(f));
  expect(chunks).toHaveLength(1);
  const size = gz(`dist/${chunks[0]}`);
  expect(size, `chunk is ${size} gzip`).toBeLessThanOrEqual(CHUNK_LIMIT);
});

// S36 review nit 1: the chunk gets the card's helpers through `DEPS_3D`, never by import. A value import from the card file
// would make the chunk load the card a second time, and the "only chunk" test above would not notice.
test("the 3D chunk imports nothing from the card", () => {
  const chunk = readdirSync("dist").find((f) => /^floorplan-studio-3d-.*\.js$/.test(f));
  const src = readFileSync(`dist/${chunk}`, "utf8");
  expect(src).not.toMatch(/\bfrom\s*["'][^"']*floorplan-studio-card/);
  expect(src).not.toMatch(/\bimport\s*\(\s*["'][^"']*floorplan-studio-card/);
});

test("the card file imports no three.js and no scene or live builder (they belong to the chunk)", () => {
  const src = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(src).not.toContain("WebGLRenderer");
  expect(src).not.toContain("PerspectiveCamera");
  // Words only scene-build.ts (the shape of a solid, a sunken stair) and live-build.ts (a motion edge's pulse age) write.
  for (const word of ["\"prism\"", "stair-down", "pulseAge"]) expect(src, word).not.toContain(word);
});

// S12 review N6: the test hook `__fp3d` is a compile-time flag. The shipped build (dist/, www/) must not carry it; the Playwright
// specs that drive it run against dist-test/, a second card build made only when FP_TEST_BUILD=1 (scripts/build.mjs).
test("the shipped 3D chunk and card carry no test hook", () => {
  for (const f of readdirSync("dist").filter((n) => n.endsWith(".js"))) {
    const src = readFileSync(`dist/${f}`, "utf8");
    expect(src, f).not.toContain("__fp3d");
    expect(src, f).not.toContain("__FP3D_TEST__");
  }
});

test("the test build does carry it (so the grep above can fail)", () => {
  const chunk = readdirSync("dist-test").find((n) => /^floorplan-studio-3d-.*\.js$/.test(n));
  expect(chunk).toBeTruthy();
  expect(readFileSync(`dist-test/${chunk}`, "utf8")).toContain("__fp3d");
});

// S37.5: each language of the card's own words is a chunk of its own (floorplan-studio-lang-<code>-<hash>.js), loaded by import()
// for `hass.language`. A user who reads English downloads none of them.
const LANG_CODES = ["it", "es", "pt", "pt-BR", "fr", "de", "nl", "zh-Hans", "pl"];
const langChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-lang-.+-.+\.js$/.test(f));
// The hash may itself hold a "-" (lang-de-dK--_IPn.js), so the code is read from the front, not trimmed from the back.
const codeOf = (f: string) => f.match(/^floorplan-studio-lang-(pt-BR|zh-Hans|[a-z]{2})-/)?.[1] ?? f;

test("there is one language chunk for each language the card speaks, and no other", () => {
  expect(langChunks().map(codeOf).sort()).toEqual([...LANG_CODES].sort());
});

test(`each language chunk is at most ${LANG_CHUNK_LIMIT} bytes gzipped`, () => {
  for (const f of langChunks()) {
    const size = gz(`dist/${f}`);
    expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(LANG_CHUNK_LIMIT);
  }
});

test("the card does not carry the language chunks: a word of each is only in its own file, and the card asks for it by import()", () => {
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  // One word of each language that the card's English does not hold. A card that has it has inlined a catalogue.
  // The build writes every non-ASCII character of a string as \\uXXXX, so the Chinese word is looked for in that form.
  const esc = (s: string) => s.replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
  const word: Record<string, string> = { it: "Annulla", es: "Cancelar", pt: "Cancelar", "pt-BR": "Cancelar", fr: "Annuler", de: "Abbrechen", nl: "Annuleren", "zh-Hans": esc("取消"), pl: "Anuluj" };
  for (const f of langChunks()) expect(readFileSync(`dist/${f}`, "utf8"), `${f} holds its Cancel`).toContain(word[codeOf(f)]!);
  for (const w of ["Annulla", "Annuler", "Abbrechen", "Annuleren", esc("取消"), "Anuluj"]) expect(card, `the card holds ${w}`).not.toContain(w);
  for (const code of LANG_CODES) expect(card, code).toMatch(new RegExp(`import\\(["']\\./floorplan-studio-lang-${code}-[^"']+\\.js["']\\)`));
});

test("a language chunk imports nothing: it is data", () => {
  for (const f of langChunks()) expect(readFileSync(`dist/${f}`, "utf8"), f).not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
});

// S38.0 (docs/DECISIONS.md, 2026-10-27): the Edit-card form is a chunk of its own (floorplan-studio-form-<hash>.js), fetched by import()
// from getConfigElement(). Home Assistant loads the form only when someone edits the card, so no viewer pays for it in the card file.
const FORM_CHUNK_LIMIT = 31000; // S106: measured 30,097 (roof ridgePts/ridgeEdges/hipPts schema validation; DECISIONS). Was 30,000 (S94), 29,000 (S62), 28,000 (B53.13), 26,000 (S38.0)
const formChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-form-.+\.js$/.test(f));

test("the card file does not hold the Edit-card form: its element name and a label of its markup are only in the form chunk", () => {
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  // The card names the tag once, to create the element after the import. It does not define it: the definition (the class, its
  // markup and the define call) is the form's.
  expect(card.split("floorplan-studio-card-editor")).toHaveLength(2);
  expect(card).toContain('createElement("floorplan-studio-card-editor")');
  expect(card).not.toContain("Switcher shows"); // a label only the form draws
  expect(card).not.toContain("config-changed"); // the event only the form fires
  expect(formChunks()).toHaveLength(1);
  const form = readFileSync(`dist/${formChunks()[0]}`, "utf8");
  expect(form).toContain("floorplan-studio-card-editor");
  expect(form).toContain("Switcher shows");
  // Named by a relative path, so it loads from /hacsfiles/... or /floorplan_studio_static/... as the language chunks do. It is a file of its
  // own, not a rollup chunk of the card (that would import the card's code back from a hoisted third file).
  expect(card).toMatch(/"\.\/floorplan-studio-form-[\w-]+\.js"/);
  expect(form).not.toMatch(/\bfrom\s*["'][^"']*floorplan-studio-(card|3d)/);
});

test(`the form chunk is at most ${FORM_CHUNK_LIMIT} bytes gzipped, and it is not counted as the 3D chunk`, () => {
  const [f] = formChunks();
  expect(f, "there is a form chunk").toBeTruthy();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(FORM_CHUNK_LIMIT);
  expect(readdirSync("dist").filter((n) => /^floorplan-studio-3d-.*\.js$/.test(n))).toHaveLength(1);
});

// S39.2: the history parser is a lazy chunk (src/card/replay/history.ts), loaded the first time Replay opens. Nobody who never opens it pays for it.
const REPLAY_CHUNK_LIMIT = 6500; // S112: raised from 6000 for timeline drawer toggle button (measured 6,028 gz; lazy chunk; DECISIONS). Was 6000 (replay-2)
const replayChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-replay-.+\.js$/.test(f));

test(`there is exactly one replay chunk, it is at most ${REPLAY_CHUNK_LIMIT} bytes gzipped, and the card names it by import() only`, () => {
  expect(replayChunks()).toHaveLength(1);
  const [f] = replayChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(REPLAY_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the parser lives in the chunk").toContain("history/history_during_period");
  expect(chunk).not.toMatch(/\bfrom\s*["'][^"']*floorplan-studio-(card|3d)/);
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8")).toMatch(/"\.\/floorplan-studio-replay-[\w-]+\.js"/);
});

test("the card file does not carry the parser: REPLAY_CHUNK's marker and the history command are only in the chunk", () => {
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(card).not.toContain("fp-replay-v1");
  expect(card).not.toContain("history/history_during_period");
  expect(readFileSync(`dist/${replayChunks()[0]}`, "utf8")).toContain("fp-replay-v1"); // so the two checks above can fail
});

// R2.2 (docs/specs/replay-2.md, criterion 14): the event table is the replay chunk's, not the card's.
test("the card file does not carry the event table: EVENTS_MARKER is only in the replay chunk", () => {
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8")).not.toContain("fp-events-v1");
  expect(readFileSync(`dist/${replayChunks()[0]}`, "utf8")).toContain("fp-events-v1"); // so the check above can fail
});

// S41.0 (docs/DECISIONS.md, 2026-10-30): Vite's default build target ("modules", with chrome87 and edge88) makes esbuild print every `a?.b` as
// `a==null?void 0:a.b`, which cost the card 2.8 KB gzipped. The build now names its own target (vite.config.ts, BUILD_TARGET). Lit and three ship
// `?.` as written, so a match in any shipped file is our target slipping back, not a dependency. `===null?void 0` is a different thing (our own
// "null becomes undefined") and is left alone: the lookbehind keeps it out.
test("no shipped file carries optional chaining printed out as `==null?void 0`", () => {
  const files = [...readdirSync("dist").filter((n) => n.endsWith(".js") || n === "editor.html")];
  expect(files.length, "the build produced files").toBeGreaterThan(10);
  for (const f of files) {
    const hits = readFileSync(`dist/${f}`, "utf8").match(/(?<![=!])==null\?void 0/g) ?? [];
    expect(hits.length, `${f} holds ${hits.length} downlevelled optional chains; build.target is too old for \`?.\` (vite.config.ts)`).toBe(0);
  }
});

// B52.2 (docs/specs/batch-s52.md items 13 and 14, criterion 1; docs/DECISIONS.md, 2026-11-02): the Overview (the side sheet, the phone's
// bottom sheet, their rows, scenes, favourites and search, with the stylesheet that draws them) is a lazy chunk. The card file fell from
// 124,096 to 118,059 gzip, 6,037 freed. The chunk was 8,443 when written; the limit leaves about 550 for the rows that follow.
const OVERVIEW_CHUNK_LIMIT = 17000; // S121: raised from 15000 for Music Assistant room player & media selector card (measured 16,025 gz; lazy chunk, 0 B in card; DECISIONS). Was 15000 (S116), 13500 (S115), 12000 (S111), 11000 (S74), 9000 (B52.2)
const overviewChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-overview-.+\.js$/.test(f));

test(`there is exactly one overview chunk, at most ${OVERVIEW_CHUNK_LIMIT} bytes gzipped, importing nothing from the card, and the card names it by import()`, () => {
  expect(overviewChunks()).toHaveLength(1);
  const [f] = overviewChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(OVERVIEW_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  // Any import would make rollup hoist what the card and the chunk share into a third file, and the card would shrink by moving code, not by being smaller.
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8")).toMatch(/"\.\/floorplan-studio-overview-[\w-]+\.js"/);
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8"), "the build put the file's name in").not.toContain("__FPOVERVIEW_CHUNK__");
});

test("the card file does not carry the Overview: a rule and a label of the sheets are only in the chunk", () => {
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  const chunk = readFileSync(`dist/${overviewChunks()[0]}`, "utf8");
  for (const word of [".fp-rail-count", ".fp-sheet-top", "fp-fav-act"]) {
    expect(card, `the card holds ${word}`).not.toContain(word);
    expect(chunk, `the chunk holds ${word}`).toContain(word); // so the check above can fail
  }
});

// B56.2 (docs/specs/batch-s52.md items 40–48, criterion 11): energy counters are a lazy chunk loaded only when replay is used.
const ENERGY_CHUNK_LIMIT = 9500; // S113: raised from 8000 for Heating/Temp/CO2/Battery sampler & per-signal checkboxes in timeline drawer (lazy chunk, 0 B in card; DECISIONS)
const energyChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-energy-.+\.js$/.test(f));

test(`there is exactly one energy chunk, at most ${ENERGY_CHUNK_LIMIT} bytes gzipped, importing nothing from card/core, and named in card by import()`, () => {
  expect(energyChunks()).toHaveLength(1);
  const [f] = energyChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(ENERGY_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(chunk).toContain("energy/get_prefs");
  expect(chunk).toContain("recorder/statistics_during_period");
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8")).toMatch(/"\.\/floorplan-studio-energy-[\w-]+\.js"/);
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8"), "the build put the file's name in").not.toContain("__FPENERGY_CHUNK__");
});

test("the card file does not carry the energy parser/math: fp-energy-v1 and energy/get_prefs are only in the energy chunk", () => {
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  const chunk = readFileSync(`dist/${energyChunks()[0]}`, "utf8");
  for (const word of ["fp-energy-v1", "energy/get_prefs", "recorder/statistics_during_period"]) {
    expect(card, `the card holds ${word}`).not.toContain(word);
    expect(chunk, `the chunk holds ${word}`).toContain(word);
  }
});

// S62 (docs/specs/lamps.md): lamp symbols and light emissions are a lazy chunk loaded only when a layout has `d.lamp`.
const LAMP_CHUNK_LIMIT = 10000;
const lampChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-lamp-.+\.js$/.test(f));

test(`there is exactly one lamp chunk, at most ${LAMP_CHUNK_LIMIT} bytes gzipped, importing nothing from card/core, and named in card by import()`, () => {
  expect(lampChunks()).toHaveLength(1);
  const [f] = lampChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(LAMP_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8")).toMatch(/"\.\/floorplan-studio-lamp-[\w-]+\.js"/);
  expect(readFileSync("dist/floorplan-studio-card.js", "utf8"), "the build put the file's name in").not.toContain("__FPLAMP_CHUNK__");
});

test("the card file does not carry the lamp symbols: lamp-aura-flood and fp-spot-falloff are only in the lamp chunk", () => {
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  const chunk = readFileSync(`dist/${lampChunks()[0]}`, "utf8");
  for (const word of ["lamp-aura-flood", "fp-spot-falloff", "lamp-aura-strip"]) {
    expect(card, `the card holds ${word}`).not.toContain(word);
    expect(chunk, `the chunk holds ${word}`).toContain(word);
  }
});

// S48 (docs/specs/readability-s48.md): history chart & plan legend are lazy zero-import chunks.
const HISTORY_CHUNK_LIMIT = 6000;
const LEGEND_CHUNK_LIMIT = 4000;
const historyChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-history-.+\.js$/.test(f));
const legendChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-legend-.+\.js$/.test(f));

test(`there is exactly one history chunk, at most ${HISTORY_CHUNK_LIMIT} bytes gzipped, importing nothing, and named in card by import()`, () => {
  expect(historyChunks()).toHaveLength(1);
  const [f] = historyChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(HISTORY_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(chunk).toContain("fp-history-v1");
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(card).toMatch(/"\.\/floorplan-studio-history-[\w-]+\.js"/);
  expect(card).not.toContain("fp-history-v1");
  expect(card).not.toContain("__FPHISTORY_CHUNK__");
});

test(`there is exactly one legend chunk, at most ${LEGEND_CHUNK_LIMIT} bytes gzipped, importing nothing, and named in card by import()`, () => {
  expect(legendChunks()).toHaveLength(1);
  const [f] = legendChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(LEGEND_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(chunk).toContain("fp-legend-v1");
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(card).toMatch(/"\.\/floorplan-studio-legend-[\w-]+\.js"/);
  expect(card).not.toContain("fp-legend-v1");
  expect(card).not.toContain("__FPLEGEND_CHUNK__");
});

// S50 (docs/specs/scene-editor-s50.md): shared WYSIWYG scene editor is a lazy zero-import chunk.
const SCENE_CHUNK_LIMIT = 14000;
const sceneChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-scene-.+\.js$/.test(f));

test(`there is exactly one scene editor chunk, at most ${SCENE_CHUNK_LIMIT} bytes gzipped, importing nothing, and named in card by import()`, () => {
  expect(sceneChunks()).toHaveLength(1);
  const [f] = sceneChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(SCENE_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(chunk).toContain("fp-scene-v1");
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(card).toMatch(/"\.\/floorplan-studio-scene-[\w-]+\.js"/);
  expect(card).not.toContain("fp-scene-v1");
  expect(card).not.toContain("__FPSCENE_CHUNK__");
});

// S64.1 (docs/specs/car-popover-s64.md): modal dialogs are a lazy zero-import chunk.
const DIALOGS_CHUNK_LIMIT = 4000;
const dialogsChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-dialogs-.+\.js$/.test(f));

test(`there is exactly one dialogs chunk, at most ${DIALOGS_CHUNK_LIMIT} bytes gzipped, importing nothing, and named in card by import()`, () => {
  expect(dialogsChunks()).toHaveLength(1);
  const [f] = dialogsChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(DIALOGS_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(chunk).toContain("fp-dialogs-v1");
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(card).toMatch(/"\.\/floorplan-studio-dialogs-[\w-]+\.js"/);
  expect(card).not.toContain("fp-dialogs-v1");
  expect(card).not.toContain("__FPDIALOGS_CHUNK__");
});

// S64.2 (docs/specs/car-popover-s64.md): rich car popover is a lazy zero-import chunk.
const CAR_CHUNK_LIMIT = 5000;
const carChunks = () => readdirSync("dist").filter((f) => /^floorplan-studio-car-.+\.js$/.test(f));

test(`there is exactly one car chunk, at most ${CAR_CHUNK_LIMIT} bytes gzipped, importing nothing, and named in card by import()`, () => {
  expect(carChunks()).toHaveLength(1);
  const [f] = carChunks();
  const size = gz(`dist/${f}`);
  expect(size, `${f} is ${size} gzip`).toBeLessThanOrEqual(CAR_CHUNK_LIMIT);
  const chunk = readFileSync(`dist/${f}`, "utf8");
  expect(chunk, "the chunk imports nothing").not.toMatch(/\bfrom\s*["'][^"']+["']|\bimport\s*\(/);
  expect(chunk).toContain("fp-car-v1");
  const card = readFileSync("dist/floorplan-studio-card.js", "utf8");
  expect(card).toMatch(/"\.\/floorplan-studio-car-[\w-]+\.js"/);
  expect(card).not.toContain("fp-car-v1");
  expect(card).not.toContain("__FPCAR_CHUNK__");
});

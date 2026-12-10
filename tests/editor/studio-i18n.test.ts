import { describe, expect, it, beforeEach } from "vitest";
import {
  resolveStudioLang,
  STUDIO_KEYS,
  STUDIO_LANG_CODES,
  studioDict,
  te,
  writeStudioLangPref,
} from "../../src/editor/i18n";
import "../../src/editor/editor-app";
import type { FloorplanStudioEditor } from "../../src/editor/editor-app";
import demo from "../../demo/layout.json";
import type { Layout } from "../../src/core";

describe("S145 Studio UI translation (i18n)", () => {
  beforeEach(() => {
    try { localStorage.clear(); } catch { /* ignore */ }
  });

  it("provides non-empty translations for all 9 languages and every Studio key", () => {
    expect(STUDIO_LANG_CODES).toEqual(["it", "es", "pt", "pt-BR", "fr", "de", "nl", "zh-Hans", "pl"]);
    for (const code of STUDIO_LANG_CODES) {
      const d = studioDict(code);
      for (const k of STUDIO_KEYS) {
        expect(typeof d[k], `${code}:${k}`).toBe("string");
        expect(d[k].trim().length, `${code}:${k}`).toBeGreaterThan(0);
      }
    }
    expect(te("en", "Floors")).toBe("Floors");
    expect(te("it", "Floors")).toBe("Piani");
    expect(te("de", "Floors")).toBe("Etagen");
    expect(te("zh-Hans", "Save")).toBe("保存");
  });

  it("resolves Home Assistant language tags and explicit overrides", () => {
    expect(resolveStudioLang("auto", undefined)).toBe("en");
    expect(resolveStudioLang("auto", "it-IT")).toBe("it");
    expect(resolveStudioLang("auto", "pt-BR")).toBe("pt-BR");
    expect(resolveStudioLang("auto", "pt-PT")).toBe("pt");
    expect(resolveStudioLang("auto", "zh-CN")).toBe("zh-Hans");
    expect(resolveStudioLang("auto", "xx-YY")).toBe("en");
    expect(resolveStudioLang("fr", "it-IT")).toBe("fr");
  });

  it("translates Studio toolbar menus according to haLang and setLangPref", async () => {
    const el = document.createElement("floorplan-studio-editor") as FloorplanStudioEditor;
    el.layout = structuredClone(demo) as unknown as Layout;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.renderRoot.querySelector("#mAdd > summary")?.textContent?.trim()).toBe("Add");

    el.haLang = "it-IT";
    await el.updateComplete;
    expect(el.renderRoot.querySelector("#mAdd > summary")?.textContent?.trim()).toBe("Aggiungi");
    expect(el.renderRoot.querySelector("#mFloors > summary")?.textContent?.trim()).toBe("Piani");

    el.setLangPref("de");
    await el.updateComplete;
    expect(el.renderRoot.querySelector("#mAdd > summary")?.textContent?.trim()).toBe("Hinzufügen");
    expect(el.renderRoot.querySelector("#mFile > summary")?.textContent?.trim()).toBe("Datei");

    writeStudioLangPref("auto");
    el.remove();
  });
});

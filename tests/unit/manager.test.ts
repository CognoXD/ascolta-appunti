import { describe, expect, it } from "vitest";
import type { Sentence, VoiceId } from "../../src/model/types";
import { DEFAULT_SETTINGS, VOICES } from "../../src/speech/voices";
import { type Engine, VoiceManager } from "../../src/speech/manager";

function recorder(opts: { failLoad?: boolean } = {}) {
  const log: string[] = [];
  const make = (voice: VoiceId): Engine => ({
    async load() {
      log.push(`load ${voice}`);
      await new Promise((r) => setTimeout(r, 5));
      if (opts.failLoad) throw new Error("offline");
    },
    async synth(text) {
      log.push(`synth ${voice} ${text}`);
      return { pcm: new Float32Array(10), sampleRate: 16000 };
    },
    dispose() {
      log.push(`dispose ${voice}`);
    },
  });
  return { log, make };
}

const s = (text: string, lang: "it" | "zh", notice = false): Sentence => ({ index: 0, blockId: 0, page: 1, text, lang, notice });

describe("voice catalogue", () => {
  it("has the confirmed defaults", () => {
    expect(DEFAULT_SETTINGS).toEqual({ voiceIt: "riccardo", voiceZh: "xiaoya", speed: 1, threads: 4 });
    expect(VOICES.riccardo).toMatchObject({ engine: "piper", lang: "it", sizeMB: 28 });
    expect(VOICES.kokoro_sara).toMatchObject({ engine: "kokoro", lang: "it", kokoroId: "if_sara" });
  });
});

describe("VoiceManager", () => {
  it("loads the Chinese voice once for concurrent ensure calls", async () => {
    const r = recorder();
    const m = new VoiceManager(DEFAULT_SETTINGS, r.make);
    await Promise.all([m.ensure("zh"), m.ensure("zh")]);
    expect(r.log).toEqual(["load xiaoya"]);
    expect(m.isReady("zh")).toBe(true);
  });
  it("sends notice sentences to the Italian voice", async () => {
    const r = recorder();
    const m = new VoiceManager(DEFAULT_SETTINGS, r.make);
    await m.synth(s("tabella", "zh", true), 1);
    expect(r.log).toEqual(["load riccardo", "synth riccardo tabella"]);
  });

  it("gives the Italian voice headings in lowercase, and leaves Chinese text alone", async () => {
    const r = recorder();
    const m = new VoiceManager(DEFAULT_SETTINGS, r.make);
    await m.synth(s("ANALISI DEL MERCATO", "it"), 1);
    await m.synth(s("新的 HSK 考试", "zh"), 1);
    expect(r.log).toEqual(["load riccardo", "synth riccardo analisi del mercato", "load xiaoya", "synth xiaoya 新的 HSK 考试"]);
  });
  it("swaps the Italian engine when the setting changes", async () => {
    const r = recorder();
    const m = new VoiceManager(DEFAULT_SETTINGS, r.make);
    await m.ensure("it");
    m.setSettings({ ...DEFAULT_SETTINGS, voiceIt: "paola" });
    await m.ensure("it");
    expect(r.log).toEqual(["load riccardo", "dispose riccardo", "load paola"]);
  });
  it("retries after a failed load", async () => {
    const r = recorder({ failLoad: true });
    const m = new VoiceManager(DEFAULT_SETTINGS, r.make);
    await expect(m.ensure("it")).rejects.toThrow("offline");
    expect(m.isReady("it")).toBe(false);
    await expect(m.ensure("it")).rejects.toThrow("offline");
    expect(r.log.filter((l) => l.startsWith("load"))).toHaveLength(2);
  });
});

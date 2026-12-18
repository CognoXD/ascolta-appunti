// VoiceManager keeps at most one loaded engine per language and routes sentences to it.
import type { AudioChunk, Lang, Sentence, Settings, VoiceId } from "../model/types";
import { speakableItalian } from "../text/normalize";
import { VOICES, type WorkerIn, type WorkerOut } from "./voices";

export type Progress = (loaded: number, total: number) => void;

export interface Engine {
  load(voice: VoiceId, threads: number, onProgress?: Progress): Promise<void>;
  synth(text: string, speed: number): Promise<AudioChunk>;
  dispose(): void;
}

interface Slot { voice: VoiceId; engine: Engine; ready: Promise<void>; ok: boolean; listeners: Set<Progress>; }

export class VoiceManager {
  private slots = new Map<Lang, Slot>();

  constructor(private settings: Settings, private makeEngine: (voice: VoiceId) => Engine) {}

  voiceFor(lang: Lang): VoiceId {
    return lang === "zh" ? this.settings.voiceZh : this.settings.voiceIt;
  }

  ensure(lang: Lang, onProgress?: Progress): Promise<void> {
    const voice = this.voiceFor(lang);
    const existing = this.slots.get(lang);
    if (existing && existing.voice === voice) {
      if (onProgress) existing.listeners.add(onProgress);
      return existing.ready;
    }
    const engine = this.makeEngine(voice);
    const slot: Slot = { voice, engine, ok: false, listeners: new Set(onProgress ? [onProgress] : []), ready: Promise.resolve() };
    slot.ready = engine
      .load(voice, this.settings.threads, (l, t) => slot.listeners.forEach((f) => f(l, t)))
      .then(
        () => {
          slot.ok = true;
        },
        (err) => {
          if (this.slots.get(lang) === slot) this.slots.delete(lang);
          engine.dispose();
          throw err;
        },
      );
    this.slots.set(lang, slot);
    return slot.ready;
  }

  isReady(lang: Lang): boolean {
    const slot = this.slots.get(lang);
    return !!slot && slot.ok && slot.voice === this.voiceFor(lang);
  }

  /** Notice sentences ("tabella", "formula") are always spoken by the Italian voice. Shown text stays as written. */
  async synth(s: Sentence, speed: number): Promise<AudioChunk> {
    const lang: Lang = s.notice ? "it" : s.lang;
    await this.ensure(lang);
    return this.slots.get(lang)!.engine.synth(lang === "it" ? speakableItalian(s.text) : s.text, speed);
  }

  setSettings(next: Settings): void {
    const threadsChanged = next.threads !== this.settings.threads;
    this.settings = next;
    for (const [lang, slot] of this.slots) {
      if (threadsChanged || slot.voice !== this.voiceFor(lang)) {
        slot.engine.dispose();
        this.slots.delete(lang);
      }
    }
  }
}

/** Silent engine for UI tests (?fake-voice): 0.06 s of audio per character, ready after 10 ms. */
export class FakeEngine implements Engine {
  async load(): Promise<void> {
    await new Promise((r) => setTimeout(r, 10));
  }
  async synth(text: string): Promise<AudioChunk> {
    await new Promise((r) => setTimeout(r, 10));
    const sampleRate = 16000;
    return { pcm: new Float32Array(Math.max(1, Math.round(0.06 * text.length * sampleRate))), sampleRate };
  }
  dispose(): void {}
}

/** Engine backed by a speech worker (Piper or Kokoro). */
export class WorkerEngine implements Engine {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, { resolve: (c: AudioChunk) => void; reject: (e: Error) => void }>();
  private loading?: { resolve: () => void; reject: (e: Error) => void; onProgress?: Progress };

  constructor(kind: "piper" | "kokoro") {
    this.worker =
      kind === "piper"
        ? new Worker(new URL("./piper.worker.ts", import.meta.url), { type: "module" })
        : new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<WorkerOut>) => this.onMessage(e.data);
    this.worker.onerror = (e) => this.failAll(new Error(e.message || "Errore nel motore della voce"));
  }

  private onMessage(msg: WorkerOut) {
    if (msg.type === "progress") this.loading?.onProgress?.(msg.loaded, msg.total);
    else if (msg.type === "ready") {
      this.loading?.resolve();
      this.loading = undefined;
    } else if (msg.type === "audio") {
      this.pending.get(msg.id)?.resolve({ pcm: msg.pcm, sampleRate: msg.sampleRate });
      this.pending.delete(msg.id);
    } else if (msg.type === "error") {
      const err = new Error(msg.message);
      if (msg.id !== undefined) {
        this.pending.get(msg.id)?.reject(err);
        this.pending.delete(msg.id);
      } else this.failAll(err);
    }
  }

  private failAll(err: Error) {
    this.loading?.reject(err);
    this.loading = undefined;
    this.pending.forEach((p) => p.reject(err));
    this.pending.clear();
  }

  load(voice: VoiceId, threads: number, onProgress?: Progress): Promise<void> {
    return new Promise((resolve, reject) => {
      this.loading = { resolve, reject, onProgress };
      this.post({ type: "load", voice, threads });
    });
  }

  synth(text: string, speed: number): Promise<AudioChunk> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.post({ type: "synth", id, text, speed });
    });
  }

  dispose(): void {
    this.failAll(new Error("Motore della voce chiuso"));
    this.worker.terminate();
  }

  private post(msg: WorkerIn) {
    this.worker.postMessage(msg);
  }
}

export function makeEngine(voice: VoiceId): Engine {
  if (typeof location !== "undefined" && location.search.includes("fake-voice")) return new FakeEngine();
  return new WorkerEngine(VOICES[voice].engine);
}

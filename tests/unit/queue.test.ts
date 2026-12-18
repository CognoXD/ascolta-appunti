import { describe, expect, it } from "vitest";
import type { AudioChunk, Sentence } from "../../src/model/types";
import { PlaybackQueue, type AudioSink } from "../../src/player/queue";

const tick = () => new Promise((r) => setTimeout(r, 0));
const sentences: Sentence[] = Array.from({ length: 12 }, (_, i) => ({ index: i, blockId: i, page: 1, text: `Frase ${i}.`, lang: "it", notice: false }));

interface Call { index: number; speed: number; resolve(): void; reject(e: Error): void; }

function setup(playlist = sentences.map((s) => s.index)) {
  const calls: Call[] = [];
  const played: { index: number; speed: number }[] = [];
  let finishPlaying: (() => void) | null = null;
  const events = { sentences: [] as number[], waiting: [] as boolean[], ended: 0, errors: [] as string[] };
  const sink: AudioSink = {
    play: (c: AudioChunk) => {
      played.push({ index: c.pcm[0], speed: c.sampleRate });
      return new Promise<void>((r) => (finishPlaying = r));
    },
    pause() {},
    resume() {},
    stop: () => {
      finishPlaying?.();
      finishPlaying = null;
    },
  };
  const queue = new PlaybackQueue({
    sentences,
    playlist,
    sink,
    synth: (s, speed) =>
      new Promise<AudioChunk>((resolve, reject) =>
        calls.push({ index: s.index, speed, resolve: () => resolve({ pcm: new Float32Array([s.index]), sampleRate: speed }), reject })),
    onSentence: (i) => events.sentences.push(i),
    onWaiting: (w) => events.waiting.push(w),
    onEnd: () => events.ended++,
    onError: (m) => events.errors.push(m),
  });
  /** Resolves every pending synth call, repeatedly, until none is left. */
  const resolveAll = async () => {
    for (let n = 0; n < 50; n++) {
      await tick();
      const open = calls.filter((c) => !(c as { done?: boolean }).done);
      if (!open.length) return;
      for (const c of open) ((c as { done?: boolean }).done = true), c.resolve();
    }
  };
  const finish = async () => {
    await tick();
    const f = finishPlaying;
    finishPlaying = null;
    f?.();
    await tick();
  };
  return { queue, calls, played, events, resolveAll, finish };
}

describe("PlaybackQueue", () => {
  it("never generates more than 3 sentences ahead of the playing one", async () => {
    const t = setup();
    t.queue.play(0, 1);
    await t.resolveAll();
    expect(t.calls.map((c) => c.index)).toEqual([0, 1, 2, 3]);
    await t.finish();
    await t.resolveAll();
    expect(t.calls.map((c) => c.index)).toEqual([0, 1, 2, 3, 4]);
  });

  it("reuses a prefetched chunk", async () => {
    const t = setup();
    t.queue.prefetch(5, 1);
    await t.resolveAll();
    t.queue.play(5, 1);
    await t.resolveAll();
    expect(t.calls.filter((c) => c.index === 5)).toHaveLength(1);
    expect(t.played[0]).toEqual({ index: 5, speed: 1 });
  });

  it("reports waiting while the next sentence is not ready", async () => {
    const t = setup();
    t.queue.play(0, 1);
    await tick();
    expect(t.events.waiting).toEqual([true]);
    await t.resolveAll();
    expect(t.events.waiting).toEqual([true, false]);
  });

  it("regenerates the sentences after the current one when the speed changes", async () => {
    const t = setup();
    t.queue.play(0, 1);
    await t.resolveAll();
    const before = t.calls.length;
    t.queue.setSpeed(1.5);
    await t.resolveAll();
    const after = t.calls.slice(before);
    expect(after.map((c) => c.index)).toEqual([1, 2, 3]);
    expect(after.every((c) => c.speed === 1.5)).toBe(true);
    await t.finish();
    expect(t.played[1]).toEqual({ index: 1, speed: 1.5 });
  });

  it("seek plays the new sentence next", async () => {
    const t = setup();
    t.queue.play(0, 1);
    await t.resolveAll();
    t.queue.seek(8);
    await t.resolveAll();
    expect(t.events.sentences.at(-1)).toBe(8);
    expect(t.played.at(-1)).toEqual({ index: 8, speed: 1 });
  });

  it("plays a non-contiguous playlist in order and ends after its last sentence", async () => {
    const t = setup([2, 5, 9]);
    t.queue.play(2, 1);
    for (let i = 0; i < 4; i++) {
      await t.resolveAll();
      await t.finish();
    }
    expect(t.played.map((p) => p.index)).toEqual([2, 5, 9]);
    expect(t.calls.map((c) => c.index)).toEqual([2, 5, 9]);
    expect(t.events.ended).toBe(1);
  });

  it("stops with an error when generation fails", async () => {
    const t = setup();
    t.queue.play(0, 1);
    await tick();
    t.calls[0].reject(new Error("modello rotto"));
    await tick();
    await tick();
    expect(t.events.errors).toHaveLength(1);
    expect(t.played).toHaveLength(0);
  });

  it("does not retry a failed prefetch or touch the audio", async () => {
    const t = setup();
    let sinkStops = 0;
    const realStop = (t.queue as unknown as { o: { sink: AudioSink } }).o.sink.stop;
    (t.queue as unknown as { o: { sink: AudioSink } }).o.sink.stop = () => (sinkStops++, realStop());
    t.queue.prefetch(0, 1);
    await tick();
    t.calls[0].reject(new Error("rete assente"));
    for (let i = 0; i < 5; i++) await tick();
    expect(t.calls).toHaveLength(1);
    expect(t.events.errors).toHaveLength(0);
    expect(sinkStops).toBe(0);
  });

  it("clears the waiting state when a seek lands on a sentence that is ready", async () => {
    const t = setup();
    t.queue.play(0, 1);
    await t.resolveAll(); // 0..3 ready, 0 playing
    t.queue.seek(8); // not ready: waiting
    await tick();
    expect(t.events.waiting.at(-1)).toBe(true);
    t.queue.seek(1); // ready
    await tick();
    expect(t.events.waiting.at(-1)).toBe(false);
    expect(t.events.sentences.at(-1)).toBe(1);
  });
});


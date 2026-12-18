// Plays generated audio through one AudioContext, with a short pause after each sentence.
import type { AudioChunk } from "../model/types";
import type { AudioSink } from "./queue";

const GAP_SECONDS = 0.12;

export class WebAudioSink implements AudioSink {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private finish: (() => void) | null = null;
  private paused = false;

  /** Creates (or wakes) the AudioContext; call it from a click so Chrome allows sound. */
  unlock(): void {
    this.ctx ??= new AudioContext();
    if (!this.paused && this.ctx.state === "suspended") void this.ctx.resume();
  }

  play(chunk: AudioChunk): Promise<void> {
    this.stop();
    this.unlock();
    const ctx = this.ctx!;
    // The gap is silence inside the buffer, so pausing also pauses it.
    const buffer = ctx.createBuffer(1, chunk.pcm.length + Math.round(GAP_SECONDS * chunk.sampleRate), chunk.sampleRate);
    buffer.copyToChannel(chunk.pcm as Float32Array<ArrayBuffer>, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    this.source = source;
    return new Promise<void>((resolve) => {
      this.finish = resolve;
      source.onended = () => {
        if (this.source !== source) return;
        this.source = null;
        this.finish = null;
        resolve();
      };
      source.start();
    });
  }

  pause(): void {
    this.paused = true;
    void this.ctx?.suspend();
  }

  resume(): void {
    this.paused = false;
    void this.ctx?.resume();
  }

  stop(): void {
    const source = this.source;
    const finish = this.finish;
    this.source = null;
    this.finish = null;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    finish?.();
  }
}

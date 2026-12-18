// Plays a playlist of sentences: generates audio strictly in order, one sentence at a time and
// at most `lookAhead` sentences ahead of the one playing, so the next sentence is usually ready
// when the current one ends.
import type { AudioChunk, Sentence } from "../model/types";

export interface AudioSink {
  /** Resolves when the chunk has finished playing (or was stopped). */
  play(chunk: AudioChunk): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
}

export interface QueueOptions {
  sentences: Sentence[];
  /** Sentence indices to play, in order (e.g. only the ticked sections). */
  playlist: number[];
  synth: (s: Sentence, speed: number) => Promise<AudioChunk>;
  sink: AudioSink;
  lookAhead?: number;
  onSentence(index: number): void;
  onWaiting(waiting: boolean): void;
  onEnd(): void;
  onError(message: string): void;
}

interface Ready { speed: number; chunk: AudioChunk; }

export class PlaybackQueue {
  private readonly lookAhead: number;
  private ready = new Map<number, Ready>();
  private waiters = new Map<number, (() => void)[]>();
  private inFlight: number | null = null;
  private pos = -1; // playlist position of the sentence playing (or about to)
  private prefetchTarget: number | null = null;
  private speed = 1;
  private run = 0; // bumped by play/seek/stop: older play loops notice and quit
  private stopped = true;
  private playing = false; // the sentence at `pos` is sounding (never regenerate it)
  private waitingShown = false; // onWaiting(true) was sent and not yet cleared

  constructor(private o: QueueOptions) {
    this.lookAhead = o.lookAhead ?? 3;
  }

  /** Starts generating one sentence before playback starts (e.g. while the user is choosing). */
  prefetch(index: number, speed: number): void {
    this.speed = speed;
    this.prefetchTarget = index;
    this.pump();
  }

  play(index: number, speed: number): void {
    this.speed = speed;
    this.startAt(index);
  }

  seek(index: number): void {
    this.startAt(index);
  }

  pause(): void {
    this.o.sink.pause();
  }

  resume(): void {
    this.o.sink.resume();
  }

  setSpeed(speed: number): void {
    if (speed === this.speed) return;
    this.speed = speed;
    const current = this.playing ? this.o.playlist[this.pos] : -1;
    for (const [index] of this.ready) if (index !== current) this.ready.delete(index);
    this.pump();
  }

  stop(): void {
    this.run++;
    this.playing = false;
    this.stopped = true;
    this.prefetchTarget = null;
    this.clearWaiting();
    this.o.sink.stop();
  }

  private setWaiting(): void {
    if (this.waitingShown) return;
    this.waitingShown = true;
    this.o.onWaiting(true);
  }

  private clearWaiting(): void {
    if (!this.waitingShown) return;
    this.waitingShown = false;
    this.o.onWaiting(false);
  }

  /** Playlist position of the first entry at or after sentence `index` (length if none). */
  private positionOf(index: number): number {
    const p = this.o.playlist.findIndex((i) => i >= index);
    return p < 0 ? this.o.playlist.length : p;
  }

  private startAt(index: number): void {
    const run = ++this.run;
    this.playing = false;
    this.stopped = false;
    this.o.sink.stop();
    this.pos = this.positionOf(index);
    this.prefetchTarget = null;
    void this.loop(run);
  }

  private async loop(run: number): Promise<void> {
    const { playlist } = this.o;
    while (run === this.run && this.pos < playlist.length) {
      const index = playlist[this.pos];
      this.pump();
      let item = this.ready.get(index);
      if (!item || item.speed !== this.speed) {
        this.setWaiting();
        while (run === this.run && (!item || item.speed !== this.speed)) {
          await new Promise<void>((resolve) => this.waiters.set(index, [...(this.waiters.get(index) ?? []), resolve]));
          item = this.ready.get(index);
        }
        if (run !== this.run) return;
      }
      this.clearWaiting(); // also after a seek away from a sentence that was still being generated
      this.o.onSentence(index);
      this.playing = true;
      await this.o.sink.play(item!.chunk);
      this.playing = false;
      if (run !== this.run) return;
      this.ready.delete(index);
      this.pos++;
    }
    if (run === this.run && !this.stopped) {
      this.stopped = true;
      this.o.onEnd();
    }
  }

  /** The sentences that should be generated now, nearest first. */
  private wanted(): number[] {
    if (this.stopped) return this.prefetchTarget === null ? [] : [this.prefetchTarget];
    return this.o.playlist.slice(this.pos + (this.playing ? 1 : 0), this.pos + this.lookAhead + 1);
  }

  private pump(): void {
    if (this.inFlight !== null) return;
    const index = this.wanted().find((i) => this.ready.get(i)?.speed !== this.speed);
    if (index === undefined) return;
    const speed = this.speed;
    this.inFlight = index;
    this.o
      .synth(this.o.sentences[index], speed)
      .then((chunk) => {
        if (speed === this.speed) this.ready.set(index, { speed, chunk });
      })
      .catch((err: unknown) => {
        // A failed prefetch is dropped quietly: playback will try again and report it then.
        if (this.stopped) {
          if (this.prefetchTarget === index) this.prefetchTarget = null;
          return;
        }
        // A failure only matters if that sentence is still wanted (not after a seek away).
        if (this.wanted().includes(index) && speed === this.speed) {
          this.stop();
          this.o.onError(String((err as Error)?.message ?? err));
        }
      })
      .finally(() => {
        this.inFlight = null;
        this.waiters.get(index)?.forEach((w) => w());
        this.waiters.delete(index);
        if (!this.stopped || this.prefetchTarget !== null) this.pump();
      });
  }
}

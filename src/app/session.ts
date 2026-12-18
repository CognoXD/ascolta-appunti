// The item being listened to: its document, the chosen playlist and the playback queue.
// Screen A (picker) prepares it and prefetches the first sentence; screen B (player) plays it.
import { readHandle } from "../files/access";
import type { DocModel, Lang, LibraryItem, Selection } from "../model/types";
import { PlaybackQueue } from "../player/queue";
import { WebAudioSink } from "../player/sink";
import { getItem, updateItem } from "../store/db";
import { resolveSelection } from "../text/document";
import { MSG_BROKEN, MSG_DENIED, MSG_MISSING, openedData, pdfDocument, textDocument } from "./addItem";
import { prepareVoice } from "../ui/firstRun";
import { state } from "./state";

export interface SessionListener {
  onSentence(index: number): void;
  onWaiting(waiting: boolean): void;
  onEnd(): void;
  onError(message: string): void;
}

export interface Session {
  item: LibraryItem;
  doc: DocModel;
  playlist: number[];
  /** Sentence to start from when ▶ is pressed. */
  startIndex: number;
  queue?: PlaybackQueue;
  /** Set by the ▶ click on screen A: screen B starts playing at once. */
  autoplay?: boolean;
  /** Screen B swaps this in; the queue always reports to the current listener. */
  listener: SessionListener;
}

export const sink = new WebAudioSink();
/** Items opened from "Continua ad ascoltare": screen B starts at the saved sentence at once. */
export const resumeRequests = new Set<string>();
const idle: SessionListener = { onSentence() {}, onWaiting() {}, onEnd() {}, onError() {} };
let current: Session | null = null;

export class SessionError extends Error {}

async function loadDoc(item: LibraryItem): Promise<DocModel> {
  if (item.kind === "text") return textDocument(item.text ?? "");
  let data = openedData.get(item.id);
  openedData.delete(item.id);
  if (!data) {
    if (!item.handle) throw new SessionError(MSG_MISSING);
    const read = await readHandle(item.handle);
    if (!read.ok) throw new SessionError(read.reason === "missing" ? MSG_MISSING : MSG_DENIED);
    data = read.data;
  }
  try {
    return (await pdfDocument(data)).doc;
  } catch {
    throw new SessionError(MSG_BROKEN);
  }
}

/** Opens an item (re-reading its PDF every time: the file may have changed). */
export async function openSession(item: LibraryItem): Promise<Session> {
  current?.queue?.stop();
  const doc = await loadDoc(item);
  const session: Session = { item, doc, playlist: [], startIndex: 0, listener: idle };
  current = session;
  applySelection(session, item.selection ?? { mode: "all" });
  return session;
}

/** The open session for this item, or a freshly opened one. */
export async function getSession(id: string): Promise<Session | null> {
  if (current?.item.id === id) return current;
  const item = await getItem(id);
  return item ? openSession(item) : null;
}

export function resumeIndex(session: Session): number | null {
  const pos = session.item.position?.sentence;
  return pos !== undefined && pos > 0 && session.playlist.includes(pos) ? pos : null;
}

/** Sets the selection, saves it, rebuilds the queue if the playlist changed, and prefetches. */
export function applySelection(session: Session, selection: Selection): void {
  const playlist = resolveSelection(session.doc, selection);
  session.item = { ...session.item, selection };
  void updateItem(session.item.id, { selection });
  const changed = playlist.join() !== session.playlist.join();
  session.playlist = playlist;
  session.startIndex = resumeIndex(session) ?? playlist[0] ?? 0;
  if (changed || !session.queue) {
    session.queue?.stop();
    session.queue = new PlaybackQueue({
      sentences: session.doc.sentences,
      playlist,
      synth: (s, speed) => state.voice.synth(s, speed),
      sink,
      onSentence: (i) => session.listener.onSentence(i),
      onWaiting: (w) => session.listener.onWaiting(w),
      onEnd: () => session.listener.onEnd(),
      onError: (m) => session.listener.onError(m),
    });
  }
  prefetch(session);
}

/** Loads the voices the playlist needs, then generates the first sentence in the background. */
export function prefetch(session: Session): void {
  if (!session.playlist.length) return;
  const langs = new Set<Lang>(session.playlist.map((i) => session.doc.sentences[i].lang));
  const queue = session.queue;
  void Promise.all([...langs].map((l) => prepareVoice(l)))
    .then(() => {
      if (queue === session.queue) queue?.prefetch(session.startIndex, state.settings.speed);
    })
    .catch((e) => console.warn("voice preload failed", e)); // the player shows load errors
}

// Shared types used across the app. See the implementation plan for their meaning.
export type Lang = "it" | "zh";
export type VoiceId = "riccardo" | "paola" | "serena" | "xiaoya" | "chaowen" | "kokoro_sara" | "kokoro_nicola";
export interface TextLine {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  bold: boolean;
  items: { x: number; width: number; text: string }[];
}
export interface PageLines { page: number; height: number; lines: TextLine[]; }
export type BlockKind = "heading" | "paragraph" | "table" | "formula";
export interface Block { id: number; page: number; kind: BlockKind; text: string; }
export interface Sentence { index: number; blockId: number; page: number; text: string; lang: Lang; notice: boolean; }
export interface Section { title: string; startPage: number; firstSentence: number; }
export interface DocModel { pageCount: number; blocks: Block[]; sentences: Sentence[]; sections: Section[]; }
export type Selection = { mode: "all" } | { mode: "pages"; from: number; to: number } | { mode: "sections"; indices: number[] };
export interface Position { sentence: number; }
export interface LibraryItem {
  id: string;
  kind: "pdf" | "text";
  title: string;
  handle?: FileSystemFileHandle;
  text?: string;
  thumbnail?: Blob;
  pageCount: number;
  sentenceCount: number;
  position?: Position;
  selection?: Selection;
  addedAt: number;
  lastOpened?: number;
}
export interface Settings { voiceIt: VoiceId; voiceZh: VoiceId; speed: number; threads: number; }
export interface AudioChunk { pcm: Float32Array; sampleRate: number; }

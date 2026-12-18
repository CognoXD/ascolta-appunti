// Voice catalogue. Piper voices are fetched from a pinned revision of rhasspy/piper-voices.
import type { Lang, Settings, VoiceId } from "../model/types";

export interface VoiceInfo {
  engine: "piper" | "kokoro";
  lang: Lang;
  label: string;
  sizeMB: number;
  /** Piper: model path (without extension) inside rhasspy/piper-voices. */
  path?: string;
  /** Kokoro: voice id inside Kokoro-82M. */
  kokoroId?: string;
}

export const PIPER_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/890beba2eedb4aa016bdea94cd4f8b0b47dfd359/";
export const KOKORO_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const KOKORO_SLOW_LABEL = "alta qualità, molto lenta su questo Chromebook";

export const VOICES: Record<VoiceId, VoiceInfo> = {
  riccardo: { engine: "piper", lang: "it", label: "Riccardo", sizeMB: 28, path: "it/it_IT/riccardo/x_low/it_IT-riccardo-x_low" },
  paola: { engine: "piper", lang: "it", label: "Paola", sizeMB: 63, path: "it/it_IT/paola/medium/it_IT-paola-medium" },
  serena: { engine: "piper", lang: "it", label: "Serena", sizeMB: 63, path: "it/it_IT/serena/medium/it_IT-serena-medium" },
  xiaoya: { engine: "piper", lang: "zh", label: "Xiao Ya 小雅", sizeMB: 63, path: "zh/zh_CN/xiao_ya/medium/zh_CN-xiao_ya-medium" },
  chaowen: { engine: "piper", lang: "zh", label: "Chaowen 超文", sizeMB: 63, path: "zh/zh_CN/chaowen/medium/zh_CN-chaowen-medium" },
  kokoro_sara: { engine: "kokoro", lang: "it", label: "Sara (Kokoro)", sizeMB: 92, kokoroId: "if_sara" },
  kokoro_nicola: { engine: "kokoro", lang: "it", label: "Nicola (Kokoro)", sizeMB: 92, kokoroId: "im_nicola" },
};

export const DEFAULT_SETTINGS: Settings = { voiceIt: "riccardo", voiceZh: "xiaoya", speed: 1, threads: 4 };

/** Messages exchanged with the speech workers. */
export type WorkerIn =
  | { type: "load"; voice: VoiceId; threads: number }
  | { type: "synth"; id: number; text: string; speed: number };
export type WorkerOut =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "audio"; id: number; pcm: Float32Array; sampleRate: number }
  | { type: "error"; id?: number; message: string };

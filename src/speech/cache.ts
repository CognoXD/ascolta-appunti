// Downloads kept in the Cache API. A file is stored only after it has been read completely,
// so an interrupted download never leaves a broken voice behind.
export const VOICE_CACHE = "ascolta-voices-v1";

export async function fetchCached(url: string, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const cache = await caches.open(VOICE_CACHE).catch(() => null);
  const hit = cache && (await cache.match(url));
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download non riuscito (errore ${res.status}).`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onProgress?.(loaded, total || loaded);
  }
  const buf = new Uint8Array(loaded);
  let offset = 0;
  for (const p of parts) {
    buf.set(p, offset);
    offset += p.length;
  }
  if (cache) await cache.put(url, new Response(buf)).catch(() => {});
  return buf.buffer;
}

/** True if a Piper voice's model is already downloaded (Kokoro manages its own cache: false). */
export async function isVoiceCached(modelUrl: string | null): Promise<boolean> {
  if (!modelUrl || typeof caches === "undefined") return false;
  const cache = await caches.open(VOICE_CACHE).catch(() => null);
  return !!(cache && (await cache.match(modelUrl)));
}

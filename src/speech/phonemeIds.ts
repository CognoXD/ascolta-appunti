// piper_phonemize encodes phonemes with Piper's full default table (166 symbols). Older voices
// (e.g. Riccardo x_low) only know its first 130, and an id past that crashes the model.

/** Drops ids the voice does not know, each with the pad that follows it, as Piper skips unknown phonemes. */
export function keepKnownIds(ids: number[], idMap: Record<string, number[]>): number[] {
  const known = new Set(Object.values(idMap).flat());
  const pad = idMap["_"]?.[0];
  const out: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (known.has(ids[i])) out.push(ids[i]);
    else if (ids[i + 1] === pad) i++;
  }
  return out;
}

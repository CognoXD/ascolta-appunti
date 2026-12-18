# Ascolta App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Ascolta, an installable offline web app for a slow Chromebook (MT8183). It reads PDFs and pasted text aloud in Italian and Chinese with Piper voices (Kokoro optional), from a Netflix-style library, with page and section selection, read-along and resume.

**Architecture:** This is a static Vite + TypeScript single-page app with no framework and no backend.
- PDF.js extracts text lines, which pure modules turn into blocks, sections and language-tagged sentences.
- Speech runs in module Web Workers: one for Piper and one for Kokoro. They are reached through a `VoiceManager` on the main thread.
- A `PlaybackQueue` stays a few sentences ahead and plays through Web Audio.
- IndexedDB stores the library, including PDF file handles.
- One service worker precaches the build for offline use and adds COOP/COEP headers, so the WASM runtime can use threads.

**Tech Stack:**
- Build: Vite 8, TypeScript, Vitest 5 (with `fake-indexeddb`), Playwright 1.66 (Chromium).
- Libraries: `pdfjs-dist` 6.5, `idb` 8, `onnxruntime-web` **1.18.0** (pinned: the version tested on the Chromebook), `@diffusionstudio/piper-wasm` 1.0.0, `pinyin-pro` 3.29.5, `kokoro-js` 1.2.1, `espeak-ng` 1.0.2, `pdf-lib` (dev only, test fixtures).
- Package manager: pnpm. There is no npm on the dev machine.

**Spec:** `docs/superpowers/specs/2026-12-17-ascolta-appunti-design.md` (approved 2026-12-18). The working spike code to port is in `prova-voce/`.

## Global Constraints

- **Language:** all UI text is Italian. All code comments, the README and the docs are English.
- **Hosting:** GitHub Pages, repo `CognoXD/ascolta-appunti`, Vite `base: "/ascolta-appunti/"`. The app is served at the site root. The voice test stays reachable at `/ascolta-appunti/prova-voce/`.
- **Target device:** Acer Chromebook Spin 311 (MT8183, 4 GB RAM), ChromeOS Chrome only. Use the File System Access API, OPFS, Cache API, IndexedDB and Web Audio freely.
- **Piper voices:** `https://huggingface.co/rhasspy/piper-voices/resolve/890beba2eedb4aa016bdea94cd4f8b0b47dfd359/<path>.onnx` and `.onnx.json`. The revision is pinned.

  | Id | Language | Path | Size |
  |---|---|---|---|
  | `riccardo` (default) | it | `it/it_IT/riccardo/x_low/it_IT-riccardo-x_low` | 28 MB |
  | `paola` | it | `it/it_IT/paola/medium/it_IT-paola-medium` | 63 MB |
  | `serena` | it | `it/it_IT/serena/medium/it_IT-serena-medium` | 63 MB |
  | `xiaoya` (default) | zh | `zh/zh_CN/xiao_ya/medium/zh_CN-xiao_ya-medium` | 63 MB |
  | `chaowen` | zh | `zh/zh_CN/chaowen/medium/zh_CN-chaowen-medium` | 63 MB |

- **Kokoro voices:** `kokoro_sara` (`if_sara`) and `kokoro_nicola` (`im_nicola`), Italian only. Model `onnx-community/Kokoro-82M-v1.0-ONNX`, dtype `q8`, device `wasm`, 92 MB. Labelled in the UI "alta qualità, molto lenta su questo Chromebook".
- **Never offer** ChromeOS or Web Speech API system voices.
- **Speech defaults:** 4 threads (`settings.threads`); speed from 0.75 to 1.5 in steps of 0.05, default 1.0; look-ahead of 3 sentences; a 0.12 s pause between sentences.
- **Language rule:** a sentence is `zh` when Han characters (`\u3400-\u9fff`) make up more than 25 % of its non-whitespace characters. Otherwise it is `it`.
- **Tables and formulas:** never read. Each run of them becomes one notice sentence, spoken by the Italian voice as exactly `tabella` or `formula`.
- **Duration estimate:** Italian 15 characters/s, Chinese 4.5 characters/s, divided by speed.
- **Licence:** GPL-3.0 (add a `LICENSE` file).
- **Privacy:** the friend's sample PDFs (`~/.claude/uploads/1f84a5c5-be2a-5f95-853f-d90d3676b57a/*.pdf`) must **never** be committed to this public repo. Use them only from `tests/private/`, which is gitignored, for manual tuning. Committed fixtures are synthetic.
- **Commits:** every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A PDF that has been moved or deleted since it was added:** the cover shows "File non trovato" with "Cercalo di nuovo" and "Rimuovi"; the app does not crash. Tested in Task 8.
2. **Permission lapsed after a Chrome restart** (`queryPermission` returns `"prompt"`): an Italian explanation shows first, and `requestPermission` runs from its button click. Tested in Task 6 (logic) and the Task 8 e2e (stubbed `queryPermission`).
3. **A voice download interrupted (offline on first use, or an HTTP error):** an Italian error with "Riprova". A half-downloaded model is never cached. Tested in Task 4.
4. **Pressing ▶ before the first sentence is ready, or before the voice is loaded:** the ▶ button shows "Preparo la voce…" and playback starts by itself when ready; it is never a silent wait. Tested in Task 9 (queue) and Task 11 (UI).
5. **Pasted text or a PDF with no sentences at all** (empty, only whitespace, only page numbers): treated as empty, with "Non ho trovato testo da leggere", and no item with zero sentences. Tested in Task 8.

---

## File structure

```
index.html                      app shell
vite.config.ts                  base path, worker format, precache-manifest plugin
scripts/vendor.mjs              copies WASM/data from node_modules into public/vendor/
public/manifest.webmanifest, public/icons/*, public/prova-voce/* (moved spike)
src/main.ts                     bootstrap, router, SW registration, test hooks
src/sw.ts                       service worker (precache + COOP/COEP)
src/model/types.ts              shared types (below)
src/text/lang.ts                language tagging
src/text/normalize.ts           Italian reading normalisation
src/text/structure.ts           lines → blocks (paragraphs, headings, tables, formulas)
src/text/document.ts            blocks → DocModel (sentences, sections), selection, estimates
src/pdf/extract.ts              PDF.js → PageLines[], thumbnail, scanned detection
src/speech/voices.ts            voice catalogue
src/speech/zhNumbers.ts         digits → Chinese words
src/speech/pinyin.ts            Chinese → Piper phoneme ids
src/speech/piper.worker.ts      Piper worker (ported from prova-voce/piper-worker.js)
src/speech/kokoro.worker.ts     Kokoro worker (ported from prova-voce/worker.js)
src/speech/manager.ts           VoiceManager + FakeEngine
src/player/queue.ts             PlaybackQueue
src/player/sink.ts              WebAudioSink
src/store/db.ts                 IndexedDB (items, settings)
src/files/access.ts             file picking, permissions, reading
src/ui/*.ts + src/ui/styles.css library, paste, settings, picker (screen A), player (screen B), dialogs
tests/unit/*.test.ts            Vitest
tests/e2e/*.spec.ts             Playwright
tests/fixtures/make-fixtures.mjs  synthetic PDFs via pdf-lib
```

**Shared types** in `src/model/types.ts`. Every task uses these names:

```ts
export type Lang = "it" | "zh";
export type VoiceId = "riccardo" | "paola" | "serena" | "xiaoya" | "chaowen" | "kokoro_sara" | "kokoro_nicola";
export interface TextLine { page: number; text: string; x: number; y: number; width: number; fontSize: number; bold: boolean; items: { x: number; width: number; text: string }[]; }
export interface PageLines { page: number; height: number; lines: TextLine[]; }
export type BlockKind = "heading" | "paragraph" | "table" | "formula";
export interface Block { id: number; page: number; kind: BlockKind; text: string; }
export interface Sentence { index: number; blockId: number; page: number; text: string; lang: Lang; notice: boolean; }
export interface Section { title: string; startPage: number; firstSentence: number; }
export interface DocModel { pageCount: number; blocks: Block[]; sentences: Sentence[]; sections: Section[]; }
export type Selection = { mode: "all" } | { mode: "pages"; from: number; to: number } | { mode: "sections"; indices: number[] };
export interface Position { sentence: number; }
export interface LibraryItem { id: string; kind: "pdf" | "text"; title: string; handle?: FileSystemFileHandle; text?: string; thumbnail?: Blob; pageCount: number; sentenceCount: number; position?: Position; selection?: Selection; addedAt: number; lastOpened?: number; }
export interface Settings { voiceIt: VoiceId; voiceZh: VoiceId; speed: number; threads: number; }
export interface AudioChunk { pcm: Float32Array; sampleRate: number; }
```

---

### Task 1: Project skeleton, vendored runtimes and Pages deploy

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `src/model/types.ts`, `scripts/vendor.mjs`, `.github/workflows/pages.yml`, `LICENSE` (GPL-3.0 text), `tests/unit/smoke.test.ts`, `playwright.config.ts`
- Move: `prova-voce/` → `public/prova-voce/` (`git mv`)
- Modify: `.gitignore` (add `node_modules/`, `dist/`, `public/vendor/`, `tests/private/`, `test-results/`), `README.md` (dev commands section)

**Interfaces:**
- Produces:
  - `pnpm dev`, `pnpm build`, `pnpm test` (vitest), `pnpm e2e` (playwright, `--trace off`);
  - the types in `src/model/types.ts`;
  - `public/vendor/ort/` (all `ort-wasm*.wasm` of onnxruntime-web 1.18.0);
  - `public/vendor/piper/piper_phonemize.{mjs,wasm,data}`, where `.mjs` is the original `.js` plus the line `export default createPiperPhonemize;`;
  - `public/vendor/espeak/espeak-ng.{js,wasm}`.
- `scripts/vendor.mjs` runs as `postinstall` and before `build`.

- [ ] **Step 1: Scaffold with pnpm.**
  - Add the dependencies at the versions in Tech Stack.
  - Configure Vite: `base: "/ascolta-appunti/"`, `worker: { format: "es" }`.
  - Only the dev server sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. `vite preview` sends none, mirroring GitHub Pages, so the e2e tests prove the service worker adds them.
- [ ] **Step 2: Write the failing smoke test.**
  - `tests/unit/smoke.test.ts` checks that `public/vendor/piper/piper_phonemize.mjs` ends with `export default createPiperPhonemize;`.
  - It also checks that `public/vendor/ort/ort-wasm-simd-threaded.wasm` exists.
- [ ] **Step 3: Run `pnpm test`.** Expected: FAIL (vendor files missing).
- [ ] **Step 4: Implement `scripts/vendor.mjs`.** Then run `pnpm install && pnpm test`. Expected: PASS.
- [ ] **Step 5: Add the Pages workflow.** `pages.yml`: on push to `main`, pnpm install, `pnpm build`, `actions/upload-pages-artifact` with `dist`, `actions/deploy-pages`.
- [ ] **Step 6: Switch Pages to Actions.** Run `gh api -X PUT repos/CognoXD/ascolta-appunti/pages -f build_type=workflow`.
- [ ] **Step 7: Build.** Run `pnpm build`. Expected: `dist/index.html` and `dist/prova-voce/index.html` exist.
- [ ] **Step 8: Commit and push.** Then check:
  - `gh run watch` succeeds;
  - `curl -s -o /dev/null -w "%{http_code}" https://cognoxd.github.io/ascolta-appunti/prova-voce/` returns `200`.

### Task 2: Language tagging and Italian normalisation

**Files:**
- Create: `src/text/lang.ts`, `src/text/normalize.ts`
- Test: `tests/unit/lang.test.ts`, `tests/unit/normalize.test.ts`

**Interfaces:**
- Produces:
  - `detectLang(text: string): Lang`;
  - `splitByLang(text: string): { text: string; lang: Lang }[]`, which splits a paragraph into consecutive runs of one language at sentence boundaries;
  - `normalizeItalian(text: string): string`.

- [ ] **Step 1: Write the failing tests.**
  - `detectLang("新的一年快到了，您辛苦地工作了一年以后。") === "zh"`
  - `detectLang("UNITÀ 7") === "it"`
  - `detectLang("Ferrero 巧克力") === "it"` (2 Han out of 9 non-space characters is 22 %, below the 25 % threshold)
  - `splitByLang("domande: 根据课文,学生在什么时候会有休息的时间?")` deep-equals `[{text:"domande:",lang:"it"},{text:"根据课文,学生在什么时候会有休息的时间?",lang:"zh"}]`
  - `normalizeItalian("La depressione 1873-1896")` gives `"La depressione 1873, 1896"`; the same for `–`
  - `normalizeItalian("4P → prodotto")` gives `"4P, prodotto"`
  - `normalizeItalian("costi (e non) di trasporto")` is unchanged
  - `normalizeItalian("nel 900’ affermarsi")` keeps `900`
- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The year range regex is `\b(1\d{3}|20\d{2})\s*[-–]\s*(1\d{3}|20\d{2})\b`, replaced by `$1, $2`.
  - `→` and `⇒` (with surrounding spaces) become `, `.
  - `splitByLang` uses `Intl.Segmenter` with `"it"` sentence granularity. A run starting with a Latin word followed by `:` and then Han characters is split after the `:`.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 3: Chinese front end (pinyin → Piper ids)

**Files:**
- Create: `src/speech/zhNumbers.ts`, `src/speech/pinyin.ts`, `tests/fixtures/xiao_ya.phoneme_id_map.json` (the `phoneme_id_map` of `zh_CN-xiao_ya-medium.onnx.json`, from Hugging Face at the pinned revision)
- Test: `tests/unit/pinyin.test.ts`

**Interfaces:**
- Produces:
  - `zhNumber(digits: string): string` (integers up to 99,999,999, plus decimals as `点` followed by digits);
  - `pinyinToIds(text: string, idMap: Record<string, number[]>): { ids: number[]; phonemes: string }`.
- Port `pinyinPhonemize` and `zhInt` from `public/prova-voce/piper-worker.js` into pure functions. Import `pinyin` from `pinyin-pro` with `{ toneType: "num", type: "array", v: true, toneSandhi: false, nonZh: "spaced" }`.

- [ ] **Step 1: Write the failing tests.** These are the expected values from Piper's own `tests/test_chinese_phonemizer.py`.
  - `pinyinToIds("卡尔普陪外孙玩滑梯。", map).ids` deep-equals `[1, 13,27,66,0, 3,62,66,0, 5,49,66,0, 5,31,65,0, 26,30,67,0, 24,55,64,0, 26,34,65,0, 14,50,65,0, 9,39,64,0, 69,0, 2]`
  - `zhNumber("123") === "一百二十三"`, `zhNumber("45") === "四十五"`, `zhNumber("1985") === "一千九百八十五"`, `zhNumber("10") === "十"`, `zhNumber("3.14") === "三点一四"`
  - `pinyinToIds("在1985年", map).phonemes` contains `"j iu3"` (the number has become words)
  - `pinyinToIds("费列罗(Ferrero)巧克力", map)` drops the Latin word and does not throw
  - Neutral tone: in `pinyinToIds("我们", map).phonemes`, `men` carries tone `5`
- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The algorithm is the one in `public/prova-voce/piper-worker.js` (`pinyinPhonemize`, `zhInt`), which mirrors `piper_tts/phonemize_chinese.py`: BOS, then the groups, with a pad after every tone or punctuation group, then EOS.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Speech workers and VoiceManager

**Files:**
- Create: `src/speech/voices.ts`, `src/speech/piper.worker.ts`, `src/speech/kokoro.worker.ts`, `src/speech/manager.ts`
- Test: `tests/unit/manager.test.ts`, `tests/e2e/voice.spec.ts`

**Interfaces:**
- Consumes: `pinyinToIds` (Task 3), `normalizeItalian` (Task 2), the vendored files (Task 1).
- Produces:
  - `VOICES: Record<VoiceId, { engine: "piper" | "kokoro"; lang: Lang; label: string; sizeMB: number; path?: string; kokoroId?: string }>`
  - `DEFAULT_SETTINGS: Settings = { voiceIt: "riccardo", voiceZh: "xiaoya", speed: 1, threads: 4 }`
  - The worker protocol:
    - in: `{ type: "load"; voice: VoiceId; threads: number }` or `{ type: "synth"; id: number; text: string; speed: number }`;
    - out: `{ type: "progress"; loaded: number; total: number }`, `{ type: "ready" }`, `{ type: "audio"; id: number; pcm: Float32Array; sampleRate: number }`, or `{ type: "error"; id?: number; message: string }`.
  - `interface Engine { load(voice: VoiceId, threads: number, onProgress?: (loaded: number, total: number) => void): Promise<void>; synth(text: string, speed: number): Promise<AudioChunk>; dispose(): void; }`
  - `class VoiceManager { constructor(settings: Settings, makeEngine: (voice: VoiceId) => Engine); ensure(lang: Lang, onProgress?): Promise<void>; synth(s: Sentence, speed: number): Promise<AudioChunk>; isReady(lang: Lang): boolean; setSettings(s: Settings): void; }`
    - Notice sentences always go to the Italian voice.
    - `ensure` loads and warms up: the Piper worker runs `"Pronto."` or `"好的。"` before posting `ready`.
  - `class FakeEngine implements Engine`: `synth` resolves after 10 ms with silent PCM, `sampleRate` 16000, duration `0.06 s × text.length`.
  - `makeEngine(voice)` returns `FakeEngine` when `location.search` contains `fake-voice`, otherwise a worker-backed engine.
- `piper.worker.ts` ports `public/prova-voce/piper-worker.js`:
  - It is a module worker. Before `import()` of `vendor/piper/piper_phonemize.mjs`, it installs the same `self.importScripts` shim as `public/prova-voce/worker.js`.
  - `ort` comes from `onnxruntime-web`, with `ort.env.wasm.wasmPaths` set to `${import.meta.env.BASE_URL}vendor/ort/`.
  - Model, `.onnx.json` and phonemizer data go into Cache API cache `ascolta-voices-v1`, and only after a complete download.
  - It uses `pinyinToIds` when `phoneme_type === "pinyin"`.
- `kokoro.worker.ts` ports `public/prova-voce/worker.js`. It points the espeak `instantiateWasm` at the vendored `vendor/espeak/espeak-ng.wasm`.

- [ ] **Step 1: Write the failing unit tests**, with a fake `makeEngine` that records calls:
  - `ensure("zh")` loads `xiaoya` once, even when called twice concurrently;
  - `synth` of a `notice: true` sentence goes to the Italian engine;
  - `setSettings` with a new `voiceIt` disposes the old Italian engine, and the next `ensure("it")` loads the new one;
  - a rejected `load` rejects `ensure` and leaves `isReady` false, so the next `ensure` retries.
- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** `voices.ts`, `manager.ts` (with `FakeEngine`) and the two workers.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Write the e2e test** `tests/e2e/voice.spec.ts`, tagged `@slow`, against `pnpm preview`, with a real Riccardo download:
  - `window.__ascolta.voice.synth({index:0,blockId:0,page:1,text:"Ciao a tutti.",lang:"it",notice:false}, 1)` returns PCM longer than 0.5 s;
  - `crossOriginIsolated` is `true`;
  - with `page.route` aborting the `.onnx` request, `ensure("it")` rejects, and `caches.open("ascolta-voices-v1")` holds no `.onnx` entry.
  - `main.ts` exposes `window.__ascolta = { voice, db, openHandle }` only when `location.search` contains `test-hooks`.
- [ ] **Step 6: Run `pnpm e2e --grep @slow`.** Expected: PASS.
- [ ] **Step 7: Commit.**

### Task 5: PDF extraction and document structure

**Files:**
- Create: `src/pdf/extract.ts`, `src/text/structure.ts`, `src/text/document.ts`, `scripts/dump-doc.ts`, `tests/fixtures/make-fixtures.mjs`, `tests/fixtures/appunti.pdf` (generated, committed), `tests/fixtures/scansione.pdf` (generated, image only)
- Test: `tests/unit/structure.test.ts`, `tests/unit/document.test.ts`, `tests/unit/extract.test.ts`

**Interfaces:**
- Consumes: `detectLang`, `splitByLang` and `normalizeItalian` (Task 2).
- Produces:
  - `extractPdf(data: ArrayBuffer): Promise<{ pageCount: number; pages: PageLines[]; outline: { title: string; page: number }[]; scanned: boolean }>` (uses `pdfjs-dist`; `scanned` means fewer than 20 non-space characters in total);
  - `renderThumbnail(data: ArrayBuffer, width: number): Promise<Blob>` (page 1, WebP or PNG);
  - `buildBlocks(pages: PageLines[]): Block[]`;
  - `buildDocModel(blocks: Block[], pageCount: number, outline?: { title: string; page: number }[]): DocModel`;
  - `textToBlocks(text: string): Block[]` (pasted text: one page; paragraphs split on blank lines; a line under 80 characters without final punctuation, followed by a blank line, is a heading);
  - `resolveSelection(doc: DocModel, sel: Selection): { start: number; end: number }` (a half-open range of sentence indices);
  - `estimateSeconds(sentences: Sentence[], speed: number): number`.
- **The structure rules** (from the spec, values pinned here):
  - **Body font size:** the character-weighted median font size of the page.
  - **Heading:** a line with font size of at least 1.15 × body, **or** a bold line under 120 characters with no final `.`. A heading is always its own block and its own sentence.
  - **Header or footer:** after stripping digits, a line that appears on at least 60 % of pages (minimum 3 pages) within the top or bottom 8 % of the page height. It is dropped.
  - **Bare page number:** `^\s*(pag\.?\s*)?\d{1,4}\s*$`, case-insensitive. It is dropped.
  - **New paragraph:** when the vertical gap is more than 1.5 × the median line spacing, after a heading, or when a line starts with a bullet.
  - **Bullets:**
    - a leading `[\u2043\u2022\u25AA\u25CF\u25E6\u2023\u2219\uF0A7\uF0B7\uF0D8\uF076•·-]\s*` is stripped and starts a new paragraph;
    - an inline `\u2043` becomes `; `.
  - **Line joining:** hyphenation at end of line (`letter-` followed by a lowercase letter) is joined without the hyphen. Lines ending and starting with a Han character are joined without a space; others with one space.
  - **Formula line:** at least 60 % of its characters are in `[=+\-−×÷∑∫√≤≥≠∞π^_/()\d\s.,]`, and it contains at least one of `=∑∫√≤≥≠^`.
  - **Table:** at least 3 consecutive lines, each with at least 3 items separated by x gaps greater than 12 pt, whose item x positions align within 4 pt with the previous line.
  - Consecutive table or formula lines collapse into one block of kind `table` or `formula`, which becomes one `notice: true` sentence, text `tabella` or `formula`, lang `it`.
  - **Sections:** from the outline if it is not empty, otherwise from the heading blocks. A section runs until the next one starts.
  - **Sentences:** run `splitByLang` on each paragraph, then `Intl.Segmenter` (`"it"` or `"zh"`). Italian sentences go through `normalizeItalian`. Sentences with no letters or Han characters are dropped.

- [ ] **Step 1: Write the fixture generator.** `make-fixtures.mjs`, using pdf-lib with standard fonts and synthetic Italian text (no friend data), creates `appunti.pdf` with 3 pages:
  - a 20 pt heading `Capitolo uno` and a bold heading `La crescita 1848-1873`;
  - paragraphs with a hyphenated line break `pro-` / `duzione`;
  - a `⁃` bullet list;
  - footer `Appunti di storia` and the page number on every page;
  - the formula line `E = m × c^2`;
  - a 3×3 table of numbers.

  It also creates `scansione.pdf`, a single page with only a drawn rectangle. Run it and commit both PDFs.
- [ ] **Step 2: Write the failing tests.**
  - `structure.test.ts`, on hand-built `PageLines` objects, one per rule above: heading by size, heading by bold, footer dropped, page number dropped, hyphen joined, Han lines joined without a space, bullet split, inline `⁃`, formula, table.
  - `extract.test.ts`, on the fixtures:
    - `appunti.pdf` gives `pageCount` 3, `scanned` false;
    - `buildDocModel(buildBlocks(pages), 3).sections.map(s => s.title)` deep-equals `["Capitolo uno", "La crescita 1848-1873"]`;
    - no sentence text contains `Appunti di storia` or `pro- `;
    - exactly one sentence has text `formula` and one `tabella`;
    - `scansione.pdf` gives `scanned` true.
  - `document.test.ts`:
    - `resolveSelection` for `all`, `pages {2..3}` and `sections [1]`;
    - an out-of-range page selection is clamped;
    - `estimateSeconds` of a 150-character Italian sentence at speed 1 is `10`, and at 1.5 is `≈6.67`;
    - a 45-character Chinese sentence gives `10`;
    - `textToBlocks("   \n\n  ")` gives `[]`.
- [ ] **Step 3: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 4: Implement** `extract.ts` (pdfjs-dist; in Vitest import `pdfjs-dist/legacy/build/pdf.mjs`), `structure.ts` and `document.ts`.
- [ ] **Step 5: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 6: Manual tuning check.**
  - Copy the three private sample PDFs into `tests/private/`, which is gitignored.
  - Run `node --experimental-strip-types scripts/dump-doc.ts tests/private/<file>.pdf`. This is a small script that prints sections and the first 30 sentences.
  - Check:
    - the history file shows sections such as `La depressione 1873-1896` and `CAPITOLO 10: …`;
    - the Chinese file has `zh` sentences and `UNITÀ 7` as `it`;
    - the marketing file has no bullet glyphs.
  - Adjust thresholds only if needed, and record any change in this plan.
  - Changes made during execution, after checking the three real PDFs:
    - Headings: an isolated short line counts as a heading. The line is set apart above and below, has at most 80 characters, starts with an uppercase letter, a digit, "(" or Han, and does not end in `.:;,!?…` or CJK punctuation. This is needed because the history file's headings have body size and are not bold.
    - A change of font size of more than 15 % between two lines breaks the paragraph. Without it, "UNITÀ 7" at 11 pt would merge into the 16 pt Chinese title.
    - The paragraph gap is now 1.3 × line spacing, down from 1.5 ×. Line spacing is now the lower median. Real heading gaps were about 1.49 × the spacing.
    - An inline ⁃ right after a colon becomes a space, not "; ".
    - `splitByLang` splits Latin word runs out of text that contains Han, and splits Han characters out of Italian text. This is needed because the Chinese phonemizer drops Latin letters.
    - PDF.js runs with `fontExtraProperties: true`, so that bold can be detected from the font name. The PDF.js cmaps (needed for CJK) and standard fonts are vendored to `public/vendor/pdfjs/`.
    - `dump-doc` runs through `tsx` (`pnpm dump-doc <file>`). `node --experimental-strip-types` cannot resolve the extensionless imports.
- [ ] **Step 7: Commit**, without `tests/private/`.

### Task 6: Storage and file access

**Files:**
- Create: `src/store/db.ts`, `src/files/access.ts`
- Test: `tests/unit/db.test.ts`, `tests/unit/access.test.ts`

**Interfaces:**
- Produces:
  - from `db.ts` (IndexedDB `"ascolta"` version 1, stores `items` with keyPath `id` and `settings` with key `"settings"`, via `idb`): `listItems(): Promise<LibraryItem[]>` (sorted by `lastOpened ?? addedAt`, newest first), `getItem(id)`, `putItem(item)`, `deleteItem(id)`, `getSettings(): Promise<Settings>` (falling back to `DEFAULT_SETTINGS`), `putSettings(s)`, `savePosition(id: string, pos: Position): Promise<void>` (also sets `lastOpened = Date.now()`);
  - from `access.ts`: `pickPdf(): Promise<FileSystemFileHandle | null>` (`showOpenFilePicker` limited to `application/pdf`; returns `null` on `AbortError`); `checkAccess(handle): Promise<"granted" | "prompt" | "denied">`; `requestAccess(handle): Promise<boolean>` (must be called from a click); `readHandle(handle): Promise<{ ok: true; data: ArrayBuffer; name: string } | { ok: false; reason: "missing" | "denied" }>` (`NotFoundError` gives `missing`, `NotAllowedError` gives `denied`); `requestPersistentStorage(): Promise<boolean>`.

- [ ] **Step 1: Write the failing tests**, with `fake-indexeddb/auto`:
  - round-trip an item that has `selection` and `position`;
  - `listItems` order;
  - `getSettings` defaults;
  - `savePosition` updates `lastOpened`;
  - `readHandle` with fake handles whose `getFile` throws `DOMException("x","NotFoundError")` returns `{ok:false,reason:"missing"}`, and with `NotAllowedError` returns `denied`;
  - `checkAccess` maps `queryPermission({mode:"read"})`.
- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 7: Service worker, manifest and install

**Files:**
- Create: `src/sw.ts`, `public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/maskable-512.png` (a simple red "A" on #141414)
- Modify: `vite.config.ts` (build `src/sw.ts` to `dist/sw.js`; a plugin writes `dist/precache.json` listing every emitted file except `prova-voce/*`), `src/main.ts` (register `sw.js` with scope `/ascolta-appunti/`; if not `crossOriginIsolated` after the SW takes control, reload once, guarded by `sessionStorage`)
- Test: `tests/e2e/offline.spec.ts`

**Interfaces:**
- Produces: the behaviour of the service worker.
  - **install:** cache everything in `precache.json` into `ascolta-app-<hash of precache.json>`.
  - **activate:** delete older `ascolta-app-*` caches, never `ascolta-voices-v1`.
  - **fetch:** same-origin GET is served cache-first, falling back to network. Every same-origin response, including navigations, gets `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. GET requests to `cdn.jsdelivr.net` are cached cache-first in `ascolta-voices-v1`, because Kokoro's bundled runtime fetches its WASM from there. Other cross-origin requests pass through.
  - The manifest has name `Ascolta`, `lang: "it"`, `display: "standalone"`, `background_color` and `theme_color` `#141414`, and `start_url` and `scope` `/ascolta-appunti/`.

- [ ] **Step 1: Write the failing e2e test** against `pnpm preview`, which has no COOP/COEP headers of its own (see Task 1):
  - after the first load and the automatic reload, `crossOriginIsolated` is `true`;
  - after `context.setOffline(true)` and a reload, the library title `Ascolta` is visible.
- [ ] **Step 2: Run `pnpm e2e --grep offline`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm e2e --grep offline`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 8: Library screen, adding material, settings

**Files:**
- Create: `src/ui/dom.ts` (a tiny `h(tag, props, ...children)` helper), `src/ui/styles.css`, `src/ui/library.ts`, `src/ui/paste.ts`, `src/ui/settings.ts`, `src/ui/dialog.ts`, `src/app/addItem.ts`
- Modify: `src/main.ts` (hash router: `#/` library, `#/item/<id>` screen A, `#/play/<id>` screen B)
- Test: `tests/e2e/library.spec.ts`, `tests/unit/addItem.test.ts`

**Interfaces:**
- Consumes: Tasks 5 and 6, and `VOICES` and `DEFAULT_SETTINGS` (Task 4).
- Produces:
  - `addPdf(handle: FileSystemFileHandle): Promise<{ ok: true; item: LibraryItem } | { ok: false; message: string }>`. It extracts the PDF and makes the thumbnail. It refuses with `Questo PDF è un'immagine: non contiene testo da leggere.` if the PDF is scanned, and with `Non ho trovato testo da leggere.` if there are 0 sentences.
  - `addText(title: string, text: string)`, which returns the same result type.
  - `renderLibrary(root: HTMLElement): Promise<void>`.
- **Look:** follow `docs/mockups/library-and-picker.html` part 1.
  - Logo `ASCOLTA`, buttons `+ Aggiungi PDF` and `✎ Incolla testo`, and a gear icon for `Impostazioni`.
  - Rows `Continua ad ascoltare` (items with a `position`) and `Tutti i file`.
  - Covers 130 × 170 px, with a red progress bar showing `position.sentence / sentenceCount`.
  - A pasted-text cover is a dark card showing the first 120 characters.
- **Missing file:** when the cover is clicked and `readHandle` returns `missing`, a dialog says `File non trovato` with buttons `Cercalo di nuovo` (`pickPdf`, then replace the handle and keep the position) and `Rimuovi`.
- **Access needed:** when `checkAccess` returns `prompt`, a dialog says `Per leggere questo file Chrome ti chiederà il permesso: premi «Consenti».` The button `Continua` calls `requestAccess`.
- **Settings panel:**
  - the Italian voice (`riccardo`, `paola`, `serena`, `kokoro_sara`, `kokoro_nicola`, each with its size; Kokoro shows the slow label);
  - the Chinese voice (`xiaoya`, `chaowen`);
  - speed, 0.75–1.5;
  - `Thread CPU` (1, 2, 4, 6, 8), under `Avanzate`.
- **Test hook:** `window.__ascolta.openHandle(handle)` runs the same path as the picker, so e2e can pass an OPFS handle.

- [ ] **Step 1: Write the failing tests.**
  - Unit: `addText("Vuoto", "  \n ")` returns `ok:false` with the exact message; `addPdf` of `scansione.pdf` (via a fake handle) returns the scanned message.
  - E2e, with `?test-hooks&fake-voice`: write `appunti.pdf` into OPFS and call `openHandle`, then:
    - the cover appears under `Tutti i file`;
    - pasting `Prima riga\n\nTesto di prova.` creates a card titled `Prima riga`;
    - delete the OPFS file, click the cover, and `File non trovato` is visible;
    - click `Rimuovi` and the cover is gone;
    - choose `paola` in settings, reload, and it is still selected;
    - with `page.addInitScript` making `FileSystemHandle.prototype.queryPermission` resolve `"prompt"`, click the cover, and the `Per leggere questo file Chrome ti chiederà il permesso` dialog is visible.
- [ ] **Step 2: Run `pnpm test && pnpm e2e --grep library`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run both again.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 9: Playback queue

**Files:**
- Create: `src/player/queue.ts`, `src/player/sink.ts`
- Test: `tests/unit/queue.test.ts`

**Interfaces:**
- Consumes: `Sentence` and `AudioChunk`.
- Produces:
  - `interface AudioSink { play(chunk: AudioChunk): Promise<void> /* resolves when finished */; pause(): void; resume(): void; stop(): void; }`
  - `class WebAudioSink implements AudioSink`: one `AudioContext`, a 0.12 s gap after each chunk, and pause/resume through `suspend()` and `resume()`.
  - `class PlaybackQueue`:
    - constructor: `{ sentences: Sentence[]; range: { start: number; end: number }; synth: (s: Sentence, speed: number) => Promise<AudioChunk>; sink: AudioSink; lookAhead?: number /* 3 */; onSentence(index: number): void; onWaiting(waiting: boolean): void; onEnd(): void; onError(message: string): void }`
    - `prefetch(index: number, speed: number): void`: starts generating `index` only.
    - `play(index: number, speed: number): void`, `pause(): void`, `resume(): void`, `seek(index: number): void`, `setSpeed(speed: number): void`, `stop(): void`.
- **Behaviour:**
  - Sentences are generated strictly in order, at most `lookAhead` ahead of the playing one, and a chunk is reused if already prefetched at the same speed.
  - `onWaiting(true)` fires whenever the next chunk isn't ready when needed, and `onWaiting(false)` when it starts.
  - `setSpeed` drops chunks not yet played and regenerates from the next sentence.
  - `seek` stops current audio and plays from the new index.
  - Playback stops after `range.end - 1`, then `onEnd()` fires.
  - A synth failure calls `onError` and stops.

- [ ] **Step 1: Write the failing tests**, with a fake `synth` (a controllable deferred per sentence) and a fake sink (records chunks and resolves on demand):
  - generation never runs more than 3 sentences ahead of the playing one;
  - `prefetch(5)` then `play(5)` calls synth for 5 only once;
  - `onWaiting` sequence `[true, false]` when synth is slow;
  - `setSpeed(1.5)` mid-play: chunks after the current one are regenerated with speed 1.5;
  - `seek(8)` plays 8 next;
  - `onEnd` after the last index of the range, with nothing played beyond it;
  - a synth rejection calls `onError`.
- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 10: Screen A, "Cosa vuoi ascoltare?"

**Files:**
- Create: `src/ui/picker.ts`, `src/app/session.ts`
- Test: `tests/e2e/picker.spec.ts`

**Interfaces:**
- Consumes: Tasks 5, 6, 8 and 9, and `VoiceManager` (Task 4).
- Produces:
  - `openSession(item: LibraryItem): Promise<Session>`, where `Session = { item: LibraryItem; doc: DocModel; queue?: PlaybackQueue }`. It re-extracts the PDF from the handle on every open (no text cache), or uses `textToBlocks` for text items.
  - `renderPicker(root, session)`.
- **Look:** follow mockup part 2, A.
  - Title, `N pagine · ~X min` (from `estimateSeconds`), and chips `Tutto`, `Pagine…` (two number inputs, from and to), and `Sezioni`. The `Sezioni` chip is shown only if `doc.sections.length > 0`, and lists checkboxes with page ranges.
  - The estimate updates on every change.
  - If the item has a `position` inside the selection, a second button `▶ Riprendi da pag. P` is shown and is primary.
  - The selection is saved on `item.selection`.
- **Prefetch:** on render and on every selection change, call `voiceManager.ensure()` for the languages present, then `queue.prefetch(startIndex)`. `startIndex` is the resume sentence or `range.start`.

- [ ] **Step 1: Write the failing e2e test** with `?test-hooks&fake-voice` and `appunti.pdf` added:
  - open it, and `3 pagine` is visible;
  - the `Sezioni` chip lists `Capitolo uno` and `La crescita 1848-1873`;
  - choose `Pagine…` 2–3, and the estimate decreases;
  - reload and reopen, and `Pagine…` 2–3 is still selected;
  - a pasted text with no headings has no `Sezioni` chip.
- [ ] **Step 2: Run `pnpm e2e --grep picker`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm e2e --grep picker`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 11: Screen B, read-along player and resume

**Files:**
- Create: `src/ui/player.ts`
- Test: `tests/e2e/player.spec.ts`

**Interfaces:**
- Consumes: `Session` (Task 10), `PlaybackQueue` and `WebAudioSink` (Task 9), `savePosition` (Task 6).
- **Look:** follow mockup part 2, B.
  - **Text:** the selection's text, one element per block with `data-block`. Each sentence is a `<span data-s="<index>">`. Notice sentences render as a grey pill `📊 Tabella` or `∑ Formula`. The current sentence has class `now` and is scrolled into view.
  - **Side panel:** the sections, and `◂ pag. P / N ▸` for jumping.
  - **Bottom bar:** `⏮` (previous sentence), `⏯`, `⏭` (next sentence), speed, and the voice name (Italian, and Chinese when the doc has `zh` sentences).
  - Tapping a paragraph calls `queue.seek(first sentence of the block)`.
  - `onWaiting(true)` shows `Preparo la voce…` on the play button. With a Kokoro voice the text is `Sto preparando l'audio… (Kokoro è lenta su questo Chromebook)`.
  - At the end, show `Fine della selezione` with `Torna alla libreria`.
  - On every `onSentence`, call `savePosition(item.id, { sentence })`. Also save on `pagehide`.

- [ ] **Step 1: Write the failing e2e test** with `?test-hooks&fake-voice`:
  - from screen A press ▶, and a span gets class `now` within 2 s;
  - click the third paragraph, and its first span becomes `now`;
  - go back to the library, and the cover shows in `Continua ad ascoltare` with a progress bar;
  - open it, press `▶ Riprendi da pag.`, and the `now` span index is at least the saved one;
  - a selection of pages 3–3 ends with `Fine della selezione`;
  - a pasted text `UNITÀ 7\n\n新的一年快到了。` plays two sentences, and the second is tagged `zh` (`data-lang="zh"`).
- [ ] **Step 2: Run `pnpm e2e --grep player`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm e2e --grep player`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 12: First run, preloading, real-voice smoke test, release

**Files:**
- Create: `src/ui/firstRun.ts`, `tests/e2e/real-voice.spec.ts`
- Modify: `src/main.ts`, `README.md`

**Interfaces:**
- Consumes: everything above.
- **On app open:**
  - call `requestPersistentStorage()`;
  - start `voiceManager.ensure("it")` in the background.
- **First run:** if the Italian voice is not cached yet, show an overlay `Preparo la voce… (solo la prima volta, circa <sizeMB> MB)` with a progress bar. The library stays usable underneath.
  - On failure, show `Non riesco a scaricare la voce. Controlla la connessione.` with a `Riprova` button.
  - Load the Chinese voice lazily, the first time a doc with `zh` sentences opens (Task 10's `ensure`), using the same overlay with its size.

- [ ] **Step 1: Write the failing e2e test** `real-voice.spec.ts`, tagged `@slow`, with no `fake-voice`:
  - the first-run overlay shows MB progress, then disappears;
  - add pasted text `Oggi parliamo dei requisiti del contratto. 新的一年快到了。`, press ▶, and both sentences reach class `now` within 60 s;
  - offline then reload: press ▶ again and it plays (the voices come from `ascolta-voices-v1`).
- [ ] **Step 2: Run `pnpm e2e --grep @slow`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all checks: `pnpm test && pnpm e2e`.** Expected: all PASS.
- [ ] **Step 5: Release.**
  - Update `README.md`: status "app live", the live URL `https://cognoxd.github.io/ascolta-appunti/`, and how to install it on a Chromebook (open the link, then the install icon in the address bar, then `Installa`).
  - Commit and push. `gh run watch` must succeed.
  - Check: `curl -s https://cognoxd.github.io/ascolta-appunti/ | grep -c "Ascolta"` returns at least `1`.
- [ ] **Step 6: Hand-off check on the real device.** This is the user's job. Ask the user to have the friend:
  - install the app;
  - add the history PDF and listen to one section;
  - add the Chinese PDF and listen to one unit.

  Report the first-sentence wait and any misread text back into this plan.

# Ascolta: listening to university notes on a Chromebook (design)

Date: 2026-12-17, revised 2026-12-18 after the voice test
Status: approved 2026-12-18

## Intent and why

A university student wants to **listen** to his notes and lecture slides instead of reading them. He is not technical, so the app must feel as simple as Netflix. He opens it, sees his library as a grid of covers, taps one, and it starts talking.

- **His notes:** Italian subject notes (history, marketing), plus Chinese texts he has to prepare for an oral exam.
- **Language:** everything he sees is in Italian. Italian text is read with an Italian voice, Chinese text with a Chinese voice.
- **His device:** an **Acer Chromebook Spin 311 (CP311-3H)**. It is his own personal device, not managed by a school. It has a MediaTek MT8183 processor (4 fast + 4 slow ARM cores) and 4 GB of RAM. In practice, a slow computer.

## Goals

1. **Library home screen.** Approved mockup: [`docs/mockups/library-and-picker.html`](../../mockups/library-and-picker.html), part 1.
   - A dark, Netflix-style screen.
   - A "Continua ad ascoltare" row: items he has started, each with a red progress bar on its cover.
   - A "Tutti i file" row: every item.
   - Covers: a thumbnail of the PDF's first page, or a text card for pasted text.
   - Two clear buttons at the top: "+ Aggiungi PDF" and "Incolla testo".
2. **Two ways to add material:**
   - **PDF:** chosen with the Chromebook's file picker. The app keeps a **link** to the file (a file handle), not a copy.
   - **Pasted text:** typed into a text box and saved in the library. Its title can be edited and defaults to the first line.
3. **Choosing what to listen to.** Approved: both screens, linked. Mockup part 2.
   - **Screen A, "Cosa vuoi ascoltare?":** opens when he taps an item.
     - Options: "Tutto", a page range ("Pagine…"), or ticked "Sezioni".
     - A duration estimate that updates with the selection.
     - A big ▶ button.
   - **Screen B, read along:** shown while playing.
     - The text is on screen and the sentence being read is highlighted.
     - Tapping any paragraph (the "rows") starts reading from there.
     - A side panel lists sections and pages for jumping.
     - A bottom player has previous, pause and next, speed (0.75×–1.5×), and the voice name.
4. **Sections come from headings.** None of his sample PDFs has bookmarks (they are Google Docs exports), so the app infers headings from formatting: larger or bold lines, such as "La depressione 1873-1896" or "CAPITOLO 10: …".
   - If the PDF does have bookmarks, use them instead.
   - If nothing heading-like is found, screen A offers pages only.
5. **Resume:** each item remembers where he stopped (page, paragraph and sentence) and his last selection. Tapping a "Continua ad ascoltare" cover resumes straight into screen B.
6. **Two languages, automatically:**
   - Each sentence is read by the voice of its language: Chinese if Han characters dominate it, Italian otherwise.
   - A Chinese study text with Italian labels ("UNITÀ 7", "domande:") therefore switches voice by itself.
7. **Voices he can choose** in a simple settings panel. Only Piper and Kokoro voices are offered; the Chromebook's built-in system voices (eSpeak) are not.
   - Italian, Piper: **Riccardo (default)**, Paola, Serena.
   - Chinese, Piper: **Xiao Ya 小雅 (default, confirmed)** and Chaowen 超文.
   - Italian, Kokoro: Sara and Nicola. These are labelled in the UI as "alta qualità, molto lenta su questo Chromebook": on his device they cannot keep up with playback.
   - Each voice downloads once, the first time it is needed (30–92 MB), and then works offline.
8. **Installable and offline.**
   - He opens a link once in Chrome and clicks "Installa". He gets an "Ascolta" icon in the launcher that opens in its own window.
   - After the first run, everything except adding a new voice works without internet.

## Non-goals

- PowerPoint, Word or other formats. PDF and pasted text only.
- Scanned PDFs with no text layer (no OCR). The app detects them and says so plainly in Italian.
- Reading **tables and formulas.** They are skipped. In their place the Italian voice says a short notice, "tabella" or "formula", and the read-along view shows a matching placeholder.
- Accounts, cloud sync, sharing, multiple users.
- Languages other than Italian and Mandarin Chinese.
- Exporting audio files.

## Anti-goals (a failure even if it "works")

- **Wrong Chinese tones.** He uses this to study for an oral exam, so a voice that mispronounces would teach him mistakes. The tested pinyin pipeline passed his check, and changes to it must keep it that way.
- **Waiting.** Long silences after pressing ▶, or pauses between sentences.
- **Technical words on screen:** "ONNX", "WASM", "thread", "permission" in English, or stack traces.
- **Silent damage to the library:** losing items silently, or broken covers with no explanation. A missing file shows "File non trovato" with "Cercalo di nuovo" and "Rimuovi".
- **Reading junk aloud:** page numbers, repeated headers and footers, bullet glyphs (⁃, ), or words split by end-of-line hyphenation.
- **A frozen window** while speech is being generated.
- Anything requiring a terminal, Linux mode or developer mode on his side.

## What the voice test showed

The throwaway test page is at `prova-voce/`, live at https://cognoxd.github.io/ascolta-appunti/prova-voce/.

| Engine | Where | First sentence | Generation speed |
|---|---|---|---|
| Kokoro-82M (kokoro-js, q8, WASM) | this 24-core PC, Chromium | 6.0 s | 0.4× real time (too slow) |
| Chromebook system voice (eSpeak) | his Chromebook | instant | n/a: "molto robotica", rejected |
| **Piper, Italian (Paola/Serena/Riccardo)** | this PC | 0.2–0.3 s | 10–18× real time |
| **Piper, Italian** | **his Chromebook**, after fixes | **5.5 s** (model load 6.7 s) | **1–1.7× real time ("al limite")** |
| **Piper, Chinese (Xiao Ya/Chaowen)** | this PC / his Chromebook | 0.5 s / works | 12× / works, **tones correct** per him |

**Conclusion:** Kokoro is unusable on his hardware, even when generating audio ahead of time. Piper is fast enough once started, so the remaining problem is only the **start latency**, which the design hides (see Playback).

## Constraints

- **Hardware:** the MT8183 Chromebook. Generation is only slightly faster than real time, so the app must always work ahead and never generate on demand at the moment of playback.
- **Voices:** [Piper](https://github.com/OHF-Voice/piper1-gpl) VITS models from `huggingface.co/rhasspy/piper-voices`, run with `onnxruntime-web` (1.18 tested).
  - Italian: `it_IT-riccardo-x_low` (28 MB), `it_IT-paola-medium`, `it_IT-serena-medium` (63 MB each).
  - Chinese: `zh_CN-xiao_ya-medium` (the dataset licence is non-commercial, which is fine for this free personal app) and `zh_CN-chaowen-medium` (CC0).
  - Pin the Hugging Face revision so a voice can't change underneath us.
- **Italian pronunciation:** eSpeak NG, via the `piper_phonemize` WASM build (`@diffusionstudio/piper-wasm`, about 18 MB of data).
  - Compile the WASM **once**. Instantiate it per sentence with `instantiateWasm` (it is a CLI-style build).
  - Doing this halved the Chromebook's first-sentence time (16.6 s → 5.5 s, together with warm-up).
- **Chinese pronunciation:** Piper's newer Chinese voices use `phoneme_type: "pinyin"`.
  - We reproduce Piper's g2pW front end (`piper_tts/phonemize_chinese.py`) in JS.
  - Pinyin comes from [`pinyin-pro`](https://www.npmjs.com/package/pinyin-pro) (MIT) with `toneType: "num", v: true, toneSandhi: false`.
  - Each syllable is split into initial (or `Ø`), final and tone (0 becomes 5). A pad is added after every tone or punctuation group. Digits become Chinese number words.
  - The working implementation is `prova-voce/piper-worker.js` → `pinyinPhonemize()`. Reuse it as is.
- **Kokoro (optional voice):**
  - Use `kokoro-js` with Italian phonemes from the `espeak-ng` WASM package, voices `if_sara` and `im_nicola`.
  - Reuse the working path from `prova-voce/worker.js`: eSpeak phonemes with Kokoro's misaki substitutions, then `generate_from_ids`, because kokoro-js's own `generate()` only accepts English voices.
  - It is Italian only. Kokoro's Chinese needs misaki's zh G2P, which has no JS port; out of scope.
  - With Kokoro selected, generate-ahead cannot keep up on the MT8183. The player says so ("Sto preparando l'audio…") rather than stalling silently.
- **Threads:**
  - Multi-threaded WASM needs cross-origin isolation (COOP/COEP headers). GitHub Pages can't set headers, so a service worker adds them. The test used `coi-serviceworker`.
  - The app's own service worker (offline caching) must do the same job; you can't have two.
  - Default to **4 threads**. Leave the count as a hidden setting.
- **Platform:** ChromeOS Chrome only. We can rely on:
  - the File System Access API (handles stored in IndexedDB);
  - persistent file permissions;
  - service workers, the Cache API, installable manifests and `navigator.storage.persist()`.
- **Hosting:** GitHub Pages, public repo `CognoXD/ascolta-appunti`, app at the site root. HTTPS comes free.
- **Licence:**
  - `piper_phonemize` bundles eSpeak NG, which is GPL-3.0, so the app's source is published under **GPL-3.0** (my call).
  - Piper voices and the other libraries are compatible: MIT, Apache-2.0 and CC0.

## Conventions

- Everything the user sees is in Italian.
- All code comments, the README and the docs are in English.

## Approaches considered

| | Approach | Verdict |
|---|---|---|
| **A** | **Installable web app (PWA)**, voices running in Chrome on the device | **Chosen** (by you). Easiest install, best file access on ChromeOS, works offline |
| B | Android app | Rejected: much more work, harder install, no speed gain |
| C | Python app in Linux mode | Rejected: needs Linux mode, slow, least user-friendly |

Voice engine within A, decided by the voice test:

| | Engine | Verdict |
|---|---|---|
| | Kokoro-82M | Rejected: 0.4× real time on a fast PC; hopeless on the MT8183 |
| | ChromeOS built-in voices (Web Speech API) | Rejected and **not offered** (your decision): only eSpeak Italian on his device, too robotic |
| | **Piper** (Italian eSpeak voices + Chinese pinyin voices) | **Chosen** as the default engine: faster than real time on his Chromebook, good voice, correct tones |
| | Kokoro-82M, Italian | **Kept as an optional voice** (your decision), clearly labelled as slow on his device |

## How it works

### Overall shape
- A static single-page app with no backend, plus a manifest and one service worker. The service worker:
  - caches the app files and libraries for offline use;
  - adds COOP/COEP headers so the model can use threads.
- Speech runs in **one dedicated Web Worker** (a classic worker: the libraries rely on `importScripts`) that holds the loaded voices. The UI never blocks.
- Self-host the libraries (onnxruntime-web, piper_phonemize, pinyin-pro) inside the app instead of loading them from jsDelivr, so offline works reliably.
- Voices are fetched from Hugging Face on first use and kept in the Cache API.
- IndexedDB stores:
  - library items: id, type (pdf or text), title, file handle or text, thumbnail, page count, sections, progress, last selection, last opened;
  - settings: Italian voice, Chinese voice, speed, threads.

### PDFs
- PDF.js does three things:
  - renders the first-page thumbnail when the file is added;
  - reads bookmarks if present;
  - extracts text per page, with font size and font name for each text item.
- **Paragraphs:**
  - group items into lines by position;
  - join lines, without a space between Chinese characters;
  - merge hyphenated line breaks;
  - remove bullet glyphs (⁃ U+2043, private-use bullets such as U+F0B7, •);
  - remove lines repeated on most pages (headers and footers) and bare page numbers.
- **Headings:** lines whose font size or weight stands out from the page's body text. Each heading starts a section running until the next one, and is read as its own sentence.
- **Reading normalisation for Italian:**
  - "→" becomes a pause;
  - a year range like "1848-1873" is read as two years, not "meno";
  - text in parentheses is kept.
- **Tables and formulas are skipped** and replaced by one spoken notice ("tabella" or "formula", Italian voice). The builder chooses the detection heuristics, for example lines made mostly of digits, symbols or math glyphs, or text items laid out in aligned columns.
- **Sentences:**
  - split per language, using `Intl.Segmenter` with locale "it" or "zh";
  - assign each sentence a language (Han ratio over 25% means Chinese, the same rule as the test page);
  - consecutive same-language sentences go to the same voice.
- A PDF with no text layer means a scanned file. Show a friendly Italian message and add nothing.

### Playback (hiding the slow start)
1. **When the app opens:** start loading the default voice(s) in the worker, including a warm-up sentence. This takes about 7 s on his device, while he is still looking at the library. A Chinese voice is loaded only once a Chinese item is opened.
2. **When screen A opens:** immediately generate the **first sentence** of the default selection, or of the resume point. Generate it again if he changes the selection. In the normal case ▶ starts instantly.
3. **While playing:** keep at least 2 sentences ahead, and more on the slow device. Play gapless through Web Audio. Highlight and auto-scroll. Stop at the end of the selection with "Fine della selezione".
4. **Start latency budget:** if the first sentence is not ready, show a small "Preparo la voce…" spinner on the ▶ button. Never leave a silent, unexplained wait.
5. Save progress on every sentence change and on pause or close.
6. Speed changes apply from the next generated sentence (Piper `length_scale / speed`), so sentences already generated ahead are thrown away.

### First run
- A friendly screen: "Preparo la voce… (solo la prima volta, circa 30 MB)", with a progress bar.
- Later launches load from cache with no internet.

## Delivery order

1. ~~Voice test, go/no-go~~ **Done.** Piper passed on his Chromebook, for Italian and Chinese.
2. App skeleton:
   - installable manifest;
   - a service worker with offline caching and cross-origin isolation;
   - the speech worker, with the code taken from the test page;
   - settings (voice, speed).
3. Library: adding PDFs, pasted text, thumbnails, persistence, the missing-file flow.
4. PDF text pipeline: paragraphs, headings and sections, clean-up, language tagging, skipping tables and formulas. Tune it on his three sample PDFs (history, marketing, Chinese).
5. Screen A (selection) with pre-generation of the first sentence.
6. Screen B (read along), the player, and resume.
7. Polish and deploy to GitHub Pages at the site root (the test page can stay at `/prova-voce/` or be removed).

## Left to the builder

- Framework and bundler. A light setup is preferred: Vite with plain JS or TS, or Preact.
- Exact styling, within the approved mockup.
- The heuristics for paragraphs, headings, headers and footers, and tables and formulas.
- Look-ahead depth, the cache and eviction policy for generated audio, and where the speed control lives.
- The Italian wording of messages, as long as it is plain and friendly.

## Decisions confirmed at approval

- The app is published under GPL-3.0, because of eSpeak NG.
- Tables and formulas are replaced by the spoken notice "tabella" or "formula".
- Sections are inferred from heading formatting when there are no bookmarks.
- 4 CPU threads by default.

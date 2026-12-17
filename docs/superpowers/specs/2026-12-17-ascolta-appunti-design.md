# Ascolta: listening to university notes on a Chromebook (design)

Date: 2026-12-17
Status: draft, awaiting approval

## Intent and why

A university student wants to **listen** to his notes and lecture slides instead of reading them. He uses a Chromebook and is not technical. The app must feel as simple as Netflix. He opens it, sees his library as a grid of covers, taps one, and it starts talking. The voice is [Kokoro-82M](https://github.com/hexgrad/kokoro) (open weights, Apache-2.0), running on the Chromebook itself.

Everything the user sees is **in Italian**, and the reading voice is Italian.

## Goals

1. **Library home screen** (approved mockup):
   - A dark, Netflix-style screen with a "Continua ad ascoltare" row: files he has started, each with a red progress bar on its cover.
   - Below it, a "Tutti i file" row of every item.
   - Each cover is a thumbnail of the PDF's first page, or a text card for pasted text.
   - Two clear buttons at the top: "+ Aggiungi PDF" and "Incolla testo".
2. **Two ways to add material:**
   - **PDF**, chosen with the Chromebook's file picker. The app keeps a **link** to the file, not a copy, so the file stays where he keeps it.
   - **Pasted text** in a text box. It is saved in the library as an item with an editable title, defaulting to the first line.
3. **Choosing what to listen to** (approved: both screens, linked):
   - **Screen A, "Cosa vuoi ascoltare?":** opens when he taps an item. He chooses "Tutto", a page range ("Pagine…"), or ticks "Sezioni". The duration estimate updates with the selection. A big ▶ button starts playback.
   - **Screen B, read along:** shown during playback.
     - The text is on screen and the sentence being read is highlighted.
     - Tapping any paragraph starts reading from there.
     - A side panel lists sections and the current page, for jumping.
     - The bottom player has previous, pause and next, a speed control, and the voice name.
   - Sections appear **only** when the PDF has bookmarks (outline). Otherwise screen A offers pages only.
4. **Resume:** each item remembers where he stopped (page, paragraph and sentence) and his selection. Tapping a "Continua ad ascoltare" cover resumes directly into screen B.
5. **Installable and offline:**
   - He opens a link once in Chrome and clicks "Installa". He then has an "Ascolta" icon in the launcher that opens in its own window.
   - After the first run, which downloads about 90 MB of model and voices, everything works without internet.
6. **Voices:** both Italian voices, `if_sara` (default) and `im_nicola`, selectable in the player. Speed from 0.75× to 1.5×.

## Non-goals

- PowerPoint, Word or other formats. PDF and pasted text only. Slides exported to PDF are fine.
- Scanned PDFs with no text layer (no OCR). The app detects them and says so plainly in Italian.
- Accounts, cloud sync, sharing, multiple users.
- English or other languages, for both the interface and the voice.
- Exporting audio files. It was mentioned early, but it isn't in the confirmed scope.

## Anti-goals (a failure even if it "works")

- Anything that requires him to use a terminal, Linux mode, developer mode, or a settings change beyond Chrome's normal install and file-access prompts.
- Technical language on screen, such as "ONNX", "WASM", "handle", "permission" in English, or error stack traces.
- The library silently losing items, or a broken cover with no explanation. A missing file must show "File non trovato" with "Cercalo di nuovo" and "Rimuovi".
- Reading junk aloud: page numbers, repeated slide headers and footers, "•" symbols, or words split by end-of-line hyphenation.
- The window freezing while the voice is being generated.

## Constraints

- **Hardware is unknown and may be low-end** (a typical student Chromebook). Speech must start within a few seconds of pressing ▶ and keep up with playback.
- **Kokoro in the browser:** we use [`kokoro-js`](https://www.npmjs.com/package/kokoro-js) v1.2.x (Apache-2.0), built on Transformers.js, with the model `onnx-community/Kokoro-82M-v1.0-ONNX`.
  - The quantized model (`model_quantized.onnx`, "q8") is 92 MB. fp32 is 325 MB.
  - Device is `wasm`, or `webgpu` where available.
- **Italian is not supported out of the box by kokoro-js.** Its `generate()` and `stream()` accept only the English voices, and its pronunciation step only produces English. The workaround was checked against the source:
  1. Produce Italian phonemes with the [`phonemizer`](https://www.npmjs.com/package/phonemizer) package, using the eSpeak NG voice `it`. This is the same eSpeak backend kokoro-js already depends on, and it is the backend the Python Kokoro uses for Italian.
  2. Tokenize with `tts.tokenizer`.
  3. Call `tts.generate_from_ids(input_ids, { voice: "if_sara", speed })`. This path does not check against the English voice list. It fetches `voices/if_sara.bin` from the same Hugging Face repo, which includes `if_sara` and `im_nicola`, and caches it.
  - Kokoro's Python pipeline does some Italian-specific text preparation. The builder should check what it does for `lang_code='i'` and mirror anything that matters.
- **Italian voice quality is lower** than the best English voices (less training data). This is accepted, but it is validated in Milestone 1 before anything else is built.
- **ChromeOS Chrome only.** We can rely on these Chrome features:
  - The File System Access API (`showOpenFilePicker`, file handles stored in IndexedDB).
  - Persistent file permissions. When access lapses, Chrome asks again in its own dialog, and the app must explain this in Italian before triggering it.
  - Service workers, the Cache API, and installable web app manifests.
- **Must be served over HTTPS** for installation, service worker and file access. Plan on a free static host. GitHub Pages is the default; see Open questions.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | **Installable web app (PWA)** with the model running in Chrome | Easiest install (one link, "Installa"). Best file picker on ChromeOS. Works offline after first run. Needs a one-time hosting step and a ~90 MB first download. | **Chosen** |
| B | Android app (ChromeOS runs Android apps) | Much more work. Hard to get onto his device without the Play Store. Clumsier file access on ChromeOS. No speed gain. | Rejected |
| C | Python app in Linux mode, using the official `kokoro` package | Requires enabling Linux mode, often blocked on managed or university devices. Heavier and slower on weak CPUs. Least user-friendly. | Rejected |

## How it works

### Overall shape
- A static single-page app with no backend: HTML, CSS and JS, plus a manifest and a service worker.
- Speech generation runs in a **Web Worker** so the UI never freezes.
- Storage is IndexedDB on the device:
  - library items: id, type (pdf or text), title, file handle or text, thumbnail, page count, outline, progress, last selection, last opened;
  - settings: voice, speed.
- Call `navigator.storage.persist()` so Chrome doesn't evict the library.
- Optional, if cheap: declare `file_handlers` for `application/pdf` in the manifest, so "Apri con → Ascolta" works from the ChromeOS Files app.

### PDFs
- Use **PDF.js** to:
  - render the first-page thumbnail when the file is added;
  - read `getOutline()` for sections, resolving each destination to a start page (a section ends where the next begins);
  - extract text per page.
- Turn PDF.js text items into **paragraphs**, the tappable "rows" in screen B:
  - group by line position;
  - join lines;
  - merge hyphenated line breaks;
  - drop bullet glyphs;
  - drop lines that repeat on most pages (headers and footers);
  - drop bare page numbers.
- Split paragraphs into **sentences** for synthesis and highlighting.
- No text layer at all means a scanned PDF. Show a friendly Italian message and do not add a broken item.
- Re-extracting on every open is acceptable. Caching the extracted text is the builder's call.

### Playback
- Synthesize sentence by sentence, staying 1–2 sentences ahead of what is playing. Play gapless through Web Audio, highlight the current sentence, and auto-scroll.
- Respect the selection from screen A. Stop at the end of it with a clear "Fine della selezione" state.
- Save progress at least on every sentence change and on pause or close.
- Previous/next jumps by sentence, holding by paragraph (the builder may choose another sensible mapping). Speed changes apply from the next sentence.

### First run
- Show a friendly screen: "Sto preparando la voce… (solo la prima volta, circa 90 MB)", with a real progress bar from Transformers.js's `progress_callback`.
- Later launches load from cache with no internet.

## Delivery order

1. **Milestone 1, voice test (throwaway, go/no-go gate):** a single page where you type Italian text and hear Sara and Nicola.
   - Run it on **his** Chromebook.
   - Show:
     - time to first audio;
     - real-time factor (seconds of generation per second of audio), for `wasm`+q8 and, if available, `webgpu`.
   - Show him the result before building further.
   - If it's too slow, revisit q4, shorter chunks, or WebGPU before continuing.
2. The library, adding PDFs, pasted text, thumbnails and persistence.
3. Screen A (selection), PDF text extraction and the paragraph clean-up.
4. Screen B (read along), the player and resume.
5. Install and offline (manifest, service worker), and deploy.

## Left to the builder

- Framework and bundler (a light setup is preferred: Vite with plain JS/TS or Preact).
- Exact styling, within the approved Netflix-style mockup: dark background, red accent, cover rows.
- Paragraph and header-detection heuristics, sentence splitter details, look-ahead depth.
- Whether to use `webgpu` and which dtype, based on Milestone 1 measurements.
- The Italian wording of messages, as long as it is plain and friendly.

## Open questions

1. **Hosting:** under whose GitHub account (or which other static host) should the app be published so he can install it?
2. **His Chromebook model:** needed to judge Milestone 1 results (the CPU matters a lot).

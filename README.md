# Ascolta

Ascolta is an installable web app for listening to university notes on a Chromebook. Open a PDF or paste some text, choose which pages or sections to hear, and the app reads them aloud in Italian or Mandarin Chinese, highlighting each sentence as it goes. Everything runs on the device and works offline once the voices are downloaded. The interface is in Italian.

> **Status:** app live at <https://cognoxd.github.io/ascolta-appunti/>.

## Install on a Chromebook

1. Open <https://cognoxd.github.io/ascolta-appunti/> in Chrome.
2. Click the install icon at the right end of the address bar (a screen with a down arrow), then **Installa**.
3. Ascolta now opens from the launcher like any other app.

The first time it opens it downloads the Italian voice (about 30 MB, once). The Chinese voice (about 60 MB) is downloaded the first time a Chinese text is opened. After that everything works offline.

## Using it

- **+ Aggiungi PDF** links a PDF from the computer. The library keeps a link to the file, not a copy, so moving or deleting the file shows "File non trovato" with "Cercalo di nuovo" and "Rimuovi".
- **✎ Incolla testo** saves pasted text in the library.
- Opening an item asks **Cosa vuoi ascoltare?**: everything, a page range, or ticked sections (found from the PDF's bookmarks or headings). ▶ opens the read-along player, which highlights each sentence. Tap a paragraph to jump there.
- Tables and formulas are not read: the voice says "tabella" or "formula" instead.
- Listening resumes where it stopped (**▶ Riprendi da pag. …**).
- **⚙ Impostazioni** picks the voices (Piper, or the slower Kokoro for Italian), the speed and, under *Avanzate*, the number of CPU threads.

## Development

Requires Node 22+ and pnpm.

```sh
pnpm install      # also copies the WASM runtimes into public/vendor/
pnpm dev          # dev server with cross-origin isolation headers
pnpm test         # unit tests (Vitest)
pnpm e2e          # end-to-end tests (Playwright, Chromium) against the production build
pnpm build        # production build in dist/
pnpm dump-doc file.pdf   # print the sections and sentences the app would read from a PDF
```

`pnpm e2e --grep @slow` runs the tests that download the real voices. Put private sample PDFs in `tests/private/`, which is git-ignored: never commit someone's notes.

### How the app is built

- `src/pdf` and `src/text`: PDF.js extraction, then headings, paragraphs, tables and formulas, sentences, sections, and Italian/Chinese tagging.
- `src/speech`: the voice manager and the Piper and Kokoro web workers.
- `src/player`: the playback queue (it generates up to 3 sentences ahead) and the Web Audio output.
- `src/ui`: the library, the "Cosa vuoi ascoltare?" picker and the read-along player.
- `src/sw.ts`: the service worker. It works offline and adds the cross-origin isolation headers GitHub Pages cannot send, so ONNX Runtime can use several threads.

Every push to `main` is built and published to GitHub Pages by `.github/workflows/pages.yml`.

## Voice test

Live at <https://cognoxd.github.io/ascolta-appunti/prova-voce/>.

The page compares the candidate voices and reports how long the first sentence takes and how fast speech is generated compared with real time:

- **Piper**: Italian (Riccardo, Paola, Serena) and Chinese (Xiao Ya, Chaowen).
- **Kokoro-82M**: Italian (Sara, Nicola).

To run it locally with multi-threaded WASM enabled:

```sh
cd public/prova-voce
python3 serve.py 8765   # sends the COOP/COEP headers that enable multi-threaded WASM
# then open http://localhost:8765/
```

On GitHub Pages, `coi-serviceworker.js` provides the same cross-origin isolation.

## Design

See [`docs/superpowers/specs/2026-12-17-ascolta-appunti-design.md`](docs/superpowers/specs/2026-12-17-ascolta-appunti-design.md). The approved screen mockup is in [`docs/mockups/library-and-picker.html`](docs/mockups/library-and-picker.html).

## How speech works

- **Italian with Piper**: eSpeak NG phonemes, produced by the `piper_phonemize` WASM build, feed a Piper VITS model that runs in `onnxruntime-web`.
- **Chinese with Piper**: `pinyin-pro` produces numbered-tone pinyin. The text is then split into initial, final and tone groups the same way Piper's g2pW front end does, so the newer pinyin-based Chinese voices pronounce tones correctly.
- **Italian with Kokoro**: eSpeak NG phonemes, produced by the `espeak-ng` WASM build, feed `kokoro-js` through `generate_from_ids`.

## Credits and licences

- [Piper](https://github.com/OHF-Voice/piper1-gpl) voices from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices). Each voice has its own licence in its model card.
- [Kokoro-82M](https://github.com/hexgrad/kokoro) (Apache-2.0) via [kokoro-js](https://www.npmjs.com/package/kokoro-js).
- [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0), via [`@diffusionstudio/piper-wasm`](https://www.npmjs.com/package/@diffusionstudio/piper-wasm) and [`espeak-ng`](https://www.npmjs.com/package/espeak-ng).
- [onnxruntime-web](https://github.com/microsoft/onnxruntime) (MIT), [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT), [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) (MIT).
- [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [idb](https://github.com/jakearchibald/idb) (ISC).

Because eSpeak NG is GPL-3.0, this project is published under GPL-3.0 (see `LICENSE`).

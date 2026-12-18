// Dev aid: prints the sections and the first sentences the app would read from a PDF.
// Usage: pnpm dump-doc path/to/file.pdf [sentences=30]
import { readFileSync } from "node:fs";
import { extractPdf } from "../src/pdf/extract";
import { buildBlocks } from "../src/text/structure";
import { buildDocModel } from "../src/text/document";

const [file, count = "30"] = process.argv.slice(2);
if (!file) throw new Error("usage: dump-doc <file.pdf> [sentences]");
const buf = readFileSync(file);
const pdf = await extractPdf(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
const doc = buildDocModel(buildBlocks(pdf.pages), pdf.pageCount, pdf.outline);
console.log(`pages ${doc.pageCount}  scanned ${pdf.scanned}  blocks ${doc.blocks.length}  sentences ${doc.sentences.length}`);
console.log("\nSECTIONS");
for (const s of doc.sections) console.log(`  p.${s.startPage}  ${s.title}`);
console.log("\nSENTENCES");
for (const s of doc.sentences.slice(0, Number(count))) console.log(`  [${s.lang}] p.${s.page}  ${s.text}`);

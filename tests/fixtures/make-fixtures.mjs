// Generates synthetic test PDFs (no real user data). Run: node tests/fixtures/make-fixtures.mjs
import { writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const doc = await PDFDocument.create();
const regular = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);

function page(lines, pageNo) {
  const p = doc.addPage([595, 842]);
  for (const [text, x, y, size = 11, font = regular] of lines) p.drawText(text, { x, y, size, font });
  // Footer and page number repeated on every page.
  p.drawText("Appunti di storia", { x: 72, y: 30, size: 9, font: regular });
  p.drawText(String(pageNo), { x: 520, y: 30, size: 9, font: regular });
}

page([
  ["Capitolo uno", 72, 780, 20],
  ["La seconda rivoluzione industriale porto a una forte pro-", 72, 740],
  ["duzione di beni in tutta Europa.", 72, 726],
  ["Crebbero:", 72, 700],
  ["• Produttivita del settore primario.", 72, 686],
  ["• Disponibilita di fonti di energia.", 72, 672],
  ["Il commercio internazionale crebbe molto.", 72, 646],
], 1);

page([
  ["La crescita 1848-1873", 72, 780, 11, bold],
  ["Essa fu contraddistinta dall'incremento dei prezzi.", 72, 760],
  ["E = m × c^2", 72, 730],
  ["Il libero scambio fu adottato da tutti i paesi.", 72, 700],
], 2);

page([
  ["Anno", 72, 780], ["Produzione", 200, 780], ["Prezzi", 330, 780],
  ["1850", 72, 766], ["120", 200, 766], ["100", 330, 766],
  ["1870", 72, 752], ["180", 200, 752], ["95", 330, 752],
  ["La crescita non fu uniforme.", 72, 720],
], 3);

writeFileSync(new URL("./appunti.pdf", import.meta.url), await doc.save());

// A "scanned" page: only a drawn rectangle, no text layer.
const scan = await PDFDocument.create();
scan.addPage([595, 842]).drawRectangle({ x: 50, y: 50, width: 400, height: 600, color: rgb(0.8, 0.8, 0.8) });
writeFileSync(new URL("./scansione.pdf", import.meta.url), await scan.save());
console.log("fixtures written");

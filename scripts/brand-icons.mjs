/**
 * Makes every icon file from the WizCatalog mark (assets/brand/wizcatalog-mark.svg):
 *   app/icon.svg, app/favicon.ico (16/32/48), app/apple-icon.png (180),
 *   public/icon-192.png, public/icon-512.png, public/icon-maskable-512.png,
 *   app/opengraph-image.png (1200×630 link preview).
 * Run after changing the mark: node scripts/brand-icons.mjs
 */
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import sharp from "sharp";

const GREEN = "#0b0b0b";
const mark = readFileSync("assets/brand/wizcatalog-mark.svg", "utf8");
// The mark's drawing without its rounded tile, to place on other backgrounds.
const glyph = mark.replace(/<rect[^>]*\/>/, "").replace(/<\/?svg[^>]*>/g, "");

const png = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
const tile = (rx, pad = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${64 + 2 * pad} ${64 + 2 * pad}">` +
  `<rect x="${-pad}" y="${-pad}" width="${64 + 2 * pad}" height="${64 + 2 * pad}" rx="${rx}" fill="${GREEN}"/>${glyph}</svg>`;

copyFileSync("assets/brand/wizcatalog-mark.svg", "app/icon.svg");

// favicon.ico: PNG images inside an ICO container.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((s) => png(mark, s)));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(s, e);
  header.writeUInt8(s, e + 1);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(images[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
writeFileSync("app/favicon.ico", Buffer.concat([header, ...images]));

// Apple and Android mask the corners themselves: square tiles, maskable with a safe margin.
writeFileSync("app/apple-icon.png", await png(tile(0, 4), 180));
writeFileSync("public/icon-192.png", await png(mark, 192));
writeFileSync("public/icon-512.png", await png(mark, 512));
writeFileSync("public/icon-maskable-512.png", await png(tile(0, 14), 512));

// Link preview card.
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#262626"/><stop offset="1" stop-color="#0b0b0b"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1040" cy="120" r="260" fill="#ffffff" opacity="0.06"/>
  <g transform="translate(96 150) scale(2.6)">
    <rect width="64" height="64" rx="15" fill="#ffffff" opacity="0.12"/>${glyph}
  </g>
  <text x="96" y="420" font-family="Segoe UI Semibold, Segoe UI, Helvetica, Arial, sans-serif" font-size="104" font-weight="700" fill="#ffffff" letter-spacing="-2">WizCatalog</text>
  <text x="100" y="490" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="40" fill="#d6d6d6">Catalogs. Reimagined.</text>
  <circle cx="1060" cy="520" r="14" fill="#f26b1d"/>
  <text x="1030" y="532" text-anchor="end" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="28" fill="#d6d6d6">Shoppable flipbooks from your PDFs</text>
</svg>`;
writeFileSync("app/opengraph-image.png", await sharp(Buffer.from(og)).png().toBuffer());
writeFileSync("app/opengraph-image.alt.txt", "WizCatalog: Catalogs. Reimagined.");
console.log("Icons written.");

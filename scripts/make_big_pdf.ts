/**
 * Big test PDFs for load and memory checks: `npm run make:pdf -- --pages 1000 --mb 200 --spreads`
 *
 * Writes local/test_pdfs/<pages>p-<mb>mb.pdf (or --out <file>). Every page has a photo-like
 * JPEG (random noise, so it does not compress), a title, a few product lines and a link;
 * with --spreads every 10th page is a double-width spread. The file is streamed to disk,
 * so a 1 GB PDF never sits in memory. Needs nothing beyond the project's own packages.
 */
import { once } from "node:events";
import { createWriteStream, mkdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const page_count = Math.max(1, Number(arg("pages") ?? 1000));
const target_mb = Math.max(1, Number(arg("mb") ?? 200));
const with_spreads = args.includes("--spreads");
const out_file = arg("out") ?? path.join("local", "test_pdfs", `${page_count}p-${target_mb}mb.pdf`);

const A4 = { w: 595, h: 842 };
const PHOTO_VARIANTS = 12; // distinct images, reused round-robin (each page still gets its own object)

/** Random-noise JPEGs of about `bytes` each (noise does not compress, like real photos). */
async function make_photos(bytes: number): Promise<{ data: Buffer; w: number; h: number }[]> {
  // Calibrate bytes per pixel on a small sample, then once more at the real size (JPEG
  // overhead shrinks as images grow), and size the images to hit the target.
  const sample = await noise_jpeg(400, 520);
  let side = Math.sqrt(bytes / (sample.length / (400 * 520)) / 1.3);
  const check = await noise_jpeg(Math.round(side), Math.round(side * 1.3));
  side *= Math.sqrt(bytes / check.length);
  const w = Math.max(64, Math.round(side));
  const h = Math.round(w * 1.3);
  return Promise.all(Array.from({ length: PHOTO_VARIANTS }, async () => ({ data: await noise_jpeg(w, h), w, h })));
}

async function noise_jpeg(w: number, h: number): Promise<Buffer> {
  const raw = Buffer.allocUnsafe(w * h * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 85 }).toBuffer();
}

const escape_pdf = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c);

/** Streams numbered PDF objects to a file and keeps their byte offsets for the xref table. */
class PdfWriter {
  private out;
  private offset = 0;
  private offsets: number[] = [];

  constructor(file: string) {
    this.out = createWriteStream(file);
  }

  /** Reserves an object number to be written later (e.g. the page tree). */
  reserve(): number {
    this.offsets.push(-1);
    return this.offsets.length;
  }

  async write(chunk: string | Buffer) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk, "latin1") : chunk;
    this.offset += buffer.length;
    if (!this.out.write(buffer)) await once(this.out, "drain");
  }

  async object(body: string, stream?: Buffer, id = this.reserve()): Promise<number> {
    this.offsets[id - 1] = this.offset;
    await this.write(`${id} 0 obj\n${body}\n`);
    if (stream) {
      await this.write("stream\n");
      await this.write(stream);
      await this.write("\nendstream\n");
    }
    await this.write("endobj\n");
    return id;
  }

  async finish(root: number) {
    const xref = this.offset;
    let table = `xref\n0 ${this.offsets.length + 1}\n0000000000 65535 f \n`;
    for (const off of this.offsets) table += `${String(off).padStart(10, "0")} 00000 n \n`;
    await this.write(`${table}trailer\n<< /Size ${this.offsets.length + 1} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    this.out.end();
    await once(this.out, "finish");
    return this.offset;
  }
}

async function main() {
  const started = Date.now();
  mkdirSync(path.dirname(out_file), { recursive: true });
  const photos = await make_photos((target_mb * 1024 * 1024) / page_count);

  const pdf = new PdfWriter(out_file);
  await pdf.write("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");
  const catalog_id = pdf.reserve();
  const pages_id = pdf.reserve();
  const font_id = await pdf.object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  const kids: number[] = [];
  for (let n = 1; n <= page_count; n++) {
    const spread = with_spreads && n > 1 && n % 10 === 0;
    const w = spread ? A4.w * 2 : A4.w;
    const h = A4.h;
    const photo = photos[n % photos.length];

    const image_id = await pdf.object(
      `<< /Type /XObject /Subtype /Image /Width ${photo.w} /Height ${photo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${photo.data.length} >>`,
      photo.data,
    );

    // Photo in the upper part, title above it, a few product lines and a price below.
    const photo_h = h * 0.55;
    const photo_w = Math.min(w - 120, (photo_h * photo.w) / photo.h);
    let content = `q ${photo_w.toFixed(1)} 0 0 ${photo_h.toFixed(1)} 60 ${(h - 140 - photo_h).toFixed(1)} cm /Im1 Do Q`;
    content += ` BT /F1 30 Tf 60 ${h - 90} Td (${escape_pdf(`${spread ? "Spread" : "Page"} ${n}`)}) Tj ET`;
    for (let line = 0; line < 4; line++) {
      const sku = `SKU-${String(n).padStart(4, "0")}-${line + 1}`;
      content += ` BT /F1 12 Tf 60 ${200 - line * 22} Td (${escape_pdf(`Product ${n}.${line + 1}  ${sku}  Rs. ${(499 + n * 7 + line * 100).toLocaleString("en-IN")}`)}) Tj ET`;
    }
    const content_bytes = Buffer.from(content, "latin1");
    const content_id = await pdf.object(`<< /Length ${content_bytes.length} >>`, content_bytes);

    const link_id = await pdf.object(
      `<< /Type /Annot /Subtype /Link /Rect [60 40 300 70] /Border [0 0 0] /A << /S /URI /URI (https://shop.example/p/${n}) >> >>`,
    );
    const page_id = await pdf.object(
      `<< /Type /Page /Parent ${pages_id} 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${content_id} 0 R ` +
        `/Resources << /Font << /F1 ${font_id} 0 R >> /XObject << /Im1 ${image_id} 0 R >> >> /Annots [${link_id} 0 R] >>`,
    );
    kids.push(page_id);
    if (n % 100 === 0) process.stdout.write(`\r  ${n}/${page_count} pages`);
  }

  await pdf.object(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`, undefined, pages_id);
  await pdf.object(`<< /Type /Catalog /Pages ${pages_id} 0 R >>`, undefined, catalog_id);
  const size = await pdf.finish(catalog_id);

  const spreads = with_spreads ? Math.floor(page_count / 10) : 0;
  console.log(`\r${out_file}: ${page_count} pages (${spreads} spreads), ${(size / 1024 / 1024).toFixed(1)} MB in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

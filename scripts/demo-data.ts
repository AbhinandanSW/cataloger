/**
 * Sample content for the local demo: `npm run demo` runs this before starting (or run it with
 * `npx tsx scripts/demo-data.ts`). Uses whatever database/storage the environment selects.
 *
 * Creates, once (skipped when the catalog already exists), in the "northwind" workspace:
 *  - 12 products with generated photos, in a product feed (synced through the real feed job)
 *  - an 8-page "Spring catalog 2026" PDF with a photo cover and product photos
 *  - converted by the real PDF job with auto hotspots, so product hotspots are found on the
 *    photos; each gets the quick "Add to cart" button
 *  - a table of contents, published live
 */
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { close_db, db, schema } from "@/server/db/client";
import { publish_snapshot } from "@/server/services/publications";
import { enqueue_job } from "@/server/services/jobs";
import { file_url, put_file } from "@/server/services/storage";
import { drain_jobs } from "@/worker/jobs";

const WORKSPACE = "northwind";
const SLUG = "spring-catalog-2026";

type Shape = "kettle" | "mugs" | "board" | "plates" | "sofa" | "cushion" | "table" | "vase" | "lamp" | "pendant" | "rug" | "throw";
type Product = {
  sku: string;
  title: string;
  category: string;
  price: number;
  sale?: number;
  stock: "in stock" | "out of stock";
  shape: Shape;
  color: string; // the product's main colour
  bg: [string, string]; // photo background gradient
  description: string;
};

const PRODUCTS: Product[] = [
  { sku: "KT-2041", title: "Pour-over kettle", category: "Kitchen", price: 4999, sale: 4499, stock: "in stock", shape: "kettle", color: "#2f3e46", bg: ["#f1e3d3", "#e0c9ad"], description: "Gooseneck spout for a slow, even pour. Stainless steel, 1 litre." },
  { sku: "MG-1100", title: "Stoneware mug set of four", category: "Kitchen", price: 1899, stock: "in stock", shape: "mugs", color: "#5c7c8a", bg: ["#e6eef1", "#c9d9df"], description: "Hand-glazed stoneware, 350 ml each, dishwasher safe." },
  { sku: "BR-3300", title: "Oak serving board", category: "Dining", price: 2450, stock: "in stock", shape: "board", color: "#b07c45", bg: ["#f4ead9", "#e8d3b0"], description: "Solid oak with a juice groove, 45 x 25 cm." },
  { sku: "PL-2200", title: "Speckled dinner plates, set of 6", category: "Dining", price: 3299, sale: 2799, stock: "in stock", shape: "plates", color: "#d9d2c5", bg: ["#e9ece8", "#cfd7cf"], description: "Matte speckled glaze, 27 cm, microwave safe." },
  { sku: "SF-3300", title: "Linen sofa, three-seat", category: "Living room", price: 32500, sale: 28900, stock: "in stock", shape: "sofa", color: "#7d9a78", bg: ["#eef1ea", "#d8e0d2"], description: "Washable linen covers over a solid wood frame, 210 cm wide." },
  { sku: "CU-1400", title: "Bouclé cushion", category: "Living room", price: 1499, stock: "in stock", shape: "cushion", color: "#e9dfcf", bg: ["#d9cbbb", "#c4b29d"], description: "Soft bouclé, 50 x 50 cm, feather inner." },
  { sku: "CT-5100", title: "Round coffee table", category: "Living room", price: 12900, stock: "in stock", shape: "table", color: "#8a5a3b", bg: ["#efe7dd", "#ddcdb9"], description: "Walnut veneer top, 80 cm, powder-coated legs." },
  { sku: "VS-0820", title: "Ceramic vase", category: "Living room", price: 2199, stock: "in stock", shape: "vase", color: "#c66b4a", bg: ["#f3e7df", "#e6cbbb"], description: "Terracotta tone, 32 cm tall, waterproof inside." },
  { sku: "LP-0912", title: "Brass table lamp", category: "Lighting", price: 6200, stock: "out of stock", shape: "lamp", color: "#c9a14a", bg: ["#f4efe1", "#e6dbbe"], description: "Brushed brass with a linen shade, warm dimmable light." },
  { sku: "PD-0431", title: "Rattan pendant light", category: "Lighting", price: 5400, sale: 4600, stock: "in stock", shape: "pendant", color: "#b8915a", bg: ["#eef0ec", "#d6dbd2"], description: "Hand-woven rattan, 45 cm diameter, E27 fitting." },
  { sku: "RG-7781", title: "Hand-knotted rug", category: "Textiles", price: 18750, stock: "in stock", shape: "rug", color: "#a4563f", bg: ["#efe6dc", "#dccbb7"], description: "Wool and cotton, 160 x 230 cm, knotted by hand." },
  { sku: "TH-2050", title: "Waffle throw blanket", category: "Textiles", price: 2650, stock: "in stock", shape: "throw", color: "#6f8f9a", bg: ["#e9eef0", "#cdd9dd"], description: "Organic cotton waffle weave, 130 x 170 cm." },
];

// ---- product photos (simple illustrations, rendered to JPEG) ---------------------------

function illustration(shape: Shape, c: string): string {
  const shadow = `<ellipse cx="400" cy="640" rx="240" ry="26" fill="#000" opacity=".12"/>`;
  switch (shape) {
    case "kettle":
      return `${shadow}<path d="M260 380 Q260 300 400 300 Q540 300 540 380 L560 600 Q560 630 530 630 L270 630 Q240 630 240 600 Z" fill="${c}"/><path d="M540 420 Q640 420 660 330 L690 300" stroke="${c}" stroke-width="22" fill="none" stroke-linecap="round"/><path d="M300 300 Q400 200 500 300" stroke="#1d272c" stroke-width="18" fill="none"/><rect x="360" y="285" width="80" height="22" rx="8" fill="#1d272c"/>`;
    case "mugs":
      return `${shadow}${[0, 1, 2].map((i) => `<g transform="translate(${170 + i * 160} ${400 - (i % 2) * 30})"><rect width="130" height="200" rx="18" fill="${c}" opacity="${0.75 + i * 0.1}"/><path d="M130 50 Q185 50 185 100 Q185 150 130 150" stroke="${c}" stroke-width="16" fill="none"/><rect y="0" width="130" height="18" rx="9" fill="#fff" opacity=".35"/></g>`).join("")}`;
    case "board":
      return `${shadow}<rect x="170" y="330" width="460" height="290" rx="40" fill="${c}"/><rect x="200" y="360" width="400" height="230" rx="28" fill="none" stroke="#8f5f2f" stroke-width="8" opacity=".6"/><circle cx="655" cy="475" r="26" fill="${c}"/><circle cx="655" cy="475" r="11" fill="#e8d3b0"/>`;
    case "plates":
      return `${shadow}${[0, 1, 2].map((i) => `<ellipse cx="400" cy="${560 - i * 40}" rx="230" ry="70" fill="${c}" stroke="#bdb5a6" stroke-width="5"/>`).join("")}<ellipse cx="400" cy="480" rx="150" ry="42" fill="none" stroke="#bdb5a6" stroke-width="4"/>`;
    case "sofa":
      return `${shadow}<rect x="120" y="360" width="560" height="160" rx="40" fill="${c}"/><rect x="90" y="420" width="90" height="190" rx="36" fill="${c}"/><rect x="620" y="420" width="90" height="190" rx="36" fill="${c}"/><rect x="150" y="480" width="500" height="120" rx="30" fill="${c}"/><rect x="180" y="490" width="215" height="80" rx="22" fill="#fff" opacity=".18"/><rect x="405" y="490" width="215" height="80" rx="22" fill="#fff" opacity=".18"/><rect x="160" y="600" width="18" height="40" fill="#4a3a2c"/><rect x="622" y="600" width="18" height="40" fill="#4a3a2c"/>`;
    case "cushion":
      return `${shadow}<path d="M230 320 Q400 280 570 320 Q610 470 570 620 Q400 660 230 620 Q190 470 230 320 Z" fill="${c}"/>${Array.from({ length: 40 }, (_, i) => `<circle cx="${260 + (i % 8) * 40}" cy="${350 + Math.floor(i / 8) * 55}" r="9" fill="#fff" opacity=".35"/>`).join("")}`;
    case "table":
      return `${shadow}<ellipse cx="400" cy="420" rx="260" ry="70" fill="${c}"/><ellipse cx="400" cy="405" rx="260" ry="70" fill="#a46f4b"/><rect x="290" y="440" width="14" height="190" fill="#2b2b2b"/><rect x="496" y="440" width="14" height="190" fill="#2b2b2b"/><rect x="393" y="460" width="14" height="180" fill="#2b2b2b"/>`;
    case "vase":
      return `${shadow}<path d="M350 250 L450 250 L440 300 Q560 380 520 520 Q500 620 400 630 Q300 620 280 520 Q240 380 360 300 Z" fill="${c}"/><path d="M390 250 Q380 160 330 110 M410 250 Q430 150 480 100" stroke="#6b7f4f" stroke-width="8" fill="none"/><ellipse cx="335" cy="110" rx="22" ry="12" fill="#7c9a5c"/><ellipse cx="482" cy="98" rx="22" ry="12" fill="#7c9a5c"/>`;
    case "lamp":
      return `${shadow}<path d="M300 240 L500 240 L560 400 L240 400 Z" fill="#efe6d2" stroke="#d9cdb1" stroke-width="4"/><rect x="390" y="400" width="20" height="190" fill="${c}"/><ellipse cx="400" cy="620" rx="110" ry="24" fill="${c}"/>`;
    case "pendant":
      return `<line x1="400" y1="40" x2="400" y2="250" stroke="#333" stroke-width="5"/><path d="M220 450 Q220 250 400 250 Q580 250 580 450 Z" fill="${c}"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${240 + i * 40} 445 Q${260 + i * 40} 330 400 255" stroke="#8a6a3c" stroke-width="3" fill="none" opacity=".6"/>`).join("")}<ellipse cx="400" cy="455" rx="70" ry="16" fill="#ffe9a8"/>`;
    case "rug":
      return `<g transform="rotate(-8 400 450)"><rect x="150" y="250" width="500" height="400" rx="6" fill="${c}"/><rect x="185" y="285" width="430" height="330" fill="none" stroke="#f0d9c4" stroke-width="10"/>${[0, 1, 2].map((i) => `<path d="M${260 + i * 140} 380 l60 70 l-60 70 l-60 -70 Z" fill="#f0d9c4" opacity=".8"/>`).join("")}</g>`;
    case "throw":
      return `${shadow}<path d="M180 330 L620 300 L640 560 Q400 640 170 590 Z" fill="${c}"/>${Array.from({ length: 10 }, (_, i) => `<line x1="${200 + i * 44}" y1="${325 - i * 2}" x2="${190 + i * 46}" y2="${595 + (i % 3) * 8}" stroke="#fff" stroke-width="3" opacity=".25"/>`).join("")}${Array.from({ length: 8 }, (_, i) => `<line x1="${180 + i * 8}" y1="${360 + i * 30}" x2="${625 + i * 2}" y2="${335 + i * 30}" stroke="#fff" stroke-width="3" opacity=".25"/>`).join("")}`;
  }
}

async function product_photo(p: Product): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></linearGradient></defs>
    <rect width="800" height="800" fill="url(#g)"/>${illustration(p.shape, p.color)}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer();
}

async function cover_photo(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1190" height="1684" viewBox="0 0 1190 1684">
    <rect width="1190" height="1100" fill="#dfe6dc"/><rect y="1100" width="1190" height="584" fill="#c9b49a"/>
    <rect x="760" y="250" width="300" height="380" fill="#eef1ea" stroke="#b8c2b2" stroke-width="10"/><path d="M790 600 L880 470 L950 560 L1000 500 L1030 600 Z" fill="#9fb59a"/>
    <rect x="120" y="760" width="760" height="230" rx="60" fill="#5f7d5a"/><rect x="80" y="840" width="130" height="270" rx="50" fill="#5f7d5a"/><rect x="790" y="840" width="130" height="270" rx="50" fill="#5f7d5a"/>
    <rect x="160" y="930" width="680" height="170" rx="40" fill="#6c8b66"/><rect x="200" y="800" width="160" height="130" rx="30" fill="#e9dfcf"/><rect x="620" y="800" width="160" height="130" rx="30" fill="#c66b4a"/>
    <path d="M980 520 L1100 520 L1140 700 L940 700 Z" fill="#efe6d2"/><rect x="1032" y="700" width="16" height="400" fill="#c9a14a"/>
    <ellipse cx="560" cy="1300" rx="420" ry="110" fill="#a4563f" opacity=".85"/><ellipse cx="560" cy="1240" rx="200" ry="50" fill="#8a5a3b"/><ellipse cx="560" cy="1225" rx="200" ry="50" fill="#a46f4b"/>
    <path d="M200 700 Q160 520 230 420 Q250 560 260 700 Z" fill="#6b8a4f"/><path d="M240 700 Q300 500 380 460 Q320 600 300 700 Z" fill="#7c9a5c"/><rect x="190" y="690" width="120" height="90" rx="12" fill="#c66b4a"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toBuffer();
}

// ---- a small PDF writer: text + JPEG photos + a link ------------------------------------

type PdfImage = { jpeg: Buffer; w: number; h: number };
type PdfText = { x: number; y: number; size: number; text: string; bold?: boolean; color?: [number, number, number] };
type PdfPage = { images: { img: number; x: number; y: number; w: number; h: number }[]; texts: PdfText[]; fill?: [number, number, number]; link?: { x: number; y: number; w: number; h: number; url: string } };

const esc = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c);

function build_pdf(images: PdfImage[], pages: PdfPage[]): Buffer {
  const W = 595;
  const H = 842;
  const objects: Buffer[] = [];
  const add = (b: Buffer | string) => (objects.push(typeof b === "string" ? Buffer.from(b, "latin1") : b), objects.length);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const image_ids = images.map((im) =>
    add(
      Buffer.concat([
        Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpeg.length} >>\nstream\n`, "latin1"),
        im.jpeg,
        Buffer.from("\nendstream", "latin1"),
      ]),
    ),
  );
  const kids: number[] = [];
  for (const p of pages) {
    let s = "";
    if (p.fill) s += `${p.fill.join(" ")} rg 0 0 ${W} ${H} re f `;
    for (const im of p.images) s += `q ${im.w} 0 0 ${im.h} ${im.x} ${im.y} cm /Im${im.img} Do Q `;
    for (const t of p.texts) s += `BT ${(t.color ?? [0.07, 0.15, 0.11]).join(" ")} rg /${t.bold ? "F2" : "F1"} ${t.size} Tf ${t.x} ${t.y} Td (${esc(t.text)}) Tj ET `;
    const content = add(`<< /Length ${Buffer.byteLength(s, "latin1")} >>\nstream\n${s}\nendstream`);
    const xobjects = p.images.map((im) => `/Im${im.img} ${image_ids[im.img]} 0 R`).join(" ");
    const annot = p.link ? add(`<< /Type /Annot /Subtype /Link /Rect [${p.link.x} ${p.link.y} ${p.link.x + p.link.w} ${p.link.y + p.link.h}] /Border [0 0 0] /A << /S /URI /URI (${esc(p.link.url)}) >> >>`) : 0;
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> /XObject << ${xobjects} >> >>${annot ? ` /Annots [${annot} 0 R]` : ""} >>`,
      ),
    );
  }
  objects[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`, "latin1");

  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  const offsets: number[] = [];
  let pos = parts[0].length;
  objects.forEach((o, i) => {
    offsets.push(pos);
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, "latin1"), o, Buffer.from("\nendobj\n", "latin1")]);
    parts.push(chunk);
    pos += chunk.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(parts);
}

const rs = (n: number) => `Rs. ${n.toLocaleString("en-IN")}`;

// ---- main ------------------------------------------------------------------------------

async function main() {
  const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.slug, WORKSPACE));
  if (!ws) {
    console.log(`[demo-data] no "${WORKSPACE}" workspace; skipped`);
    return;
  }
  const [existing] = await db
    .select({ id: schema.publications.id })
    .from(schema.publications)
    .where(and(eq(schema.publications.workspaceId, ws.id), eq(schema.publications.slug, SLUG)));
  if (existing) {
    console.log("[demo-data] sample catalog already there");
    return;
  }
  const started = Date.now();

  // Product photos, then the feed (a CSV in storage) synced by the real feed job.
  const photo_url = new Map<string, string>();
  for (const p of PRODUCTS) {
    const key = `demo/products/${p.sku.toLowerCase()}.jpg`;
    await put_file(key, await product_photo(p));
    photo_url.set(p.sku, file_url(key));
  }
  const feed_id = crypto.randomUUID();
  const csv = [
    "id,title,description,category,price,sale_price,availability,link,image_link",
    ...PRODUCTS.map((p) =>
      [p.sku, p.title, p.description, p.category, `${p.price} INR`, p.sale ? `${p.sale} INR` : "", p.stock, `https://shop.example/p/${p.sku.toLowerCase()}`, photo_url.get(p.sku)]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    ),
  ].join("\n");
  const feed_key = `feeds/${feed_id}/source.txt`;
  await put_file(feed_key, Buffer.from(csv));
  await db.insert(schema.product_feeds).values({
    id: feed_id,
    workspaceId: ws.id,
    name: "Demo product feed",
    sourceType: "csv",
    fileKey: feed_key,
    fieldMapping: { sku: "id", title: "title", description: "description", category: "category", price: "price", salePrice: "sale_price", availability: "availability", url: "link", images: "image_link" },
    currency: "INR",
    syncIntervalMinutes: 1440,
  });
  await enqueue_job("feed.sync", { feedId: feed_id });
  await drain_jobs();

  // The catalog: cover + 6 product pages (2 products each) + back page.
  const images: PdfImage[] = [{ jpeg: await cover_photo(), w: 1190, h: 1684 }];
  const img_index = new Map<string, number>();
  for (const p of PRODUCTS) {
    img_index.set(p.sku, images.length);
    images.push({ jpeg: await product_photo(p), w: 800, h: 800 });
  }
  const sections: [string, string, string][] = [
    ["Coffee corner", "KT-2041", "MG-1100"],
    ["Dining", "BR-3300", "PL-2200"],
    ["Living room", "SF-3300", "CU-1400"],
    ["Finishing touches", "CT-5100", "VS-0820"],
    ["Lighting", "LP-0912", "PD-0431"],
    ["Rugs and throws", "RG-7781", "TH-2050"],
  ];
  const white: [number, number, number] = [1, 1, 1];
  const pages: PdfPage[] = [
    {
      images: [{ img: 0, x: 0, y: 0, w: 595, h: 842 }],
      texts: [
        { x: 48, y: 760, size: 40, bold: true, text: "Northwind Home", color: [0.07, 0.15, 0.11] },
        { x: 50, y: 726, size: 20, text: "Spring catalog 2026", color: [0.2, 0.3, 0.25] },
      ],
    },
  ];
  sections.forEach(([title, a, b], i) => {
    const pa = PRODUCTS.find((p) => p.sku === a)!;
    const pb = PRODUCTS.find((p) => p.sku === b)!;
    const card = (p: Product, x: number) => [
      { x, y: 330, size: 13, bold: true, text: p.title },
      { x, y: 312, size: 10, text: `SKU ${p.sku}` },
      { x, y: 290, size: 14, bold: true, text: p.sale ? `${rs(p.sale)}  (was ${rs(p.price)})` : rs(p.price) },
      { x, y: 268, size: 9.5, text: p.description.length > 52 ? p.description.slice(0, 52).replace(/\s+\S*$/, "") + "..." : p.description }, // the PDF font has no "…"
    ];
    pages.push({
      fill: [0.98, 0.98, 0.97],
      images: [
        { img: img_index.get(a)!, x: 48, y: 370, w: 240, h: 240 },
        { img: img_index.get(b)!, x: 307, y: 370, w: 240, h: 240 },
      ],
      texts: [
        { x: 48, y: 760, size: 11, text: `${pa.category.toUpperCase()}  ·  ${i + 2}`, color: [0.08, 0.5, 0.24] },
        { x: 48, y: 720, size: 30, bold: true, text: title },
        { x: 48, y: 690, size: 12, text: "Made to last, chosen for everyday use.", color: [0.36, 0.43, 0.39] },
        ...card(pa, 48),
        ...card(pb, 307),
        { x: 48, y: 120, size: 10, text: "Prices include GST. Live prices and stock in the online catalog.", color: [0.36, 0.43, 0.39] },
      ],
    });
  });
  pages.push({
    fill: [0.07, 0.15, 0.11],
    images: [],
    texts: [
      { x: 48, y: 700, size: 32, bold: true, text: "Visit us", color: white },
      { x: 48, y: 650, size: 14, text: "Shop the full range online and in our stores.", color: [0.75, 0.85, 0.79] },
      { x: 48, y: 600, size: 14, text: "www.northwind.example", color: white },
      { x: 48, y: 575, size: 14, text: "hello@northwind.example", color: white },
    ],
    link: { x: 44, y: 594, w: 200, h: 20, url: "https://www.northwind.example" },
  });
  const pdf = build_pdf(images, pages);

  const pub_id = crypto.randomUUID();
  const source_id = crypto.randomUUID();
  const file_key = `pdfs/${pub_id}/${source_id}.pdf`;
  await put_file(file_key, pdf);
  await db.transaction(async (tx) => {
    await tx.insert(schema.publications).values({ id: pub_id, workspaceId: ws.id, createdBy: ws.ownerId, name: "Spring catalog 2026", slug: SLUG, layout: "booklet", currentSourceId: source_id });
    await tx.insert(schema.publication_sources).values({ id: source_id, publicationId: pub_id, fileKey: file_key, fileName: "spring-catalog-2026.pdf", fileSize: pdf.length, uploadedBy: ws.ownerId });
  });
  await enqueue_job("pdf.process", { publicationId: pub_id, sourceId: source_id, autoHotspots: { links: true, urls: true, products: true } });
  await drain_jobs();

  // Quick "Add to cart" on every product hotspot found, then contents, then publish.
  const rows = await db.select().from(schema.publication_pages).where(eq(schema.publication_pages.publicationId, pub_id));
  let product_hotspots = 0;
  for (const r of rows) {
    const items = r.overlays.items.map((h) => (h.action.type === "product" ? (product_hotspots++, { ...h, action: { ...h.action, quickAdd: true } }) : h));
    await db.update(schema.publication_pages).set({ overlays: { ...r.overlays, items } }).where(eq(schema.publication_pages.id, r.id));
  }
  const [pub] = await db
    .update(schema.publications)
    .set({
      toc: [
        { id: "k", title: "Kitchen and dining", page: 2, level: 0 },
        { id: "k1", title: "Coffee corner", page: 2, level: 1 },
        { id: "k2", title: "Dining", page: 3, level: 1 },
        { id: "l", title: "Living room", page: 4, level: 0 },
        { id: "l1", title: "Finishing touches", page: 5, level: 1 },
        { id: "t", title: "Lighting and textiles", page: 6, level: 0 },
        { id: "t1", title: "Rugs and throws", page: 7, level: 1 },
        { id: "v", title: "Visit us", page: 8, level: 0 },
      ],
    })
    .where(eq(schema.publications.id, pub_id))
    .returning();
  const { pub: published } = await publish_snapshot(pub, ws.ownerId);
  await db.update(schema.publications).set({ status: "live" }).where(eq(schema.publications.id, published.id));

  console.log(`[demo-data] sample catalog ready: 12 products, ${rows.length} pages, ${product_hotspots} product hotspots (${((Date.now() - started) / 1000).toFixed(1)} s)`);
}

main()
  .then(() => close_db())
  .catch(async (err) => {
    console.error("[demo-data]", err);
    await close_db();
    process.exit(1);
  });

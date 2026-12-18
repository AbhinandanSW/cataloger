/**
 * Builds a tiny PDF in memory for tests.
 * Default: 2 portrait pages + 1 double-width spread; page 1 and the spread have a URI link.
 */
export type TestPage = {
  w: number;
  h: number;
  text: string;
  link?: string;
  /** Extra text lines: x, y from the bottom-left (PDF coordinates), font size. */
  lines?: { x: number; y: number; size?: number; text: string }[];
  /** Image placements [x, y, w, h] in PDF coordinates (a grey "photo"). */
  images?: [number, number, number, number][];
};

export const DEFAULT_PAGES: TestPage[] = [
  { w: 595, h: 842, text: "Autumn Catalog", link: "https://shop.example/autumn" },
  { w: 595, h: 842, text: "Kitchen" },
  { w: 1190, h: 842, text: "Spread Living room", link: "https://shop.example/living" },
];

const escape_pdf = (s: string) => s.replace(/[\()]/g, (c) => "\\" + c);

export function make_test_pdf(pages: TestPage[] = DEFAULT_PAGES): Uint8Array<ArrayBuffer> {
  const objs: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "PAGES",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x80\nendstream",
  ];
  const kids: number[] = [];
  for (const p of pages) {
    let stream = "BT /F1 32 Tf 60 " + (p.h - 90) + " Td (" + escape_pdf(p.text) + ") Tj ET";
    if (!p.images) stream += " 0.3 0.5 0.6 rg 60 120 " + (p.w - 120) + " " + (p.h - 300) + " re f";
    for (const [x, y, w, h] of p.images ?? []) stream += " q " + w + " 0 0 " + h + " " + x + " " + y + " cm /Im1 Do Q";
    for (const l of p.lines ?? []) stream += " BT /F1 " + (l.size ?? 12) + " Tf " + l.x + " " + l.y + " Td (" + escape_pdf(l.text) + ") Tj ET";
    objs.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
    const content_id = objs.length;
    let annots = "";
    if (p.link) {
      objs.push(
        "<< /Type /Annot /Subtype /Link /Rect [" + (p.w - 360) + " 40 " + (p.w - 60) + " 100] /Border [0 0 0] /A << /S /URI /URI (" + p.link + ") >> >>",
      );
      annots = " /Annots [" + objs.length + " 0 R]";
    }
    objs.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + p.w + " " + p.h + "] /Contents " + content_id +
        " 0 R /Resources << /Font << /F1 3 0 R >> /XObject << /Im1 4 0 R >> >>" + annots + " >>",
    );
    kids.push(objs.length);
  }
  objs[1] = "<< /Type /Pages /Kids [" + kids.map((k) => k + " 0 R").join(" ") + "] /Count " + kids.length + " >>";

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += i + 1 + " 0 obj\n" + o + "\nendobj\n";
  });
  const xref = pdf.length;
  pdf += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n";
  for (const off of offsets) pdf += String(off).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new Uint8Array(Buffer.from(pdf, "latin1"));
}

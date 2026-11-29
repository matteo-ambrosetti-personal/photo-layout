import { srgbIcc } from './srgbIcc';

/**
 * Minimal streaming PDF writer: one full-page JPEG per page, sRGB ICC
 * colour space, TrimBox/BleedBox for print. Pages are written to the sink
 * as they are rendered, so memory stays bounded for large albums.
 */

export interface PdfPage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
  /** Page size in points including bleed. */
  mediaW: number;
  mediaH: number;
  /** Trim box in points, PDF coordinates (origin bottom-left). */
  trim: { x: number; y: number; w: number; h: number };
}

const enc = new TextEncoder();
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

export class PdfWriter {
  private pos = 0;
  private offsets: number[] = [];
  private pages: number[] = [];
  private next = 4; // 1 catalog, 2 pages, 3 ICC profile

  constructor(private sink: (chunk: Uint8Array) => Promise<void>) {}

  private async write(data: string | Uint8Array) {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    this.pos += bytes.length;
    await this.sink(bytes);
  }

  private async obj(num: number, body: string, stream?: Uint8Array) {
    this.offsets[num] = this.pos;
    await this.write(`${num} 0 obj\n${body}\n`);
    if (stream) {
      await this.write('stream\n');
      await this.write(stream);
      await this.write('\nendstream\n');
    }
    await this.write('endobj\n');
  }

  async begin(): Promise<void> {
    await this.write(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x36, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // %PDF-1.6 + binary comment
    const icc = srgbIcc();
    await this.obj(3, `<< /N 3 /Alternate /DeviceRGB /Length ${icc.length} >>`, icc);
  }

  async addPage(p: PdfPage): Promise<void> {
    const img = this.next++;
    const content = this.next++;
    const page = this.next++;
    await this.obj(img, `<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace [/ICCBased 3 0 R] /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
    const ops = enc.encode(`q ${n2(p.mediaW)} 0 0 ${n2(p.mediaH)} 0 0 cm /Im0 Do Q`);
    await this.obj(content, `<< /Length ${ops.length} >>`, ops);
    const t = p.trim;
    await this.obj(
      page,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(p.mediaW)} ${n2(p.mediaH)}] /BleedBox [0 0 ${n2(p.mediaW)} ${n2(p.mediaH)}] /TrimBox [${n2(t.x)} ${n2(t.y)} ${n2(t.x + t.w)} ${n2(t.y + t.h)}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`,
    );
    this.pages.push(page);
  }

  async end(title: string): Promise<void> {
    await this.obj(2, `<< /Type /Pages /Kids [${this.pages.map((p) => `${p} 0 R`).join(' ')}] /Count ${this.pages.length} >>`);
    await this.obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const info = this.next++;
    const d = new Date();
    const stamp = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
    await this.obj(info, `<< /Title ${pdfText(title)} /Creator (Album Studio) /Producer (Album Studio) /CreationDate (${stamp}) >>`);
    const xref = this.pos;
    let table = `xref\n0 ${this.next}\n0000000000 65535 f \n`;
    for (let i = 1; i < this.next; i++) table += `${String(this.offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`;
    await this.write(table);
    await this.write(`trailer\n<< /Size ${this.next} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  }
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** UTF-16BE hex string, so titles with accents survive. */
function pdfText(s: string): string {
  let hex = 'FEFF';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (code > 0xffff) {
      const v = code - 0x10000;
      hex += (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0');
    } else hex += code.toString(16).padStart(4, '0');
  }
  return `<${hex.toUpperCase()}>`;
}

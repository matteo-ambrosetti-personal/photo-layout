import { srgbIcc } from './srgbIcc';

/**
 * Minimal streaming PDF writer for print:
 * - full-page JPEG pages (pages / spreads with TrimBox and BleedBox), and
 * - composed sheets (several page images placed with clipping, vector marks
 *   and 1-bit label masks) for imposed printing.
 * Pages are written to the sink as they are rendered, so memory stays bounded.
 * With `pdfx` set, the file carries an output intent, XMP metadata and a
 * document ID in the PDF/X-4 (RGB or CMYK) or PDF/X-1a (CMYK) structure.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfPage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
  /** Page size in points including bleed. */
  mediaW: number;
  mediaH: number;
  /** Trim box in points, PDF coordinates (origin bottom-left). */
  trim: Box;
}

export interface PlacedImage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
  /** Where the whole image goes (points, PDF coordinates). */
  place: Box;
  /** Visible part (points). */
  clip: Box;
  rotate180: boolean;
}

export interface PdfLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  dash?: number[];
  /** 0..1 grey level (0 = black). */
  grey?: number;
}

export interface PdfMask {
  /** 1-bit rows, MSB first, 1 = paint. */
  bits: Uint8Array;
  widthPx: number;
  heightPx: number;
  place: Box;
  /** Instead of `place`: where the unit square goes, as a PDF matrix, for masks that are turned. */
  matrix?: number[];
  /** Red, green and blue from 0 to 1. Black without it. Only for RGB files. */
  colour?: [number, number, number];
}

export interface ComposedPage {
  mediaW: number;
  mediaH: number;
  trim?: Box;
  images: PlacedImage[];
  lines: PdfLine[];
  masks?: PdfMask[];
  circles?: { x: number; y: number; r: number; width: number }[];
}

export interface PdfOptions {
  colour: 'rgb' | 'cmyk';
  /** CMYK output profile (required for CMYK). */
  cmykProfile?: Uint8Array;
  profileName?: string;
  pdfx: 'x4' | 'x1a' | null;
  /** Deflate for 1-bit masks (injected so the writer stays dependency free). */
  deflate?: (data: Uint8Array) => Uint8Array;
  /** Ask PDF viewers to print at actual size, never "fit to page" (printed sheets must not shrink). */
  actualSize?: boolean;
  /** The app named in the file's properties. */
  creator?: string;
}

const enc = new TextEncoder();
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

export class PdfWriter {
  private pos = 0;
  private offsets: number[] = [];
  private pages: number[] = [];
  private next = 4; // 1 catalog, 2 pages, 3 output / colour profile
  private opts: PdfOptions;
  /** Masks already in the file, by their bits: a letter that comes back is stored once. */
  private stored = new Map<Uint8Array, number>();

  constructor(
    private sink: (chunk: Uint8Array) => Promise<void>,
    opts: Partial<PdfOptions> = {},
  ) {
    this.opts = { colour: 'rgb', pdfx: null, ...opts };
  }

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

  private get imageColourSpace(): string {
    if (this.opts.colour === 'cmyk') return this.opts.pdfx === 'x1a' ? '/DeviceCMYK' : '[/ICCBased 3 0 R]';
    return '[/ICCBased 3 0 R]';
  }

  private get lineColour(): string {
    return this.opts.colour === 'cmyk' ? '0 0 0 1 K' : '0 0 0 RG';
  }

  async begin(): Promise<void> {
    const header = this.opts.pdfx === 'x1a' ? '%PDF-1.4\n' : '%PDF-1.6\n';
    await this.write(header);
    await this.write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    if (this.opts.colour === 'cmyk') {
      const icc = this.opts.cmykProfile;
      if (!icc) throw new Error('A CMYK profile is needed for CMYK output');
      await this.obj(3, `<< /N 4 /Alternate /DeviceCMYK /Length ${icc.length} >>`, icc);
    } else {
      const icc = srgbIcc();
      await this.obj(3, `<< /N 3 /Alternate /DeviceRGB /Length ${icc.length} >>`, icc);
    }
  }

  private async image(jpeg: Uint8Array, w: number, h: number): Promise<number> {
    const id = this.next++;
    await this.obj(id, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace ${this.imageColourSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
    return id;
  }

  async addPage(p: PdfPage): Promise<void> {
    const img = await this.image(p.jpeg, p.widthPx, p.heightPx);
    const content = this.next++;
    const page = this.next++;
    const ops = enc.encode(`q ${n2(p.mediaW)} 0 0 ${n2(p.mediaH)} 0 0 cm /Im0 Do Q`);
    await this.obj(content, `<< /Length ${ops.length} >>`, ops);
    const t = p.trim;
    await this.obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(p.mediaW)} ${n2(p.mediaH)}] /BleedBox [0 0 ${n2(p.mediaW)} ${n2(p.mediaH)}] /TrimBox [${n2(t.x)} ${n2(t.y)} ${n2(t.x + t.w)} ${n2(t.y + t.h)}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`);
    this.pages.push(page);
  }

  async addComposed(p: ComposedPage): Promise<void> {
    const xobjects: string[] = [];
    let ops = '';
    for (let i = 0; i < p.images.length; i++) {
      const im = p.images[i];
      const id = await this.image(im.jpeg, im.widthPx, im.heightPx);
      xobjects.push(`/Im${i} ${id} 0 R`);
      const c = im.clip;
      const q = im.place;
      const cm = im.rotate180 ? `${n2(-q.w)} 0 0 ${n2(-q.h)} ${n2(q.x + q.w)} ${n2(q.y + q.h)} cm` : `${n2(q.w)} 0 0 ${n2(q.h)} ${n2(q.x)} ${n2(q.y)} cm`;
      ops += `q ${n2(c.x)} ${n2(c.y)} ${n2(c.w)} ${n2(c.h)} re W n ${cm} /Im${i} Do Q\n`;
    }
    for (let i = 0; i < (p.masks?.length ?? 0); i++) {
      const m = p.masks![i];
      let id = this.stored.get(m.bits);
      if (id === undefined) {
        const data = this.opts.deflate ? this.opts.deflate(m.bits) : m.bits;
        id = this.next++;
        this.stored.set(m.bits, id);
        await this.obj(id, `<< /Type /XObject /Subtype /Image /Width ${m.widthPx} /Height ${m.heightPx} /ImageMask true /BitsPerComponent 1 /Decode [1 0]${this.opts.deflate ? ' /Filter /FlateDecode' : ''} /Length ${data.length} >>`, data);
      }
      xobjects.push(`/Mk${i} ${id} 0 R`);
      const cm = m.matrix ? m.matrix.map((v) => (Math.round(v * 1e5) / 1e5).toFixed(5)).join(' ') : `${n2(m.place.w)} 0 0 ${n2(m.place.h)} ${n2(m.place.x)} ${n2(m.place.y)}`;
      ops += `q ${m.colour ? `/Cs0 cs ${m.colour.map((v) => v.toFixed(4)).join(' ')} scn` : '0 g'} ${cm} cm /Mk${i} Do Q\n`;
    }
    if (p.lines.length || p.circles?.length) {
      ops += `q ${this.lineColour} 1 J\n`;
      for (const l of p.lines) {
        const grey = l.grey ?? 0;
        const col = this.opts.colour === 'cmyk' ? `0 0 0 ${n2(1 - grey)} K` : `${n2(grey)} ${n2(grey)} ${n2(grey)} RG`;
        ops += `${col} ${n2(l.width)} w [${(l.dash ?? []).map(n2).join(' ')}] 0 d ${n2(l.x1)} ${n2(l.y1)} m ${n2(l.x2)} ${n2(l.y2)} l S\n`;
      }
      for (const c of p.circles ?? []) {
        const k = 0.5523 * c.r;
        ops += `${n2(c.width)} w [] 0 d ${n2(c.x + c.r)} ${n2(c.y)} m ${n2(c.x + c.r)} ${n2(c.y + k)} ${n2(c.x + k)} ${n2(c.y + c.r)} ${n2(c.x)} ${n2(c.y + c.r)} c ${n2(c.x - k)} ${n2(c.y + c.r)} ${n2(c.x - c.r)} ${n2(c.y + k)} ${n2(c.x - c.r)} ${n2(c.y)} c ${n2(c.x - c.r)} ${n2(c.y - k)} ${n2(c.x - k)} ${n2(c.y - c.r)} ${n2(c.x)} ${n2(c.y - c.r)} c ${n2(c.x + k)} ${n2(c.y - c.r)} ${n2(c.x + c.r)} ${n2(c.y - k)} ${n2(c.x + c.r)} ${n2(c.y)} c S\n`;
      }
      ops += 'Q\n';
    }
    const content = this.next++;
    const page = this.next++;
    const bytes = enc.encode(ops);
    await this.obj(content, `<< /Length ${bytes.length} >>`, bytes);
    const t = p.trim ?? { x: 0, y: 0, w: p.mediaW, h: p.mediaH };
    await this.obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(p.mediaW)} ${n2(p.mediaH)}] /BleedBox [0 0 ${n2(p.mediaW)} ${n2(p.mediaH)}] /TrimBox [${n2(t.x)} ${n2(t.y)} ${n2(t.x + t.w)} ${n2(t.y + t.h)}] /Resources << /XObject << ${xobjects.join(' ')} >>${p.masks?.some((m) => m.colour) ? ' /ColorSpace << /Cs0 [/ICCBased 3 0 R] >>' : ''} >> /Contents ${content} 0 R >>`);
    this.pages.push(page);
  }

  get pageCount(): number {
    return this.pages.length;
  }

  async end(title: string): Promise<void> {
    const d = new Date();
    const stamp = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
    const iso = d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    const id = randomHex(16);
    await this.obj(2, `<< /Type /Pages /Kids [${this.pages.map((p) => `${p} 0 R`).join(' ')}] /Count ${this.pages.length} >>`);
    let catalogExtra = '';
    let infoExtra = '';
    if (this.opts.pdfx) {
      const meta = this.next++;
      const x1a = this.opts.pdfx === 'x1a';
      const xmp = enc.encode(xmpPacket(title, iso, id, x1a));
      await this.obj(meta, `<< /Type /Metadata /Subtype /XML /Length ${xmp.length} >>`, xmp);
      const cond = this.opts.colour === 'cmyk' ? pdfLiteral(this.opts.profileName ?? 'Custom') : '(sRGB IEC61966-2.1)';
      const intent = this.next++;
      await this.obj(intent, `<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${this.opts.colour === 'cmyk' ? '(Custom)' : cond} /Info ${cond} /RegistryName (http://www.color.org) /DestOutputProfile 3 0 R >>`);
      catalogExtra = ` /Metadata ${meta} 0 R /OutputIntents [${intent} 0 R]`;
      infoExtra = x1a ? ' /GTS_PDFXVersion (PDF/X-1:2001) /GTS_PDFXConformance (PDF/X-1a:2001)' : ' /GTS_PDFXVersion (PDF/X-4)';
    }
    if (this.opts.actualSize) catalogExtra += ' /ViewerPreferences << /PrintScaling /None >>';
    await this.obj(1, `<< /Type /Catalog /Pages 2 0 R${catalogExtra} >>`);
    const info = this.next++;
    await this.obj(info, `<< /Title ${pdfText(title)} /Creator ${pdfLiteral(this.opts.creator ?? 'Album Studio')} /Producer ${pdfLiteral(this.opts.creator ?? 'Album Studio')} /CreationDate (${stamp}) /ModDate (${stamp}) /Trapped /False${infoExtra} >>`);
    const xref = this.pos;
    let table = `xref\n0 ${this.next}\n0000000000 65535 f \n`;
    for (let i = 1; i < this.next; i++) table += `${String(this.offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`;
    await this.write(table);
    await this.write(`trailer\n<< /Size ${this.next} /Root 1 0 R /Info ${info} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${xref}\n%%EOF\n`);
  }
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function pdfLiteral(s: string): string {
  return `(${s.replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1')})`;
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

const xmlEsc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function xmpPacket(title: string, iso: string, id: string, x1a: boolean): string {
  const uuid = `uuid:${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20, 32)}`.toLowerCase();
  const pdfx = x1a
    ? '<pdfxid:GTS_PDFXVersion>PDF/X-1:2001</pdfxid:GTS_PDFXVersion><pdfx:GTS_PDFXVersion>PDF/X-1:2001</pdfx:GTS_PDFXVersion><pdfx:GTS_PDFXConformance>PDF/X-1a:2001</pdfx:GTS_PDFXConformance>'
    : '<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>';
  return `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/" xmlns:pdfx="http://ns.adobe.com/pdfx/1.3/">
<dc:format>application/pdf</dc:format>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>
<xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate><xmp:CreatorTool>Album Studio</xmp:CreatorTool>
<pdf:Producer>Album Studio</pdf:Producer><pdf:Trapped>False</pdf:Trapped>
<xmpMM:DocumentID>${uuid}</xmpMM:DocumentID><xmpMM:InstanceID>${uuid}</xmpMM:InstanceID><xmpMM:RenditionClass>default</xmpMM:RenditionClass><xmpMM:VersionID>1</xmpMM:VersionID>
${pdfx}
</rdf:Description>
</rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

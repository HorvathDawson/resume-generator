// The small part of the PDF format the export needs: numbered objects,
// compressed streams and the cross-reference table that ties them together.

const encoder = new TextEncoder();

/** Bytes of a string whose characters are all below 256. */
export const latin1 = (text: string): Uint8Array => Uint8Array.from(text, (c) => c.charCodeAt(0));

/** A number as PDF wants it: plain decimal, no exponent, no trailing zeros. */
export const num = (n: number): string => String(+n.toFixed(3));

export const hex16 = (n: number): string => n.toString(16).padStart(4, '0');

/** UTF-16BE as hex, the form text takes in ToUnicode tables and document titles. */
export const utf16Hex = (text: string): string => [...Array(text.length).keys()].map((i) => hex16(text.charCodeAt(i))).join('');

/** A string a PDF reader shows, such as the title. */
export const textString = (text: string): string => `<feff${utf16Hex(text)}>`;

/** A link target: ASCII only, with the characters PDF strings treat specially escaped. */
export const uriString = (url: string): string => `(${encodeURI(decodeSafely(url)).replace(/[\\()]/g, (c) => `\\${c}`)})`;

function decodeSafely(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class PdfWriter {
  private readonly objects: BlobPart[][] = [];

  /** Reserve an object number, to refer to an object before it is written. */
  reserve(): number {
    return this.objects.push([]);
  }

  /** Write an object (as `id` if it was reserved) and return its number. */
  add(body: string, id = this.reserve()): number {
    this.objects[id - 1] = [encoder.encode(body)];
    return id;
  }

  /** Write a compressed stream. `dict` holds its entries besides the length and filter. */
  async addStream(data: Uint8Array<ArrayBuffer> | string, dict = '', id = this.reserve()): Promise<number> {
    const packed = await deflate(typeof data === 'string' ? encoder.encode(data) : data);
    this.objects[id - 1] = [encoder.encode(`<< ${dict} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`), packed, encoder.encode('\nendstream')];
    return id;
  }

  /** The finished file. */
  finish(catalog: number, info: number): Blob {
    const parts: BlobPart[] = [];
    let length = 0;
    const push = (part: BlobPart) => {
      parts.push(part);
      length += (part as Uint8Array).length;
    };
    // The second line's high bytes tell file transfer tools this is binary.
    push(latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n') as Uint8Array<ArrayBuffer>);
    const offsets = this.objects.map((object, i) => {
      const offset = length;
      push(encoder.encode(`${i + 1} 0 obj\n`));
      object.forEach(push);
      push(encoder.encode('\nendobj\n'));
      return offset;
    });
    const table = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
    const size = offsets.length + 1;
    parts.push(`xref\n0 ${size}\n0000000000 65535 f \n${table}trailer\n<< /Size ${size} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${length}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
}

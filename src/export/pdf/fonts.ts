import * as fontkit from 'fontkit';
import type { Font, Subset } from 'fontkit';
import { fontFile } from '../../resume/fonts';
import type { PdfWriter } from './writer';
import { hex16, num, utf16Hex } from './writer';

/** ToUnicode table: what each character code means, so the text can be copied, searched and read by hiring software. */
function toUnicode(meanings: Map<number, string>, bytes: 1 | 2): string {
  const code = (n: number) => `<${n.toString(16).padStart(bytes * 2, '0')}>`;
  const lines = [...meanings].map(([n, text]) => `${code(n)} <${utf16Hex(text)}>`);
  const blocks: string[] = [];
  // The format allows at most 100 entries per block.
  for (let i = 0; i < lines.length; i += 100) {
    const block = lines.slice(i, i + 100);
    blocks.push(`${block.length} beginbfchar\n${block.join('\n')}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
${code(0)} ${code(bytes === 1 ? 0xff : 0xffff)}
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

export interface Glyph {
  /** Character code in the PDF font, as hex. */
  code: string;
  /** Width the PDF reader moves by, in ems. */
  width: number;
  /** Width including kerning, in ems. */
  advance: number;
}

/** One weight of a resume font, embedded with only the letters that are used. */
export class EmbeddedFont {
  readonly name: string;
  readonly id: number;
  private readonly font: Font;
  private readonly subset: Subset;
  private readonly meanings = new Map<number, string>();
  private readonly widths = new Map<number, number>();

  constructor(name: string, id: number, font: Font) {
    this.name = name;
    this.id = id;
    this.font = font;
    this.subset = font.createSubset();
  }

  /** Whether every letter of `text` can be drawn with this font. */
  covers(text: string): boolean {
    return [...text.normalize('NFC')].every((c) => this.font.hasGlyphForCodePoint(c.codePointAt(0)!));
  }

  encode(text: string): Glyph[] {
    const { glyphs, positions } = this.font.layout(text.normalize('NFC'));
    const em = this.font.unitsPerEm;
    return glyphs.map((glyph, i) => {
      const code = this.subset.includeGlyph(glyph.id);
      this.meanings.set(code, String.fromCodePoint(...glyph.codePoints));
      this.widths.set(code, glyph.advanceWidth / em);
      return { code: hex16(code), width: glyph.advanceWidth / em, advance: positions[i].xAdvance / em };
    });
  }

  async write(pdf: PdfWriter): Promise<void> {
    const f = this.font;
    const scale = 1000 / f.unitsPerEm;
    // Subset fonts are named with a tag of six capitals.
    const name = `RGFONT+${(f.postscriptName ?? this.name).replace(/[^\w-]/g, '')}`;
    const file = await pdf.addStream(new Uint8Array(this.subset.encode()));
    const box = [f.bbox.minX, f.bbox.minY, f.bbox.maxX, f.bbox.maxY].map((n) => num(n * scale)).join(' ');
    const descriptor = pdf.add(
      `<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [${box}] /ItalicAngle 0 /Ascent ${num(f.ascent * scale)} /Descent ${num(f.descent * scale)} /CapHeight ${num((f.capHeight || f.ascent) * scale)} /StemV 80 /FontFile2 ${file} 0 R >>`,
    );
    const widths = [...this.widths].map(([code, w]) => `${code} [${num(w * 1000)}]`).join(' ');
    const letters = pdf.add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /CIDToGIDMap /Identity /DW 0 /W [${widths}] >>`,
    );
    const meanings = await pdf.addStream(toUnicode(this.meanings, 2));
    pdf.add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${letters} 0 R] /ToUnicode ${meanings} 0 R >>`, this.id);
  }
}

/**
 * A font whose letters draw nothing. Text the resume fonts don't cover
 * (Chinese, Arabic, emoji…) is shown as a picture with this on top, so it can
 * still be selected and read. Holds up to 255 different letters.
 */
export class BlankFont {
  readonly name: string;
  readonly id: number;
  private readonly codes = new Map<string, number>();

  constructor(name: string, id: number) {
    this.name = name;
    this.id = id;
  }

  /** The code for a letter as hex, or null when the font is full. */
  encode(letter: string): string | null {
    let code = this.codes.get(letter);
    if (code === undefined) {
      if (this.codes.size >= 255) return null;
      code = this.codes.size + 1;
      this.codes.set(letter, code);
    }
    return code.toString(16).padStart(2, '0');
  }

  async write(pdf: PdfWriter): Promise<void> {
    const count = this.codes.size;
    const blank = await pdf.addStream('1000 0 d0');
    const all = Array.from({ length: count }, (_, i) => `/g${i + 1}`).join(' ');
    const meanings = await pdf.addStream(toUnicode(new Map([...this.codes].map(([letter, code]) => [code, letter])), 1));
    pdf.add(
      `<< /Type /Font /Subtype /Type3 /FontBBox [0 -200 1000 800] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << ${all.replace(/\/g\d+/g, (g) => `${g} ${blank} 0 R`)} >> /Encoding << /Type /Encoding /Differences [1 ${all}] >> /FirstChar 1 /LastChar ${count} /Widths [${Array(count).fill(1000).join(' ')}] /Resources << >> /ToUnicode ${meanings} 0 R >>`,
      this.id,
    );
  }
}

/** The fonts of one PDF, loaded and numbered as they are first used. */
export class FontSet {
  private readonly embedded = new Map<string, Promise<EmbeddedFont | null>>();
  private readonly blanks: BlankFont[] = [];
  private readonly pdf: PdfWriter;
  private count = 0;

  constructor(pdf: PdfWriter) {
    this.pdf = pdf;
  }

  /** The font a piece of text is styled with, or null if it isn't one of ours or didn't download. */
  get(family: string, weight: number): Promise<EmbeddedFont | null> {
    const url = fontFile(family, weight);
    if (!url) return Promise.resolve(null);
    let font = this.embedded.get(url);
    if (!font) {
      font = fetch(url)
        .then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : Promise.reject(new Error(String(r.status)))))
        .then((bytes) => new EmbeddedFont(`F${++this.count}`, this.pdf.reserve(), fontkit.create(bytes as Buffer) as Font))
        .catch(() => null);
      this.embedded.set(url, font);
    }
    return font;
  }

  /** Codes for text in a blank font, split wherever one font fills up. */
  blank(letters: string[]): { font: BlankFont; codes: string }[] {
    const runs: { font: BlankFont; codes: string }[] = [];
    for (const letter of letters) {
      let font = this.blanks[this.blanks.length - 1];
      let code = font?.encode(letter) ?? null;
      if (code === null) {
        font = new BlankFont(`F${++this.count}`, this.pdf.reserve());
        this.blanks.push(font);
        code = font.encode(letter)!;
      }
      const last = runs[runs.length - 1];
      if (last?.font === font) last.codes += code;
      else runs.push({ font, codes: code });
    }
    return runs;
  }

  /** Write every font and return the entries for the pages' font dictionary. */
  async write(): Promise<string> {
    const fonts = [...(await Promise.all(this.embedded.values())).filter((f) => f !== null), ...this.blanks];
    for (const font of fonts) await font.write(this.pdf);
    return fonts.map((f) => `/${f.name} ${f.id} 0 R`).join(' ');
  }
}

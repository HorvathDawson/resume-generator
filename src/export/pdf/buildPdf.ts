// One-click PDF. The words are real text in the resume's own fonts, so they
// stay sharp at any zoom and can be selected, searched and read by hiring
// software in any alphabet. What sits behind them (tints, rules, icons,
// footers) is one picture per page, and links are clickable.

import { domToCanvas } from 'modern-screenshot';
import { FontSet } from './fonts';
import type { EmbeddedFont } from './fonts';
import { lettersOf, readLines } from './text';
import type { Line, Word } from './text';
import { PdfWriter, num, textString, uriString } from './writer';

const PT = 72 / 96;
/** Pictures are drawn at 96 × 3.125 = 300 dots per inch. */
const SCALE = 3.125;

/** A picture placed on the page, in px. */
interface Picture {
  canvas: HTMLCanvasElement;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Red, green, blue and opacity (0 to 1) of any CSS color. */
function readColor(css: string): [number, number, number, number] {
  const values = (css.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
  if (css.startsWith('rgb')) return [values[0] / 255, values[1] / 255, values[2] / 255, values[3] ?? 1];
  if (css.startsWith('color(srgb')) return [values[0], values[1], values[2], values[3] ?? 1];
  // Any other notation: let the browser work it out.
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255, a / 255];
}

/** The part of a canvas that isn't plain white, or null if it's blank. */
function inkBox(pixels: Uint8ClampedArray, width: number, height: number) {
  const words = new Uint32Array(pixels.buffer);
  let left = width;
  let right = -1;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let from = 0;
    while (from < width && words[row + from] === 0xffffffff) from++;
    if (from === width) continue;
    let to = width - 1;
    while (words[row + to] === 0xffffffff) to--;
    if (top < 0) top = y;
    bottom = y;
    left = Math.min(left, from);
    right = Math.max(right, to);
  }
  return bottom < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Write a canvas as an image, trimmed to what's drawn on it. `see` keeps its transparency. */
async function addPicture(pdf: PdfWriter, picture: Picture, see: boolean): Promise<{ id: number; place: string } | null> {
  const { canvas } = picture;
  const ctx = canvas.getContext('2d')!;
  const box = see ? { left: 0, top: 0, width: canvas.width, height: canvas.height } : inkBox(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  if (!box) return null;
  const { data } = ctx.getImageData(box.left, box.top, box.width, box.height);
  const count = box.width * box.height;
  const rgb = new Uint8Array(count * 3);
  const alpha = new Uint8Array(see ? count : 0);
  for (let i = 0; i < count; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
    if (see) alpha[i] = data[i * 4 + 3];
  }
  const shape = `/Type /XObject /Subtype /Image /Width ${box.width} /Height ${box.height} /BitsPerComponent 8`;
  const mask = see ? await pdf.addStream(alpha, `${shape} /ColorSpace /DeviceGray`) : null;
  const id = await pdf.addStream(rgb, `${shape} /ColorSpace /DeviceRGB${mask ? ` /SMask ${mask} 0 R` : ''}`);
  const sx = (picture.width / canvas.width) * PT;
  const sy = (picture.height / canvas.height) * PT;
  const x = picture.left * PT + box.left * sx;
  const y = picture.top * PT + (box.top + box.height) * sy;
  return { id, place: `${num(box.width * sx)} 0 0 ${num(box.height * sy)} ${num(x)} ${num(-y)} cm` };
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

/** Words the resume font can't draw, as a picture made with whatever font the browser found for them. */
function drawWords(words: Word[], line: Line): Picture {
  const left = words.reduce((min, w) => Math.min(min, w.left), Infinity);
  const right = words.reduce((max, w) => Math.max(max, w.left + w.width), 0);
  // Room for accents and tails that reach outside the line.
  const pad = line.style.size * 0.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((right - left + pad * 2) * SCALE);
  canvas.height = Math.ceil((line.height + pad * 2) * SCALE);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.font = line.style.css;
  ctx.fillStyle = line.style.color;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${line.style.letterSpacing}px`;
  // In one go, so mixed left-to-right and right-to-left words keep their order.
  ctx.fillText(words.map((w) => w.text).join(' '), pad, line.baseline - line.top + pad);
  return { canvas, left: left - pad, top: line.top - pad, width: canvas.width / SCALE, height: canvas.height / SCALE };
}

/** Drawing commands for words in an embedded font, each word starting exactly where the browser put it. */
function showWords(words: Word[], line: Line, font: EmbeddedFont, y: number): string {
  const { size, letterSpacing } = line.style;
  const start = words[0].left;
  let pen = start;
  let out = '';
  let codes = '';
  const put = (text: string, left: number) => {
    let x = left;
    for (const glyph of font.encode(text)) {
      const shift = ((pen - x) / size) * 1000;
      if (Math.abs(shift) > 0.5) {
        out += `${codes && `<${codes}>`}${num(shift)}`;
        codes = '';
        pen = x;
      }
      codes += glyph.code;
      pen += glyph.width * size;
      x += glyph.advance * size + letterSpacing;
    }
    return x;
  };
  words.forEach((word, i) => {
    const end = put(word.text, word.left);
    // A real space, so words stay apart when the text is read out of the file.
    if (i < words.length - 1) put(' ', end);
  });
  return `/${font.name} ${num(size * PT)} Tf 1 0 0 1 ${num(start * PT)} ${num(y)} Tm [${out}<${codes}>] TJ`;
}

/** Drawing commands for text that is there to be read, not seen. */
function hideWords(words: Word[], line: Line, fonts: FontSet, y: number): string {
  const size = line.style.size;
  return words
    .map((word, i) => {
      // Files hold right-to-left words in the order they appear on the page.
      const letters = RTL.test(word.text) ? lettersOf(word.text).reverse() : lettersOf(word.text);
      const width = word.width / (letters.length * size);
      if (i < words.length - 1) letters.push(' ');
      let left = word.left;
      return fonts
        .blank(letters)
        .map(({ font, codes }) => {
          const show = `/${font.name} ${num(size * PT)} Tf ${num(width * 100)} Tz 1 0 0 1 ${num(left * PT)} ${num(y)} Tm <${codes}> Tj 100 Tz`;
          left += (codes.length / 2) * width * size;
          return show;
        })
        .join('\n');
    })
    .join('\n');
}

async function addLinks(pdf: PdfWriter, page: HTMLElement, height: number): Promise<string> {
  const origin = page.getBoundingClientRect();
  const ids = [...page.querySelectorAll<HTMLAnchorElement>('a[href]')].flatMap((a) =>
    [...a.getClientRects()].map((r) => {
      const box = [r.left - origin.left, r.bottom - origin.top, r.right - origin.left, r.top - origin.top].map((n, i) => num(i % 2 ? height - n * PT : n * PT));
      return pdf.add(`<< /Type /Annot /Subtype /Link /Rect [${box.join(' ')}] /Border [0 0 0] /A << /S /URI /URI ${uriString(a.href)} >> >>`);
    }),
  );
  return ids.map((id) => `${id} 0 R`).join(' ');
}

/**
 * Build a PDF of the pages inside `root` (the unscaled print copy).
 * `onProgress` gets the page being drawn.
 */
export async function buildPdf(root: HTMLElement, title: string, onProgress?: (page: number, total: number) => void): Promise<Blob> {
  await document.fonts?.ready;
  const pdf = new PdfWriter();
  const fonts = new FontSet(pdf);
  const tree = pdf.reserve();
  const resources = pdf.reserve();
  const images: string[] = [];
  const opacities = new Map<number, string>();
  const pageIds: number[] = [];

  const picture = async (p: Picture, see: boolean): Promise<string> => {
    const added = await addPicture(pdf, p, see);
    if (!added) return '';
    images.push(`/I${added.id} ${added.id} 0 R`);
    return `q ${added.place} /I${added.id} Do Q`;
  };
  const opacity = (a: number): string => {
    let name = opacities.get(a);
    if (!name) opacities.set(a, (name = `A${opacities.size + 1}`));
    return `/${name} gs`;
  };

  // The print copy is hidden off screen; it must be visible to be drawn, and
  // its words invisible while the picture behind them is taken.
  const previous = root.style.visibility;
  root.style.visibility = 'visible';
  root.classList.add('rg-textless');
  try {
    const pages = [...root.querySelectorAll<HTMLElement>('.rg-page')];
    for (let i = 0; i < pages.length; i++) {
      onProgress?.(i + 1, pages.length);
      const page = pages[i];
      const { width, height } = page.getBoundingClientRect();
      const backdrop = await domToCanvas(page, { scale: SCALE, backgroundColor: '#ffffff', font: false });
      // The page is drawn with y measured from its top edge.
      const content = [await picture({ canvas: backdrop, left: 0, top: 0, width, height }, false)];

      for (const line of readLines(page)) {
        const y = -line.baseline * PT;
        const font = line.hidden ? null : await fonts.get(line.style.family, line.style.weight);
        const [r, g, b, a] = readColor(line.style.color);
        // Runs of words that are drawn the same way.
        const runs: { covered: boolean; words: Word[] }[] = [];
        for (const word of line.words) {
          const covered = !!font?.covers(word.text);
          const last = runs[runs.length - 1];
          if (last?.covered === covered) last.words.push(word);
          else runs.push({ covered, words: [word] });
        }
        for (const { covered, words } of runs) {
          if (covered) content.push(`q ${opacity(a)} ${num(r)} ${num(g)} ${num(b)} rg BT ${showWords(words, line, font!, y)} ET Q`);
          else {
            if (!line.hidden) content.push(await picture(drawWords(words, line), true));
            content.push(`q BT 3 Tr ${hideWords(words, line, fonts, y)} ET Q`);
          }
        }
      }

      const h = height * PT;
      const stream = await pdf.addStream(`1 0 0 1 0 ${num(h)} cm\n${content.filter(Boolean).join('\n')}`);
      const links = await addLinks(pdf, page, h);
      pageIds.push(
        pdf.add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${num(width * PT)} ${num(h)}] /Resources ${resources} 0 R /Contents ${stream} 0 R /Annots [${links}] >>`),
      );
    }
  } finally {
    root.classList.remove('rg-textless');
    root.style.visibility = previous;
  }

  const fontList = await fonts.write();
  const states = [...opacities].map(([a, name]) => `/${name} << /ca ${num(a)} >>`).join(' ');
  pdf.add(`<< /Font << ${fontList} >> /XObject << ${images.join(' ')} >> /ExtGState << ${states} >> >>`, resources);
  pdf.add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`, tree);
  const catalog = pdf.add(`<< /Type /Catalog /Pages ${tree} 0 R /ViewerPreferences << /DisplayDocTitle true >> >>`);
  const info = pdf.add(`<< /Title ${textString(title)} /Creator ${textString('Resume Builder')} >>`);
  return pdf.finish(catalog, info);
}

// Reads the rendered resume's words, with where and how each one is drawn.

export interface Word {
  text: string;
  left: number;
  width: number;
}

export interface TextStyle {
  family: string;
  weight: number;
  /** In px. */
  size: number;
  letterSpacing: number;
  /** CSS font shorthand, for drawing on a canvas. */
  css: string;
  /** Computed CSS color. */
  color: string;
}

/** Words on one line with the same style. Positions are px from the page's top left. */
export interface Line {
  words: Word[];
  top: number;
  height: number;
  baseline: number;
  style: TextStyle;
  /** Drawn in the page's picture already (footers), so only needs to be readable. */
  hidden: boolean;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** The letters of a text as people see them, keeping accents and joined emoji whole. */
export const lettersOf = (text: string): string[] => [...graphemes.segment(text)].map((s) => s.segment);

function transform(text: string, how: string): string {
  if (how === 'uppercase') return text.toUpperCase();
  if (how === 'lowercase') return text.toLowerCase();
  return text;
}

const measure = document.createElement('canvas').getContext('2d')!;
const ascents = new Map<string, number>();

/** Distance from the top of a line's letters to its baseline, in px. */
function ascentOf(css: string): number {
  let ascent = ascents.get(css);
  if (ascent === undefined) {
    measure.font = css;
    // Browsers round it to whole pixels when they lay out text.
    ascent = Math.round(measure.measureText('x').fontBoundingBoxAscent);
    ascents.set(css, ascent);
  }
  return ascent;
}

/** Pieces of a word per visual line: one, unless it was broken to fit. */
function pieces(range: Range, node: Text, start: number, text: string): { text: string; rect: DOMRect }[] {
  range.setStart(node, start);
  range.setEnd(node, start + text.length);
  if (range.getClientRects().length <= 1) return [{ text, rect: range.getBoundingClientRect() }];
  const out: { text: string; rect: DOMRect }[] = [];
  let at = start;
  for (const letter of lettersOf(text)) {
    range.setStart(node, at);
    range.setEnd(node, (at += letter.length));
    const rect = range.getBoundingClientRect();
    const last = out[out.length - 1];
    if (last && Math.abs(last.rect.top - rect.top) < 2) {
      const left = Math.min(last.rect.left, rect.left);
      last.text += letter;
      last.rect = new DOMRect(left, last.rect.top, Math.max(last.rect.right, rect.right) - left, last.rect.height);
    } else out.push({ text: letter, rect });
  }
  return out;
}

/** A list item's bullet, which resume.css draws before it, level with its first line. */
function bulletOf(item: HTMLElement, first: Line, origin: DOMRect): Line {
  const s = getComputedStyle(item, '::before');
  const left = item.getBoundingClientRect().left - origin.left + parseFloat(s.left);
  return { ...first, words: [{ text: '•', left, width: parseFloat(s.width) }], style: { ...first.style, color: s.color } };
}

/** Every line of text on a page, in reading order (the order of the markup). */
export function readLines(page: HTMLElement): Line[] {
  const origin = page.getBoundingClientRect();
  const lines: Line[] = [];
  const bulleted = new Set<HTMLElement>();
  const range = document.createRange();
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !node.data.trim() || parent.closest('style, title, desc')) continue;
    const s = getComputedStyle(parent);
    const size = parseFloat(s.fontSize);
    const style: TextStyle = {
      family: s.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''),
      weight: Number(s.fontWeight) || 400,
      size,
      letterSpacing: parseFloat(s.letterSpacing) || 0,
      css: `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`,
      color: s.color,
    };
    let line: Line | null = null;
    const before = lines.length;
    for (const match of node.data.matchAll(/\S+/g)) {
      for (const { text, rect } of pieces(range, node, match.index, match[0])) {
        const top = rect.top - origin.top;
        // Nothing to draw, or cut off by the bottom of the page.
        if (!rect.width || top >= origin.height) continue;
        const word = { text: transform(text, s.textTransform), left: rect.left - origin.left, width: rect.width };
        if (line && Math.abs(line.top - top) < 2) line.words.push(word);
        else {
          line = { words: [word], top, height: rect.height, baseline: top + ascentOf(style.css), style, hidden: !!parent.closest('.rg-footer') };
          lines.push(line);
        }
      }
    }
    const item = parent.closest<HTMLElement>('.rg-bullets li');
    if (item && !bulleted.has(item) && lines.length > before) {
      bulleted.add(item);
      lines.splice(before, 0, bulletOf(item, lines[before], origin));
    }
  }
  return lines;
}

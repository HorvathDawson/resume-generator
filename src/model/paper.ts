import type { Paper } from './types';

export interface PaperSize {
  id: Paper;
  label: string;
  /** The size as people say it. */
  size: string;
  /** In millimetres. */
  width: number;
  height: number;
}

export const PAPERS: PaperSize[] = [
  { id: 'letter', label: 'Letter', size: '8.5 × 11 in', width: 215.9, height: 279.4 },
  { id: 'a4', label: 'A4', size: '21 × 29.7 cm', width: 210, height: 297 },
];

export const paperSize = (id: Paper): PaperSize => PAPERS.find((p) => p.id === id) ?? PAPERS[0];

/** A page's size in CSS pixels. */
export function pagePixels(id: Paper): { width: number; height: number } {
  const { width, height } = paperSize(id);
  return { width: (width / 25.4) * 96, height: (height / 25.4) * 96 };
}

/** The print rule that makes the browser use this paper, with no margins of its own. */
export const pageRule = (id: Paper): string => {
  const { width, height } = paperSize(id);
  return `@page { size: ${width}mm ${height}mm; margin: 0; }`;
};

/** Countries that use Letter paper; everywhere else uses A4. */
const LETTER_REGIONS = new Set(['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'CR', 'GT', 'SV', 'NI', 'PA', 'PR', 'DO']);

/** The paper to start a new resume with, from the browser's language and region. */
export function localPaper(language = typeof navigator === 'undefined' ? '' : navigator.language): Paper {
  const region = /-([A-Z]{2})\b/i.exec(language)?.[1].toUpperCase();
  return region && !LETTER_REGIONS.has(region) ? 'a4' : 'letter';
}

import type { ResumeDocument, Row, Theme } from './types';
import { DEFAULT_THEME } from './defaults';
import { getTemplate } from './templates';

export type Fit = 'tight' | 'normal' | 'airy';

const FITS: Record<Fit, { size: number; line: number; space: number; margin: number }> = {
  tight: { size: -0.75, line: -0.1, space: 0.7, margin: 0.8 },
  normal: { size: 0, line: 0, space: 1, margin: 1 },
  airy: { size: 0.75, line: 0.1, space: 1.3, margin: 1.15 },
};

const round = (n: number, step: number) => Math.round(n / step) * step;
const near = (a: number, b: number) => Math.abs(a - b) < 0.011;

type FitTheme = Pick<Theme, 'fontSize' | 'lineHeight' | 'spacing' | 'margin'>;

/** Text size and spacing for a fit, measured from what the resume's template starts with. */
export function fitTheme(templateId: string, fit: Fit): FitTheme {
  const base = getTemplate(templateId).theme;
  const f = FITS[fit];
  return {
    fontSize: (base.fontSize ?? DEFAULT_THEME.fontSize) + f.size,
    lineHeight: +round(base.lineHeight + f.line, 0.05).toFixed(2),
    spacing: +round(base.spacing * f.space, 0.05).toFixed(2),
    margin: +round(base.margin * f.margin, 0.1).toFixed(1),
  };
}

/** Which fit a theme has, or null if it was adjusted by hand. */
export function currentFit(theme: Theme): Fit | null {
  return (Object.keys(FITS) as Fit[]).find((fit) => {
    const want = fitTheme(theme.template, fit);
    return (Object.keys(want) as (keyof FitTheme)[]).every((k) => near(want[k], theme[k]));
  }) ?? null;
}

const sameShape = (a: Row, b: Row) => a.columns.length === b.columns.length && (a.columns.length === 1 || (a.split === b.split && a.shade === b.shade));

/**
 * Pull every page's content back into one run, undoing the breaks that fitting
 * it to pages made, so it can be fitted again after the text gets smaller or
 * the paper changes. A page with a different footer is one the person set up
 * by hand, so it stays separate.
 */
export function gatherPages(doc: ResumeDocument): void {
  const pages = [doc.pages[0]];
  for (const page of doc.pages.slice(1)) {
    const into = pages[pages.length - 1];
    if (page.footer !== into.footer) {
      pages.push(page);
      continue;
    }
    const last = into.rows[into.rows.length - 1];
    const [first, ...rest] = page.rows;
    if (last && first && sameShape(last, first)) last.columns = last.columns.map((col, i) => [...col, ...first.columns[i]]);
    else if (first) into.rows.push(first);
    into.rows.push(...rest);
  }
  doc.pages = pages;
  // Join the parts of a section that now follow each other.
  for (const row of doc.pages.flatMap((p) => p.rows)) {
    row.columns = row.columns.map((col) => {
      const out: typeof col = [];
      for (const p of col) {
        const prev = out[out.length - 1];
        const lineSplit = p.fromLine !== undefined;
        const continues = prev && prev.sectionId === p.sectionId && prev.to !== undefined && p.from === (lineSplit ? prev.to - 1 : prev.to) && prev.toLine === p.fromLine;
        if (!continues) {
          out.push(p);
          continue;
        }
        const joined = { ...prev };
        delete joined.to;
        delete joined.toLine;
        if (p.to !== undefined) joined.to = p.to;
        if (p.toLine !== undefined) joined.toLine = p.toLine;
        if (joined.from === 0) delete joined.from;
        out[out.length - 1] = joined;
      }
      return out;
    });
  }
}

import { describe, expect, it } from 'vitest';
import { blankDocument, newEntry, sliceSection } from '../defaults';
import { fitPages } from '../autofit';
import type { MeasuredPage } from '../autofit';
import { fileStem } from '../io';
import type { Placement, ResumeDocument } from '../types';

const LINE = 100;

/** A resume of one job with ten bullets, on pages with room for four lines. */
function longJob(): ResumeDocument {
  const doc = blankDocument();
  const jobs = doc.sections.find((s) => s.type === 'experience')!;
  if (jobs.type === 'experience') jobs.items = [newEntry({ title: 'Fitter', bullets: Array.from({ length: 10 }, (_, i) => `b${i}`) })];
  doc.pages[0].rows = [{ ...doc.pages[0].rows[0], columns: [[{ id: 'p', sectionId: jobs.id }]] }];
  return doc;
}

const shownBullets = (doc: ResumeDocument, p: Placement): string[] => {
  const section = doc.sections.find((s) => s.id === p.sectionId)!;
  const shown = sliceSection(section, p.from, p.to, p.fromLine, p.toLine);
  return shown.type === 'experience' ? shown.items.flatMap((e) => e.bullets) : [];
};

/** Lays bullets out at LINE px each, as the browser would. */
function measure(doc: ResumeDocument): MeasuredPage[] {
  return doc.pages.map((page) => ({
    id: page.id,
    start: 0,
    limit: 4 * LINE,
    placements: page.rows.flatMap((r) =>
      r.columns.flat().map((p) => {
        const lines = shownBullets(doc, p).map((_, i) => (i + 1) * LINE);
        const bottom = lines[lines.length - 1] ?? 0;
        return { id: p.id, top: 0, bottom, items: [bottom], lines: [lines] };
      }),
    ),
  }));
}

describe('fitting pages', () => {
  it('splits one job that is longer than a page, keeping every bullet once and in order', () => {
    const doc = longJob();
    let rounds = 0;
    while (fitPages(doc, measure(doc))) expect(++rounds).toBeLessThan(10);
    const perPage = doc.pages.map((page) => page.rows.flatMap((r) => r.columns.flat()).flatMap((p) => shownBullets(doc, p)));
    expect(perPage.map((b) => b.length)).toEqual([4, 4, 2]);
    expect(perPage.flat()).toEqual(Array.from({ length: 10 }, (_, i) => `b${i}`));
  });

  it('splits long text between paragraphs', () => {
    const text = { id: 't', type: 'text' as const, title: '', variant: 'plain', showTitle: false, body: 'one\n\ntwo\n\n\nthree' };
    expect(sliceSection(text, 0, 2)).toMatchObject({ body: 'one\n\ntwo' });
    expect(sliceSection(text, 2)).toMatchObject({ body: 'three' });
  });
});

describe('file names', () => {
  const named = (name: string) => {
    const doc = blankDocument();
    doc.profile.name = name;
    return fileStem(doc);
  };
  it('keeps names in any alphabet', () => {
    expect(named('Łukasz Żółć-Müller')).toBe('lukasz-zolc-muller-resume');
    expect(named('김민준')).toBe('김민준-resume');
    expect(named('Иван Петров')).toBe('иван-петров-resume');
    expect(named('***')).toBe('my-resume');
  });
});

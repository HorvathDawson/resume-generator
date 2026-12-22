import { describe, expect, it } from 'vitest';
import sample from '../../data/sample.json';
import { blankDocument } from '../defaults';
import { splitPlacement } from '../edit';
import { normalizeDocument } from '../normalize';
import { hiddenSections, moveSectionNextTo, outline, stepSection } from '../outline';
import { localPaper } from '../paper';
import { arrangeLayout } from '../templates';

const names = (doc: ReturnType<typeof blankDocument>) => outline(doc).map((g) => [g.label, ...g.sections.map((s) => s.id)]);
const column = (doc: ReturnType<typeof blankDocument>, page: number, row: number, col: number) => doc.pages[page].rows[row].columns[col].map((p) => p.sectionId);

describe('the section list', () => {
  it('lists sections in page order, by page and column, without the name and contact details', () => {
    const doc = normalizeDocument(sample);
    expect(names(doc)).toEqual([
      ['Page 1, left column', 'education', 'skills', 'languages'],
      ['Page 1, right column', 'summary', 'experience'],
      ['Page 2, left column', 'certifications', 'awards'],
      ['Page 2, right column', 'projects', 'volunteer', 'publications'],
      ['Page 2, full width', 'references'],
    ]);
  });

  it('needs no labels on a one-column, one-page resume', () => {
    expect(outline(blankDocument()).map((g) => g.label)).toEqual(['']);
  });

  it('moves a section next to another, across columns and pages', () => {
    const doc = normalizeDocument(sample);
    moveSectionNextTo(doc, 'languages', 'summary', true);
    expect(column(doc, 0, 1, 0)).toEqual(['contact', 'education', 'skills']);
    expect(column(doc, 0, 1, 1)).toEqual(['summary', 'languages', 'experience']);
    moveSectionNextTo(doc, 'references', 'projects', false);
    expect(column(doc, 1, 0, 1)).toEqual(['references', 'projects', 'volunteer', 'publications']);
  });

  it('puts a split section back together when it moves', () => {
    const doc = normalizeDocument(sample);
    const placement = doc.pages[0].rows[1].columns[1][1];
    splitPlacement(doc, placement.id, 1);
    stepSection(doc, 'experience', -1);
    expect(column(doc, 0, 1, 1)).toEqual(['experience', 'summary']);
    expect(doc.pages.flatMap((p) => p.rows.flatMap((r) => r.columns.flat())).filter((p) => p.sectionId === 'experience')).toHaveLength(1);
    expect(placement.to).toBeUndefined();
  });

  it('keeps a move when the template changes', () => {
    const doc = arrangeLayout(normalizeDocument(sample), 'classic');
    stepSection(doc, 'projects', -1);
    const order = outline(doc).flatMap((g) => g.sections.map((s) => s.id));
    expect(order.indexOf('projects')).toBeLessThan(order.indexOf('experience'));
    const again = outline(arrangeLayout(doc, 'ledger')).flatMap((g) => g.sections.map((s) => s.id));
    expect(again.indexOf('projects')).toBeLessThan(again.indexOf('experience'));
    expect(new Set(doc.sections.map((s) => s.id)).size).toBe(normalizeDocument(sample).sections.length);
  });

  it('stays put at either end, and finds sections that are not on a page', () => {
    const doc = blankDocument();
    const first = outline(doc)[0].sections[0].id;
    const before = names(doc);
    stepSection(doc, first, -1);
    expect(names(doc)).toEqual(before);
    doc.pages[0].rows[1].columns[0].pop();
    expect(hiddenSections(doc).map((s) => s.type)).toEqual(['skills']);
  });
});

describe('paper size', () => {
  it('starts with Letter where that is the norm, and A4 elsewhere', () => {
    expect(localPaper('en-CA')).toBe('letter');
    expect(localPaper('en-US')).toBe('letter');
    expect(localPaper('en')).toBe('letter');
    expect(localPaper('en-GB')).toBe('a4');
    expect(localPaper('zh-Hans-CN')).toBe('a4');
  });

  it('keeps files from before there was a choice on A4', () => {
    expect(normalizeDocument({ ...sample, paper: undefined }).paper).toBe('a4');
    expect(normalizeDocument({ ...sample, paper: 'letter' }).paper).toBe('letter');
  });
});

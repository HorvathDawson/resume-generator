import { describe, expect, it } from 'vitest';
import sample from '../../data/sample.json';
import { splitPlacement } from '../edit';
import { currentFit, fitTheme, gatherPages } from '../fit';
import { normalizeDocument } from '../normalize';
import { TEMPLATES, applyTemplate } from '../templates';

describe('fit', () => {
  it('goes from tight to airy in every template, and recognises each', () => {
    const doc = normalizeDocument(sample);
    for (const t of TEMPLATES) {
      const { theme } = applyTemplate(doc, t.id);
      for (const fit of ['tight', 'normal', 'airy'] as const) expect(currentFit({ ...theme, ...fitTheme(t.id, fit) }), `${t.id} ${fit}`).toBe(fit);
      expect(fitTheme(t.id, 'tight').fontSize).toBeLessThan(fitTheme(t.id, 'airy').fontSize);
    }
    expect(currentFit({ ...doc.theme, spacing: 2.2 })).toBeNull();
  });

  it('undoes page breaks made by fitting, including inside a section and a job', () => {
    const doc = normalizeDocument(sample);
    const before = structuredClone(doc);
    gatherPages(before);
    const experience = doc.pages[0].rows[1].columns[1][1];
    splitPlacement(doc, experience.id, 2);
    // And the second job split after its first bullet.
    experience.toLine = 1;
    const rest = doc.pages[1].rows[0].columns[1][0];
    Object.assign(rest, { from: 1, fromLine: 1 });
    gatherPages(doc);
    expect(doc.pages).toHaveLength(1);
    expect(doc.pages[0].rows).toEqual(before.pages[0].rows);
  });

  it('leaves a page with its own footer alone', () => {
    const doc = normalizeDocument(sample);
    doc.pages[1].footer = 'mountains';
    gatherPages(doc);
    expect(doc.pages).toHaveLength(2);
  });
});

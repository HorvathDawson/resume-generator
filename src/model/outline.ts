import type { ResumeDocument, Section } from './types';
import { itemCount } from './defaults';
import { findSection, joinParts, locatePlacement, pagesShowing, sectionParts, takePlacement } from './edit';

// The resume as one list: every section in the order it's read on the page.
// This is what the Write tab shows, and what dragging in it changes.

export interface OutlineGroup {
  /** Where these sections are, or "" when there is only one place they could be. */
  label: string;
  sections: Section[];
}

/** Name and contact sections are edited under "Your details", so the list leaves them out. */
export const isDetails = (s: Section) => s.type === 'header' || s.type === 'contact';

/** The sections on the page, grouped by page and column. A section split over pages is listed once, where it starts. */
export function outline(doc: ResumeDocument): OutlineGroup[] {
  const groups: OutlineGroup[] = [];
  const seen = new Set<string>();
  const columns = doc.pages.some((p) => p.rows.some((r) => r.columns.length === 2));
  doc.pages.forEach((page, pi) => {
    for (const row of page.rows) {
      row.columns.forEach((col, ci) => {
        const sections: Section[] = [];
        for (const p of col) {
          const s = findSection(doc, p.sectionId);
          if (!s || isDetails(s) || seen.has(s.id)) continue;
          seen.add(s.id);
          sections.push(s);
        }
        if (!sections.length) return;
        const place = columns ? (row.columns.length === 1 ? 'full width' : ci === 0 ? 'left column' : 'right column') : '';
        const label = [doc.pages.length > 1 ? `Page ${pi + 1}` : '', place].filter(Boolean).join(', ');
        const text = label.charAt(0).toUpperCase() + label.slice(1);
        const last = groups[groups.length - 1];
        if (last?.label === text) last.sections.push(...sections);
        else groups.push({ label: text, sections });
      });
    }
  });
  return groups;
}

/** Sections that aren't on any page, so don't show in the resume. */
export const hiddenSections = (doc: ResumeDocument): Section[] => doc.sections.filter((s) => pagesShowing(doc, s.id).length === 0);

/**
 * Keep `doc.sections` in the order its column shows them. Templates arrange
 * sections by that order, so a move made here survives changing template.
 */
function matchColumnOrder(doc: ResumeDocument, placementId: string): void {
  const loc = locatePlacement(doc, placementId);
  if (!loc) return;
  const wanted = [...new Set(doc.pages[loc.page].rows[loc.row].columns[loc.col].map((p) => p.sectionId))];
  const slots = doc.sections.flatMap((s, i) => (wanted.includes(s.id) ? [i] : []));
  const ordered = wanted.map((id) => findSection(doc, id)).filter((s): s is Section => !!s);
  slots.forEach((slot, i) => void (doc.sections[slot] = ordered[i]));
}

/** Move a section to just before or after another one. A split section is put back together first. */
export function moveSectionNextTo(doc: ResumeDocument, sectionId: string, targetId: string, after: boolean): void {
  if (sectionId === targetId) return;
  const section = findSection(doc, sectionId);
  const target = findSection(doc, targetId);
  if (!section || !target) return;
  const own = sectionParts(doc, sectionId, itemCount(section))[0];
  const parts = sectionParts(doc, targetId, itemCount(target));
  const beside = after ? parts[parts.length - 1] : parts[0];
  if (!own || !beside) return;
  joinParts(doc, own.placementId);
  const moved = takePlacement(doc, own.placementId);
  const loc = locatePlacement(doc, beside.placementId);
  if (!moved || !loc) return;
  doc.pages[loc.page].rows[loc.row].columns[loc.col].splice(loc.index + (after ? 1 : 0), 0, moved);
  matchColumnOrder(doc, moved.id);
}

/** Move a section one place up or down the list. */
export function stepSection(doc: ResumeDocument, sectionId: string, delta: -1 | 1): void {
  const list = outline(doc).flatMap((g) => g.sections);
  const i = list.findIndex((s) => s.id === sectionId);
  const target = list[i + delta];
  if (i >= 0 && target) moveSectionNextTo(doc, sectionId, target.id, delta > 0);
}

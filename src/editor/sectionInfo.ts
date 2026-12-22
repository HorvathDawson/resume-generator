import type { Section } from '../model/types';
import { SECTION_TYPE_LABELS } from '../model/variants';

// What the Write tab calls things. Jobs, projects and certificates are all
// "entries" in a resume file; the form words itself after the section's heading.

export interface EntryWords {
  one: string;
  many: string;
  title: string;
  subtitle: string;
  bullets: string;
  note: string;
  titleHint: string;
}

const JOB: EntryWords = { one: 'job', many: 'jobs', title: 'Job title', subtitle: 'Company', bullets: 'What you did', note: 'Extra line', titleHint: 'Controls Technologist' };
const PROJECT: EntryWords = { one: 'project', many: 'projects', title: 'Project', subtitle: 'What kind, or who for', bullets: 'What you did', note: 'Extra line', titleHint: 'Trail-bridge load monitor' };
const SCHOOL: EntryWords = { one: 'school', many: 'schools', title: 'Degree or program', subtitle: 'School', bullets: 'Details', note: 'Grades or honors', titleHint: 'B.Sc. Computer Science' };
const ENTRY: EntryWords = { one: 'entry', many: 'entries', title: 'Title', subtitle: 'Organization', bullets: 'Details', note: 'Extra line', titleHint: '' };

export function entryWords(section: Section): EntryWords {
  if (section.type === 'education') return SCHOOL;
  if (/project/i.test(section.title) && !/experience/i.test(section.title)) return PROJECT;
  if (/volunteer/i.test(section.title)) return { ...ENTRY, title: 'Role', bullets: 'What you did' };
  if (/experience|work|employ|career|job/i.test(section.title)) return JOB;
  return ENTRY;
}

export const sectionName = (section: Section): string => section.title.trim() || SECTION_TYPE_LABELS[section.type];

export interface SectionItem {
  id: string;
  label: string;
  detail: string;
}

/** The parts of a section that open one at a time: jobs, schools, skill groups, references. */
export function sectionItems(section: Section): SectionItem[] {
  switch (section.type) {
    case 'experience':
    case 'education': {
      const { one } = entryWords(section);
      return section.items.map((e) => ({ id: e.id, label: e.title.trim() || `New ${one}`, detail: e.subtitle }));
    }
    case 'skills':
      return section.groups.map((g) => ({ id: g.id, label: g.name.trim() || (g.skills.length ? 'Skills' : 'New group'), detail: g.skills.join(', ') }));
    case 'references':
      return section.items.map((r) => ({ id: r.id, label: r.name.trim() || 'New reference', detail: r.organization }));
    default:
      return [];
  }
}

/** A few words about what's in a section, shown beside its name. */
export function sectionDetail(section: Section): string {
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  switch (section.type) {
    case 'experience':
    case 'education': {
      const words = entryWords(section);
      return count(section.items.length, words.one, words.many);
    }
    case 'skills':
      return count(section.groups.length, 'group');
    case 'references':
      return section.items.length ? count(section.items.length, 'reference') : '';
    case 'list':
      return count(section.items.filter((t) => t.trim()).length, 'line');
    case 'spacer':
      return `${section.height.toFixed(1)} cm`;
    default:
      return '';
  }
}

/** The item to open along with a section: the first one, or none when there are several to choose from on a phone. */
export function itemToOpen(section: Section | undefined, phone: boolean): string | null {
  const items = section ? sectionItems(section) : [];
  return items.length === 1 || (items.length && !phone) ? items[0].id : null;
}

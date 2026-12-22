import type {
  Entry,
  Page,
  Placement,
  Profile,
  Reference,
  ResumeDocument,
  Row,
  Section,
  SectionType,
  SkillGroup,
  Theme,
} from './types';
import { SCHEMA_ID, SCHEMA_VERSION } from './types';
import { localPaper } from './paper';
import { defaultVariant } from './variants';

export function uid(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function emptyProfile(): Profile {
  return { name: '', headline: '', email: '', phone: '', location: '', website: '', linkedin: '', github: '' };
}

export function newEntry(fields: Partial<Entry> = {}): Entry {
  return {
    id: uid('item'),
    title: '',
    subtitle: '',
    location: '',
    dates: '',
    note: '',
    description: '',
    bullets: [],
    tags: [],
    url: '',
    ...fields,
  };
}

export function newSkillGroup(fields: Partial<SkillGroup> = {}): SkillGroup {
  return { id: uid('group'), name: '', skills: [], ...fields };
}

export function newReference(fields: Partial<Reference> = {}): Reference {
  return { id: uid('ref'), name: '', role: '', organization: '', email: '', phone: '', note: '', ...fields };
}

const DEFAULT_TITLES: Record<SectionType, string> = {
  header: 'Name',
  contact: 'Contact',
  text: 'Summary',
  experience: 'Experience',
  education: 'Education',
  skills: 'Skills',
  list: 'Certifications',
  references: 'References',
  spacer: 'Blank space',
};

/** The fields every section shares, with defaults for a new section. */
export function sectionBase(type: SectionType, title = DEFAULT_TITLES[type]) {
  return {
    id: uid(type),
    title,
    variant: defaultVariant(type),
    showTitle: type !== 'header' && type !== 'contact' && type !== 'spacer',
  };
}

/** A new, empty section of the given type with one blank item to fill in. */
export function newSection(type: SectionType, title = DEFAULT_TITLES[type]): Section {
  const base = sectionBase(type, title);
  switch (type) {
    case 'header':
    case 'contact':
      return { ...base, type };
    case 'text':
      return { ...base, type, body: '' };
    case 'experience':
    case 'education':
      return { ...base, type, items: [newEntry()] };
    case 'skills':
      return { ...base, type, groups: [newSkillGroup()] };
    case 'list':
      return { ...base, type, items: [] };
    case 'references':
      return { ...base, type, items: [], emptyText: 'Available upon request.' };
    case 'spacer':
      return { ...base, type, height: 0.5 };
  }
}

export function newPlacement(sectionId: string): Placement {
  return { id: uid('place'), sectionId };
}

export function newRow(columnCount: 1 | 2 = 1, split = 32): Row {
  return {
    id: uid('row'),
    columns: columnCount === 1 ? [[]] : [[], []],
    split,
    shade: 'none',
  };
}

export function newPage(): Page {
  return { id: uid('page'), rows: [newRow(1)], footer: 'none' };
}

export const DEFAULT_THEME: Theme = {
  template: 'sidebar',
  font: 'Inter',
  headingFont: 'Inter',
  fontSize: 9.5,
  lineHeight: 1.4,
  spacing: 1,
  headingStyle: 'underline',
  accent: '#2c5aa0',
  text: '#1f2937',
  muted: '#6b7280',
  shade: '#f1f5f9',
  shadeText: '#1f2937',
  shadeAccent: '#2c5aa0',
  margin: 1.2,
  columnGap: 0.7,
  customFooter: null,
};

/** A blank resume with a sensible starting structure. */
export function blankDocument(): ResumeDocument {
  const header = newSection('header');
  const contact = newSection('contact');
  const summary = newSection('text');
  const experience = newSection('experience');
  const education = newSection('education');
  const skills = newSection('skills');
  const sections = [header, contact, summary, experience, education, skills];
  const top = newRow(1);
  top.columns[0] = [newPlacement(header.id), newPlacement(contact.id), newPlacement(summary.id)];
  const body = newRow(1);
  body.columns[0] = [newPlacement(experience.id), newPlacement(education.id), newPlacement(skills.id)];
  return {
    schema: SCHEMA_ID,
    version: SCHEMA_VERSION,
    id: uid('resume'),
    title: 'My resume',
    updatedAt: new Date().toISOString(),
    meta: { basedOn: '', target: '', notes: '' },
    paper: localPaper(),
    profile: emptyProfile(),
    sections: sections.map((s) => (s.type === 'contact' ? { ...s, variant: 'inline' } : s)),
    pages: [{ id: uid('page'), rows: [top, body], footer: 'none' }],
    theme: { ...DEFAULT_THEME, template: 'classic' },
  };
}

/** The paragraphs of a text section: blocks separated by blank lines. */
export const paragraphs = (text: string): string[] => text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);

/** How many items a section has (what `from`/`to` slice). */
export function itemCount(section: Section): number {
  switch (section.type) {
    case 'experience':
    case 'education':
    case 'list':
    case 'references':
      return section.items.length;
    case 'skills':
      return section.groups.length;
    case 'text':
      return paragraphs(section.body).length;
    default:
      return 0;
  }
}

/** Keep only items [from, to) of a section, and part of the bullets of the first and last (see Placement). */
export function sliceSection(section: Section, from = 0, to?: number, fromLine = 0, toLine?: number): Section {
  const cut = <T,>(list: T[]) => list.slice(from, to);
  switch (section.type) {
    case 'experience':
    case 'education': {
      const items = cut(section.items);
      const bullets = (e: Entry) => e.bullets.filter((b) => b.trim());
      const last = items.length - 1;
      // The end first: when both cuts fall in one item, they count from its full list.
      if (toLine !== undefined && items[last]) items[last] = { ...items[last], bullets: bullets(items[last]).slice(0, toLine), tags: [] };
      if (fromLine && items[0]) {
        const e = items[0];
        items[0] = { ...e, title: e.title && `${e.title} (continued)`, note: '', description: '', bullets: bullets(e).slice(fromLine) };
      }
      return { ...section, items };
    }
    case 'text':
      return { ...section, body: cut(paragraphs(section.body)).join('\n\n') };
    case 'list':
      return { ...section, items: cut(section.items) };
    case 'references':
      return { ...section, items: cut(section.items) };
    case 'skills':
      return { ...section, groups: cut(section.groups) };
    default:
      return section;
  }
}

/** A short name for each item of a section (job title, skill group, ...), for menus. */
export function itemLabels(section: Section): string[] {
  switch (section.type) {
    case 'experience':
    case 'education':
      return section.items.map((e, i) => [e.title, e.subtitle].filter(Boolean).join(', ') || `Item ${i + 1}`);
    case 'skills':
      return section.groups.map((g, i) => g.name || g.skills.slice(0, 3).join(', ') || `Group ${i + 1}`);
    case 'list':
      return section.items.map((t, i) => t || `Line ${i + 1}`);
    case 'references':
      return section.items.map((r, i) => r.name || `Reference ${i + 1}`);
    case 'text':
      return paragraphs(section.body);
    default:
      return [];
  }
}

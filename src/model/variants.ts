import type { FooterType, HeadingStyle, SectionType } from './types';

export interface Option<T extends string = string> {
  id: T;
  label: string;
}

/** Style variants each section type can render with. The first is the default. */
export const SECTION_VARIANTS: Record<SectionType, Option[]> = {
  header: [
    { id: 'left', label: 'Left aligned' },
    { id: 'centered', label: 'Centered' },
    { id: 'rule', label: 'With accent rule' },
    { id: 'caps', label: 'Spaced capitals' },
    { id: 'banner', label: 'Color banner' },
    { id: 'large', label: 'Extra large' },
  ],
  contact: [
    { id: 'stacked', label: 'Stacked with icons' },
    { id: 'inline', label: 'One line' },
    { id: 'centered', label: 'One line, centered' },
    { id: 'grid', label: 'Two-column grid' },
    { id: 'pills', label: 'Pills' },
  ],
  text: [
    { id: 'plain', label: 'Plain' },
    { id: 'lead', label: 'Larger lead text' },
    { id: 'accent', label: 'Accent bar' },
    { id: 'callout', label: 'Tinted box' },
  ],
  experience: [
    { id: 'standard', label: 'Standard' },
    { id: 'compact', label: 'Compact' },
    { id: 'dates-left', label: 'Dates in left margin' },
    { id: 'timeline', label: 'Timeline' },
    { id: 'cards', label: 'Cards' },
    { id: 'stacked', label: 'Stacked (narrow columns)' },
  ],
  education: [
    { id: 'standard', label: 'Standard' },
    { id: 'compact', label: 'Compact' },
    { id: 'dates-left', label: 'Dates in left margin' },
    { id: 'timeline', label: 'Timeline' },
    { id: 'cards', label: 'Cards' },
    { id: 'stacked', label: 'Stacked (narrow columns)' },
  ],
  skills: [
    { id: 'tags', label: 'Tags' },
    { id: 'outline', label: 'Outlined tags' },
    { id: 'lines', label: 'Comma lists' },
    { id: 'dots', label: 'Dot separated' },
    { id: 'grid', label: 'Two-column grid' },
  ],
  list: [
    { id: 'bullets', label: 'Bullets' },
    { id: 'columns', label: 'Bullets, two columns' },
    { id: 'plain', label: 'Plain lines' },
    { id: 'inline', label: 'Inline' },
    { id: 'tags', label: 'Tags' },
  ],
  references: [
    { id: 'grid', label: 'Grid' },
    { id: 'list', label: 'List' },
    { id: 'cards', label: 'Cards' },
  ],
  spacer: [{ id: 'default', label: 'Blank space' }],
};

export function defaultVariant(type: SectionType): string {
  return SECTION_VARIANTS[type][0].id;
}

export function isValidVariant(type: SectionType, variant: unknown): variant is string {
  return SECTION_VARIANTS[type].some((v) => v.id === variant);
}

export const SECTION_TYPE_LABELS: Record<SectionType, string> = {
  header: 'Name & headline',
  contact: 'Contact details',
  text: 'Text / summary',
  experience: 'Experience & projects',
  education: 'Education',
  skills: 'Skills',
  list: 'Simple list',
  references: 'References',
  spacer: 'Blank space',
};

export const HEADING_STYLES: Option<HeadingStyle>[] = [
  { id: 'underline', label: 'Underline' },
  { id: 'bar', label: 'Side bar' },
  { id: 'caps', label: 'Small caps' },
  { id: 'boxed', label: 'Tinted box' },
  { id: 'plain', label: 'Plain' },
  { id: 'margin', label: 'In the left margin' },
  { id: 'topline', label: 'Heavy line above' },
  { id: 'ruled', label: 'Capitals, full line' },
];

export const FOOTERS: Option<FooterType>[] = [
  { id: 'none', label: 'None' },
  { id: 'minimal', label: 'Dot' },
  { id: 'modern', label: 'Fading line' },
  { id: 'default', label: 'Angled shapes' },
  { id: 'mountains', label: 'Mountains' },
  { id: 'paraglider', label: 'Ridgeline and paraglider' },
  { id: 'diver', label: 'Seabed and diver' },
  { id: 'fish', label: 'Fish' },
  { id: 'salmon', label: 'Salmon' },
  { id: 'custom', label: 'Your own image' },
];

/** Height reserved at the bottom of the page for each footer, in cm. */
export const FOOTER_HEIGHT: Record<FooterType, number> = {
  none: 0,
  minimal: 0.8,
  modern: 0.8,
  default: 1.6,
  mountains: 1.6,
  paraglider: 1.6,
  diver: 1.6,
  fish: 1.6,
  salmon: 1.6,
  custom: 1.6, // the image's own height is used instead, see footerHeight()
};

/** Height in cm reserved for a page's footer. */
export function footerHeight(type: FooterType, custom: { height: number } | null): number {
  if (type === 'custom') return custom ? custom.height : 0;
  return FOOTER_HEIGHT[type];
}

export interface FontOption {
  id: string;
  label: string;
  /** Font family that is loaded, which is also its name on Google Fonts. */
  family: string;
  /** Fonts to use until it loads, or for letters it doesn't have. */
  fallback: string;
  /** Files in public/fonts, as `<file>-<weight>.woff`. Rebuild with scripts/build-fonts.py after changing these. */
  file: string;
  weights: number[];
}

export const FONTS: FontOption[] = [
  { id: 'Inter', label: 'Inter', family: 'Inter', fallback: 'system-ui, sans-serif', file: 'inter', weights: [400, 500, 600, 700] },
  { id: 'Roboto', label: 'Roboto', family: 'Roboto', fallback: 'Arial, sans-serif', file: 'roboto', weights: [400, 500, 700] },
  { id: 'Lato', label: 'Lato', family: 'Lato', fallback: 'Arial, sans-serif', file: 'lato', weights: [400, 700] },
  { id: 'Open Sans', label: 'Open Sans', family: 'Open Sans', fallback: 'Arial, sans-serif', file: 'open-sans', weights: [400, 600, 700] },
  { id: 'Source Sans 3', label: 'Source Sans', family: 'Source Sans 3', fallback: 'Arial, sans-serif', file: 'source-sans-3', weights: [400, 600, 700] },
  { id: 'Work Sans', label: 'Work Sans', family: 'Work Sans', fallback: 'Arial, sans-serif', file: 'work-sans', weights: [400, 500, 600, 700] },
  { id: 'Poppins', label: 'Poppins', family: 'Poppins', fallback: 'Arial, sans-serif', file: 'poppins', weights: [400, 500, 600, 700] },
  { id: 'Merriweather', label: 'Merriweather', family: 'Merriweather', fallback: 'Georgia, serif', file: 'merriweather', weights: [400, 700] },
  { id: 'Source Serif 4', label: 'Source Serif', family: 'Source Serif 4', fallback: 'Georgia, serif', file: 'source-serif-4', weights: [400, 600, 700] },
  { id: 'EB Garamond', label: 'EB Garamond', family: 'EB Garamond', fallback: 'Garamond, serif', file: 'eb-garamond', weights: [400, 500, 600, 700] },
  // Free fonts with the same letter widths as Arial and Georgia, so they look and fit the same.
  { id: 'Arial', label: 'Arial', family: 'Arimo', fallback: 'Arial, Helvetica, sans-serif', file: 'arimo', weights: [400, 700] },
  { id: 'Georgia', label: 'Georgia', family: 'Gelasio', fallback: 'Georgia, serif', file: 'gelasio', weights: [400, 700] },
];

export function fontStack(id: string): string {
  const font = FONTS.find((f) => f.id === id);
  return font ? `'${font.family}', ${font.fallback}` : `'${id}', sans-serif`;
}

/** Google Fonts stylesheet URL for the given font ids, or null if none need loading. For exported web pages, which can't use the app's own files. */
export function googleFontsUrl(ids: string[]): string | null {
  const families = FONTS.filter((f) => ids.includes(f.id)).map((f) => `family=${f.family.replaceAll(' ', '+')}:wght@${f.weights.join(';')}`);
  return families.length ? `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap` : null;
}

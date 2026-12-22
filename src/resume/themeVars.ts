import type { CSSProperties } from 'react';
import type { ResumeDocument, Theme } from '../model/types';
import { paperSize } from '../model/paper';
import { fontStack } from '../model/variants';

/** Theme as CSS custom properties that drive every resume style. */
function themeVars(theme: Theme): CSSProperties {
  return {
    '--rg-font': fontStack(theme.font),
    '--rg-heading-font': fontStack(theme.headingFont),
    '--rg-fs': `${theme.fontSize}pt`,
    '--rg-lh': String(theme.lineHeight),
    '--rg-space': String(theme.spacing),
    '--rg-accent': theme.accent,
    '--rg-text': theme.text,
    '--rg-muted': theme.muted,
    '--rg-shade': theme.shade,
    '--rg-shade-text': theme.shadeText,
    '--rg-shade-accent': theme.shadeAccent,
    '--rg-m': `${theme.margin}cm`,
    '--rg-gap': `${theme.columnGap}cm`,
  } as CSSProperties;
}

/** Everything a `.rg-doc` element needs to draw this resume: its theme and paper size. */
export function docVars(doc: Pick<ResumeDocument, 'theme' | 'paper'>): CSSProperties {
  const { width, height } = paperSize(doc.paper);
  return { ...themeVars(doc.theme), '--rg-page-w': `${width}mm`, '--rg-page-h': `${height}mm` } as CSSProperties;
}

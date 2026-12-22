import { FONTS } from '../model/variants';

// The resume fonts are served with the app (public/fonts, made by
// scripts/build-fonts.py), so the preview works offline and the PDF export can
// embed exactly the letters the preview shows.

const url = (file: string, weight: number) => `./fonts/${file}-${weight}.woff`;

/** The file for a font family and weight, picking the nearest weight like browsers do; null if it isn't ours. */
export function fontFile(family: string, weight: number): string | null {
  const font = FONTS.find((f) => f.family === family);
  if (!font) return null;
  const at = font.weights;
  // Above 500 look heavier first; at 500 and below look lighter first (CSS Fonts, font matching).
  const heavier = at.filter((w) => w >= weight);
  const lighter = at.filter((w) => w <= weight);
  const nearest = weight > 500 ? (heavier[0] ?? lighter[lighter.length - 1]) : (lighter[lighter.length - 1] ?? heavier[0]);
  return url(font.file, nearest);
}

/** Tell the browser where the fonts are. Only the ones a resume uses are downloaded. */
export function installFonts(): void {
  const style = document.createElement('style');
  style.textContent = FONTS.flatMap((f) =>
    f.weights.map((w) => `@font-face { font-family: '${f.family}'; font-weight: ${w}; font-display: swap; src: url('${url(f.file, w)}') format('woff'); }`),
  ).join('\n');
  document.head.appendChild(style);
}

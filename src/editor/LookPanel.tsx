import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ResumeDocument, Theme } from '../model/types';
import { setAccent } from '../model/edit';
import { currentFit, fitTheme, gatherPages } from '../model/fit';
import type { Fit } from '../model/fit';
import { PAPERS, pagePixels } from '../model/paper';
import { TEMPLATES, applyTemplate, arrangeLayout, getTemplate } from '../model/templates';
import { FONTS } from '../model/variants';
import { PageView } from '../resume/ResumeView';
import { docVars } from '../resume/themeVars';
import type { Updater } from '../hooks/useHistory';
import { Checkbox, Segmented } from './fields';
import { LayoutPanel } from './LayoutPanel';
import { FineTune, FooterSettings } from './settings';

/** The settings most people never need, each behind its own row. */
export type LookExtra = 'arrange' | 'fine' | 'footer' | 'match';

interface Props {
  doc: ResumeDocument;
  update: (fn: Updater, key?: string) => void;
  /** Like `update`, then moves anything that no longer fits a page to the next. */
  reflow: (fn: Updater) => void;
  notify: (message: string, undoable?: boolean) => void;
  onEditSection: (id: string) => void;
  extra: LookExtra | null;
  setExtra: (e: LookExtra | null) => void;
  /** Other resumes in the library, whose design can be copied onto this one. */
  others: { path: string; title: string }[];
  onCopyDesign: (path: string) => void;
  /** The paper size is in the top bar on a computer, and here on a phone. */
  phone: boolean;
}

const COLORS = ['#14584a', '#1d4e89', '#5b3a8c', '#9f1d35', '#8a3b12', '#1f2937'];
const FITS: { id: Fit; label: string }[] = [
  { id: 'tight', label: 'Tight' },
  { id: 'normal', label: 'Normal' },
  { id: 'airy', label: 'Airy' },
];
/** Shown before "See all": four that look nothing like each other. */
const FIRST = ['ledger', 'poster', 'sidebar', 'one-page'];

export function LookPanel({ doc, update, reflow, notify, onEditSection, extra, setExtra, others, onCopyDesign, phone }: Props) {
  const t = doc.theme;
  const [all, setAll] = useState(false);
  const [keepLayout, setKeepLayout] = useState(false);
  // The template in use comes first, unless it's already among the first few. Fixed while the panel is open, so cards don't jump about.
  const [first] = useState(() => (FIRST.includes(t.template) || !TEMPLATES.some((x) => x.id === t.template) ? FIRST : [t.template, ...FIRST.slice(0, 3)]));
  const shown = all ? TEMPLATES : first.map(getTemplate);

  const pick = (id: string, keep: boolean) => {
    reflow((d) => (keep ? applyTemplate(d, id) : arrangeLayout(d, id)));
    notify(`Changed to the ${getTemplate(id).name} template.`, true);
  };

  const setFont = (key: 'font' | 'headingFont', v: string) =>
    reflow((d) => {
      // One font for everything stays one font.
      if (key === 'font' && d.theme.headingFont === d.theme.font) d.theme.headingFont = v;
      d.theme[key] = v;
    });
  const accents = [...new Set([getTemplate(t.template).theme.accent, ...COLORS])].slice(0, 7);
  const custom = !accents.includes(t.accent);

  return (
    <div className="look">
      <h2 className="look-title">Template</h2>
      <TemplateGrid doc={doc} ids={shown.map((x) => x.id)} keepLayout={keepLayout} onPick={(id) => pick(id, keepLayout)} />
      <div className="look-under">
        <button type="button" className="link-btn" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `See all ${TEMPLATES.length}`}
        </button>
        <Checkbox label="Keep my columns and order" checked={keepLayout} onChange={setKeepLayout} />
      </div>

      <div className="look-rows">
        <span className="look-label" id="look-color">Color</span>
        <div className="look-colors" role="group" aria-labelledby="look-color">
          {accents.map((c) => (
            <button key={c} type="button" className={`look-color${c === t.accent ? ' is-active' : ''}`} style={{ background: c }} aria-label={`Use ${c}`} aria-pressed={c === t.accent} onClick={() => update((d) => setAccent(d, c))} />
          ))}
          <label className={`look-color look-color--custom${custom ? ' is-active' : ''}`} style={custom ? { background: t.accent } : undefined} title="Pick any color">
            <input type="color" value={t.accent} aria-label="Pick any color" onChange={(e) => update((d) => setAccent(d, e.target.value), 'theme.accent')} />
          </label>
        </div>

        <label className="look-label" htmlFor="look-font">Font</label>
        <FontSelect id="look-font" value={t.font} onChange={(v) => setFont('font', v)} />
        {t.headingFont !== t.font && (
          <>
            <label className="look-label" htmlFor="look-heading-font">Headings</label>
            <FontSelect id="look-heading-font" value={t.headingFont} onChange={(v) => setFont('headingFont', v)} />
          </>
        )}

        <span className="look-label">Fit</span>
        <Segmented<Fit | ''>
          label="Fit"
          value={currentFit(t) ?? ''}
          options={FITS}
          onChange={(fit) =>
            fit &&
            reflow((d) => {
              Object.assign(d.theme, fitTheme(d.theme.template, fit) satisfies Partial<Theme>);
              gatherPages(d);
            })
          }
        />

        {phone && (
          <>
            <span className="look-label">Paper</span>
            <Segmented
              label="Paper"
              value={doc.paper}
              options={PAPERS}
              onChange={(v) =>
                reflow((d) => {
                  d.paper = v;
                  gatherPages(d);
                })
              }
            />
          </>
        )}
      </div>

      <h2 className="look-title">More settings</h2>
      <div className="outline">
        <Extra id="arrange" title="Columns and pages" detail="Move things around by hand" open={extra} setOpen={setExtra}>
          <LayoutPanel
            doc={doc}
            update={update}
            onEditSection={onEditSection}
            onRearrange={() => {
              reflow((d) => arrangeLayout(d, d.theme.template));
              notify(`Rearranged using the ${getTemplate(t.template).name} layout.`, true);
            }}
          />
        </Extra>
        <Extra id="fine" title="Text, colors and margins" detail="Every size and color" open={extra} setOpen={setExtra}>
          <FineTune doc={doc} update={update} />
        </Extra>
        <Extra id="footer" title="Footer" detail="A drawing along the bottom" open={extra} setOpen={setExtra}>
          <FooterSettings doc={doc} update={update} />
        </Extra>
        {others.length > 0 && (
          <Extra id="match" title="Match another resume" detail="Copy its design" open={extra} setOpen={setExtra}>
            <p className="hint">Uses its template, fonts, colors and footer. Your words stay.</p>
            <div className="copy-design">
              {others.map((o) => (
                <button key={o.path} type="button" className="btn btn--ghost btn--sm" onClick={() => onCopyDesign(o.path)}>
                  {o.title}
                </button>
              ))}
            </div>
          </Extra>
        )}
      </div>
    </div>
  );
}

function FontSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const options = FONTS.some((f) => f.id === value) ? FONTS : [...FONTS, { id: value, label: value }];
  return (
    <select id={id} className="look-select" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Each template, drawn with the person's own resume. */
function TemplateGrid({ doc, ids, keepLayout, onPick }: { doc: ResumeDocument; ids: string[]; keepLayout: boolean; onPick: (id: string) => void }) {
  const grid = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // The pages are drawn full size and scaled down to the width of a card.
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () => setWidth(el.querySelector('.template-thumb')?.clientWidth ?? 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const zoom = (width || 200) / pagePixels(doc.paper).width;

  return (
    <div className="template-grid" ref={grid}>
      {ids.map((id) => {
        const { name, description } = getTemplate(id);
        const active = doc.theme.template === id;
        const preview = active ? doc : keepLayout ? applyTemplate(doc, id) : arrangeLayout(doc, id);
        return (
          <button key={id} type="button" className={`template-card${active ? ' is-active' : ''}`} aria-pressed={active} title={description} onClick={() => !active && onPick(id)}>
            <div className="template-thumb" aria-hidden="true">
              <div className={`rg-doc rg-hs-${preview.theme.headingStyle}`} style={{ ...docVars(preview), zoom } as CSSProperties}>
                {preview.pages[0] && <PageView page={preview.pages[0]} doc={preview} />}
              </div>
            </div>
            <span className="template-name">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

function Extra({ id, title, detail, open, setOpen, children }: { id: LookExtra; title: string; detail: string; open: LookExtra | null; setOpen: (e: LookExtra | null) => void; children: ReactNode }) {
  const isOpen = open === id;
  return (
    <div className={`section-row${isOpen ? ' is-open' : ''}`} data-look-extra={id}>
      <div className="section-row-head">
        <button type="button" className="section-row-main" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : id)}>
          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          <span className="section-row-name">{title}</span>
          <span className="section-row-detail">{detail}</span>
        </button>
      </div>
      {isOpen && <div className="section-form">{children}</div>}
    </div>
  );
}

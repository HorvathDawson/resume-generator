import { useEffect, useRef, useState } from 'react';
import type { ReactNode, PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Eye, GripVertical, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import type { Entry, EntriesSection, Profile, ResumeDocument, Section, SectionType } from '../model/types';
import { newEntry, newPage, newPlacement, newReference, newRow, newSection, newSkillGroup, uid } from '../model/defaults';
import { addToLayout, findSection, locatePlacement, move, removeSection, sectionParts } from '../model/edit';
import { hiddenSections, isDetails, moveSectionNextTo, outline, stepSection } from '../model/outline';
import { SECTION_VARIANTS } from '../model/variants';
import type { Updater } from '../hooks/useHistory';
import { BulletsField } from './BulletsField';
import { Checkbox, CommaField, IconButton, SelectField, TextArea, TextField } from './fields';
import { PopItem, Popover } from './Menu';
import { PlacementMenu } from './PlacementMenu';
import { entryWords, itemToOpen, sectionDetail, sectionItems, sectionName } from './sectionInfo';

/** What is being edited: a section (or "profile", the person's details) and one item in it. */
export interface Focus {
  section: string | null;
  item: string | null;
}

interface Props {
  doc: ResumeDocument;
  update: (fn: Updater, key?: string) => void;
  /** Like `update`, for changes that move things: anything pushed off a page goes to the next one. */
  reflow: (fn: Updater) => void;
  focus: Focus;
  setFocus: (f: Focus) => void;
  notify: (message: string, undoable?: boolean) => void;
  /** On a phone, an open section or job takes the whole screen; the way back is in the top bar. */
  phone: boolean;
}

type Edit = (fn: (s: Section) => void, key?: string) => void;

const PROFILE_FIELDS: { key: keyof Profile; label: string; placeholder: string }[] = [
  { key: 'name', label: 'Full name', placeholder: 'Jane Doe' },
  { key: 'headline', label: 'Headline', placeholder: 'Controls Technologist' },
  { key: 'email', label: 'Email', placeholder: 'jane@example.com' },
  { key: 'phone', label: 'Phone', placeholder: '(555) 123-4567' },
  { key: 'location', label: 'Place', placeholder: 'Vancouver, BC' },
  { key: 'website', label: 'Website', placeholder: 'janedoe.com' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'linkedin.com/in/janedoe or janedoe' },
  { key: 'github', label: 'GitHub', placeholder: 'github.com/janedoe or janedoe' },
];

/** What can be added, under the names people look for. */
const ADDABLE: { label: string; type: SectionType; title: string; variant?: string }[] = [
  { label: 'Experience', type: 'experience', title: 'Experience' },
  { label: 'Projects', type: 'experience', title: 'Projects' },
  { label: 'Education', type: 'education', title: 'Education' },
  { label: 'Skills', type: 'skills', title: 'Skills' },
  { label: 'Summary', type: 'text', title: 'Summary' },
  { label: 'Certifications', type: 'list', title: 'Certifications' },
  { label: 'Volunteering', type: 'experience', title: 'Volunteering' },
  { label: 'Awards', type: 'experience', title: 'Awards', variant: 'compact' },
  { label: 'Languages', type: 'list', title: 'Languages' },
  { label: 'References', type: 'references', title: 'References' },
  { label: 'Something else', type: 'text', title: 'New section' },
  { label: 'Blank space', type: 'spacer', title: 'Blank space' },
];

/** The resume as a list of sections in page order. One opens at a time, with its form in place. */
export function WritePanel({ doc, update, reflow, focus, setFocus, notify, phone }: Props) {
  const [adding, setAdding] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; target: string; after: boolean } | null>(null);
  const open = doc.sections.find((s) => s.id === focus.section);

  const toggle = (id: string) => setFocus(focus.section === id ? { section: null, item: null } : { section: id, item: itemToOpen(findSection(doc, id), phone) });

  const add = ({ type, title, variant }: (typeof ADDABLE)[number]) => {
    const s = newSection(type, title);
    if (variant) s.variant = variant;
    // Match how the same kind of section already looks.
    const alike = !variant && doc.sections.find((x) => x.type === type);
    if (alike) s.variant = alike.variant;
    reflow((d) => {
      d.sections.push(s);
      addToLayout(d, s.id);
    });
    setFocus({ section: s.id, item: sectionItems(s)[0]?.id ?? null });
    setAdding(false);
  };

  /** Drag a section by its handle, with a mouse, pen or finger. */
  const startDrag = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    const root = list.current;
    if (!root || e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.focus();
    handle.setPointerCapture(e.pointerId);
    const scroller = root.closest<HTMLElement>('.editor-scroll');
    let y = e.clientY;
    let target: { target: string; after: boolean } | null = null;
    const find = () => {
      let best: { id: string; after: boolean; d: number } | null = null;
      for (const card of root.querySelectorAll<HTMLElement>('[data-movable]')) {
        const r = card.getBoundingClientRect();
        const d = Math.max(r.top - y, y - r.bottom, 0);
        if (!best || d < best.d) best = { id: card.dataset.movable!, after: y > r.top + r.height / 2, d };
      }
      target = best && best.id !== id ? { target: best.id, after: best.after } : null;
      setDrag(target ? { id, ...target } : { id, target: '', after: false });
    };
    // Near the top or bottom edge the list scrolls along.
    const timer = window.setInterval(() => {
      const box = scroller?.getBoundingClientRect();
      if (!box || !scroller) return;
      const by = y < box.top + 40 ? -10 : y > box.bottom - 40 ? 10 : 0;
      if (by) {
        scroller.scrollBy(0, by);
        find();
      }
    }, 16);
    const onMove = (ev: PointerEvent) => {
      y = ev.clientY;
      find();
    };
    const finish = (ev: PointerEvent) => {
      clearInterval(timer);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);
      setDrag(null);
      if (ev.type === 'pointerup' && target) {
        const to = target;
        reflow((d) => moveSectionNextTo(d, id, to.target, to.after));
      }
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  };

  const groups = outline(doc);
  const order = groups.flatMap((g) => g.sections.map((s) => s.id));
  const hidden = hiddenSections(doc).filter((s) => !isDetails(s));
  const step = (id: string, delta: -1 | 1) => reflow((d) => stepSection(d, id, delta));

  const remove = (section: Section) => {
    update((d) => removeSection(d, section.id));
    if (focus.section === section.id) setFocus({ section: null, item: null });
    notify(`Deleted “${sectionName(section)}”.`, true);
  };

  const form = (section: Section) => <SectionForm key={section.id} doc={doc} section={section} update={update} item={focus.item} setItem={(item) => setFocus({ section: section.id, item })} phone={phone} />;

  if (phone && focus.section === 'profile') return (
      <div className="drill">
        <h2 className="drill-title">Your details</h2>
        <DetailsForm doc={doc} update={update} reflow={reflow} />
      </div>
    );
  if (phone && open) return (
      <div className="drill">
        {!(focus.item && sectionItems(open).length > 1) && <h2 className="drill-title">{sectionName(open)}</h2>}
        {form(open)}
      </div>
    );

  const row = (section: Section, shown: boolean) => {
    const isOpen = focus.section === section.id;
    const at = order.indexOf(section.id);
    return (
      <SectionRow
        key={section.id}
        section={section}
        open={isOpen}
        onToggle={() => toggle(section.id)}
        drop={drag?.target === section.id ? (drag.after ? 'after' : 'before') : null}
        dragging={drag?.id === section.id}
        handle={
          shown && (
            <button
              type="button"
              className="grip"
              title="Drag to move, or use the arrow keys"
              aria-label={`Move ${sectionName(section)}. Use the up and down arrow keys.`}
              onPointerDown={(e) => startDrag(e, section.id)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                step(section.id, e.key === 'ArrowUp' ? -1 : 1);
              }}
            >
              <GripVertical size={16} />
            </button>
          )
        }
        actions={
          shown ? (
            <Popover title={`${sectionName(section)}: move, split or delete`} icon={<MoreHorizontal size={16} />} width={290}>
              {(close) => {
                const part = sectionParts(doc, section.id, Infinity)[0];
                const loc = part && locatePlacement(doc, part.placementId);
                if (!loc) return null;
                return (
                  <PlacementMenu
                    doc={doc}
                    section={section}
                    placement={doc.pages[loc.page].rows[loc.row].columns[loc.col][loc.index]}
                    update={update}
                    close={close}
                    onUp={at > 0 ? () => step(section.id, -1) : undefined}
                    onDown={at < order.length - 1 ? () => step(section.id, 1) : undefined}
                  >
                    <PopItem icon={<Trash2 size={14} />} danger onClick={() => { remove(section); close(); }}>
                      Delete section
                    </PopItem>
                  </PlacementMenu>
                );
              }}
            </Popover>
          ) : (
            <>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => reflow((d) => addToLayout(d, section.id))}>
                <Eye size={14} /> Show
              </button>
              <IconButton title="Delete section" tone="danger" onClick={() => remove(section)}>
                <Trash2 size={15} />
              </IconButton>
            </>
          )
        }
      >
        {form(section)}
      </SectionRow>
    );
  };

  return (
    <div className={`write${drag ? ' is-dragging' : ''}`}>
      <div className="outline" ref={list}>
        <div className={`section-row${focus.section === 'profile' ? ' is-open' : ''}`} data-section-card="profile">
          <div className="section-row-head">
            <button type="button" className="section-row-main" onClick={() => toggle('profile')} aria-expanded={focus.section === 'profile'}>
              <span className="section-row-name">Your details</span>
              <span className="section-row-detail">{doc.profile.name || 'Name, email, links'}</span>
            </button>
          </div>
          {focus.section === 'profile' && <DetailsForm doc={doc} update={update} reflow={reflow} />}
        </div>
        {groups.map((g) => [g.label && <div key={g.label} className="outline-label">{g.label}</div>, ...g.sections.map((s) => row(s, true))])}
        {hidden.length > 0 && <div className="outline-label">Not on the page</div>}
        {hidden.map((s) => row(s, false))}
      </div>

      <div className="add-section">
        {adding ? (
          <div className="add-picker">
            <div className="add-picker-head">
              <span className="card-title">Add a section</span>
              <button type="button" className="link-btn" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
            <div className="type-grid">
              {ADDABLE.map((a) => (
                <button key={a.label} type="button" className="type-option" onClick={() => add(a)}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button type="button" className="add-btn" onClick={() => setAdding(true)} data-tour="add-section">
            <Plus size={16} /> Add a section
          </button>
        )}
      </div>
    </div>
  );
}

function SectionRow({ section, open, onToggle, handle, actions, drop, dragging, children }: {
  section: Section;
  open: boolean;
  onToggle: () => void;
  handle: ReactNode;
  actions: ReactNode;
  drop: 'before' | 'after' | null;
  dragging: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Scroll into view when opened from the page.
  useEffect(() => {
    if (!open) return;
    const row = ref.current;
    const scroller = row?.closest('.editor-scroll');
    if (!row || !scroller) return;
    const top = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (top < 0 || top > scroller.clientHeight * 0.6) row.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [open]);

  return (
    <div
      ref={ref}
      className={`section-row${open ? ' is-open' : ''}${dragging ? ' is-moving' : ''}${drop ? ` drop-${drop}` : ''}`}
      data-section-card={section.id}
      data-movable={handle ? section.id : undefined}
    >
      <div className="section-row-head">
        {handle}
        <button type="button" className="section-row-main" onClick={onToggle} aria-expanded={open}>
          <span className="section-row-name">{sectionName(section)}</span>
          <span className="section-row-detail">{sectionDetail(section)}</span>
        </button>
        {actions}
      </div>
      {open && children}
    </div>
  );
}

function DetailsForm({ doc, update, reflow }: Pick<Props, 'doc' | 'update' | 'reflow'>) {
  /** Show the name or contact details at the top of the first page. */
  const show = (type: 'header' | 'contact') =>
    reflow((d) => {
      const existing = d.sections.find((s) => s.type === type);
      const s = existing ?? newSection(type);
      if (!existing) d.sections.unshift(type === 'contact' ? { ...s, variant: 'inline' } : s);
      if (!d.pages.length) d.pages.push(newPage());
      const page = d.pages[0];
      if (page.rows[0]?.columns.length !== 1) page.rows.unshift(newRow(1));
      const column = page.rows[0].columns[0];
      const below = type === 'contact' && findSection(d, column[0]?.sectionId ?? '')?.type === 'header';
      column.splice(below ? 1 : 0, 0, newPlacement(s.id));
    });
  const hidden = hiddenSections(doc);
  const shown = (type: SectionType) => doc.sections.some((s) => s.type === type && !hidden.includes(s));
  const styled = doc.sections.filter((s) => isDetails(s) && !hidden.includes(s));

  return (
    <div className="section-form">
      <div className="grid-2">
        {PROFILE_FIELDS.map((f) => (
          <TextField
            key={f.key}
            label={f.label}
            placeholder={f.placeholder}
            value={doc.profile[f.key]}
            onChange={(v) => update((d) => void (d.profile[f.key] = v), `profile.${f.key}`)}
          />
        ))}
      </div>
      <div className="grid-2 section-options">
        {styled.map((s) => (
          <SelectField
            key={s.id}
            label={s.type === 'header' ? 'Name style' : 'Contact style'}
            value={s.variant}
            options={SECTION_VARIANTS[s.type]}
            onChange={(v) =>
              reflow((d) => {
                const x = findSection(d, s.id);
                if (x) x.variant = v;
              })
            }
          />
        ))}
      </div>
      {!shown('header') && (
        <button type="button" className="add-btn" onClick={() => show('header')}>
          <Eye size={15} /> Show your name on the page
        </button>
      )}
      {!shown('contact') && (
        <button type="button" className="add-btn" onClick={() => show('contact')}>
          <Eye size={15} /> Show your contact details on the page
        </button>
      )}
    </div>
  );
}

function SectionForm({ doc, section, update, item, setItem, phone }: {
  doc: ResumeDocument;
  section: Section;
  update: Props['update'];
  item: string | null;
  setItem: (id: string | null) => void;
  phone: boolean;
}) {
  const edit: Edit = (fn, key) =>
    update((d) => {
      const s = findSection(d, section.id);
      if (s) fn(s);
    }, key && `${section.id}.${key}`);
  const oneItem = phone && item !== null && doc.sections.includes(section) && sectionItems(section).some((i) => i.id === item);

  return (
    <div className="section-form">
      <SectionFields section={section} edit={edit} item={item} setItem={setItem} phone={phone} />
      {!oneItem && (
        <div className="grid-2 section-options">
          {section.type !== 'spacer' && <TextField label="Heading" value={section.title} onChange={(v) => edit((s) => void (s.title = v), 'title')} />}
          {SECTION_VARIANTS[section.type].length > 1 && (
            <SelectField label="Style" value={section.variant} options={SECTION_VARIANTS[section.type]} onChange={(v) => edit((s) => void (s.variant = v))} />
          )}
          {section.type !== 'spacer' && <Checkbox label="Show the heading" checked={section.showTitle} onChange={(v) => edit((s) => void (s.showTitle = v))} />}
        </div>
      )}
    </div>
  );
}

interface FieldsProps<S extends Section = Section> {
  section: S;
  edit: Edit;
  item: string | null;
  setItem: (id: string | null) => void;
  phone: boolean;
}

function SectionFields({ section, edit, ...open }: FieldsProps) {
  switch (section.type) {
    case 'header':
    case 'contact':
      return null;
    case 'text':
      return (
        <TextArea
          label="Text"
          rows={4}
          value={section.body}
          placeholder="A few sentences about you. Leave a blank line between paragraphs, start lines with “- ” for bullets."
          onChange={(v) => edit((s) => void (s.type === 'text' && (s.body = v)), 'body')}
        />
      );
    case 'experience':
    case 'education':
      return <EntriesEditor section={section} edit={edit} {...open} />;
    case 'skills':
      return (
        <ItemList
          section={section}
          {...open}
          one="group"
          onAdd={() => {
            const group = newSkillGroup();
            edit((s) => void (s.type === 'skills' && s.groups.push(group)));
            return group.id;
          }}
          onMove={(i, delta) => edit((s) => void (s.type === 'skills' && move(s.groups, i, delta)))}
          onRemove={(i) => edit((s) => void (s.type === 'skills' && s.groups.splice(i, 1)))}
          render={(i) => {
            const g = section.groups[i];
            return (
              <div className="grid-2">
                <TextField wide label="Group name" placeholder="Languages" value={g.name} onChange={(v) => edit((s) => void (s.type === 'skills' && (s.groups[i].name = v)), `g${g.id}.name`)} />
                <CommaField wide label="Skills" placeholder="Python, TypeScript, Go" value={g.skills} onChange={(v) => edit((s) => void (s.type === 'skills' && (s.groups[i].skills = v)), `g${g.id}.skills`)} />
              </div>
            );
          }}
        />
      );
    case 'list':
      return (
        <BulletsField
          label="Lines"
          value={section.items}
          placeholder="First aid certified"
          onChange={(v) => edit((s) => void (s.type === 'list' && (s.items = v)), 'items')}
        />
      );
    case 'references':
      return (
        <>
          <ItemList
            section={section}
            {...open}
            one="reference"
            onAdd={() => {
              const reference = newReference();
              edit((s) => void (s.type === 'references' && s.items.push(reference)));
              return reference.id;
            }}
            onMove={(i, delta) => edit((s) => void (s.type === 'references' && move(s.items, i, delta)))}
            onRemove={(i) => edit((s) => void (s.type === 'references' && s.items.splice(i, 1)))}
            render={(i) => {
              const r = section.items[i];
              return (
                <div className="grid-2">
                  {(['name', 'role', 'organization', 'email', 'phone', 'note'] as const).map((k) => (
                    <TextField
                      key={k}
                      label={k[0].toUpperCase() + k.slice(1)}
                      value={r[k]}
                      onChange={(v) => edit((s) => void (s.type === 'references' && (s.items[i][k] = v)), `r${r.id}.${k}`)}
                    />
                  ))}
                </div>
              );
            }}
          />
          {section.items.length === 0 && (
            <TextField label="Text when there are no references" value={section.emptyText} onChange={(v) => edit((s) => void (s.type === 'references' && (s.emptyText = v)), 'emptyText')} wide />
          )}
        </>
      );
    case 'spacer':
      return (
        <label className="field">
          <span className="field-label">Height</span>
          <div className="slider">
            <input type="range" min={0.1} max={6} step={0.1} value={section.height} onChange={(e) => edit((s) => void (s.type === 'spacer' && (s.height = parseFloat(e.target.value))), 'height')} />
            <span className="slider-value">{section.height.toFixed(1)} cm</span>
          </div>
        </label>
      );
  }
}

function EntriesEditor({ section, edit, ...open }: FieldsProps<EntriesSection>) {
  const words = entryWords(section);
  const change = (fn: (items: Entry[]) => void, key?: string) =>
    edit((s) => {
      if (s.type === 'experience' || s.type === 'education') fn(s.items);
    }, key);
  return (
    <ItemList
      section={section}
      {...open}
      one={words.one}
      onAdd={() => {
        const entry = newEntry();
        // The newest job or school goes first.
        change((items) => void (words.one === 'job' || words.one === 'school' ? items.unshift(entry) : items.push(entry)));
        return entry.id;
      }}
      onMove={(i, delta) => change((items) => move(items, i, delta))}
      onRemove={(i) => change((items) => void items.splice(i, 1))}
      onDuplicate={(i) => {
        const copy = { ...structuredClone(section.items[i]), id: uid('item') };
        change((items) => void items.splice(i + 1, 0, copy));
        return copy.id;
      }}
      render={(i) => <EntryForm key={section.items[i].id} entry={section.items[i]} words={words} set={(key, value) => change((items) => void (items[i][key] = value), `e${section.items[i].id}.${key}`)} />}
    />
  );
}

function EntryForm({ entry: e, words, set }: { entry: Entry; words: ReturnType<typeof entryWords>; set: <K extends keyof Entry>(key: K, value: Entry[K]) => void }) {
  // Fields few people need stay out of the way until asked for, or used.
  const [more, setMore] = useState(() => !!(e.note || e.url || e.description || e.tags.length));
  return (
    <>
      <div className="grid-2">
        <TextField label={words.title} placeholder={words.titleHint} value={e.title} onChange={(v) => set('title', v)} />
        <TextField label={words.subtitle} value={e.subtitle} onChange={(v) => set('subtitle', v)} />
        <TextField label="Dates" placeholder="2021 – Present" value={e.dates} onChange={(v) => set('dates', v)} />
        <TextField label="Place" value={e.location} onChange={(v) => set('location', v)} />
        {more && <TextArea label="Description" rows={2} value={e.description} onChange={(v) => set('description', v)} />}
        <BulletsField label={words.bullets} value={e.bullets} placeholder="One result or task per line. Press Enter for the next." onChange={(v) => set('bullets', v)} />
        {more && (
          <>
            <TextField label={words.note} value={e.note} onChange={(v) => set('note', v)} />
            <TextField label="Link" placeholder="github.com/you/project" value={e.url} onChange={(v) => set('url', v)} />
            <CommaField label="Tags" placeholder="React, AWS" value={e.tags} onChange={(v) => set('tags', v)} hint="Shown as small chips. Separate with commas" wide />
          </>
        )}
      </div>
      {!more && (
        <button type="button" className="link-btn more-fields" onClick={() => setMore(true)}>
          Add a description, link or tags
        </button>
      )}
    </>
  );
}

/** The jobs, schools or groups of a section. One is open at a time; on a phone it has the screen to itself. */
function ItemList({ section, item, setItem, phone, one, render, onAdd, onMove, onRemove, onDuplicate }: {
  section: Section;
  item: string | null;
  setItem: (id: string | null) => void;
  phone: boolean;
  /** What one of them is called. */
  one: string;
  render: (index: number) => ReactNode;
  /** Add one and return its id. */
  onAdd: () => string;
  onMove: (index: number, delta: number) => void;
  onRemove: (index: number) => void;
  onDuplicate?: (index: number) => string;
}) {
  const items = sectionItems(section);
  const at = items.findIndex((x) => x.id === item);

  const body = (i: number) => (
    <div className="item-body">
      {render(i)}
      <div className="item-actions">
        <button type="button" className="btn btn--ghost btn--sm" disabled={i === 0} onClick={() => onMove(i, -1)}>
          <ArrowUp size={14} /> Up
        </button>
        <button type="button" className="btn btn--ghost btn--sm" disabled={i === items.length - 1} onClick={() => onMove(i, 1)}>
          <ArrowDown size={14} /> Down
        </button>
        {onDuplicate && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setItem(onDuplicate(i))}>
            <Copy size={14} /> Duplicate
          </button>
        )}
        <button
          type="button"
          className="btn btn--ghost btn--sm item-delete"
          onClick={() => {
            onRemove(i);
            setItem(null);
          }}
        >
          <Trash2 size={14} /> Delete
        </button>
      </div>
    </div>
  );

  if (phone && at >= 0) {
    const next = items[at + 1];
    return (
      <>
        {body(at)}
        {next && (
          <button type="button" className="add-btn next-item" onClick={() => setItem(next.id)}>
            Next {one}: {next.label} <ChevronRight size={16} />
          </button>
        )}
      </>
    );
  }

  return (
    <div className="item-list">
      {items.map((x, i) => (
        <div key={x.id} className={`item${x.id === item ? ' is-open' : ''}`} data-item-card={x.id}>
          <button type="button" className="item-head" onClick={() => setItem(x.id === item ? null : x.id)} aria-expanded={x.id === item}>
            {x.id === item ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <span className="item-name">{x.label}</span>
            <span className="item-detail">{x.detail}</span>
          </button>
          {x.id === item && body(i)}
        </div>
      ))}
      <button type="button" className="add-btn" onClick={() => setItem(onAdd())}>
        <Plus size={15} /> Add {/^[aeiou]/.test(one) ? 'an' : 'a'} {one}
      </button>
    </div>
  );
}

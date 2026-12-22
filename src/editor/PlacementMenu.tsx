import type { ReactNode } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, EyeOff, Merge, Scissors } from 'lucide-react';
import type { Placement, ResumeDocument, Section } from '../model/types';
import { itemCount, itemLabels } from '../model/defaults';
import { joinParts, locatePlacement, movePlacementToPage, sectionParts, splitPlacement, takePlacement } from '../model/edit';
import { SECTION_TYPE_LABELS } from '../model/variants';
import type { Updater } from '../hooks/useHistory';
import { PopItem } from './Menu';

/** Everything that can be done with a section's place on the page, for the popover that opens from it. */
export function PlacementMenu({ doc, section, placement, update, close, onUp, onDown, children }: {
  doc: ResumeDocument;
  section: Section;
  placement: Placement;
  update: (fn: Updater, key?: string) => void;
  close: () => void;
  /** Leave out when it can't move that way. */
  onUp?: () => void;
  onDown?: () => void;
  children?: ReactNode;
}) {
  const at = locatePlacement(doc, placement.id);
  if (!at) return null;
  const two = doc.pages[at.page].rows[at.row].columns.length === 2;
  const total = itemCount(section);
  const from = placement.from ?? 0;
  const to = Math.min(placement.to ?? total, total);

  return (
    <div className="popover-menu">
      <div className="popover-head">
        <strong>{section.title || SECTION_TYPE_LABELS[section.type]}</strong>
      </div>
      <div className="popover-buttons">
        <button type="button" className="btn btn--ghost btn--sm" disabled={!onUp} onClick={onUp}>
          <ArrowUp size={14} /> Up
        </button>
        <button type="button" className="btn btn--ghost btn--sm" disabled={!onDown} onClick={onDown}>
          <ArrowDown size={14} /> Down
        </button>
        {two && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() =>
              update((d) => {
                const loc = locatePlacement(d, placement.id);
                const p = takePlacement(d, placement.id);
                if (loc && p) d.pages[loc.page].rows[loc.row].columns[1 - loc.col].push(p);
              })
            }
          >
            <ArrowLeftRight size={14} /> Other side
          </button>
        )}
      </div>
      <label className="popover-field">
        <span>Move to</span>
        <select
          value={at.page}
          onChange={(e) => {
            const page = Number(e.target.value);
            update((d) => movePlacementToPage(d, placement.id, page));
            close();
          }}
        >
          {doc.pages.map((_, i) => (
            <option key={i} value={i}>
              Page {i + 1}
            </option>
          ))}
          <option value={doc.pages.length}>A new page</option>
        </select>
      </label>
      {total > 1 && <SplitControl doc={doc} section={section} placement={placement} from={from} to={to} total={total} update={update} />}
      <PopItem icon={<EyeOff size={14} />} onClick={() => { update((d) => void takePlacement(d, placement.id)); close(); }}>
        Hide from the page (keeps the text)
      </PopItem>
      {children}
    </div>
  );
}

/**
 * Splitting a section across pages: the items of this part are listed, and
 * clicking the gap between two of them moves the rest to the next page.
 */
function SplitControl({ doc, section, placement, from, to, total, update }: {
  doc: ResumeDocument;
  section: Section;
  placement: Placement;
  from: number;
  to: number;
  total: number;
  update: (fn: Updater, key?: string) => void;
}) {
  const labels = itemLabels(section);
  const parts = sectionParts(doc, section.id, total).filter((p) => p.to > p.from);
  const split = parts.length > 1;
  const range = (a: number, b: number) => (b - a === 1 ? `item ${b}` : `items ${a + 1}–${b}`);

  return (
    <div className="split">
      <div className="split-title">
        <Scissors size={12} /> Split across pages
      </div>
      {split && (
        <div className="split-parts">
          {parts.map((p) => (
            <div key={p.placementId} className={`split-part${p.placementId === placement.id ? ' is-current' : ''}`}>
              Page {p.page + 1}: {range(p.from, p.to)}
              {p.placementId === placement.id && <span> (this one)</span>}
            </div>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => update((d) => joinParts(d, placement.id))}>
            <Merge size={14} /> Put it back together here
          </button>
        </div>
      )}
      {to - from > 1 ? (
        <>
          <p className="split-hint">Click between two items to move the rest to the next page (or hover between them on the page).</p>
          <ol className="split-items" start={from + 1}>
            {labels.slice(from, to).map((label, i) => (
              <li key={from + i}>
                <span className="split-label">{label}</span>
                {from + i + 1 < to && (
                  <button
                    type="button"
                    className="split-gap"
                    title={`Keep ${range(from, from + i + 1)} here and continue on the next page`}
                    onClick={() => update((d) => splitPlacement(d, placement.id, from + i + 1))}
                  >
                    <Scissors size={11} /> <span>Continue on next page from here</span>
                  </button>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : (
        !split && <p className="split-hint">This part has only one item.</p>
      )}
    </div>
  );
}

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { move } from '../model/edit';
import { IconButton } from './fields';

interface Props {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}

/**
 * A list of short lines, one box each. Works like a bulleted list in a word
 * processor: Enter starts a new line (splitting this one at the cursor),
 * Backspace at the start joins it to the one above, and pasting several lines
 * makes several bullets.
 */
export function BulletsField({ label, value, onChange, placeholder }: Props) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  /** Where the cursor should be once the changed lines are drawn. */
  const cursor = useRef<{ line: number; at: number } | null>(null);
  /** The line being edited, or -1. */
  const [active, setActive] = useState(-1);
  const lines = value.length ? value : [''];
  const at = Math.min(active, lines.length - 1);

  useLayoutEffect(() => {
    const boxes = list.current?.querySelectorAll('textarea') ?? [];
    boxes.forEach((el) => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    });
    const c = cursor.current;
    if (!c) return;
    cursor.current = null;
    boxes[c.line]?.focus();
    boxes[c.line]?.setSelectionRange(c.at, c.at);
  }, [value]);

  const change = (next: string[], line?: number, col = 0) => {
    if (line !== undefined) cursor.current = { line, at: col };
    onChange(next);
  };
  const focus = (line: number, col: number) => {
    const el = list.current?.querySelectorAll('textarea')[line];
    el?.focus();
    el?.setSelectionRange(col, col);
  };
  const shift = (i: number, delta: number, col = lines[i].length) => {
    if (i + delta < 0 || i + delta >= lines.length) return;
    const next = [...lines];
    move(next, i, delta);
    change(next, i + delta, col);
  };
  const remove = (i: number) => {
    const next = lines.filter((_, j) => j !== i);
    const line = Math.max(0, i - 1);
    change(next, line, next[line]?.length ?? 0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    // Enter also accepts a word in Japanese, Chinese and Korean keyboards.
    if (e.nativeEvent.isComposing) return;
    const { selectionStart: from, selectionEnd: to, value: text } = e.currentTarget;
    if (e.key === 'Enter') {
      e.preventDefault();
      change([...lines.slice(0, i), text.slice(0, from), text.slice(to), ...lines.slice(i + 1)], i + 1);
    } else if (e.key === 'Backspace' && from === 0 && to === 0 && i > 0) {
      e.preventDefault();
      change([...lines.slice(0, i - 1), lines[i - 1] + text, ...lines.slice(i + 1)], i - 1, lines[i - 1].length);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      shift(i, e.key === 'ArrowUp' ? -1 : 1, from);
    } else if (e.key === 'ArrowUp' && from === 0 && to === 0 && i > 0) {
      e.preventDefault();
      focus(i - 1, lines[i - 1].length);
    } else if (e.key === 'ArrowDown' && from === text.length && i < lines.length - 1) {
      e.preventDefault();
      focus(i + 1, 0);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>, i: number) => {
    const pasted = e.clipboardData
      .getData('text/plain')
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*[-•*▪◦–]\s+/, '').trim())
      .filter(Boolean);
    if (pasted.length < 2) return;
    e.preventDefault();
    const { selectionStart: from, selectionEnd: to, value: text } = e.currentTarget;
    const last = pasted.length - 1;
    const end = pasted[last].length;
    pasted[0] = text.slice(0, from) + pasted[0];
    pasted[last] += text.slice(to);
    change([...lines.slice(0, i), ...pasted, ...lines.slice(i + 1)], i + last, end);
  };

  return (
    <div className="field field--wide" role="group" aria-labelledby={id}>
      <span className="field-label" id={id}>
        {label}
      </span>
      <div
        className="bullets"
        ref={list}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setActive(-1);
        }}
      >
        {lines.map((line, i) => (
          <div key={i} className="bullet">
            <span className="bullet-dot" aria-hidden="true">
              •
            </span>
            <textarea
              rows={1}
              value={line}
              aria-label={`${label}, line ${i + 1}`}
              placeholder={i === 0 && lines.length === 1 ? placeholder : ''}
              // Line breaks can still arrive by dictation or autocomplete.
              onChange={(e) => change(lines.map((l, j) => (j === i ? e.target.value.replace(/\n/g, ' ') : l)))}
              onFocus={() => setActive(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onPaste={(e) => onPaste(e, i)}
            />
          </div>
        ))}
        {/* The buttons act on the line being edited, and sit below the list so its text never has to move for them. */}
        <div className="bullet-foot">
          <button type="button" className="bullet-add" onClick={() => change([...lines, ''], lines.length)}>
            + Add a line
          </button>
          {/* Pressing one keeps the cursor in the line. */}
          <span className="bullet-actions" onMouseDown={(e) => e.preventDefault()}>
            <IconButton title="Move this line up (Alt+↑)" disabled={at < 1} onClick={() => shift(at, -1)}>
              <ArrowUp size={15} />
            </IconButton>
            <IconButton title="Move this line down (Alt+↓)" disabled={at < 0 || at >= lines.length - 1} onClick={() => shift(at, 1)}>
              <ArrowDown size={15} />
            </IconButton>
            <IconButton title="Delete this line" tone="danger" disabled={at < 0} onClick={() => remove(at)}>
              <X size={15} />
            </IconButton>
          </span>
        </div>
      </div>
    </div>
  );
}

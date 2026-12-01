import { Fragment, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

/**
 * Light formatting for long text fields (competition details, eligibility,
 * applicant instructions). Stored as plain text with a few conventions:
 *
 *   - item  (or * item, • item)   bullet list
 *   1. item                       numbered list
 *   **bold**                      bold
 *   a blank line                  new paragraph
 *
 * Rendered as React elements -- never as HTML -- so nothing typed can inject
 * markup. Links starting with http(s):// become clickable.
 */

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const URL_OR_BOLD = /(\*\*[^*\n]+\*\*|https?:\/\/[^\s<>"')\]]+)/g;

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[] };

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol';
      const item = (bullet ?? numbered)![1]!;
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else if (!line.trim()) {
      if (last && last.kind === 'p' && last.lines.length) blocks.push({ kind: 'p', lines: [] });
    } else if (last && last.kind === 'p') {
      last.lines.push(line);
    } else {
      blocks.push({ kind: 'p', lines: [line] });
    }
  }
  return blocks.filter((b) => (b.kind === 'p' ? b.lines.length > 0 : b.items.length > 0));
}

function inline(text: string): ReactNode[] {
  return text.split(URL_OR_BOLD).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index} className="font-semibold text-navy-800">{part.slice(2, -2)}</strong>;
    }
    if (/^https?:\/\//.test(part)) {
      return (
        <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="break-words font-semibold text-teal-700 underline-offset-2 hover:underline">
          {part}
        </a>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** Displays formatted text. */
export function RichText({ text, className = '' }: { text: string | null | undefined; className?: string }) {
  if (!text?.trim()) return null;
  return (
    <div className={`space-y-3 text-[15px] leading-relaxed text-slate-700 ${className}`}>
      {parse(text).map((block, index) => {
        if (block.kind === 'p') {
          return (
            <p key={index}>
              {block.lines.map((line, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {inline(line)}
                </Fragment>
              ))}
            </p>
          );
        }
        const List = block.kind;
        return (
          <List key={index} className={`space-y-1.5 pl-1 ${block.kind === 'ol' ? 'list-inside list-decimal marker:font-semibold marker:text-teal-700' : ''}`}>
            {block.items.map((item, i) =>
              block.kind === 'ul' ? (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-teal" aria-hidden="true" />
                  <span>{inline(item)}</span>
                </li>
              ) : (
                <li key={i}>{inline(item)}</li>
              ),
            )}
          </List>
        );
      })}
    </div>
  );
}

/** A textarea with Bullet list, Numbered list and Bold buttons, plus a preview. */
export function FormattedTextArea({
  value,
  onChange,
  rows = 6,
  maxLength,
  invalid,
  id,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  maxLength?: number;
  invalid?: boolean;
  id?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);

  /** Replaces part of the text and puts the cursor/selection back where it belongs. */
  function apply(next: string, selStart: number, selEnd: number) {
    onChange(next);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(selStart, selEnd);
    });
  }

  /** Adds (or, if every selected line has it, removes) a list marker on the selected lines. */
  function toggleList(kind: 'ul' | 'ol') {
    const el = ref.current;
    if (!el) return;
    const start = value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    const endBreak = value.indexOf('\n', el.selectionEnd);
    const end = endBreak === -1 ? value.length : endBreak;
    const lines = value.slice(start, end).split('\n');
    const marker = kind === 'ul' ? BULLET : NUMBERED;
    const allMarked = lines.every((line) => marker.test(line) || !line.trim());
    const next = allMarked
      ? lines.map((line) => line.replace(kind === 'ul' ? /^\s*[-*•]\s+/ : /^\s*\d+[.)]\s+/, ''))
      : lines.map((line, i) => {
          const bare = line.replace(/^\s*([-*•]|\d+[.)])\s+/, '');
          return kind === 'ul' ? `- ${bare}` : `${i + 1}. ${bare}`;
        });
    const replaced = next.join('\n');
    apply(value.slice(0, start) + replaced + value.slice(end), start, start + replaced.length);
  }

  function bold() {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const selected = value.slice(s, e) || 'bold text';
    apply(`${value.slice(0, s)}**${selected}**${value.slice(e)}`, s + 2, s + 2 + selected.length);
  }

  /** Enter on a list line starts the next item; Enter on an empty item ends the list. */
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    const el = event.currentTarget;
    if (el.selectionStart !== el.selectionEnd) return;
    const lineStart = value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    const line = value.slice(lineStart, el.selectionStart);
    const bullet = /^(\s*[-*•]\s+)(.*)$/.exec(line);
    const numbered = /^(\s*)(\d+)([.)]\s+)(.*)$/.exec(line);
    if (!bullet && !numbered) return;
    event.preventDefault();
    const content = bullet ? bullet[2]! : numbered![4]!;
    if (!content.trim()) {
      apply(value.slice(0, lineStart) + value.slice(el.selectionStart), lineStart, lineStart);
      return;
    }
    const nextMarker = bullet ? bullet[1]! : `${numbered![1]}${Number(numbered![2]) + 1}${numbered![3]}`;
    const insert = `\n${nextMarker}`;
    const at = el.selectionStart;
    apply(value.slice(0, at) + insert + value.slice(at), at + insert.length, at + insert.length);
  }

  const toolButton = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-slate-600 hover:bg-white hover:text-navy-800 disabled:opacity-40';

  return (
    <div className={`overflow-hidden rounded-lg border bg-white ${invalid ? 'border-urgent' : 'border-slate-300'} focus-within:border-navy-200 focus-within:ring-2 focus-within:ring-navy-100`}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-1.5 py-1" role="toolbar" aria-label="Formatting">
        <button type="button" className={toolButton} onClick={() => toggleList('ul')} disabled={preview} title="Bullet list">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
            <circle cx="2.5" cy="4" r="1.5" /><circle cx="2.5" cy="8" r="1.5" /><circle cx="2.5" cy="12" r="1.5" />
            <rect x="6" y="3.25" width="9" height="1.5" rx=".75" /><rect x="6" y="7.25" width="9" height="1.5" rx=".75" /><rect x="6" y="11.25" width="9" height="1.5" rx=".75" />
          </svg>
          Bullets
        </button>
        <button type="button" className={toolButton} onClick={() => toggleList('ol')} disabled={preview} title="Numbered list">
          <span className="font-mono text-[11px]" aria-hidden="true">1.</span>
          Numbered
        </button>
        <button type="button" className={toolButton} onClick={bold} disabled={preview} title="Bold">
          <span className="font-black" aria-hidden="true">B</span>
          Bold
        </button>
        <button
          type="button"
          className={`${toolButton} ml-auto ${preview ? 'bg-white text-navy-800 shadow-sm' : ''}`}
          onClick={() => setPreview((p) => !p)}
          aria-pressed={preview}
        >
          {preview ? 'Edit' : 'Preview'}
        </button>
      </div>
      {preview ? (
        <div className="min-h-[8rem] p-3">
          {value.trim() ? <RichText text={value} /> : <p className="text-sm text-slate-400">Nothing to preview yet.</p>}
        </div>
      ) : (
        <textarea
          ref={ref}
          id={id}
          value={value}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className="block w-full resize-y border-0 px-3 py-2 text-sm text-slate-800 outline-none focus:ring-0"
        />
      )}
    </div>
  );
}

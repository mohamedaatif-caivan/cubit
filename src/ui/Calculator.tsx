import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CalcEngine, type HighlightSpan } from '../core/calcEngine';
import type { HyphenAfterFeet } from '../core/parser';
import type { Quantity } from '../core/quantity';
import { CalculatorSession, type TileModel } from '../core/session';
import { CopyOptions } from './CopyOptions';
import { ExpressionInput, activeInput } from './ExpressionInput';
import { BackspaceIcon, ChevronIcon, CloseIcon, CopyIcon, ExportIcon, MoreIcon, SaveIcon, TrashIcon } from './icons';
import { Anchor, Menu, MenuItem, Popover, anchorOf, useLongPress } from './Popover';
import { store, useStore } from './store';

const insert = (text: string): void => activeInput()?.insert(text);
const focusInput = (): void => activeInput()?.focus();

/** Text with its operators tinted, as in the input. */
export function Highlighted({ text, spans }: { text: string; spans: readonly HighlightSpan[] }) {
  const parts: preact.JSX.Element[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.start > at) parts.push(<Fragment key={at}>{text.slice(at, span.start)}</Fragment>);
    parts.push(
      <span key={span.start} class="op">
        {text.slice(span.start, span.end)}
      </span>,
    );
    at = span.end;
  }
  if (at < text.length) parts.push(<Fragment key={at}>{text.slice(at)}</Fragment>);
  return <>{parts}</>;
}

// ---------------- Copy button ----------------

let copyOptionsOpener: ((anchor: Anchor) => void) | null = null;

/** Copy (one click, the remembered format; Shift+click adds the unit) with an arrow for copy options. */
export function CopyButton() {
  const s = useStore();
  const [options, setOptions] = useState<Anchor | null>(null);
  useEffect(() => {
    copyOptionsOpener = setOptions;
    return () => {
      if (copyOptionsOpener === setOptions) copyOptionsOpener = null;
    };
  }, []);
  const canCopy = s.session.canCopy;
  return (
    <div class="split" data-copy-anchor>
      <button class="btn split-main" onClick={(e) => s.copyCurrent(e.shiftKey)} title={s.copyTooltip} aria-label={s.session.copyLabel} disabled={!canCopy}>
        <CopyIcon />
        <span class="split-label">{s.session.copyLabel}</span>
      </button>
      <button
        class="btn split-more"
        aria-label="Copy options (Ctrl+Shift+C)"
        title="Copy options (Ctrl+Shift+C)"
        disabled={!canCopy}
        onClick={(e) => setOptions(anchorOf(e))}
      >
        <ChevronIcon />
      </button>
      {options && <CopyOptions anchor={options} onClose={() => setOptions(null)} />}
    </div>
  );
}

/** Ctrl+Shift+C: opens copy options under the visible copy button. */
export function openCopyOptions(): void {
  const el = document.querySelector('[data-copy-anchor]');
  if (el && copyOptionsOpener) copyOptionsOpener({ el });
}

// ---------------- Save ----------------

/** Asks for a name and saves `value` (or the current result). */
export function SaveAs(props: { anchor: Anchor; onClose: () => void; value?: Quantity; source?: string; formatId?: string | null }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = (): void => {
    const problem = store.save(name, props.value ?? null, props.source ?? null, props.formatId ?? null);
    setError(problem);
    if (!problem) props.onClose();
  };
  return (
    <Popover anchor={props.anchor} onClose={props.onClose} class="small-form" label="Save with a name">
      <h2 class="pop-title">Save with a name</h2>
      <input
        type="text"
        value={name}
        placeholder="wall"
        aria-label="Name"
        autoComplete="off"
        spellcheck={false}
        onInput={(e) => {
          setName((e.currentTarget as HTMLInputElement).value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), save())}
      />
      {error && <p class="error-text">{error}</p>}
      <div class="form-actions">
        <button class="btn" onClick={props.onClose}>
          Cancel
        </button>
        <button class="btn accent" onClick={save}>
          Save
        </button>
      </div>
    </Popover>
  );
}

/** Renames a saved value; it keeps its place in the list. */
function RenameForm({ anchor, name, onClose }: { anchor: Anchor; name: string; onClose: () => void }) {
  const [text, setText] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const apply = (): void => {
    if (text.trim().replace(/^@+/, '') === name) return onClose();
    const problem = store.renameSaved(name, text);
    setError(problem);
    if (!problem) onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} class="small-form" label={`Rename @${name}`}>
      <h2 class="pop-title">Rename @{name}</h2>
      <input
        type="text"
        value={text}
        aria-label="New name"
        autoComplete="off"
        spellcheck={false}
        data-select-all
        onInput={(e) => {
          setText((e.currentTarget as HTMLInputElement).value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), apply())}
      />
      {error && <p class="error-text">{error}</p>}
      <div class="form-actions">
        <button class="btn" onClick={onClose}>
          Cancel
        </button>
        <button class="btn accent" onClick={apply}>
          Rename
        </button>
      </div>
    </Popover>
  );
}

/** Save (one click, into the next free slot) with an arrow for naming it and for memory. */
export function SaveButton({ compact = false }: { compact?: boolean }) {
  const s = useStore();
  const [menu, setMenu] = useState<Anchor | null>(null);
  const [named, setNamed] = useState<Anchor | null>(null);
  const items: MenuItem[] = [
    { label: 'Save with a name…', action: () => setNamed(menu ?? { x: 16, y: 56 }) },
    { label: 'Add to memory (M+)', action: () => s.memoryAdd(1) },
    { label: 'Subtract from memory (M−)', action: () => s.memoryAdd(-1) },
  ];
  if (s.state.memory) items.push({ label: 'Clear memory', action: () => s.memoryClear() });
  return (
    <div class="split" data-save-anchor>
      <button class="btn split-main" title="Save the result as @A, @B… (Ctrl+S)" aria-label="Save" onClick={() => s.saveToSlot()}>
        <SaveIcon />
        {!compact && <span class="split-label">Save</span>}
      </button>
      <button class="btn split-more" aria-label="More ways to save" title="Save with a name, or memory" onClick={(e) => setMenu(anchorOf(e))}>
        <ChevronIcon />
      </button>
      {menu && <Menu anchor={menu} items={items} onClose={() => setMenu(null)} />}
      {named && <SaveAs anchor={named} onClose={() => setNamed(null)} />}
    </div>
  );
}

// ---------------- Display ----------------

/**
 * The big result, shrunk to fit its box instead of being cut off: a calculator never shows part of a
 * number. Only values too long to fit even at a third of the size wrap onto a second line.
 */
function FitResult({ text, approx }: { text: string; approx: boolean }) {
  const inner = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const span = inner.current;
    const box = span?.parentElement;
    if (!span || !box) return;
    const fit = (): void => {
      span.style.fontSize = '';
      span.style.whiteSpace = '';
      const available = box.clientWidth;
      const needed = span.scrollWidth;
      if (available <= 0 || needed <= available) return;
      const base = Number.parseFloat(getComputedStyle(span).fontSize);
      const ratio = available / needed;
      span.style.fontSize = `${base * (ratio < 0.34 ? 0.34 : ratio * 0.98)}px`;
      if (ratio < 0.34) span.style.whiteSpace = 'normal';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [text, approx]);
  return (
    <span ref={inner} class="result-text">
      {approx && <span class="approx">≈</span>}
      {text}
    </span>
  );
}

const isNarrow = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches;

const LongPlaceholder = 'Type a calculation, e.g. 5\'6 1/2" + 1.2m';
const ShortPlaceholder = '5\'6 1/2" + 1.2m';

export function Display({ compact = false }: { compact?: boolean }) {
  const s = useStore();
  const session = s.session;
  const display = session.display;
  const typing = session.isTyping;
  const errorCaption = s.errorCaption;
  const placeholder = session.answer === null ? (compact || isNarrow() ? ShortPlaceholder : LongPlaceholder) : '';
  // The clear button beside the calculation works like C/AC: the calculation first, then the answer.
  const clearable = session.input.length > 0 || session.answer !== null;
  const resultState = session.isStale ? 'is-stale' : typing && !compact ? 'is-preview' : 'is-final';
  // Which saved values (and ans, mem) the calculation used, and what they held.
  const used = typing ? session.valuesUsed() : session.echo ? session.valuesUsed(session.answerInput, false) : [];

  return (
    <section class={`display ${compact ? 'compact' : ''}`} aria-label="Calculator">
      <div class="input-row">
        <ExpressionInput class={compact ? 'small' : 'big'} label="Calculation" placeholder={placeholder} />
        <button
          class={`icon-btn expr-clear ${clearable ? '' : 'hidden'}`}
          aria-label={session.input.length > 0 ? 'Clear the calculation (Esc)' : 'Clear the answer (Esc)'}
          title="Clear (Esc)"
          tabIndex={clearable ? 0 : -1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            // A click can miss the end of the text, so clearing a calculation can be taken back.
            const cleared = session.input;
            store.clear();
            if (cleared.trim().length > 0) store.toast('Cleared', { label: 'Undo', run: () => store.setInput(cleared) });
            focusInput();
          }}
        >
          <CloseIcon />
        </button>
        {!compact && !typing && session.echo && (
          <div class="echo" aria-hidden="true">
            <span class="echo-text">
              <Highlighted text={session.echo} spans={session.echoSpans} />
            </span>
          </div>
        )}
      </div>
      {(used.length > 0 || !compact) && (
        // The full layout keeps this line's room even when empty, so the keypad doesn't jump.
        <div class="used" aria-label={used.length > 0 ? 'Values used' : undefined}>
          {used.map((u) => (
            <span key={u.label} class="used-item">
              <span class="used-name">{u.label}</span> {u.value}
            </span>
          ))}
        </div>
      )}
      <div class="result-row">
        <div class={`result ${resultState}`}>{display && <FitResult text={display.screenText} approx={display.isApprox} />}</div>
        {compact && <CopyButton />}
        {compact && <SaveButton compact />}
      </div>
      {(!compact || errorCaption) && (
        <div class="caption-row">
          <div class="caption">
            {errorCaption ? <span class="error-text">{errorCaption}</span> : display && <span>{display.caption}</span>}
          </div>
          {!compact && <AutoChip />}
          {!compact && <CopyButton />}
          {!compact && <SaveButton />}
        </div>
      )}
    </section>
  );
}

function AutoChip() {
  const s = useStore();
  return (
    <button
      class={`chip auto ${s.settings.answerFollowsInput ? 'on' : ''}`}
      aria-pressed={s.settings.answerFollowsInput}
      title="Answer in the first unit typed (Ctrl+U)"
      onClick={() => s.setAnswerFollowsInput(!s.settings.answerFollowsInput)}
    >
      Auto
    </button>
  );
}

// ---------------- Tiles ----------------

function Tile({ tile, compact }: { tile: TileModel; compact: boolean }) {
  const s = useStore();
  const [menu, setMenu] = useState<Anchor | null>(null);
  const press = useLongPress(setMenu);
  const copy = (withUnit: boolean): void => void s.copy(s.session.tileCopyText(tile.format, withUnit));
  const items: MenuItem[] = [
    { label: 'Copy', action: () => copy(false) },
    { label: 'Copy with unit', action: () => copy(true) },
    { label: `Show answers in ${tile.format.label.toLowerCase()}`, action: () => s.pickUnit(tile.format) },
  ];
  return (
    <div class={`tile ${tile.isPrimary ? 'primary' : ''}`} {...press.handlers}>
      <button
        class="tile-main"
        title={`Show answers in ${tile.format.label.toLowerCase()} · right-click to copy`}
        aria-label={`${tile.format.label}: ${tile.isApprox ? 'about ' : ''}${tile.value}`}
        aria-pressed={tile.isPrimary}
        onClick={() => {
          if (press.consumed()) return;
          s.pickUnit(tile.format);
        }}
      >
        {!compact && <span class="tile-label">{tile.format.label}</span>}
        <span class="tile-value">
          {tile.isApprox && <span class="approx">≈ </span>}
          {tile.value}
        </span>
      </button>
      {!compact && (
        <button class="tile-copy" title="Copy · Shift+click copies with the unit" aria-label={`Copy ${tile.format.label}`} onClick={(e) => copy(e.shiftKey)}>
          <CopyIcon />
        </button>
      )}
      {menu && <Menu anchor={menu} items={items} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function Tiles({ compact = false }: { compact?: boolean }) {
  const s = useStore();
  const display = s.session.display;
  const ref = useRef<HTMLDivElement>(null);
  const tallest = useRef(0);

  // The full layout keeps the tallest height the units have needed, so the keypad never jumps.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.minHeight = '';
    const height = el.offsetHeight;
    if (height > tallest.current) tallest.current = height;
    el.style.minHeight = `${tallest.current}px`;
  });
  useEffect(() => {
    const reset = (): void => {
      tallest.current = 0;
    };
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);

  const tiles = display && display.value.power > 0 ? display.tiles : [];
  const stale = s.session.isStale ? 'stale' : '';
  if (compact)
    return tiles.length === 0 ? null : (
      <div class={`tiles chips ${stale}`} role="group" aria-label="Every unit">
        <AutoChip />
        {tiles.map((t) => (
          <Tile key={t.format.id} tile={t} compact />
        ))}
      </div>
    );
  return (
    <div ref={ref} class={`tiles ${tiles.length === 0 ? 'empty' : ''} ${stale}`} role="group" aria-label="Every unit">
      {display?.value.power === 0 && <p class="muted">Plain number · no units</p>}
      {tiles.map((t) => (
        <Tile key={t.format.id} tile={t} compact={false} />
      ))}
    </div>
  );
}

// ---------------- Keypad ----------------

type Key = { label: preact.ComponentChild; insert?: string; action?: string; kind?: string; title?: string; menu?: MenuItem[] };

/**
 * Laid out like a construction calculator: units on the left (imperial, then metric), digits in the
 * middle, operators down the right with = at the bottom right, and Clear at the top left.
 */
const keys: Key[] = [
  { label: 'AC', action: 'clear', kind: 'clear', title: 'Clear (Esc)' },
  { label: <BackspaceIcon />, action: 'back', kind: 'fn', title: 'Backspace' },
  { label: '(', insert: '(', kind: 'fn' },
  { label: ')', insert: ')', kind: 'fn' },
  { label: '%', insert: '%', kind: 'op word', title: 'Percent, e.g. + 10%' },
  { label: '÷', insert: ' / ', kind: 'op' },

  { label: <>ft <span class="mark">'</span></>, insert: "'", kind: 'unit', title: 'Feet' },
  { label: 'm', insert: 'm', kind: 'unit', title: 'Metres' },
  { label: '7', insert: '7' },
  { label: '8', insert: '8' },
  { label: '9', insert: '9' },
  { label: '×', insert: ' x ', kind: 'op' },

  { label: <>in <span class="mark">"</span></>, insert: '"', kind: 'unit', title: 'Inches' },
  { label: 'cm', insert: 'cm', kind: 'unit', title: 'Centimetres' },
  { label: '4', insert: '4' },
  { label: '5', insert: '5' },
  { label: '6', insert: '6' },
  { label: '−', insert: ' - ', kind: 'op' },

  { label: <span class="stack"><b>⁄</b><small>fraction</small></span>, insert: '/', kind: 'unit', title: 'Fraction bar, e.g. 3/32' },
  { label: 'mm', insert: 'mm', kind: 'unit', title: 'Millimetres' },
  { label: '1', insert: '1' },
  { label: '2', insert: '2' },
  { label: '3', insert: '3' },
  { label: '+', insert: ' + ', kind: 'op' },

  { label: 'yd', insert: 'yd', kind: 'unit', title: 'Yards' },
  { label: <>x<sup>2</sup></>, insert: '²', kind: 'unit', title: 'Square' },
  { label: '0', insert: '0' },
  { label: '.', insert: '.' },
  { label: '√', insert: 'sqrt(', kind: 'unit', title: 'Square root' },
  { label: '=', action: 'enter', kind: 'equals', title: 'Add to tape (Enter)' },
];

function runKey(key: Key): void {
  if (key.insert !== undefined) {
    insert(key.insert);
    return;
  }
  switch (key.action) {
    case 'clear':
      store.clear();
      break;
    case 'back':
      activeInput()?.backspace();
      break;
    case 'enter':
      store.commit();
      break;
  }
  focusInput();
}

/** Keeps the caret in the calculation box: keypad buttons never take focus. */
const keepFocus = {
  onMouseDown: (e: MouseEvent) => e.preventDefault(),
};

function KeyButton({ k }: { k: Key }) {
  const s = useStore();
  const [menu, setMenu] = useState<Anchor | null>(null);
  const press = useLongPress(k.menu ? setMenu : null);
  // C clears what's being typed; with nothing typed, AC clears the answer too.
  const label = k.action === 'clear' ? (s.session.input.length > 0 ? 'C' : 'AC') : k.label;
  return (
    <>
      <button
        class={`key ${k.kind ?? 'digit'}`}
        title={k.title}
        aria-label={typeof label === 'string' ? undefined : k.title}
        {...keepFocus}
        {...press.handlers}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') e.preventDefault();
          press.handlers.onPointerDown?.(e);
        }}
        onClick={() => {
          if (press.consumed()) return;
          runKey(k);
        }}
      >
        {label}
      </button>
      {menu && k.menu && <Menu anchor={menu} items={k.menu} onClose={() => setMenu(null)} />}
    </>
  );
}

const fractions: [string, string][] = [
  ['⅛', '1/8'],
  ['¼', '1/4'],
  ['⅜', '3/8'],
  ['½', '1/2'],
  ['⅝', '5/8'],
  ['¾', '3/4'],
  ['⅞', '7/8'],
];

const sixteenths: MenuItem[] = [1, 3, 5, 7, 9, 11, 13, 15].map((n) => ({
  label: `${n}/16`,
  action: () => activeInput()?.insertFraction(`${n}/16`),
}));

/** One tap adds a fraction to the number being typed: 6 then ½ gives 6 1/2. */
function FractionStrip() {
  const [menu, setMenu] = useState<Anchor | null>(null);
  const tap = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') e.preventDefault();
  };
  return (
    <div class="fractions" role="group" aria-label="Fractions">
      {fractions.map(([glyph, text]) => (
        <button key={text} class="key frac" title={`Add ${text}`} aria-label={text} {...keepFocus} onPointerDown={tap} onClick={() => activeInput()?.insertFraction(text)}>
          {glyph}
        </button>
      ))}
      <button class="key frac more" title="Sixteenths" aria-label="Sixteenths" {...keepFocus} onPointerDown={tap} onClick={(e) => setMenu(anchorOf(e))}>
        /16
      </button>
      {menu && <Menu anchor={menu} items={sixteenths} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function Keypad() {
  return (
    <div class="keypad-wrap">
      <FractionStrip />
      <div class="keypad" role="group" aria-label="Keypad">
        {keys.map((k, i) => (
          <KeyButton key={i} k={k} />
        ))}
      </div>
    </div>
  );
}

// ---------------- Tape ----------------

function TapeRow({ id }: { id: string }) {
  const s = useStore();
  const session = s.session;
  const entry = s.state.tape.find((e) => e.id === id)!;
  const [menu, setMenu] = useState<Anchor | null>(null);
  const [form, setForm] = useState<{ kind: 'save' | 'note'; anchor: Anchor } | null>(null);
  const press = useLongPress(setMenu);
  const time = new Date(entry.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const insertValue = (): void => insert(CalculatorSession.tapeInsertText(entry));
  const editAgain = (): void => {
    s.setInput(entry.input);
    s.setSideOpen(false);
  };
  const typing = session.input.trim().length > 0;
  const items: MenuItem[] = [
    { label: 'Edit again', action: editAgain },
    { label: 'Copy result', action: () => void s.copy(session.copyFormat(entry.value, entry.formatId)) },
    { label: 'Insert result', action: insertValue },
    { label: 'Save', action: () => s.saveToSlot(entry.value, entry.input, entry.formatId) },
    { label: 'Save with a name…', action: () => setForm({ kind: 'save', anchor: menuAnchor() }) },
    { label: 'Note…', action: () => setForm({ kind: 'note', anchor: menuAnchor() }) },
    { label: 'Delete', action: () => s.deleteTape(entry.id), danger: true },
  ];
  const rowRef = useRef<HTMLLIElement>(null);
  const menuAnchor = (): Anchor => ({ el: rowRef.current! });

  return (
    <li class="tape-row" ref={rowRef} {...press.handlers}>
      <button
        class="tape-main"
        title={typing ? 'Click to insert this result at the cursor. Right-click for more.' : 'Click to edit again. Right-click for more.'}
        onClick={() => {
          if (press.consumed()) return;
          if (typing) insertValue();
          else editAgain();
          s.setSideOpen(false);
        }}
      >
        <span class="tape-input">
          <Highlighted text={entry.input} spans={highlightOf(entry.input, entry.hyphen)} />
        </span>
        <span class="tape-time">{time}</span>
        {entry.uses && entry.uses.length > 0 && (
          <span class="tape-uses" aria-label="Saved values used">
            {entry.uses.map((u) => (
              <span key={u.name} class="used-item">
                <span class="used-name">@{u.name}</span> {session.formatPrimary(u.value, u.formatId)}
              </span>
            ))}
          </span>
        )}
        <span class="tape-result">{session.formatPrimary(entry.value, entry.formatId)}</span>
        {entry.note && <span class="tape-note">{entry.note}</span>}
      </button>
      <button class="icon-btn row-more" aria-label={`More actions for ${entry.input}`} title="More" onClick={(e) => setMenu(anchorOf(e))}>
        <MoreIcon />
      </button>
      {menu && <Menu anchor={menu} items={items} onClose={() => setMenu(null)} />}
      {form?.kind === 'save' && (
        <SaveAs anchor={form.anchor} onClose={() => setForm(null)} value={entry.value} source={entry.input} formatId={entry.formatId} />
      )}
      {form?.kind === 'note' && <NoteForm anchor={form.anchor} id={entry.id} note={entry.note ?? ''} onClose={() => setForm(null)} />}
    </li>
  );
}

const highlightOf = (input: string, hyphen: HyphenAfterFeet): HighlightSpan[] => CalcEngine.highlight(input, hyphen);

function NoteForm({ anchor, id, note, onClose }: { anchor: Anchor; id: string; note: string; onClose: () => void }) {
  const [text, setText] = useState(note);
  const apply = (value: string | null): void => {
    store.setNote(id, value);
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} class="small-form" label="Note">
      <h2 class="pop-title">Note</h2>
      <input
        type="text"
        value={text}
        placeholder="e.g. kitchen floor"
        aria-label="Note"
        data-select-all
        onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), apply(text))}
      />
      <div class="form-actions">
        {note.length > 0 && (
          <button class="btn" onClick={() => apply(null)}>
            Remove
          </button>
        )}
        <button class="btn" onClick={onClose}>
          Cancel
        </button>
        <button class="btn accent" onClick={() => apply(text)}>
          Save
        </button>
      </div>
    </Popover>
  );
}

function downloadFile(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { downloadFile };

const ByteOrderMark = String.fromCharCode(0xfeff);

const today = (): string => {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function TapePanel() {
  const s = useStore();
  const tape = s.state.tape;
  const [confirm, setConfirm] = useState<Anchor | null>(null);
  const copyAll = async (): Promise<void> => {
    const text = s.session.tapeAsText();
    if (text.length === 0) s.toast('The tape is empty');
    else await s.copy(text, `Copied ${tape.length} tape entr${tape.length === 1 ? 'y' : 'ies'}`);
  };
  const exportCsv = (): void => {
    if (tape.length === 0) {
      s.toast('The tape is empty');
      return;
    }
    // A byte-order mark so Excel opens the file as UTF-8 (², ³, ″).
    const name = `Cubit tape ${today()}.csv`;
    downloadFile(name, ByteOrderMark + s.session.tapeAsCsv(), 'text/csv;charset=utf-8');
    s.toast('Exported ' + name);
  };
  return (
    <>
      {tape.length === 0 ? (
        <div class="empty-state">
          <p class="empty-title">No calculations yet</p>
          <p class="muted">Press Enter or = to keep a result here. Click an entry to edit it again.</p>
        </div>
      ) : (
        <ol class="tape" aria-label="Tape">
          {[...tape].reverse().map((e) => (
            <TapeRow key={e.id} id={e.id} />
          ))}
        </ol>
      )}
      <div class="side-actions">
        <button class="btn" title="Copy the whole tape as text" onClick={copyAll}>
          <CopyIcon /> Copy all
        </button>
        <button class="btn" title="Save the tape as a CSV file for Excel" onClick={exportCsv}>
          <ExportIcon /> Export
        </button>
        <button class="btn" title="Clear the tape" disabled={tape.length === 0} onClick={(e) => setConfirm(anchorOf(e))}>
          <TrashIcon /> Clear
        </button>
      </div>
      {confirm && (
        <Popover anchor={confirm} onClose={() => setConfirm(null)} class="small-form" label="Clear tape">
          <p>Clear every entry on the tape? You can undo it for a few seconds.</p>
          <div class="form-actions">
            <button class="btn" data-autofocus onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              class="btn danger"
              onClick={() => {
                s.clearTape();
                setConfirm(null);
              }}
            >
              Clear tape
            </button>
          </div>
        </Popover>
      )}
    </>
  );
}

// ---------------- Saved values ----------------

function SavedRow({ name, index }: { name: string; index: number }) {
  const s = useStore();
  const saved = s.state.savedValues.find((v) => v.name === name)!;
  const [menu, setMenu] = useState<Anchor | null>(null);
  const [rename, setRename] = useState<Anchor | null>(null);
  const press = useLongPress(setMenu);
  const rowRef = useRef<HTMLLIElement>(null);
  const items: MenuItem[] = [
    { label: 'Insert', action: () => insert('@' + saved.name) },
    { label: 'Copy value', action: () => void s.copy(s.session.copyFormat(saved.value, saved.formatId)) },
    { label: 'Rename…', action: () => setRename({ el: rowRef.current! }) },
    { label: 'Delete', action: () => s.deleteSaved(saved.name), danger: true },
  ];
  return (
    <li class="saved-row" ref={rowRef} {...press.handlers}>
      <button
        class="saved-main"
        title="Click to insert. Right-click for more."
        onClick={() => {
          if (press.consumed()) return;
          insert('@' + saved.name);
          s.setSideOpen(false);
        }}
      >
        <span class="saved-name">@{saved.name}</span>
        {index < 9 && <kbd class="shortcut" title={`Ctrl+${index + 1} or Alt+${index + 1} inserts it`}>Alt+{index + 1}</kbd>}
        <span class="saved-value">{s.session.formatPrimary(saved.value, saved.formatId)}</span>
        <span class="saved-source">{saved.source}</span>
      </button>
      <button class="icon-btn row-more row-delete" aria-label={`Delete @${saved.name}`} title="Delete" onClick={() => s.deleteSaved(saved.name)}>
        <TrashIcon />
      </button>
      <button class="icon-btn row-more" aria-label={`More actions for @${saved.name}`} title="More" onClick={(e) => setMenu(anchorOf(e))}>
        <MoreIcon />
      </button>
      {menu && <Menu anchor={menu} items={items} onClose={() => setMenu(null)} />}
      {rename && <RenameForm anchor={rename} name={saved.name} onClose={() => setRename(null)} />}
    </li>
  );
}

function SavedPanel() {
  const s = useStore();
  const list = s.state.savedValues;
  return (
    <>
      {list.length === 0 ? (
        <div class="empty-state">
          <p class="empty-title">No saved values</p>
          <p class="muted">Press Save (Ctrl+S) to keep a result as @A, @B… Click one to use it in a calculation.</p>
        </div>
      ) : (
        <ul class="saved">
          {list.map((v, i) => (
            <SavedRow key={v.name} name={v.name} index={i} />
          ))}
        </ul>
      )}
      <div class="side-actions">
        <button class="btn" title="Delete every saved value (Ctrl+Z brings them back)" disabled={list.length === 0} onClick={() => s.clearSaved()}>
          <TrashIcon /> Clear all
        </button>
      </div>
    </>
  );
}

function SavedChip({ name, index }: { name: string; index: number }) {
  const s = useStore();
  const saved = s.state.savedValues.find((v) => v.name === name)!;
  const [menu, setMenu] = useState<Anchor | null>(null);
  const press = useLongPress(setMenu);
  const ref = useRef<HTMLSpanElement>(null);
  const value = s.session.formatPrimary(saved.value, saved.formatId);
  const items: MenuItem[] = [
    { label: 'Insert', action: () => insert('@' + saved.name) },
    { label: 'Copy value', action: () => void s.copy(s.session.copyFormat(saved.value, saved.formatId)) },
    { label: 'Rename…', action: () => s.requestRename(saved.name) },
    { label: 'Delete', action: () => s.deleteSaved(saved.name), danger: true },
    { label: 'Delete all saved values', action: () => s.clearSaved(), danger: true },
  ];
  // A chip just saved scrolls into view, so the Rename form has something to point at.
  useEffect(() => {
    if (s.renaming === name) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [s.renaming === name]);
  return (
    <span ref={ref} class="chip saved-chip" {...press.handlers}>
      <button
        class="chip-main"
        title={`${saved.source} · click to insert${index < 9 ? ` (Alt+${index + 1})` : ''} · right-click for more`}
        aria-label={`@${saved.name}, ${value}`}
        {...keepFocus}
        onClick={() => {
          if (press.consumed()) return;
          insert('@' + saved.name);
        }}
      >
        <span class="chip-name">@{saved.name}</span>
        <span class="chip-value">{value}</span>
      </button>
      <button class="chip-x" aria-label={`Delete @${saved.name}`} title={`Delete @${saved.name}`} {...keepFocus} onClick={() => s.deleteSaved(saved.name)}>
        <CloseIcon />
      </button>
      {menu && <Menu anchor={menu} items={items} onClose={() => setMenu(null)} />}
      {s.renaming === name && ref.current && <RenameForm anchor={{ el: ref.current }} name={name} onClose={() => s.requestRename(null)} />}
    </span>
  );
}

function MemoryChip() {
  const s = useStore();
  const [menu, setMenu] = useState<Anchor | null>(null);
  const press = useLongPress(setMenu);
  const items: MenuItem[] = [
    { label: 'Insert', action: () => insert('mem') },
    { label: 'Add result (M+)', action: () => s.memoryAdd(1) },
    { label: 'Subtract result (M−)', action: () => s.memoryAdd(-1) },
    { label: 'Clear memory', action: () => s.memoryClear(), danger: true },
  ];
  return (
    <span class="chip saved-chip memory-chip" {...press.handlers}>
      <button
        class="chip-main"
        title="Memory · click to insert · right-click for more"
        aria-label={`Memory, ${s.memoryText}`}
        {...keepFocus}
        onClick={() => {
          if (press.consumed()) return;
          insert('mem');
        }}
      >
        <span class="chip-name">M</span>
        <span class="chip-value">{s.memoryText}</span>
      </button>
      <button class="chip-x" aria-label="Clear memory" title="Clear memory" {...keepFocus} onClick={() => s.memoryClear()}>
        <CloseIcon />
      </button>
      {menu && <Menu anchor={menu} items={items} onClose={() => setMenu(null)} />}
    </span>
  );
}

/** Saved values (and memory) as a row of chips under the display, in both layouts. */
export function SavedChips({ compact = false }: { compact?: boolean }) {
  const s = useStore();
  if (s.state.savedValues.length === 0 && !s.state.memory) return null;
  return (
    <div class={`saved-chips ${compact ? 'wrap' : ''}`} role="group" aria-label="Saved values">
      {s.state.memory && <MemoryChip />}
      {s.state.savedValues.map((v, i) => (
        <SavedChip key={v.name} name={v.name} index={i} />
      ))}
    </div>
  );
}

export function SidePanel() {
  const s = useStore();
  const tab = s.sideTab;
  const tabs: ['tape' | 'saved', string][] = [
    ['tape', 'Tape'],
    ['saved', 'Saved values'],
  ];
  return (
    <div class="side-panel">
      <div class="tabs" role="tablist" aria-label="Side panel">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} class={tab === id ? 'on' : ''} onClick={() => s.setSideTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div class="side-body" role="tabpanel">
        {tab === 'tape' ? <TapePanel /> : <SavedPanel />}
      </div>
    </div>
  );
}

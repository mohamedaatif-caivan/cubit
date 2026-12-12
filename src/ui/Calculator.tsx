import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CalcEngine, type HighlightSpan } from '../core/calcEngine';
import type { DisplayFormat } from '../core/formats';
import type { HyphenAfterFeet } from '../core/parser';
import type { Quantity } from '../core/quantity';
import { CalculatorSession, type TileModel } from '../core/session';
import { CopyOptions } from './CopyOptions';
import { ExpressionInput, activeInput, isTouch } from './ExpressionInput';
import { Value, fractionParts } from './Fractions';
import { inputFractions } from './fractionText';
import { BackspaceIcon, ChevronIcon, CloseIcon, CopyIcon, ExportIcon, MoreIcon, SaveIcon, TrashIcon } from './icons';
import { quietClicks } from './overlays';
import { Anchor, Menu, MenuItem, Popover, anchorOf, useLongPress } from './Popover';
import { store, today, useStore } from './store';

const insert = (text: string): void => activeInput()?.insert(text);
const focusInput = (): void => activeInput()?.focus();

/** Text with its operators tinted and its fractions stacked, as in the input. */
export function Highlighted({ text, spans }: { text: string; spans: readonly HighlightSpan[] }) {
  const fractions = text.includes('/') ? inputFractions(text) : [];
  const parts: preact.JSX.Element[] = [];
  let at = 0;
  const plain = (to: number): void => {
    if (to > at) parts.push(<Fragment key={at}>{fractionParts(text, fractions, at, to)}</Fragment>);
  };
  for (const span of spans) {
    plain(span.start);
    parts.push(
      <span key={span.start} class="op">
        {text.slice(span.start, span.end)}
      </span>,
    );
    at = span.end;
  }
  plain(text.length);
  return <>{parts}</>;
}

/**
 * C on the keypad and the clear button beside the calculation: a slip of the thumb can wipe a long
 * calculation, so it can be taken back until something else is typed.
 */
function clearWithUndo(): void {
  const cleared = store.session.input;
  store.clear();
  if (cleared.trim().length > 0) store.toast('Cleared', { label: 'Undo', run: () => store.setInput(cleared) }, true);
  focusInput();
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
        aria-haspopup="dialog"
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

/** A name is typed as it will be used: no capital first letter, no autocorrect, Done on the phone keyboard. */
const nameField = {
  type: 'text',
  autoComplete: 'off',
  autoCorrect: 'off',
  autoCapitalize: 'off',
  spellcheck: false,
  maxLength: 32,
  enterKeyHint: 'done',
} as const;

/** Asks for a name and saves `value` (or the current result). */
export function SaveAs(props: { anchor: Anchor; onClose: () => void; value?: Quantity; source?: string; formatId?: string | null }) {
  const s = useStore();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** The name already holds a value, and the user has been told: Save now replaces it. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const save = (): void => {
    const wanted = name.trim().replace(/^@+/, '').toLowerCase();
    const taken = s.state.savedValues.find((v) => v.name.toLowerCase() === wanted);
    if (taken && replacing !== wanted) {
      setReplacing(wanted);
      setError(null);
      return;
    }
    const problem = store.save(name, props.value ?? null, props.source ?? null, props.formatId ?? null);
    setError(problem);
    if (!problem) props.onClose();
  };
  const taken = replacing !== null ? s.state.savedValues.find((v) => v.name.toLowerCase() === replacing) : undefined;
  // What is being named, since on a phone the form can cover the result.
  const display = s.session.display;
  const value = props.value ? s.session.formatPrimary(props.value, props.formatId ?? null) : display ? (display.isApprox ? '≈ ' : '') + display.text : '';
  return (
    <Popover anchor={props.anchor} onClose={props.onClose} class="small-form" label="Save with a name" typing>
      <h2 class="pop-title">
        Save with a name
        {value && (
          <span class="pop-value">
            <Value text={value} />
          </span>
        )}
      </h2>
      <input
        {...nameField}
        value={name}
        placeholder="wall"
        aria-label="Name"
        onInput={(e) => {
          setName((e.currentTarget as HTMLInputElement).value);
          setError(null);
          setReplacing(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), save())}
      />
      {error && <p class="error-text">{error}</p>}
      {taken && (
        <p class="hint">
          @{taken.name} already holds <Value text={s.session.formatPrimary(taken.value, taken.formatId)} />.
        </p>
      )}
      <div class="form-actions">
        <button class="btn" onClick={props.onClose}>
          Cancel
        </button>
        <button class="btn accent" onClick={save}>
          {taken ? 'Replace' : 'Save'}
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
    <Popover anchor={anchor} onClose={onClose} class="small-form" label={`Rename @${name}`} typing>
      <h2 class="pop-title">Rename @{name}</h2>
      <input
        {...nameField}
        value={text}
        aria-label="New name"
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
    {
      label: 'Save with a name…',
      action: () => {
        // Nothing to name yet: say so now rather than after a name has been typed.
        const problem = s.saveProblem;
        if (problem) s.toast(problem);
        else setNamed(menu ?? { x: 16, y: 56 });
      },
    },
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
      <button class="btn split-more" aria-label="More ways to save" title="Save with a name, or memory" aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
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
      <Value text={text} />
    </span>
  );
}

/** The calculation's box is narrow: a phone, upright or on its side (where the keypad takes half the screen). */
const isNarrow = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px), (pointer: coarse) and (max-height: 500px)').matches;

const LongPlaceholder = 'Type a calculation, e.g. 5\'6 1/2" + 1.2m';
const ShortPlaceholder = '5\'6 1/2" + 1.2m';

export function Display({ compact = false }: { compact?: boolean }) {
  const s = useStore();
  const session = s.session;
  const display = session.display;
  const typing = session.isTyping;
  // A touch screen has no pointer to hover for the reason, so it's written out once the underline shows.
  const errorCaption = s.errorCaption ?? (isTouch() && s.errorRange ? session.error : null);
  const placeholder = session.answer === null ? (compact || isNarrow() ? ShortPlaceholder : LongPlaceholder) : '';
  // The clear button beside the calculation works like C/AC: the calculation first, then the answer.
  const clearable = session.input.length > 0 || session.answer !== null;
  const resultState = session.isStale ? 'is-stale' : typing && !compact ? 'is-preview' : 'is-final';
  // Which saved values (and ans, mem) the calculation used, and what they held.
  const used = typing ? session.valuesUsed() : session.echo ? session.valuesUsed(session.answerInput, false) : [];

  return (
    <section class={`display ${compact ? 'compact' : ''} ${!compact && s.settings.showKeypad ? 'with-keypad' : ''}`} aria-label="Calculator">
      <div class="input-row">
        <ExpressionInput class={compact ? 'small' : 'big'} label="Calculation" placeholder={placeholder} />
        <button
          class={`icon-btn expr-clear ${clearable ? '' : 'hidden'}`}
          aria-label={session.input.length > 0 ? 'Clear the calculation (Esc)' : 'Clear the answer (Esc)'}
          title="Clear (Esc)"
          tabIndex={clearable ? 0 : -1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={clearWithUndo}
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
              <span class="used-name">{u.label}</span> <Value text={u.value} />
            </span>
          ))}
        </div>
      )}
      <div class="result-row">
        <div
          class={`result ${resultState}`}
          onCopy={(e) => {
            // Selecting the big result and copying it gives what the Copy button gives, not the screen's spacing.
            const text = s.copyText();
            if (!text || !e.clipboardData) return;
            e.clipboardData.setData('text/plain', text);
            e.preventDefault();
          }}
        >
          {display && <FitResult text={display.text} approx={display.isApprox} />}
        </div>
        {compact && <CopyButton />}
        {compact && <SaveButton compact />}
      </div>
      {(!compact || errorCaption) && (
        <div class="caption-row">
          <div class="caption" id="result-caption">
            {errorCaption ? <span class="error-text">{errorCaption}</span> : display && <Caption text={display.caption} />}
          </div>
          {!compact && <AutoChip />}
          {!compact && <CopyButton />}
          {!compact && <SaveButton />}
        </div>
      )}
    </section>
  );
}

/**
 * What the result is and how it was rounded ("Feet-inches · rounded to nearest 1/16″"), in two parts so a
 * phone can stack them beside the buttons ("Feet-inches" over "nearest 1/16″") instead of wrapping mid-phrase.
 */
function Caption({ text }: { text: string }) {
  const at = text.indexOf(' · ');
  if (at < 0) return <span>{text}</span>;
  const detail = text.slice(at + 3);
  const short = detail.replace(/^rounded to /, '');
  return (
    <>
      <span class="cap-label">{text.slice(0, at)}</span>
      <span class="cap-detail">
        {short !== detail && <span class="cap-long">rounded to </span>}
        {short}
      </span>
    </>
  );
}

function AutoChip() {
  const s = useStore();
  return (
    <button
      class={`chip auto ${s.settings.answerFollowsInput ? 'on' : ''}`}
      aria-pressed={s.settings.answerFollowsInput}
      title="Answer in the first unit typed (Ctrl+U)"
      onClick={() => s.toggleAuto()}
    >
      Auto
    </button>
  );
}

// ---------------- Tiles ----------------

interface TileProps {
  tile: TileModel;
  compact: boolean;
  /** The tiles on either side, for Move left and Move right. */
  previous?: DisplayFormat;
  next?: DisplayFormat;
  dragging: boolean;
  startDrag: (e: PointerEvent, format: DisplayFormat) => void;
}

function Tile({ tile, compact, previous, next, dragging, startDrag }: TileProps) {
  const s = useStore();
  const [menu, setMenu] = useState<Anchor | null>(null);
  const press = useLongPress(setMenu);
  const copy = (withUnit: boolean): void => void s.copy(s.session.tileCopyText(tile.format, withUnit));
  const items: MenuItem[] = [
    { label: 'Copy', action: () => copy(false) },
    { label: 'Copy with unit', action: () => copy(true) },
    { label: `Show answers in ${tile.format.label.toLowerCase()}`, action: () => s.pickUnit(tile.format) },
  ];
  if (previous) items.push({ label: 'Move left', action: () => s.moveUnit(tile.format, previous) });
  if (next) items.push({ label: 'Move right', action: () => s.moveUnit(tile.format, next, true) });
  const hint = isTouch() ? 'press and hold for more' : 'drag to rearrange · right-click for more';
  return (
    <div
      class={`tile ${tile.isPrimary ? 'primary' : ''} ${dragging ? 'dragging' : ''}`}
      data-unit={tile.format.id}
      {...press.handlers}
      onPointerDown={(e) => {
        press.handlers.onPointerDown?.(e);
        startDrag(e, tile.format);
      }}
    >
      <button
        class="tile-main"
        title={`Show answers in ${tile.format.label.toLowerCase()} · ${hint}`}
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
          <Value text={tile.value} />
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

/**
 * With a mouse, a unit tile is dragged to a new place: as the pointer passes over another tile the two
 * change places, so the tiles are always shown as they will stay. (Touch screens scroll the row instead,
 * and have Move left and Move right in the press-and-hold menu.)
 */
function useTileDrag(): { dragging: string | null; startDrag: (e: PointerEvent, format: DisplayFormat) => void } {
  const [dragging, setDragging] = useState<string | null>(null);
  const startDrag = (e: PointerEvent, format: DisplayFormat): void => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const origin = { x: e.clientX, y: e.clientY };
    let active = false;
    /** The tile just swapped with: not again until the pointer has left it, or two tiles of different widths would flip back and forth. */
    let swapped: string | null = null;
    const move = (ev: PointerEvent): void => {
      if (!active) {
        const dx = ev.clientX - origin.x;
        const dy = ev.clientY - origin.y;
        if (dx * dx + dy * dy < 64) return; // a click that wobbled
        active = true;
        setDragging(format.id);
      }
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.tile[data-unit]')?.dataset.unit ?? null;
      if (over !== swapped) swapped = null;
      if (over === null || over === format.id || over === swapped) return;
      const order = store.settings.orderedFormats(format.power);
      const target = order.find((f) => f.id === over);
      if (!target) return;
      swapped = over;
      store.moveUnit(format, target, order.indexOf(target) > order.indexOf(format));
    };
    const end = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!active) return;
      setDragging(null);
      // The button comes up over the tile that was dragged: that isn't a click on it.
      const swallow = (click: MouseEvent): void => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  return { dragging, startDrag };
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

  const { dragging, startDrag } = useTileDrag();
  const tiles = display && display.value.power > 0 ? display.tiles : [];
  const stale = `${s.session.isStale ? 'stale' : ''} ${dragging ? 'sorting' : ''}`;
  const list = tiles.map((t, i) => (
    <Tile
      key={t.format.id}
      tile={t}
      compact={compact}
      previous={tiles[i - 1]?.format}
      next={tiles[i + 1]?.format}
      dragging={dragging === t.format.id}
      startDrag={startDrag}
    />
  ));
  if (compact)
    return tiles.length === 0 ? null : (
      <div class={`tiles chips ${stale}`} role="group" aria-label="Every unit">
        <AutoChip />
        {list}
      </div>
    );
  return (
    <div ref={ref} class={`tiles ${tiles.length === 0 ? 'empty' : ''} ${stale}`} role="group" aria-label="Every unit">
      {display?.value.power === 0 && <p class="muted">Plain number · no units</p>}
      {list}
    </div>
  );
}

// ---------------- Keypad ----------------

type Key = { label: preact.ComponentChild; insert?: string; action?: string; kind?: string; title?: string; menu?: MenuItem[] };

const put = (label: string, text: string): MenuItem => ({ label, action: () => insert(text) });

/**
 * Laid out like a construction calculator: units on the left (imperial, then metric), digits in the
 * middle, operators down the right with = at the bottom right, and Clear at the top left. A key types
 * what it shows. Keys with a dot in the corner have more under press-and-hold (or right-click): square
 * and cubic units on the unit keys, π on √, memory on =.
 */
const keys: Key[] = [
  { label: 'AC', action: 'clear', kind: 'clear', title: 'Clear (Esc)' },
  { label: <BackspaceIcon />, action: 'back', kind: 'fn', title: 'Backspace · hold to keep deleting' },
  { label: '(', insert: '(', kind: 'fn' },
  { label: ')', insert: ')', kind: 'fn' },
  { label: '%', insert: '%', kind: 'op word', title: 'Percent, e.g. + 10%' },
  { label: '÷', insert: ' ÷ ', kind: 'op', title: 'Divide' },

  { label: <>ft <span class="mark">'</span></>, insert: "'", kind: 'unit', title: 'Feet', menu: [put('Square feet · ft²', 'ft²'), put('Cubic feet · ft³', 'ft³')] },
  { label: 'm', insert: 'm', kind: 'unit', title: 'Metres', menu: [put('Square metres · m²', 'm²'), put('Cubic metres · m³', 'm³'), put('Kilometres · km', 'km')] },
  { label: '7', insert: '7' },
  { label: '8', insert: '8' },
  { label: '9', insert: '9' },
  { label: '×', insert: ' × ', kind: 'op', title: 'Multiply' },

  { label: <>in <span class="mark">"</span></>, insert: '"', kind: 'unit', title: 'Inches', menu: [put('Square inches · in²', 'in²'), put('Cubic inches · in³', 'in³')] },
  { label: 'cm', insert: 'cm', kind: 'unit', title: 'Centimetres', menu: [put('Square centimetres · cm²', 'cm²'), put('Cubic centimetres · cm³', 'cm³')] },
  { label: '4', insert: '4' },
  { label: '5', insert: '5' },
  { label: '6', insert: '6' },
  { label: '−', insert: ' − ', kind: 'op', title: 'Subtract' },

  { label: <span class="stack"><b>⁄</b><small>fraction</small></span>, insert: '/', kind: 'unit', title: 'Fraction bar, e.g. 3/32' },
  { label: 'mm', insert: 'mm', kind: 'unit', title: 'Millimetres', menu: [put('Square millimetres · mm²', 'mm²'), put('Cubic millimetres · mm³', 'mm³')] },
  { label: '1', insert: '1' },
  { label: '2', insert: '2' },
  { label: '3', insert: '3' },
  { label: '+', insert: ' + ', kind: 'op', title: 'Add' },

  { label: 'yd', insert: 'yd', kind: 'unit', title: 'Yards', menu: [put('Square yards · yd²', 'yd²'), put('Cubic yards · yd³', 'yd³')] },
  { label: <>x<sup>2</sup></>, action: 'square', kind: 'unit', title: 'Square what was typed', menu: [{ label: 'Cube · x³', action: () => raise(3) }] },
  { label: '0', insert: '0' },
  { label: '.', insert: '.', title: 'Decimal point' },
  { label: '√', insert: '√(', kind: 'unit', title: 'Square root', menu: [put('π', 'π')] },
  {
    label: '=',
    action: 'enter',
    kind: 'equals',
    title: 'Add to tape (Enter)',
    menu: [
      { label: 'Add to memory · M+', action: () => store.memoryAdd(1) },
      { label: 'Subtract from memory · M−', action: () => store.memoryAdd(-1) },
    ],
  },
];

/**
 * x² and x³ always raise the value: 12' then x² is 144 ft². Straight after a unit's letters a small ²
 * would instead be read as part of the unit (3m² is three square metres), so there it's typed as ^2.
 * Square and cubic units themselves are under press-and-hold on the unit keys.
 */
function raise(power: 2 | 3): void {
  const afterLetters = /\p{L}$/u.test(activeInput()?.before() ?? '');
  insert(afterLetters ? `^${power}` : power === 2 ? '²' : '³');
}

function runKey(key: Key): void {
  if (key.insert !== undefined) {
    insert(key.insert);
    return;
  }
  switch (key.action) {
    case 'clear':
      clearWithUndo();
      return;
    case 'square':
      raise(2);
      return;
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
  // Backspace held down keeps deleting, as on a phone keyboard.
  const repeat = useRef({ wait: 0, every: 0, ran: false });
  const stopRepeat = (): void => {
    window.clearTimeout(repeat.current.wait);
    window.clearInterval(repeat.current.every);
  };
  useEffect(() => stopRepeat, []);
  const release = (): void => {
    press.handlers.onPointerUp?.();
    stopRepeat();
  };
  // C clears what's being typed; with nothing typed, AC clears the answer too.
  const label = k.action === 'clear' ? (s.session.input.length > 0 ? 'C' : 'AC') : k.label;
  return (
    <>
      <button
        class={`key ${k.kind ?? 'digit'}${k.menu ? ' has-menu' : ''}`}
        title={k.menu && k.title ? `${k.title} · ${isTouch() ? 'hold' : 'right-click'} for more` : k.title}
        aria-label={typeof label === 'string' && label !== '.' ? undefined : k.title}
        aria-haspopup={k.menu ? 'menu' : undefined}
        // Typing goes through the calculation box, so Tab passes the keypad by.
        tabIndex={-1}
        {...keepFocus}
        onContextMenu={press.handlers.onContextMenu}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') e.preventDefault();
          press.handlers.onPointerDown?.(e);
          if (k.action !== 'back' || e.button !== 0) return;
          stopRepeat();
          repeat.current.ran = false;
          repeat.current.wait = window.setTimeout(() => {
            repeat.current.every = window.setInterval(() => {
              repeat.current.ran = true;
              activeInput()?.backspace();
            }, 90);
          }, 450);
        }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onClick={() => {
          if (press.consumed()) return;
          if (repeat.current.ran) {
            repeat.current.ran = false; // the press that was held has already done its deleting
            return;
          }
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
  ['1', '8'],
  ['1', '4'],
  ['3', '8'],
  ['1', '2'],
  ['5', '8'],
  ['3', '4'],
  ['7', '8'],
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
      {fractions.map(([n, d]) => (
        <button
          key={n + d}
          class="key frac"
          title={`Add ${n}/${d}`}
          aria-label={`${n}/${d}`}
          tabIndex={-1}
          {...keepFocus}
          onPointerDown={tap}
          onClick={() => activeInput()?.insertFraction(`${n}/${d}`)}
        >
          {n}/{d}
        </button>
      ))}
      <button class="key frac more" title="Sixteenths" aria-label="Sixteenths" aria-haspopup="menu" tabIndex={-1} {...keepFocus} onPointerDown={tap} onClick={(e) => setMenu(anchorOf(e))}>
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

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** When an entry was made: the time, with the day in front once it isn't today's. */
function whenText(at: string): string {
  const date = new Date(at);
  const time = timeFormat.format(date);
  return date.toDateString() === new Date().toDateString() ? time : `${dayFormat.format(date)}, ${time}`;
}

/** Colouring a calculation means reading it again: once per entry is enough, however often the tape is drawn. */
const tapeSpans = new WeakMap<object, HighlightSpan[]>();
function spansOf(entry: { input: string; hyphen: HyphenAfterFeet }): HighlightSpan[] {
  let spans = tapeSpans.get(entry);
  if (!spans) tapeSpans.set(entry, (spans = CalcEngine.highlight(entry.input, entry.hyphen)));
  return spans;
}

function TapeRow({ id }: { id: string }) {
  const s = useStore();
  const session = s.session;
  const entry = s.state.tape.find((e) => e.id === id)!;
  const [menu, setMenu] = useState<Anchor | null>(null);
  const [form, setForm] = useState<{ kind: 'save' | 'note'; anchor: Anchor } | null>(null);
  const press = useLongPress(setMenu);
  const time = whenText(entry.at);
  const insertValue = (): void => {
    insert(CalculatorSession.tapeInsertText(entry));
    closeDrawer();
  };
  const editAgain = (): void => {
    s.setInput(entry.input);
    closeDrawer();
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
        title={`${entry.input}\n${typing ? 'Click to insert this result at the cursor. Right-click for more.' : 'Click to edit again. Right-click for more.'}`}
        onClick={(e) => {
          // The second click of a double-click would insert the entry into the calculation the first one brought back.
          if (press.consumed() || e.detail > 1) return;
          if (typing) insertValue();
          else editAgain();
        }}
      >
        <span class="tape-input">
          <Highlighted text={entry.input} spans={spansOf(entry)} />
        </span>
        <span class="tape-time">{time}</span>
        {entry.uses && entry.uses.length > 0 && (
          <span class="tape-uses" aria-label="Saved values used">
            {entry.uses.map((u) => (
              <span key={u.name} class="used-item">
                <span class="used-name">@{u.name}</span> <Value text={session.formatPrimary(u.value, u.formatId)} />
              </span>
            ))}
          </span>
        )}
        <span class="tape-result">
          <Value text={session.formatPrimary(entry.value, entry.formatId)} />
        </span>
        {entry.note && <span class="tape-note">{entry.note}</span>}
      </button>
      <button class="icon-btn row-more" aria-label={`More actions for ${entry.input}`} title="More" aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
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

/** Closes the narrow-window drawer after a row was used; a second quick tap mustn't press what was under it. */
function closeDrawer(): void {
  if (!store.sideOpen) return;
  quietClicks();
  store.setSideOpen(false);
}

function NoteForm({ anchor, id, note, onClose }: { anchor: Anchor; id: string; note: string; onClose: () => void }) {
  const [text, setText] = useState(note);
  const apply = (value: string | null): void => {
    store.setNote(id, value);
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} class="small-form" label="Note" typing>
      <h2 class="pop-title">Note</h2>
      <input
        type="text"
        value={text}
        placeholder="e.g. kitchen floor"
        aria-label="Note"
        enterKeyHint="done"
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

/**
 * On a phone a file is handed to the share sheet (send the tape to the office, save it to Files); a
 * download there often lands nowhere the user can find. Elsewhere, and when sharing isn't offered, it
 * downloads. Returns false when the user backed out of the share sheet.
 */
async function shareOrDownload(name: string, text: string, type: string): Promise<boolean> {
  if (isTouch() && typeof navigator.canShare === 'function' && typeof File === 'function') {
    const file = new File([text], name, { type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return true;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return false;
        // Sharing refused for another reason: fall back to a download.
      }
    }
  }
  downloadFile(name, text, type);
  return true;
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

function TapePanel() {
  const s = useStore();
  const tape = s.state.tape;
  const [confirm, setConfirm] = useState<Anchor | null>(null);
  const copyAll = async (): Promise<void> => {
    const text = s.session.tapeAsText();
    if (text.length === 0) s.toast('The tape is empty');
    else await s.copy(text, `Copied ${tape.length} tape entr${tape.length === 1 ? 'y' : 'ies'}`);
  };
  const exportCsv = async (): Promise<void> => {
    if (tape.length === 0) {
      s.toast('The tape is empty');
      return;
    }
    // A byte-order mark so Excel opens the file as UTF-8 (², ³, ″).
    const name = `Cubit tape ${today()}.csv`;
    if (await shareOrDownload(name, ByteOrderMark + s.session.tapeAsCsv(), 'text/csv;charset=utf-8')) s.toast('Exported ' + name);
  };
  return (
    <>
      {tape.length === 0 ? (
        <div class="empty-state">
          <p class="empty-title">No calculations yet</p>
          <p class="muted">{isTouch() ? 'Press = to keep a result here. Tap an entry to use it again.' : 'Press Enter or = to keep a result here. Click an entry to edit it again.'}</p>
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
        <button class="btn" title="Save the tape as a CSV file for Excel" onClick={() => void exportCsv()}>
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
    {
      label: 'Insert',
      action: () => {
        insert('@' + saved.name);
        closeDrawer();
      },
    },
    { label: 'Copy value', action: () => void s.copy(s.session.copyFormat(saved.value, saved.formatId)) },
    { label: 'Rename…', action: () => setRename({ el: rowRef.current! }) },
    { label: 'Delete', action: () => s.deleteSaved(saved.name), danger: true },
  ];
  return (
    <li class="saved-row" ref={rowRef} {...press.handlers}>
      <button
        class="saved-main"
        title="Click to insert. Right-click for more."
        onClick={(e) => {
          if (press.consumed() || e.detail > 1) return;
          insert('@' + saved.name);
          closeDrawer();
        }}
      >
        <span class="saved-name">@{saved.name}</span>
        {index < 9 && <kbd class="shortcut" title={`Ctrl+${index + 1} or Alt+${index + 1} inserts it`}>Alt+{index + 1}</kbd>}
        <span class="saved-value">
          <Value text={s.session.formatPrimary(saved.value, saved.formatId)} />
        </span>
        <span class="saved-source">{saved.source}</span>
      </button>
      <button class="icon-btn row-more row-delete" aria-label={`Delete @${saved.name}`} title="Delete" onClick={() => s.deleteSaved(saved.name)}>
        <TrashIcon />
      </button>
      <button class="icon-btn row-more" aria-label={`More actions for @${saved.name}`} title="More" aria-haspopup="menu" onClick={(e) => setMenu(anchorOf(e))}>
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
  const [confirm, setConfirm] = useState<Anchor | null>(null);
  return (
    <>
      {list.length === 0 ? (
        <div class="empty-state">
          <p class="empty-title">No saved values</p>
          <p class="muted">
            {isTouch()
              ? 'Press Save to keep a result as @A, @B… Tap one to use it in a calculation.'
              : 'Press Save (Ctrl+S) to keep a result as @A, @B… Click one to use it in a calculation.'}
          </p>
        </div>
      ) : (
        <ul class="saved">
          {list.map((v, i) => (
            <SavedRow key={v.name} name={v.name} index={i} />
          ))}
        </ul>
      )}
      <div class="side-actions">
        <button class="btn" title="Delete every saved value" disabled={list.length === 0} onClick={(e) => setConfirm(anchorOf(e))}>
          <TrashIcon /> Delete all
        </button>
      </div>
      {confirm && (
        <Popover anchor={confirm} onClose={() => setConfirm(null)} class="small-form" label="Delete all saved values">
          <p>Delete every saved value? You can undo it for a few seconds.</p>
          <div class="form-actions">
            <button class="btn" data-autofocus onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              class="btn danger"
              onClick={() => {
                s.clearSaved();
                setConfirm(null);
              }}
            >
              Delete all
            </button>
          </div>
        </Popover>
      )}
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
        onClick={(e) => {
          if (press.consumed() || e.detail > 1) return;
          insert('@' + saved.name);
        }}
      >
        <span class="chip-name">@{saved.name}</span>
        <span class="chip-value">
          <Value text={value} />
        </span>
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
    { label: 'Add to memory (M+)', action: () => s.memoryAdd(1) },
    { label: 'Subtract from memory (M−)', action: () => s.memoryAdd(-1) },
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
        <span class="chip-value">
          <Value text={s.memoryText} />
        </span>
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
      <div class="side-body" role="tabpanel" aria-label={tab === 'tape' ? 'Tape' : 'Saved values'}>
        {tab === 'tape' ? <TapePanel /> : <SavedPanel />}
      </div>
    </div>
  );
}

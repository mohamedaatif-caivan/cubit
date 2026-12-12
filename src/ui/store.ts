import { useEffect, useReducer } from 'preact/hooks';
import { AppState, LayoutMode } from '../core/appState';
import type { CopyPreset } from '../core/copyPreset';
import { DisplayFormat, FormatStyle, Formats } from '../core/formats';
import { CopyRounding } from '../core/copyPreset';
import type { Quantity } from '../core/quantity';
import { CalculatorSession, type UnitHints } from '../core/session';
import { StateFormatError, StateStore } from '../core/stateStore';
import { closeInches, inchesWaiting, isFractionPending } from './typingAids';

const StateKey = 'cubit.state';
const ErrorLogKey = 'cubit.errors';
const ErrorDelayMs = 500;
/** An inch fraction part-way typed (2 5" on its way to 2 5/8"), or inches still without their mark (5'3), get longer before they're underlined. */
const FractionErrorDelayMs = 2500;
const ToastMs = 1600;
const ActionToastMs = 5000;
const UndoMs = 6000;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Remembers the last few errors so "Download a problem report" has something to show. */
export function logError(message: string): void {
  const log = (readStorage(ErrorLogKey) ?? '').split('\n').filter(Boolean);
  log.push(`${new Date().toISOString()} ${message.replace(/\s+/g, ' ')}`);
  writeStorage(ErrorLogKey, log.slice(-50).join('\n'));
}

export const errorLog = (): string => readStorage(ErrorLogKey) ?? '';

function loadState(): { state: AppState; warning: string | null } {
  const text = readStorage(StateKey);
  if (text === null) return { state: new AppState(), warning: null };
  try {
    return StateStore.fromJson(text);
  } catch (e) {
    if (!(e instanceof StateFormatError)) throw e;
    const aside = `cubit.state.unreadable-${Date.now()}`;
    writeStorage(aside, text);
    return { state: new AppState(), warning: "Cubit couldn't read its saved data and started fresh. The old data was kept aside." };
  }
}

export interface Notice {
  readonly kind: 'toast' | 'undo';
  readonly text: string;
  readonly id: number;
  /** An optional button next to the text, e.g. Rename after a quick save. */
  readonly action?: { readonly label: string; readonly run: () => void };
  /** The offer only makes sense until something else is typed ("Cleared · Undo"). */
  readonly untilTyping?: boolean;
}

/**
 * Binds CalculatorSession (which holds all calculator behaviour and is unit-tested) to the page:
 * change notifications, saving, the short delay before an error is underlined, toasts and undo.
 */
export class Store {
  state: AppState;
  session: CalculatorSession;
  startupWarning: string | null;
  /** The error underline shows after a short pause, so it doesn't flash while typing. */
  errorShown = false;
  /** After Enter on a bad calculation, the short error replaces the caption under the result. */
  errorRevealed = false;
  toastNotice: Notice | null = null;
  undoNotice: Notice | null = null;
  historyIndex = -1;
  /** The half-typed calculation, kept while ↑/↓ shows earlier ones. */
  private draft = '';
  settingsOpen = false;
  sideOpen = false;
  /** The side panel's tab, kept while the narrow-window drawer closes and opens. */
  sideTab: 'tape' | 'saved' = 'tape';

  /** What a screen reader is told after Enter: the calculation and its result, or why it failed. */
  spoken = '';
  /** Nothing has been typed since the Undo offer appeared, so Ctrl+Z means that deletion. */
  undoFresh = false;

  private listeners = new Set<() => void>();
  /** Something changed since the last save. A window that changed nothing never writes over another's data. */
  private dirty = false;
  private saveFailed = false;
  private saveTimer: number | undefined;
  private errorTimer: number | undefined;
  private toastTimer: number | undefined;
  private undoTimer: number | undefined;
  private noticeId = 0;

  constructor() {
    const { state, warning } = loadState();
    this.state = state;
    this.startupWarning = warning;
    this.session = new CalculatorSession(state);
  }

  get settings() {
    return this.state.settings;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  changed(): void {
    for (const l of this.listeners) l();
  }

  // ---------------- Persistence ----------------

  requestSave(): void {
    this.dirty = true;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), 400);
  }

  saveNow(): void {
    window.clearTimeout(this.saveTimer);
    if (!this.dirty) return;
    if (writeStorage(StateKey, StateStore.toJson(this.state))) {
      this.dirty = false;
      this.saveFailed = false;
      return;
    }
    // Said once, and never over a notice that has a button (Rename, Undo) waiting to be pressed.
    if (!this.saveFailed && !this.toastNotice?.action) this.toast("Couldn't save your data. It will retry on the next change.");
    this.saveFailed = true;
  }

  /**
   * Another window of Cubit saved: show its tape, saved values and settings here too, so the two never
   * write over each other. What's being typed here stays.
   */
  adopt(text: string): void {
    let loaded: AppState;
    try {
      loaded = StateStore.fromJson(text).state;
    } catch {
      return; // not something this version can read: keep what we have
    }
    const typed = this.session.input;
    window.clearTimeout(this.saveTimer);
    this.dirty = false;
    this.state = loaded;
    this.session = new CalculatorSession(loaded);
    this.session.setInput(typed);
    this.historyIndex = -1;
    this.renaming = null;
    this.updateError();
    this.changed();
  }

  /** Replaces everything with an imported data file (a backup or the desktop app's state.json). */
  importState(text: string): { ok: boolean; message: string | null } {
    // Only a Cubit backup or the desktop app's state.json: both have a schema number and settings.
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { ok: false, message: 'Not a Cubit data file.' };
    }
    const looksRight = typeof raw === 'object' && raw !== null && typeof (raw as { schema?: unknown }).schema === 'number' && typeof (raw as { settings?: unknown }).settings === 'object';
    if (!looksRight) return { ok: false, message: 'Not a Cubit data file.' };
    try {
      const { state, warning } = StateStore.fromJson(text);
      this.state = state;
      this.session = new CalculatorSession(state);
      this.historyIndex = -1;
      this.renaming = null;
      this.dirty = true;
      this.saveNow();
      this.changed();
      return { ok: true, message: warning };
    } catch (e) {
      if (e instanceof StateFormatError) return { ok: false, message: e.message };
      throw e;
    }
  }

  exportState(): string {
    return StateStore.toJson(this.state);
  }

  // ---------------- Input ----------------

  setInput(text: string): void {
    if (text === this.session.input) return;
    this.session.setInput(text);
    this.undoFresh = false;
    if (this.toastNotice?.untilTyping && text.length > 0) this.dismissToast(false);
    this.errorRevealed = false;
    this.updateError();
    this.changed();
  }

  private updateError(): void {
    window.clearTimeout(this.errorTimer);
    if (this.session.error === null) this.errorShown = false;
    else if (!this.errorShown)
      this.errorTimer = window.setTimeout(() => {
        this.errorShown = true;
        this.changed();
      }, isFractionPending(this.session.input) || inchesWaiting(this.session.input) ? FractionErrorDelayMs : ErrorDelayMs);
  }

  get errorRange() {
    return this.errorShown ? this.session.errorRange : null;
  }

  get errorCaption(): string | null {
    return this.errorRevealed ? this.session.error : null;
  }

  hintsAt(caret: number): UnitHints {
    return this.session.hintsAt(caret);
  }

  continueFromAnswer(previous: string, current: string): string | null {
    return this.session.continueFromAnswer(previous, current);
  }

  /** Adds the current result to the tape. False (and the error is revealed) when it can't be calculated. */
  commit(): boolean {
    if (!this.session.isTyping) return false;
    // 5'3 then Enter: inches after feet get their mark, as when an operator follows them.
    const closed = closeInches(this.session.input);
    if (closed !== null) this.session.setInput(closed);
    const typed = this.session.input;
    const entry = this.session.commit();
    if (entry === null) {
      window.clearTimeout(this.errorTimer);
      this.errorShown = true;
      this.errorRevealed = true;
      this.spoken = this.session.error ?? '';
      this.changed();
      return false;
    }
    const shown = this.session.display;
    this.spoken = shown ? `${typed} = ${shown.isApprox ? 'about ' : ''}${shown.text}` : '';
    this.historyIndex = -1;
    this.draft = '';
    this.errorRevealed = false;
    this.updateError();
    this.requestSave();
    this.changed();
    void keepStorage();
    return true;
  }

  /** C / Esc: clears the input, or the answer when the input is already empty. */
  clear(): void {
    this.historyIndex = -1;
    if (this.session.input.length > 0) this.setInput('');
    else {
      this.session.clearAnswer();
      this.changed();
    }
  }

  /** ↑ / ↓ through earlier calculations. Returns the text to show, or null when there's no history. */
  recall(direction: 1 | -1): string | null {
    const history = this.session.history;
    if (history.length === 0) return null;
    if (direction === -1 && this.historyIndex < 0) return null;
    // Leaving the half-typed calculation keeps it, so ↓ past the newest entry brings it back.
    if (this.historyIndex < 0) this.draft = this.session.input;
    const next = this.historyIndex + direction;
    this.historyIndex = next < -1 ? -1 : next > history.length - 1 ? history.length - 1 : next;
    return this.historyIndex < 0 ? this.draft : history[this.historyIndex];
  }

  // ---------------- Notices ----------------

  /** A short message. It shows next to an Undo offer rather than replacing it. */
  toast(text: string, action?: Notice['action'], untilTyping = false): void {
    window.clearTimeout(this.toastTimer);
    this.toastNotice = { kind: 'toast', text: text.length > 60 ? text.slice(0, 57) + '…' : text, id: ++this.noticeId, action, untilTyping };
    this.toastTimer = window.setTimeout(() => {
      this.toastNotice = null;
      this.changed();
    }, action ? ActionToastMs : ToastMs);
    this.changed();
  }

  /** Takes the short message away now: its button was pressed, or it no longer applies. */
  dismissToast(notify = true): void {
    if (this.toastNotice === null) return;
    window.clearTimeout(this.toastTimer);
    this.toastNotice = null;
    if (notify) this.changed();
  }

  /** A deletion happened: offer Undo for a few seconds (the button, or Ctrl+Z). */
  private undoable(description: string): void {
    window.clearTimeout(this.undoTimer);
    this.undoNotice = { kind: 'undo', text: description, id: ++this.noticeId };
    this.undoFresh = true;
    this.undoTimer = window.setTimeout(() => {
      this.undoNotice = null;
      this.changed();
    }, UndoMs);
    this.changed();
  }

  undo(): void {
    window.clearTimeout(this.undoTimer);
    this.undoNotice = null;
    if (!this.session.undo()) {
      this.changed();
      return;
    }
    this.requestSave();
    this.changed();
  }

  // ---------------- Copy ----------------

  copyText(preset?: CopyPreset): string | null {
    return this.session.copyText(preset);
  }

  /** Puts text on the clipboard and says so. False when there was nothing to copy or the clipboard refused. */
  async copy(text: string | null, confirmation?: string): Promise<boolean> {
    if (!text) {
      this.toast(this.session.isStale ? (this.session.error ?? 'Fix the calculation first') : 'Nothing to copy yet');
      return false;
    }
    if (!(await writeClipboard(text))) {
      this.toast('Clipboard unavailable, try again');
      return false;
    }
    this.toast(confirmation ?? 'Copied ' + text);
    return true;
  }

  /** The Copy button and Ctrl+C. Shift+click adds the unit to decimal values ("1676.4 mm"), as on the unit tiles. */
  copyCurrent(withUnit = false): void {
    const preset = this.settings.copyPreset;
    void this.copy(this.session.copyText(withUnit ? { ...preset, includeUnit: true } : preset));
  }

  get copyTooltip(): string {
    const preset = this.settings.copyPreset;
    const format = preset.formatId === null ? 'the display format' : (Formats.byId(preset.formatId)?.label ?? 'the display format');
    const rounding =
      preset.rounding === CopyRounding.AsShown
        ? 'as shown'
        : preset.rounding === CopyRounding.Up
          ? 'rounded up'
          : preset.rounding === CopyRounding.Down
            ? 'rounded down'
            : 'rounded to nearest';
    return `Copy in ${format}, ${rounding} (Ctrl+C) · Shift+click copies with the unit`;
  }

  rememberCopyPreset(preset: CopyPreset): void {
    this.settings.copyPreset = preset;
    this.requestSave();
    this.changed();
  }

  // ---------------- Answer unit ----------------

  /** A unit tile was clicked: answers show in it from now on (Auto turns off). */
  pickUnit(format: DisplayFormat): void {
    const wasAuto = this.settings.answerFollowsInput;
    const before = this.settings.primaryFor(format.power).id;
    this.session.pickUnit(format);
    this.settingsChanged();
    // Auto is one press away, since picking a unit turned it off.
    if (wasAuto || before !== format.id)
      this.toast(`Answers in ${format.label.toLowerCase()}`, wasAuto ? { label: 'Auto', run: () => this.setAnswerFollowsInput(true) } : undefined);
  }

  /** Rearranges the unit tiles: `format` goes just before `target`, or just after it. */
  moveUnit(format: DisplayFormat, target: DisplayFormat, after = false): void {
    this.settings.placeFormat(format, target, after);
    this.settingsChanged();
  }

  setAnswerFollowsInput(follow: boolean): void {
    if (follow === this.settings.answerFollowsInput) return;
    this.session.setAnswerFollowsInput(follow);
    this.settingsChanged();
  }

  toggleAuto(): void {
    this.setAnswerFollowsInput(!this.settings.answerFollowsInput);
    const label = this.session.display?.format.label.toLowerCase() ?? 'chosen unit';
    this.toast(this.settings.answerFollowsInput ? 'Answer in first unit typed' : 'Answer in ' + label);
  }

  /** Re-renders everything after a setting changed. */
  settingsChanged(): void {
    this.session.refresh();
    this.updateError();
    this.requestSave();
    this.changed();
  }

  // ---------------- Layout ----------------

  setLayout(layout: LayoutMode): void {
    this.settings.layout = layout;
    this.requestSave();
    this.changed();
  }

  toggleLayout(): void {
    this.setLayout(this.settings.layout === 'Compact' ? 'Full' : 'Compact');
  }

  openSettings(open: boolean): void {
    if (open === this.settingsOpen) return;
    this.settingsOpen = open;
    this.changed();
  }


  setSideTab(tab: 'tape' | 'saved'): void {
    if (tab === this.sideTab) return;
    this.sideTab = tab;
    this.changed();
  }

  setSideOpen(open: boolean): void {
    if (open === this.sideOpen) return;
    this.sideOpen = open;
    this.changed();
  }

  // ---------------- Tape ----------------

  deleteTape(id: string): void {
    if (!this.session.deleteTape(id)) return;
    this.requestSave();
    this.undoable(this.session.lastUndo!.description);
  }

  clearTape(): void {
    if (this.state.tape.length === 0) return;
    this.session.clearTape();
    this.requestSave();
    this.undoable(this.session.lastUndo!.description);
  }

  setNote(id: string, note: string | null): void {
    if (!this.session.setNote(id, note)) return;
    this.requestSave();
    this.changed();
  }

  // ---------------- Saved values ----------------

  /** Why the result can't be saved right now (nothing yet, or the calculation has an error), or null. */
  get saveProblem(): string | null {
    if (this.session.isStale) return this.session.error ?? 'Fix the calculation first';
    return this.session.shown === null ? 'Nothing to save yet' : null;
  }

  /** Null on success, otherwise the reason it couldn't be saved. */
  save(name: string, value: Quantity | null = null, source: string | null = null, formatId: string | null = null): string | null {
    const problem = this.session.save(name, value, source, formatId);
    if (problem) return problem;
    this.updateError();
    this.requestSave();
    this.toast(`Saved as @${name.trim().replace(/^@+/, '')}`);
    return null;
  }

  /** Save button / Ctrl+S: keeps the result (or `value`) in the next free slot and offers Rename. */
  saveToSlot(value: Quantity | null = null, source: string | null = null, formatId: string | null = null): string | null {
    const result = this.session.saveToSlot(value, source, formatId);
    if ('problem' in result) {
      this.toast(result.problem);
      return null;
    }
    this.updateError();
    this.requestSave();
    const name = result.name;
    this.toast(`Saved as @${name}`, { label: 'Rename', run: () => this.requestRename(name) });
    return name;
  }

  /** Null on success, otherwise the reason. */
  renameSaved(from: string, to: string): string | null {
    const problem = this.session.renameSaved(from, to);
    if (problem) return problem;
    // A calculation being typed keeps pointing at the value under its new name.
    const old = from.trim().replace(/^@+/, '');
    const renamed = to.trim().replace(/^@+/, '');
    const typed = this.session.input;
    const rewritten = typed.replace(new RegExp(`@${old}(?![A-Za-z0-9_])`, 'gi'), '@' + renamed);
    if (rewritten !== typed) this.session.setInput(rewritten);
    this.updateError();
    this.requestSave();
    this.changed();
    return null;
  }

  /** The saved value whose rename form is open (shown by its chip, or the Saved values list). */
  renaming: string | null = null;

  requestRename(name: string | null): void {
    if (name !== null) {
      if (this.settingsOpen || !this.state.savedValues.some((v) => v.name === name)) return;
      window.clearTimeout(this.toastTimer);
      this.toastNotice = null;
    }
    this.renaming = name;
    this.changed();
  }

  clearSaved(): void {
    if (!this.session.clearSaved()) return;
    this.renaming = null;
    this.updateError();
    this.requestSave();
    this.undoable(this.session.lastUndo!.description);
  }

  deleteSaved(name: string): void {
    if (!this.session.deleteSaved(name)) return;
    if (this.renaming === name) this.renaming = null;
    this.updateError();
    this.requestSave();
    this.undoable(this.session.lastUndo!.description);
  }

  // ---------------- Memory ----------------

  memoryAdd(sign: 1 | -1): void {
    const message = this.session.memoryAdd(sign);
    if (message) {
      this.toast(message);
      return;
    }
    this.updateError();
    this.requestSave();
    this.changed();
  }

  memoryClear(): void {
    this.session.memoryClear();
    this.updateError();
    this.requestSave();
    this.changed();
  }

  get memoryText(): string {
    return this.state.memory ? this.session.formatPrimary(this.state.memory) : '';
  }
}

/** Today's date as the user's clock has it, for file names (2026-12-12). */
export function today(): string {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A short unit name for labels: ft-in, in, mm, ft². */
export function shortName(format: DisplayFormat): string {
  return format.style === FormatStyle.FeetInches ? 'ft-in' : format.style === FormatStyle.FractionalInches ? 'in' : (format.unit?.symbol ?? format.label);
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers or a page without focus: fall back to a hidden textarea.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

/**
 * Asks the browser to keep Cubit's data instead of clearing it when space runs low or the site goes
 * unused (Safari clears sites that aren't installed after 7 days). Asked once there's something to keep.
 */
let storageAsked = false;
async function keepStorage(): Promise<void> {
  if (storageAsked) return;
  storageAsked = true;
  try {
    if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.();
  } catch {
    // Not supported: nothing to do.
  }
}

export const store = new Store();

/** Re-renders the calling component whenever the store changes. */
export function useStore(): Store {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => store.subscribe(() => bump(undefined)), []);
  return store;
}

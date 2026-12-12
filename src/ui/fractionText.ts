import { Lexer, TokenKind } from '../core/lexer';

/** A fraction inside a line of text: the numerator is [start, slash), the denominator (slash, end). */
export interface FractionRange {
  readonly start: number;
  readonly slash: number;
  readonly end: number;
}

const InchMarks = '"″”“';
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';

/**
 * The fractions in a calculation, found the way the calculator reads them: 1/2, 3 1/2 and 6-1/2" hold a
 * fraction; 1.5/2, 8' / 2 and @A1/2 are divisions. With `unfinished`, a numerator and its bar count
 * too while the denominator is still to come (2 5/ at the end, or 2 5/" in front of the inch mark).
 */
export function inputFractions(text: string, unfinished = false): FractionRange[] {
  const out: FractionRange[] = [];
  if (!text.includes('/')) return out;
  const tokens = Lexer.tokenizePartial(text);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind !== TokenKind.Number) continue;
    const at = text.indexOf('/', t.start);
    if (at >= 0 && at < t.end) {
      let start = at;
      while (start > t.start && isDigit(text[start - 1])) start--;
      let end = at + 1;
      while (end < t.end && isDigit(text[end])) end++;
      if (start < at && end > at + 1) out.push({ start, slash: at, end });
      continue;
    }
    if (!unfinished || !t.isIntegerLiteral || text[t.end] !== '/') continue;
    let start = t.end;
    while (start > t.start && isDigit(text[start - 1])) start--;
    // Only the number's own digits (never 1,250/ or a mixed number's whole part).
    if (start !== t.start && text[start - 1] !== ' ') continue;
    const after = text[t.end + 1];
    if (start < t.end && (after === undefined || InchMarks.includes(after))) out.push({ start, slash: t.end, end: t.end + 1 });
  }
  return out;
}

/** The fractions in a formatted value (5'-6 1/2", 1,250 3/8"), which isn't always something the calculator can read back. */
export function textFractions(text: string): FractionRange[] {
  const out: FractionRange[] = [];
  let i = 0;
  while (i < text.length) {
    if (!isDigit(text[i])) {
      i++;
      continue;
    }
    const start = i;
    while (isDigit(text[i])) i++;
    if (text[i] !== '/' || !isDigit(text[i + 1])) continue;
    const slash = i;
    i++;
    while (isDigit(text[i])) i++;
    const before = text[start - 1];
    if (before === '.' || before === ',' || text[i] === '.') continue;
    out.push({ start, slash, end: i });
  }
  return out;
}

const SubZero = 0x2080;
/** Stands in for the fraction's bar once a denominator follows it: the invisible separator, which takes no room. */
const Bar = '\u2063';
/** Stands in for the bar while the denominator is still to come: it keeps room for the empty box drawn there. */
const OpenBar = '\u2044';
/** Stands in for the space between whole inches and their fraction, so the two sit close together. */
const HairSpace = '\u200a';
/**
 * Stand-ins for digits that take no room at all (format characters nobody types): 11/16 drawn one over
 * the other is two digits wide, not four, so the last digit of its denominator must not widen the box.
 */
const Hidden = '\u2061\u2062\u2064\u206a\u206b\u206c\u206d\u206e\u206f\u180e';
const toSub = (digits: string): string => [...digits].map((d) => String.fromCharCode(SubZero + d.charCodeAt(0) - 48)).join('');
const toHidden = (digits: string): string => [...digits].map((d) => Hidden[d.charCodeAt(0) - 48]).join('');

/**
 * The text the calculation box holds for `text`. A fraction's digits and bar are swapped, one for one,
 * for stand-ins (narrow subscript digits, and characters that take no room), and the space between
 * whole inches and their fraction for a hair space, so the box keeps just the room the fraction needs
 * when it is drawn one number over the other. Positions don't change, and `plainText` undoes it.
 */
export function boxText(text: string): string {
  const fractions = inputFractions(text, true);
  if (fractions.length === 0) return text;
  let out = '';
  let at = 0;
  for (const f of fractions) {
    const mixed = text[f.start - 1] === ' ' && isDigit(text[f.start - 2]) && f.start - 1 >= at;
    out += text.slice(at, mixed ? f.start - 1 : f.start) + (mixed ? HairSpace : '');
    const top = text.slice(f.start, f.slash);
    const bottom = text.slice(f.slash + 1, f.end);
    // Room for one digit more than the longer of the two numbers; the rest of the denominator takes none.
    const shown = bottom.length - (bottom.length === 0 ? 0 : (top.length < bottom.length ? top.length : bottom.length) - 1);
    out += toSub(top) + (bottom.length === 0 ? OpenBar : Bar) + toSub(bottom.slice(0, shown)) + toHidden(bottom.slice(shown));
    at = f.end;
  }
  return out + text.slice(at);
}

/** The calculation as typed, from what the box holds. */
export function plainText(box: string): string {
  let out = '';
  for (let i = 0; i < box.length; i++) {
    const c = box[i];
    const code = box.charCodeAt(i);
    const hidden = Hidden.indexOf(c);
    if (code >= SubZero && code <= SubZero + 9) out += String.fromCharCode(48 + code - SubZero);
    else if (hidden >= 0) out += String.fromCharCode(48 + hidden);
    else if (c === Bar || c === OpenBar) out += '/';
    else if (c === HairSpace) out += ' ';
    else out += c;
  }
  return out;
}

/**
 * Text from outside (pasted, or dropped in) as a calculation. The invisible characters the box uses
 * for itself mean nothing there, and are dropped rather than read as digits.
 */
export function outsideText(text: string): string {
  let kept = '';
  for (const c of text) if (c !== Bar && Hidden.indexOf(c) < 0) kept += c;
  return plainText(kept);
}

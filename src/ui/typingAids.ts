/** A calculation's text and caret after an edit. */
export interface Edited {
  readonly text: string;
  readonly caret: number;
}

const InchMarks = '"″”“';
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isInchMark = (c: string | undefined): boolean => c !== undefined && c.length === 1 && InchMarks.includes(c);

/** True when `text` ends with whole inches and their mark: 2", 5'6", but not 2 1/2" or 2.5". */
function endsWithWholeInches(text: string): boolean {
  if (!isInchMark(text[text.length - 1])) return false;
  let i = text.length - 2;
  if (!isDigit(text[i])) return false;
  while (i >= 0 && isDigit(text[i])) i--;
  // Not the end of a decimal or a fraction, and not the fraction of a mixed number.
  return text[i] !== '.' && text[i] !== '/';
}

/**
 * True when `text` ends with feet and then a bare number: 5'3, 5'3.5, 5' 3 1/2. Only inches can follow
 * feet like that, so their mark can be written for them (as a construction calculator assumes it).
 * Not 5'-3: with the hyphen read as minus, that is a subtraction.
 */
export const inchesWaiting = (text: string): boolean => /['′’‘] ?(?:\d+(?:\.\d+)?(?: \d+\/\d+)?|\d+\/\d+)$/.test(text);

/** The calculation with the inch mark written after feet and a bare number at its end (5'3 → 5'3"), or null when there's nothing to add. */
export function closeInches(text: string): string | null {
  const trimmed = text.trimEnd();
  return inchesWaiting(trimmed) ? trimmed + '"' : null;
}

/** What was typed carries on the calculation after a finished measurement: an operator or a closing bracket. */
const movesOn = (typed: string): boolean => /^(?: [+\-−–x×*÷] ?|[+×*÷)xX−])$/.test(typed);

/**
 * Typing inches the way a construction calculator takes them: the whole inches, the inch key, then the
 * fraction. 2 " 5 / 8 gives 2 5/8": a digit typed straight after an inch mark goes in front of the mark
 * as the start of a fraction, and the caret stays in front of the mark while the fraction is typed.
 * Anything else typed there (an operator, a unit) goes after the mark, and deleting the fraction puts
 * the caret back after the mark. A digit straight after an inch mark has no other meaning: 2"5 can't be
 * calculated.
 *
 * `previous` is the text before the edit, `current` after it, with the caret at `caret`. Returns the
 * text and caret to use instead, or null to keep the edit as it is.
 */
export function inchFractionEdit(previous: string, current: string, caret: number): Edited | null {
  const grown = current.length - previous.length;
  if (grown > 0) {
    const at = caret - grown;
    // Only a plain insertion at the caret; replacing a selection or pasting over text is left alone.
    if (at < 0 || previous.slice(0, at) !== current.slice(0, at) || previous.slice(at) !== current.slice(caret)) return null;
    const typed = current.slice(at, caret);
    const before = previous.slice(0, at);
    const after = previous.slice(at);

    // 2"| then 5: the digit starts the fraction, in front of the mark.
    if (typed.length === 1 && isDigit(typed) && endsWithWholeInches(before) && !isDigit(after[0]) && after[0] !== '/' && after[0] !== '.') {
      const head = before.slice(0, -1);
      return { text: `${head} ${typed}${before[before.length - 1]}${after}`, caret: head.length + 2 };
    }

    // 5'3 then + : the 3 is inches, and gets its mark.
    if (movesOn(typed) && inchesWaiting(before) && !isInchMark(after[0]) && !isDigit(after[0]) && after[0] !== '.' && after[0] !== '/') {
      return { text: `${before}"${typed}${after}`, caret: before.length + 1 + typed.length };
    }

    // 2 5/8|" then + : the fraction is finished, so what's typed belongs after the mark.
    if (isInchMark(after[0]) && !isDigit(typed[0])) {
      const numerator = /\d \d+$/.test(before);
      const fraction = /\d \d+\/\d*$/.test(before);
      if ((numerator && typed !== '/') || fraction) {
        const kept = isInchMark(typed) ? '' : typed; // pressing the inch key again just steps over the mark
        return { text: before + after[0] + kept + after.slice(1), caret: before.length + 1 + kept.length };
      }
    }
    return null;
  }

  if (grown === -1) {
    if (previous.slice(0, caret) !== current.slice(0, caret) || previous.slice(caret + 1) !== current.slice(caret)) return null;
    // 2 5|" with the 5 deleted: back to 2"| rather than a stray space in front of the mark.
    if (isDigit(previous[caret]) && isInchMark(current[caret])) {
      const gap = /\d( +)$/.exec(current.slice(0, caret));
      if (gap) {
        const head = current.slice(0, caret - gap[1].length);
        return { text: head + current.slice(caret), caret: head.length + 1 };
      }
    }
  }
  return null;
}

/**
 * An inch fraction is on its way (2 5" or 2 5/" before the 8): it can't be calculated yet, but it isn't
 * a mistake either, so its error underline waits longer.
 */
export const isFractionPending = (text: string): boolean => /\d \d+\/?["″”“]/.test(text);

import type { ComponentChild } from 'preact';
import { type FractionRange, textFractions } from './fractionText';

/**
 * A fraction drawn as on a tape measure or a construction calculator: one number over the other. The
 * bar stays in the text (unseen) so a screen reader and the clipboard still get 1/2. An empty
 * denominator is a fraction still being typed.
 */
export function Frac({ n, d }: { n: string; d: string }) {
  return (
    <span class="frac">
      <span class="frac-n">{n}</span>
      <span class="frac-bar">
        <span>/</span>
      </span>
      <span class={d.length > 0 ? 'frac-d' : 'frac-d empty'}>{d}</span>
    </span>
  );
}

const isSpace = (c: string): boolean => c === ' ' || c === '\u2002' || c === '\u2009' || c === '\u00a0';

/**
 * `text` from `from` to `to` with its fractions stacked. The space between whole inches and their
 * fraction becomes a narrow gap: 6 1/2 reads as one number.
 */
export function fractionParts(text: string, fractions: readonly FractionRange[], from = 0, to = text.length): ComponentChild[] {
  const parts: ComponentChild[] = [];
  let at = from;
  for (const f of fractions) {
    if (f.start < at || f.end > to) continue;
    let gap = f.start;
    while (gap > at && isSpace(text[gap - 1])) gap--;
    const mixed = gap < f.start && gap > 0 && text[gap - 1] >= '0' && text[gap - 1] <= '9';
    if (!mixed) gap = f.start;
    if (gap > at) parts.push(text.slice(at, gap));
    if (mixed) parts.push(<span class="frac-gap">{text.slice(gap, f.start)}</span>);
    parts.push(<Frac n={text.slice(f.start, f.slash)} d={text.slice(f.slash + 1, f.end)} />);
    at = f.end;
  }
  if (at < to) parts.push(text.slice(at, to));
  return parts;
}

/** A formatted value (a result, a unit tile, a tape row) with its fractions stacked. */
export function Value({ text }: { text: string }) {
  const fractions = text.includes('/') ? textFractions(text) : [];
  return <>{fractions.length === 0 ? text : fractionParts(text, fractions)}</>;
}

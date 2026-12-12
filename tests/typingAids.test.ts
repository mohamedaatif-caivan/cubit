import { describe, expect, it } from 'vitest';
import { CalcEngine } from '../src/core/calcEngine';
import { HyphenAfterFeet } from '../src/core/parser';
import { closeInches, inchFractionEdit, inchesWaiting, isFractionPending } from '../src/ui/typingAids';

/** Types `keys` one at a time at the caret, applying the typing aid after each, as the calculation box does. */
function type(keys: string[], start = '', startCaret = start.length): { text: string; caret: number } {
  let text = start;
  let caret = startCaret;
  for (const key of keys) {
    const previous = text;
    if (key === '⌫') {
      if (caret === 0) continue;
      text = text.slice(0, caret - 1) + text.slice(caret);
      caret--;
    } else {
      text = text.slice(0, caret) + key + text.slice(caret);
      caret += key.length;
    }
    const aid = inchFractionEdit(previous, text, caret);
    if (aid) ({ text, caret } = aid);
  }
  return { text, caret };
}

const value = (text: string): string | null => {
  const result = CalcEngine.evaluate(text, { savedValues: new Map(), answer: null, memory: null, hyphenAfterFeet: HyphenAfterFeet.FeetAndInches, assumeUnits: true, answerUnit: null });
  return result.value ? result.value.si.toString() : null;
};

describe('typing an inch fraction after the inch mark', () => {
  it('2 " 5 / 8 gives 2 5/8"', () => {
    const typed = type(['2', '"', '5', '/', '8']);
    expect(typed.text).toBe('2 5/8"');
    expect(typed.caret).toBe(5); // still in front of the mark, so more digits join the fraction
    expect(value(typed.text)).toBe(value('2.625in'));
  });

  it('shows each step with the typing in front of the mark', () => {
    expect(type(['2', '"', '5']).text).toBe('2 5"');
    expect(type(['2', '"', '5', '/']).text).toBe('2 5/"');
    expect(type(['2', '"', '1', '1', '/', '1', '6']).text).toBe('2 11/16"');
  });

  it('works for the inches of feet and inches', () => {
    expect(type(['5', "'", '6', '"', '1', '/', '2']).text).toBe('5\'6 1/2"');
    expect(value('5\'6 1/2"')).toBe(value('66.5in'));
  });

  it('an operator after the fraction goes after the mark', () => {
    expect(type(['2', '"', '5', '/', '8', ' + ', '1', '"']).text).toBe('2 5/8" + 1"');
    expect(type(['2', '"', '5', '/', '8', ' x ', '3']).text).toBe('2 5/8" x 3');
    expect(type(['2', '"', '5', '/', '8', ')']).text).toBe('2 5/8")');
  });

  it('pressing the inch key again steps over the mark instead of doubling it', () => {
    const typed = type(['2', '"', '5', '/', '8', '"']);
    expect(typed.text).toBe('2 5/8"');
    expect(typed.caret).toBe(6);
  });

  it('a second fraction in the same calculation works the same way', () => {
    expect(type(['2', '"', '5', '/', '8', ' + ', '3', '"', '1', '/', '4']).text).toBe('2 5/8" + 3 1/4"');
  });

  it('deleting the fraction returns to the whole inches with the caret after the mark', () => {
    const typed = type(['2', '"', '5', '/', '8', '⌫', '⌫', '⌫']);
    expect(typed.text).toBe('2"');
    expect(typed.caret).toBe(2);
    // …so the next key carries on as before.
    expect(type([' + ', '1', '"'], typed.text, typed.caret).text).toBe('2" + 1"');
  });

  it('leaves inches that already have a fraction or a decimal alone', () => {
    expect(type(['3'], '2 1/2"').text).toBe('2 1/2"3');
    expect(type(['3'], '2.5"').text).toBe('2.5"3');
    expect(type(['3'], '6-1/2"').text).toBe('6-1/2"3');
  });

  it('leaves ordinary typing alone', () => {
    expect(type(['5', "'", '6', '"', ' + ', '1', '.', '2', 'm']).text).toBe('5\'6" + 1.2m');
    expect(type(['1', '2', "'", ' x ', '1', '4', "'"]).text).toBe("12' x 14'");
    expect(type(['6', '"', ' / ', '4']).text).toBe('6" / 4');
    expect(type(['3', ' ', '1', '/', '2', '"']).text).toBe('3 1/2"');
    expect(inchFractionEdit("5' 6\"", "5' \"", 3)).toBeNull(); // deleting inches after feet keeps the space
  });

  it('leaves a digit typed in front of other digits or over a selection alone', () => {
    expect(type(['1'], '2"5', 2).text).toBe('2"15');
    expect(inchFractionEdit('2" + 9', '2"5', 3)).toBeNull(); // a selection replaced by 5
  });

  it('text typed in front of the mark of a finished number without a fraction stays where it was typed', () => {
    expect(type(['0'], '12"', 2).text).toBe('120"');
    expect(type([' + '], "5' 6\"", 4).text).toBe("5' 6 + \"");
  });

  it('knows an unfinished fraction from a mistake', () => {
    expect(isFractionPending('2 5"')).toBe(true);
    expect(isFractionPending('5\'6 1/" + 2')).toBe(true);
    expect(isFractionPending('2 5/8"')).toBe(false);
    expect(isFractionPending('2"')).toBe(false);
    expect(isFractionPending("5' 6\"")).toBe(false);
  });

  it('every text the aid produces on the way is one the engine rejects or reads as the fraction', () => {
    // The steps on the way can't be calculated (so nothing valid is being rewritten)…
    expect(value('2"5')).toBeNull();
    expect(value('2 5"')).toBeNull();
    expect(value('2 5/"')).toBeNull();
    // …and the finished text is the mixed number.
    expect(value('2 5/8"')).toBe(value('2in + 5/8in'));
  });
});

describe('inches after feet get their mark', () => {
  it('an operator after 5\'3 writes the inch mark', () => {
    expect(type(['5', "'", '3', ' + ']).text).toBe('5\'3" + ');
    expect(type(['5', "'", '3', ' × ']).text).toBe('5\'3" × ');
    expect(type(['5', "'", '3', '.', '5', '+']).text).toBe('5\'3.5"+');
    expect(type(['(', '5', "'", '3', ')']).text).toBe('(5\'3")');
    expect(value('5\'3" + 2"')).toBe(value('5ft + 5in'));
  });

  it('leaves alone what is not inches after feet', () => {
    expect(type(['5', "'", ' + ']).text).toBe("5' + ");
    expect(type(['5', "'", '3', '"', ' + ']).text).toBe('5\'3" + ');
    expect(type(['5', "'", '-', '3', '+']).text).toBe("5'-3+"); // may be a subtraction
    expect(type(['5', "'", '3', '/']).text).toBe("5'3/"); // a fraction on its way
    expect(type(['5', 'm', '3', ' + ']).text).toBe('5m3 + ');
    expect(type(['3', ' + ']).text).toBe('3 + ');
  });

  it('closeInches finishes a calculation that ends with them', () => {
    expect(closeInches("5'3")).toBe('5\'3"');
    expect(closeInches("2 x 5'3 1/2 ")).toBe('2 x 5\'3 1/2"');
    expect(closeInches('5\'3"')).toBeNull();
    expect(closeInches("5'")).toBeNull();
    expect(closeInches('12 + 3')).toBeNull();
    expect(inchesWaiting("5'-3")).toBe(false);
  });
});

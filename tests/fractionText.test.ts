import { describe, expect, it } from 'vitest';
import { boxText, inputFractions, outsideText, plainText, textFractions } from '../src/ui/fractionText';

const found = (text: string, unfinished = false): string[] => inputFractions(text, unfinished).map((f) => text.slice(f.start, f.end));

describe('fractions in a calculation', () => {
  it('are found the way the calculator reads them', () => {
    expect(found('2 5/8"')).toEqual(['5/8']);
    expect(found('5\'6 1/2" + 3/4')).toEqual(['1/2', '3/4']);
    expect(found('6-1/2"')).toEqual(['1/2']);
    expect(found('11/16')).toEqual(['11/16']);
  });

  it('divisions are not fractions', () => {
    expect(found('1.5/2')).toEqual([]);
    expect(found("8' / 2")).toEqual([]);
    expect(found('10/(2+3)')).toEqual([]);
    expect(found('@A1/2')).toEqual([]);
    expect(found('12 ÷ 4')).toEqual([]);
  });

  it('a fraction being typed counts only where one is on its way', () => {
    expect(found('2 5/', true)).toEqual(['5/']);
    expect(found('2 5/"', true)).toEqual(['5/']);
    expect(found('2 5/')).toEqual([]);
    expect(found('10/(2+3)', true)).toEqual([]);
    expect(found('1,250/', true)).toEqual([]);
  });

  it('the box text keeps every position and turns back into what was typed', () => {
    for (const text of ['2 5/8"', '2 5/"', '5\'6 1/2" + 3/4', '3m²1/2', '(1+2)/3/4', '100/4', "12' x 14'", '', '@wall + 1/2"', '2 11/16"', '15/16 + 1/128', '123/4567890', '11/', '3 11/1"']) {
      const box = boxText(text);
      expect(box.length, text).toBe(text.length);
      expect(plainText(box), text).toBe(text);
    }
    expect(boxText('2 5/8"')).toBe('2\u200a\u2085\u2063\u2088"');
    expect(boxText('1/2 + 3/4')).toBe('\u2081\u2063\u2082 + \u2083\u2063\u2084');
    expect(boxText("12' x 14'")).toBe("12' x 14'");
    // An unfinished fraction keeps room for the box where its denominator will go.
    expect(boxText('2 5/"')).toBe('2\u200a\u2085\u2044"');
    // Two digits over two are drawn two digits wide: the denominator's last digit takes no room.
    expect(boxText('11/16')).toBe('\u2081\u2081\u2063\u2081\u206d');
    expect(boxText('1/16')).toBe('\u2081\u2063\u2081\u2086');
    expect(boxText('15/8')).toBe('\u2081\u2085\u2063\u2088');
    // Squares typed by the user are left alone either way.
    expect(plainText('3m² + 2²')).toBe('3m² + 2²');
  });
});

describe('text from outside', () => {
  it('is read as typed, and never gains digits from invisible characters', () => {
    expect(outsideText('5\u20448"')).toBe('5/8"');
    expect(outsideText('1\u206d2\u180e + 3\u2063')).toBe('12 + 3');
    expect(outsideText("12' x 14'")).toBe("12' x 14'");
  });
});

describe('fractions in a formatted value', () => {
  it('are found beside feet, inches and thousands separators', () => {
    const of = (text: string): string[] => textFractions(text).map((f) => text.slice(f.start, f.end));
    expect(of('5\'-6 1/2"')).toEqual(['1/2']);
    expect(of('1,250 3/8"')).toEqual(['3/8']);
    expect(of('1/16″')).toEqual(['1/16']);
    expect(of('0.5 m')).toEqual([]);
    expect(of('1,676.4 mm')).toEqual([]);
  });
});

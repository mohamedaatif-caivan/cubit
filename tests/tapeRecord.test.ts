import { describe, expect, it } from 'vitest';
import { AppState } from '../src/core/appState';
import { CalcEngine } from '../src/core/calcEngine';
import { Formats } from '../src/core/formats';
import { CalculatorSession } from '../src/core/session';
import { StateStore } from '../src/core/stateStore';

/** Web only: the tape keeps what ans, mem and saved values held, so its entries stay true later. */
const newSession = (): CalculatorSession => new CalculatorSession(new AppState());

function commit(s: CalculatorSession, input: string) {
  s.setInput(input);
  const entry = s.commit();
  expect(entry, `commit '${input}'`).not.toBeNull();
  return entry!;
}

describe('tape records', () => {
  it('ans is written as the value it held', () => {
    const s = newSession();
    commit(s, '2.33m + 8" - 5\'');
    const entry = commit(s, 'ans + 5"');
    expect(entry.input).toBe('1.0092m + 5"');
    expect(entry.uses).toBeUndefined();
  });

  it('editing the entry again gives the same result, whatever ans is now', () => {
    const s = newSession();
    commit(s, '2.33m + 8" - 5\'');
    const entry = commit(s, 'ans + 5"');
    commit(s, '100m');
    s.setInput(entry.input);
    expect(s.result.value!.si.equals(entry.value.si)).toBe(true);
  });

  it('feet-inches answers are written without the hyphen, so either hyphen setting reads them the same', () => {
    const s = newSession();
    commit(s, `10' + 1 1/16"`);
    const entry = commit(s, `ans - 6"`);
    expect(entry.input).toBe(`10'1 1/16" - 6"`);
  });

  it('brackets only where the value could be misread', () => {
    const s = newSession();
    commit(s, `3m`);
    expect(commit(s, 'ans x 2').input).toBe('(3m) x 2');
    commit(s, `2m`);
    expect(commit(s, 'ans²').input).toBe('(2m)²');
    commit(s, `1m - 3m`);
    expect(commit(s, '5m + ans').input).toBe('5m + (-2m)');
  });

  it('a value with no short exact form keeps enough places to stay exact', () => {
    const s = newSession();
    commit(s, `1' / 3`);
    const entry = commit(s, 'ans + 0"');
    s.setInput(entry.input);
    expect(s.result.value!.si.equals(entry.value.si)).toBe(true);
  });

  it('mem is written as its value', () => {
    const s = newSession();
    commit(s, `4'`);
    s.memoryAdd(1);
    expect(commit(s, `mem + 1'`).input).toBe(`4'0" + 1'`);
  });

  it('saved values keep their names and record what they held', () => {
    const s = newSession();
    s.setInput('20.9284m');
    s.save('TFW');
    const entry = commit(s, `22.5m - @tfw + 5' + @TFW`);
    expect(entry.input).toBe(`22.5m - @tfw + 5' + @TFW`);
    expect(entry.uses).toHaveLength(1);
    expect(entry.uses![0].name).toBe('TFW');
    expect(s.formatPrimary(entry.uses![0].value, entry.uses![0].formatId)).toBe('20.9284 m');
  });

  it('what a saved value held survives saving and loading', () => {
    const s = newSession();
    s.setInput('3m');
    s.save('w');
    commit(s, '@w + 1m');
    const loaded = StateStore.fromJson(StateStore.toJson(s.state)).state;
    const uses = loaded.tape[0].uses!;
    expect(uses[0].name).toBe('w');
    expect(uses[0].value.si.equals(s.state.savedValues[0].value.si)).toBe(true);
  });

  it.each([
    [`5'6 1/2"`, 'ft-in'],
    [`17 3/64"`, 'in-frac'],
    [`1' / 7`, 'ft-in'],
    ['1m / 3', 'm'],
    ['-1m / 3', 'm'],
    ['1.23456789m', 'm'],
    ['12.5 ft', 'ft'],
    [`12' x 14'`, 'ft2'],
    ['3m x 4m x 0.1m', 'm3'],
    ['2 / 3', 'num'],
  ])('exact text of %s in %s reads back as the same value', (input, formatId) => {
    const s = newSession();
    s.setInput(input);
    const q = s.result.value!;
    const format = Formats.find(formatId)!;
    const text = CalculatorSession.exactText(q, format, s.settings.precisionFor(format));
    const back = CalcEngine.evaluate(text, s.context).value;
    expect(back, text).not.toBeNull();
    expect(back!.si.equals(q.si), text).toBe(true);
  });
});

describe('tape exports', () => {
  it('copied and CSV tape lines say what saved values held', () => {
    const s = newSession();
    s.setInput('20.9284m');
    s.save('TFW');
    commit(s, `22.5m - @TFW`);
    expect(s.tapeAsText()).toBe('22.5m - @TFW [@TFW 20.9284 m] = 1.5716 m');
    expect(s.tapeAsCsv()).toContain(',22.5m - @TFW [@TFW 20.9284 m],');
  });
});

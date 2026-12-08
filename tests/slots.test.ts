import { describe, expect, it } from 'vitest';
import { AppState } from '../src/core/appState';
import { CalculatorSession } from '../src/core/session';

/** Web-only: one-click Save into named slots, and renaming a saved value. */
const newSession = (): CalculatorSession => new CalculatorSession(new AppState());

describe('save slots', () => {
  it('fills A, B, C… in order and the values work as @names', () => {
    const s = newSession();
    s.setInput(`12'`);
    expect(s.saveToSlot()).toEqual({ name: 'A' });
    s.setInput('3m');
    expect(s.saveToSlot()).toEqual({ name: 'B' });
    s.setInput('@A + 1\'');
    expect(s.display!.text).toBe(`13'-0"`);
  });

  it('skips taken and reserved names (x is the multiply sign)', () => {
    const s = newSession();
    s.setInput('1m');
    for (let i = 0; i < 23; i++) s.saveToSlot();
    const names = s.state.savedValues.map((v) => v.name);
    expect(names[names.length - 1]).toBe('W');
    expect(s.saveToSlot()).toEqual({ name: 'Y' });
    expect(s.saveToSlot()).toEqual({ name: 'Z' });
    expect(s.saveToSlot()).toEqual({ name: 'A2' });
    expect(s.state.savedValues.map((v) => v.name)).not.toContain('X');
  });

  it('a gap left by a deleted slot is reused', () => {
    const s = newSession();
    s.setInput('1m');
    s.saveToSlot();
    s.saveToSlot();
    s.deleteSaved('A');
    expect(s.nextSlotName()).toBe('A');
  });

  it('nothing to save gives a reason instead of a slot', () => {
    const s = newSession();
    expect(s.saveToSlot()).toEqual({ problem: 'Nothing to save yet' });
    expect(s.state.savedValues).toHaveLength(0);
  });

  it('rename keeps the value and its place', () => {
    const s = newSession();
    s.setInput('1m');
    s.saveToSlot();
    s.setInput('2m');
    s.saveToSlot();
    expect(s.renameSaved('a', '@wall')).toBeNull();
    expect(s.state.savedValues.map((v) => v.name)).toEqual(['wall', 'B']);
    s.setInput('@wall + @B to m');
    expect(s.display!.text).toBe('3.0000 m');
  });

  it('rename refuses a taken, reserved or invalid name', () => {
    const s = newSession();
    s.setInput('1m');
    s.saveToSlot();
    s.saveToSlot();
    expect(s.renameSaved('A', 'b')).toBe('@b is already taken. Try another name.');
    expect(s.renameSaved('A', 'ans')).toMatch(/reserved/);
    expect(s.renameSaved('A', '1st')).toMatch(/starting with a letter/);
    expect(s.renameSaved('A', 'a')).toBeNull(); // a change of case is fine
    expect(s.renameSaved('Z', 'q')).toBe('No saved value @Z');
  });
});

describe('values used', () => {
  it('lists each saved value once, in order, with what it holds', () => {
    const s = newSession();
    s.setInput(`8'1 1/8"`);
    s.saveToSlot();
    s.setInput('3m');
    s.saveToSlot();
    s.setInput(`@b + @A x 2 + @A`);
    expect(s.valuesUsed()).toEqual([
      { label: '@B', value: '3.0000 m' },
      { label: '@A', value: `8'-1 1/8"` },
    ]);
  });

  it('shows ans and mem, and leaves out names that do not exist', () => {
    const s = newSession();
    s.setInput(`2'`);
    s.commit();
    s.memoryAdd(1);
    s.setInput('ans + mem + @nope');
    expect(s.valuesUsed()).toEqual([
      { label: 'ans', value: `2'-0"` },
      { label: 'mem', value: `2'-0"` },
    ]);
    expect(s.valuesUsed('ans + 1', false)).toEqual([]);
  });

  it('a plain calculation uses no values', () => {
    const s = newSession();
    s.setInput(`5'6 1/2" + 1.2m`);
    expect(s.valuesUsed()).toEqual([]);
  });
});

describe('clear saved values', () => {
  it('deletes them all and Undo brings them back in order', () => {
    const s = newSession();
    s.setInput('1m');
    s.saveToSlot();
    s.saveToSlot();
    expect(s.clearSaved()).toBe(true);
    expect(s.state.savedValues).toHaveLength(0);
    expect(s.lastUndo!.description).toBe('Deleted 2 saved values');
    s.undo();
    expect(s.state.savedValues.map((v) => v.name)).toEqual(['A', 'B']);
    expect(newSession().clearSaved()).toBe(false);
  });
});

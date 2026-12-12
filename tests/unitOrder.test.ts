import { describe, expect, it } from 'vitest';
import { AppState, Settings } from '../src/core/appState';
import { Formats } from '../src/core/formats';
import { CalculatorSession } from '../src/core/session';
import { StateStore } from '../src/core/stateStore';

/** Web only: the unit tiles can be put in the user's own order. */
const ids = (settings: Settings, power = 1): string[] => settings.orderedFormats(power).map((f) => f.id);

describe('unit order', () => {
  it('starts in the usual order', () => {
    const settings = new Settings();
    expect(settings.orderedFormats(1)).toEqual(Formats.forPower(1));
    expect(settings.formatOrder).toEqual([]);
  });

  it('places a unit before or after another', () => {
    const settings = new Settings();
    settings.placeFormat(Formats.Millimeters, Formats.FeetInches);
    expect(ids(settings)).toEqual(['mm', 'ft-in', 'in-frac', 'ft', 'in', 'yd', 'm', 'cm']);
    settings.placeFormat(Formats.Meters, Formats.Millimeters, true);
    expect(ids(settings)).toEqual(['mm', 'm', 'ft-in', 'in-frac', 'ft', 'in', 'yd', 'cm']);
    settings.placeFormat(Formats.Millimeters, Formats.Centimeters, true);
    expect(ids(settings)).toEqual(['m', 'ft-in', 'in-frac', 'ft', 'in', 'yd', 'cm', 'mm']);
  });

  it('keeps each dimension to itself', () => {
    const settings = new Settings();
    settings.placeFormat(Formats.Millimeters, Formats.FeetInches);
    settings.placeFormat(Formats.SquareMeters, Formats.SquareFeet);
    settings.placeFormat(Formats.Millimeters, Formats.SquareFeet); // a length can't go among areas
    expect(ids(settings)[0]).toBe('mm');
    expect(ids(settings, 2)).toEqual(['m2', 'ft2', 'in2', 'yd2', 'ac', 'ha']);
    expect(ids(settings, 3)).toEqual(Formats.forPower(3).map((f) => f.id));
  });

  it('moving everything back leaves nothing to reset', () => {
    const settings = new Settings();
    settings.placeFormat(Formats.Inches, Formats.FeetInches);
    expect(settings.formatOrder.length).toBeGreaterThan(0);
    settings.placeFormat(Formats.FeetInches, Formats.Inches);
    expect(settings.formatOrder).toEqual([]);
  });

  it('the tiles, and the visible formats, follow the order', () => {
    const state = new AppState();
    state.settings.placeFormat(Formats.Millimeters, Formats.FeetInches);
    state.settings.setVisible(Formats.Yards, false);
    const session = new CalculatorSession(state);
    session.setInput('1m');
    const tiles = session.display!.tiles.map((t) => t.format.id);
    expect(tiles[0]).toBe('mm');
    expect(tiles).not.toContain('yd');
    expect(state.settings.visibleFormats(1).map((f) => f.id)).toEqual(tiles);
    // The values don't depend on the order.
    expect(session.display!.tiles.find((t) => t.format === Formats.Millimeters)!.value).toBe('1,000.0 mm');
  });

  it('is saved and loaded, dropping ids it does not know', () => {
    const state = new AppState();
    state.settings.placeFormat(Formats.Millimeters, Formats.FeetInches);
    const json = StateStore.toJson(state);
    expect(ids(StateStore.fromJson(json).state.settings)[0]).toBe('mm');

    const raw = JSON.parse(json);
    raw.settings.formatOrder = ['cm', 'nope', 7, 'cm', 'm'];
    const loaded = StateStore.fromJson(JSON.stringify(raw)).state.settings;
    expect(loaded.formatOrder).toEqual(['cm', 'm']);
    expect(ids(loaded)).toEqual(['cm', 'm', 'ft-in', 'in-frac', 'ft', 'in', 'yd', 'mm']);
  });

  it('a file without an order (the desktop app, older versions) loads in the usual order', () => {
    const raw = JSON.parse(StateStore.toJson(new AppState()));
    delete raw.settings.formatOrder;
    expect(StateStore.fromJson(JSON.stringify(raw)).state.settings.orderedFormats(1)).toEqual(Formats.forPower(1));
  });
});

import { Fragment } from 'preact';
import { isTouch } from './ExpressionInput';
import { Anchor, Popover } from './Popover';

const typing: [string, string][] = [
  ['5\'6 1/2"', 'Feet and inches. Also 5\'-6 1/2" or 5 ft 6.5 in'],
  ['6-1/2"', 'Inches with a fraction (or 6 1/2")'],
  ['2 " 5 / 8', 'A fraction typed after the inch mark joins the inches: 2 5/8"'],
  ['1.2m + 300mm', 'Mix any units: mm cm m km in ft yd mi'],
  ['1m + 1', "A number without a unit takes the sum's unit"],
  ['5\' - 6"', 'Subtract. Coloured operators show how it was read'],
  ["12' x 14'", 'Area. Length × width × depth gives volume'],
  ['16 yd3 + 10%', 'Add waste or a discount'],
  ['… to mm', 'Show in a unit: to m2, to ft-in, to yd3'],
  ["√(9'² + 12'²)", 'Diagonal. Also sqrt( ), ^2, ³ and π'],
  ['@  ans  mem', 'A saved value (type @ to pick), the last answer, memory'],
];

const keyboard: [string[][], string][] = [
  [[['Enter']], 'Add to the tape'],
  [[['Esc']], 'Clear'],
  [[['↑'], ['↓']], 'Earlier calculations'],
  [[['Ctrl', 'C']], 'Copy the result'],
  [[['Ctrl', 'Shift', 'C']], 'Copy options'],
  [[['Ctrl', 'U']], 'Answer in the first unit typed, or fixed'],
  [[['Ctrl', 'S']], 'Save the result as @A, @B…'],
  [[['Alt', '1…9'], ['Ctrl', '1…9']], 'Insert a saved value'],
  [[['Ctrl', 'Z'], ['Ctrl', 'Y']], 'Undo or redo typing, or bring back a deletion'],
  [[['Ctrl', 'L']], 'Select the calculation'],
  [[['Alt', 'F'], ['Alt', 'I']], 'Type \' or "'],
  [[['Ctrl', 'M']], 'Full or compact layout'],
  [[['Ctrl', ',']], 'Settings'],
];

/** What the keypad does beyond what its keys show, for touch screens (which have no keyboard table). */
const keypad: [string, string][] = [
  ['⅛ ¼ ½ …', 'Adds the fraction to the number just typed'],
  ['x²', "Squares what was typed: 12' then x² is 144 ft²"],
  ['Hold a unit key', 'Square and cubic units: ft², m³, yd³'],
  ['Hold √', 'π'],
  ['Hold =', 'Add to or subtract from memory'],
  ['Hold ⌫', 'Keeps deleting'],
  ['Hold a unit, a saved value or a tape entry', 'Copy, move, rename and more'],
  ['Back', 'Closes a menu, the tape or Settings'],
];

/** Typing examples, then a keyboard table (F1) or, on a touch screen, what the keypad can do. */
export function Help({ anchor, onClose }: { anchor: Anchor; onClose: () => void }) {
  return (
    <Popover anchor={anchor} onClose={onClose} class="help" label="Typing help">
      <h2 class="pop-title">Typing measurements</h2>
      <dl class="help-grid">
        {typing.map(([example, meaning]) => (
          <Fragment key={example}>
            <dt>
              <code>{example}</code>
            </dt>
            <dd>{meaning}</dd>
          </Fragment>
        ))}
      </dl>
      {isTouch() && (
        <>
          <h2 class="pop-title">Keypad</h2>
          <dl class="help-grid">
            {keypad.map(([key, action]) => (
              <Fragment key={key}>
                <dt>{key}</dt>
                <dd>{action}</dd>
              </Fragment>
            ))}
          </dl>
        </>
      )}
      <div class="help-keys">
      <h2 class="pop-title">Keyboard</h2>
      <dl class="help-grid keys">
        {keyboard.map(([combos, action]) => (
          <Fragment key={action}>
            <dt>
              {combos.map((combo, c) => (
                <Fragment key={c}>
                  {c > 0 && <span class="muted"> / </span>}
                  {combo.map((key, k) => (
                    <Fragment key={k}>
                      {k > 0 && <span class="muted">+</span>}
                      <kbd>{key}</kbd>
                    </Fragment>
                  ))}
                </Fragment>
              ))}
            </dt>
            <dd>{action}</dd>
          </Fragment>
        ))}
      </dl>
      </div>
    </Popover>
  );
}

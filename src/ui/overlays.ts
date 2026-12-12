/**
 * The phone's Back button (and the browser's) closes what is open on top of the calculator: a menu, a
 * form, the tape drawer, Settings. Without this, Back leaves the app and the calculation is gone.
 *
 * While anything is open there is one extra entry in the browser's history. Back takes that entry
 * away, which closes the newest layer (and the entry is put back if more are still open). When the last
 * layer closes some other way, the entry is stepped back over.
 */
const closers: (() => void)[] = [];
let hasEntry = false;
/** Steps back that we asked for ourselves: not the user's Back. */
let ownSteps = 0;
let listening = false;

function pushEntry(): boolean {
  try {
    history.pushState({ cubitLayer: true }, '');
    return true;
  } catch {
    return false; // history unavailable (some embedded views): Back simply isn't handled
  }
}

function onPopState(): void {
  if (ownSteps > 0) {
    ownSteps--;
    return;
  }
  hasEntry = false;
  closers.pop()?.();
  if (closers.length > 0) hasEntry = pushEntry();
}

/**
 * Call when a layer opens, with what closes it. Returns what to call when it has closed, however that
 * happened (its own button, Esc, a tap outside, or Back).
 */
export function layerOpened(close: () => void): () => void {
  if (typeof history === 'undefined' || typeof window === 'undefined') return () => {};
  if (!listening) {
    listening = true;
    window.addEventListener('popstate', onPopState);
  }
  closers.push(close);
  if (!hasEntry) hasEntry = pushEntry();
  return () => {
    const at = closers.lastIndexOf(close);
    if (at < 0) return; // Back already took it off
    closers.splice(at, 1);
    // A menu that opens a form closes and reopens in one go: wait a moment before giving the entry up.
    setTimeout(() => {
      if (closers.length > 0 || !hasEntry) return;
      hasEntry = false;
      ownSteps++;
      history.back();
    }, 0);
  };
}

/** A page reloaded with a layer open starts on that layer's history entry with nothing to close: clear its mark. */
export function dropStaleLayer(): void {
  try {
    if (history.state && typeof history.state === 'object' && 'cubitLayer' in history.state) history.replaceState(null, '');
  } catch {
    // Nothing to tidy.
  }
}

let quietUntil = 0;
let quietListening = false;

/**
 * Drops clicks for a moment. A panel that closes under a finger (the tape drawer after a row is
 * tapped) would otherwise hand a quick second tap to whatever key was beneath it.
 */
export function quietClicks(ms = 350): void {
  quietUntil = Date.now() + ms;
  if (quietListening || typeof document === 'undefined') return;
  quietListening = true;
  document.addEventListener(
    'click',
    (e) => {
      if (Date.now() >= quietUntil) return;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
}

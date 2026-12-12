/**
 * Keeps two CSS variables current on phones, so sheets stay clear of the on-screen keyboard:
 * --visible-height is the part of the page the keyboard leaves visible, and --keyboard-inset is what it
 * covers at the bottom (iPhones draw the keyboard over the page instead of resizing it).
 */
export function trackKeyboard(): () => void {
  const view = window.visualViewport;
  if (!view) return () => {};
  const root = document.documentElement;
  const update = (): void => {
    // Pinch-zoom also shrinks the visual viewport; that isn't a keyboard.
    if (view.scale > 1.01) {
      root.style.removeProperty('--visible-height');
      root.style.removeProperty('--keyboard-inset');
      return;
    }
    const covered = Math.round(window.innerHeight - view.height - view.offsetTop);
    root.style.setProperty('--visible-height', `${Math.round(view.height)}px`);
    root.style.setProperty('--keyboard-inset', `${covered > 80 ? covered : 0}px`);
    // The field being typed in stays in view inside its sheet.
    const field = document.activeElement;
    if (covered > 80 && field instanceof HTMLElement && field.closest('.popover')) field.scrollIntoView({ block: 'nearest' });
  };
  update();
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  return () => {
    view.removeEventListener('resize', update);
    view.removeEventListener('scroll', update);
  };
}

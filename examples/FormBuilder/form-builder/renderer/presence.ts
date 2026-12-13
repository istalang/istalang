/**
 * How what a form shows comes and goes (the `motion` library): props to spread on any `motion`
 * element, inside `AnimatePresence` with `initial={false}`, so what is there when a form first shows
 * doesn't animate in. Their transition is the default (motion-defaults.tsx).
 *
 * - `reveal` grows an element in from nothing and shrinks it out, clipping its content only while
 *   it moves, so a control's focus ring isn't cut off once it has arrived: for what a form's rules
 *   show or hide, a list item or a block alike.
 * - `fade` and `pop` are its kin for what can't grow: a table row, a card in a grid.
 */

const hidden = { opacity: 0, height: 0, overflow: 'hidden' } as const;

/** A `motion` element's props growing it in when it appears and shrinking it out when it leaves. */
export const reveal = {
  initial: hidden,
  animate: { opacity: 1, height: 'auto', transitionEnd: { overflow: 'visible' } },
  exit: hidden,
} as const;

/** Fading in and out, for what can't change height: a table row. */
export const fade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;

const shrunk = { opacity: 0, scale: 0.96 } as const;

/** Popping in and out, for a card in a grid, whose neighbours move to make room. */
export const pop = { initial: shrunk, animate: { opacity: 1, scale: 1 }, exit: shrunk } as const;

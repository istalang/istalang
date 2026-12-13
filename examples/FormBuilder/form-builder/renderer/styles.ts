/**
 * The renderer's shared looks, as Tailwind class lists: each one that more than one component
 * draws (a text box, a button, a panel) has its home here, so the controls stay alike. A look one
 * component alone draws stays in that component.
 *
 * - Every color is an `fb-*` theme variable (renderer.css), so these lists hold no dark variant.
 * - A control showing errors marks itself `aria-invalid`, and its look reads that, never a prop.
 */

/** Joins class lists, skipping the absent ones. */
export function cx(...lists: readonly (string | false | null | undefined)[]): string {
  return lists.filter(Boolean).join(' ');
}

/**
 * The focus ring every interactive element shows when it is focused from the keyboard, or, a text
 * box, focused at all (browsers match `:focus-visible` on any focus of one). `Within` and `Peer`
 * draw it on an element whose focus is a control inside it or beside it: a chip's label, a
 * switch's track. Tailwind finds whole class names only, so each one is spelled out.
 */
export const focusRing =
  'outline-none focus-visible:border-fb-accent focus-visible:ring-4 focus-visible:ring-fb-accent/25';
export const focusRingWithin = 'has-focus-visible:ring-4 has-focus-visible:ring-fb-accent/25';
export const focusRingPeer = 'peer-focus-visible:ring-4 peer-focus-visible:ring-fb-accent/25';

/** A text box: an input, textarea or select. */
export const textBox = cx(
  'w-full min-w-0 rounded-fb border border-fb-line bg-fb-surface px-3.5 py-2.5 text-sm text-fb-ink shadow-xs',
  'placeholder:text-fb-muted/70 transition-[border-color,box-shadow] duration-150',
  'hover:border-fb-muted/50',
  focusRing,
  'aria-invalid:border-fb-danger aria-invalid:focus-visible:ring-fb-danger/25',
  // `:read-only` matches every control a user can't type in (a select too), so the attribute is
  // read instead.
  // biome-ignore lint/security/noSecrets: a class list, whose brackets read as entropy.
  '[&[readonly]]:bg-fb-sunken [&[readonly]]:text-fb-muted',
  'disabled:cursor-not-allowed disabled:opacity-60',
);

/** A text box with a leading icon: room for it on the start side. */
export const textBoxWithIcon = cx(textBox, 'ps-10');

/** The icon inside a text box's start. */
export const textBoxIcon =
  'pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-fb-muted';

const buttonBase = cx(
  'inline-flex items-center justify-center gap-2 rounded-fb text-sm font-medium transition-all duration-150',
  'disabled:pointer-events-none disabled:opacity-40 active:scale-[0.98]',
  focusRing,
);

/** The form's main action. */
export const primaryButton = cx(
  buttonBase,
  'bg-fb-accent px-5 py-2.5 text-fb-accent-ink shadow-lg shadow-fb-accent/25 hover:brightness-110 hover:shadow-fb-accent/40',
);

/** A secondary action: wizard navigation. */
export const secondaryButton = cx(
  buttonBase,
  'border border-fb-line bg-fb-surface px-4 py-2 text-fb-ink shadow-xs hover:bg-fb-sunken',
);

/** Adding a row: a dashed call to grow the repeat. */
export const addButton = cx(
  buttonBase,
  'w-full border border-dashed border-fb-line px-4 py-2.5 text-fb-muted hover:border-fb-accent hover:bg-fb-accent/5 hover:text-fb-accent-text',
);

/** A quiet icon-only action: removing a row. */
export const iconButton = cx(
  buttonBase,
  'size-8 shrink-0 text-fb-muted hover:bg-fb-danger/10 hover:text-fb-danger',
);

/** A choice drawn as a chip: a radio's or an autocomplete's option. */
export const chip = cx(
  'inline-flex cursor-pointer items-center gap-2 rounded-full border border-fb-line bg-fb-surface px-3.5 py-1.5 text-sm text-fb-ink transition-colors duration-150',
  'hover:border-fb-accent/60 has-checked:border-fb-accent has-checked:bg-fb-accent/10 has-checked:text-fb-accent-text',
  'aria-pressed:border-fb-accent aria-pressed:bg-fb-accent/10 aria-pressed:text-fb-accent-text',
  'has-disabled:cursor-not-allowed has-disabled:opacity-60',
  focusRingWithin,
);

/** A group of nodes framed together: a section, a repeat, a variant. */
export const panel = 'rounded-fb border border-fb-line bg-fb-surface p-5 shadow-fb sm:p-6';

/** A panel nested in another: framed lighter. */
export const innerPanel = 'rounded-fb border border-fb-line bg-fb-sunken/60 p-4';

/** A panel's title. */
export const panelTitle = 'text-base font-semibold tracking-tight text-fb-ink';

/** A field's label. */
export const fieldLabel = 'text-sm font-medium text-fb-ink';

/** Quiet text under a control or title. */
export const hint = 'text-xs leading-relaxed text-fb-muted';

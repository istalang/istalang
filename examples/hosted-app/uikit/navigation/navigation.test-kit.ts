/** Navigation's test drawings (steps/, tabs/): an option as it crosses. */

/** An option `value` labelled `label`, with no description or icon. */
export const optionOf = (value: string, label = value) => ({
  value,
  label,
  description: null,
  icon: null,
});

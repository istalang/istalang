/** An option as it crosses, for the tests of what takes options. */

/** An option `value` labelled `label`, with no description, icon or count. */
export const optionOf = (value: string, label = value) => ({
  value,
  label,
  description: null,
  icon: null,
  count: null,
});

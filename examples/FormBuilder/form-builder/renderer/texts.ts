/**
 * The renderer's own words: its buttons and statuses, never a form's, which the tree gives already
 * translated. One home, so a consumer translating the renderer edits one object.
 */

export const texts = {
  starting: 'Starting…',
  submit: 'Submit',
  failed: 'The form failed:',
  add: 'Add',
  remove: 'Remove',
  back: 'Back',
  next: 'Next',
  unanswered: '—',
  chooseFile: 'Choose a file',
  picked: 'Picked:',
  step: (index: number, count: number) => `Step ${index} of ${count}`,
  card: (index: number) => `#${index}`,
  unsupportedMount: (label: string | null) =>
    `${label ?? 'A dynamic form'}: dynamic forms are not supported by this renderer.`,
  mountData: 'Its data, as JSON',
} as const;

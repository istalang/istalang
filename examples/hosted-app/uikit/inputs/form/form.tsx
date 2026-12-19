/**
 * A form's view: its form-wide errors above, a summary in the danger tone (the alert icon, how many
 * things need attention, then each); its fields in up to 2 equal
 * columns (layout/grid/columns.tsx), a field spanning `Full` taking the row; its actions below, on
 * the actions row.
 */

import { CircleAlert } from 'lucide-react';
import { ActionsRow } from '../../actions/actions-row.tsx';
import { uiOf } from '../../kit/ui.ts';
import { Columns } from '../../layout/grid/columns.tsx';
import { toneColours } from '../../values/tone/tone.ts';
import { form } from './form.schema.ts';

const danger = toneColours.Danger;

/** The summary's title, by how many errors it holds. */
const attention = (count: number) =>
  count === 1 ? '1 thing needs attention' : `${count} things need attention`;

function Errors({ errors }: { readonly errors: readonly string[] }) {
  if (errors.length === 0) {
    return null;
  }
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3.5 ${danger.wash} ${danger.border}`}
      role="alert"
    >
      <CircleAlert aria-hidden="true" className={`mt-0.5 size-4.5 shrink-0 ${danger.text}`} />
      <div className="flex flex-col gap-1">
        <p className={`font-semibold text-base ${danger.text}`}>{attention(errors.length)}</p>
        <ul className="flex list-disc flex-col gap-0.5 ps-4 text-ink-1 text-row">
          {errors.map((error, index) => (
            <li key={index}>{error}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export const formUi = uiOf(form, {
  view: ({ columns, errors, actions, children }) => (
    <div className="flex flex-col gap-4">
      <Errors errors={errors} />
      <Columns columns={columns} gap="gap-4" most={2}>
        {children}
      </Columns>
      <ActionsRow buttons={actions} />
    </div>
  ),
  text: ({ errors }) => errors.map((error) => `! ${error}`).join(' | '),
});

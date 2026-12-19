/**
 * A form's view: its form-wide errors above, in the danger tone; its fields in up to 2 equal
 * columns (layout/grid/columns.tsx), a field spanning `Full` taking the row; its actions below, on
 * the actions row.
 */

import { ActionsRow } from '../../actions/actions-row.tsx';
import { uiOf } from '../../kit/ui.ts';
import { Columns } from '../../layout/grid/columns.tsx';
import { toneColours } from '../../values/tone/tone.ts';
import { form } from './form.schema.ts';

const danger = toneColours.Danger;

function Errors({ errors }: { readonly errors: readonly string[] }) {
  if (errors.length === 0) {
    return null;
  }
  return (
    <ul
      className={`flex flex-col gap-1 rounded-xl border px-4 py-3 text-row ${danger.wash} ${danger.border} ${danger.text}`}
      role="alert"
    >
      {errors.map((error, index) => (
        <li key={index}>{error}</li>
      ))}
    </ul>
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

/**
 * A form's view: its form-wide errors above, a danger alert (feedback/alert/alert.tsx) titled by
 * how many things need attention, listing each; its fields in up to 2 equal
 * columns (layout/grid/columns.tsx), a field spanning `Full` taking the row; its actions below, on
 * the actions row.
 */

import { ActionsRow } from '../../actions/actions-row.tsx';
import { AlertFrame } from '../../feedback/alert/alert.tsx';
import { uiOf } from '../../kit/ui.ts';
import { Columns } from '../../layout/grid/columns.tsx';
import { form } from './form.schema.ts';

/** The summary's title, by how many errors it holds. */
const attention = (count: number) =>
  count === 1 ? '1 thing needs attention' : `${count} things need attention`;

function Errors({ errors }: { readonly errors: readonly string[] }) {
  if (errors.length === 0) {
    return null;
  }
  return (
    <AlertFrame title={attention(errors.length)} tone="Danger">
      <ul className="flex list-disc flex-col gap-0.5 ps-4 text-row">
        {errors.map((error, index) => (
          <li key={index}>{error}</li>
        ))}
      </ul>
    </AlertFrame>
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

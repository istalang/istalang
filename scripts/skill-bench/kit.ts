/**
 * The library an app task uses, as its prompt gives it: the declarations of the kit's modules, read from
 * the kit itself. Every app task and every setup gets the same text, so what is measured is the
 * language, not the kit; a report holds its hash.
 *
 * - Of the UI kit's hundreds of names, only those an app of this size draws with are listed.
 * - Each comes with the first paragraph of its documentation: the rest says how it looks.
 */

import type { DescribedModule } from '../../src/documentation/declarations.ts';
import { describeModules } from '../../src/documentation/index.ts';
import { baseFolder } from './tasks.ts';

const uikit = '/lib/uikit/uikit';

/** The modules an app imports the kit from, in the order they are shown. */
const kitModules = [
  '/lib/contract/people',
  '/lib/contract/tables',
  '/lib/appkit/app/app',
  '/lib/appkit/schedules/schedules',
  '/lib/appkit/tables/tables',
  '/lib/appkit/views/show',
  '/lib/appkit/pages/page',
  '/lib/appkit/inbox/inbox',
  uikit,
];

/** What is shown of the UI kit. */
const uikitNames: ReadonlySet<string> = new Set([
  ...['Node', 'Children', 'ViewSetup', 'Action', 'responds', 'calls', 'runs', 'query', 'Fetched'],
  ...['page', 'section', 'card', 'CardVariant', 'stack', 'row', 'grid', 'actions', 'when'],
  ...['button', 'ButtonVariant', 'text', 'heading', 'badge', 'Tone', 'stat', 'progress', 'alert'],
  ...['textInput', 'textArea', 'numberInput', 'datePicker', 'checkbox', 'switch', 'singleSelect'],
  ...['Option', 'emptyState', 'table', 'TableColumn', 'tableRow', 'Align', 'Size'],
]);

/** The kit's declarations, as an app task's prompt shows them. */
export function kitDeclarations(): string {
  return describeModules(kitModules, baseFolder('app'))
    .map((module) => `## ${module.path}\n\n\`\`\`ista\n${declarationsOf(module)}\n\`\`\``)
    .join('\n\n');
}

function declarationsOf({ path, declarations }: DescribedModule): string {
  return declarations
    .filter(({ name }) => path !== uikit || uikitNames.has(name))
    .map(({ head, doc }) => `${commented(doc)}${head}`)
    .join('\n\n');
}

const blankLines = /\n\s*\n/u;

/** The first paragraph of `doc`, as the comment above a declaration. */
function commented(doc: string | undefined): string {
  const [paragraph = ''] = doc?.trim().split(blankLines) ?? [];
  return paragraph === ''
    ? ''
    : `${paragraph
        .split('\n')
        .map((line) => `# ${line}`)
        .join('\n')}\n`;
}

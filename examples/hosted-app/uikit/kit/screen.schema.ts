/**
 * What a view and the platform's renderer exchange, as messages between the view and the endpoint
 * named `"screen"` in the person's browser. Declared once here, generated as the view's ista types
 * (kit/input.ista, covering.ista, output.ista) and read by the page as these schemas' types
 * (platform/web/screen.ts), so neither side mirrors the other.
 *
 * - What did nothing is told as a toast (toast.ista), never kept in the output.
 * - The opener knows its modal, so the platform derives nothing from instance names.
 */

import { z } from 'zod';
import type { Node } from '../components.ts';
import { size } from '../values/size/size.schema.ts';
import { json, structOf, variantsOf } from './ista-types.ts';
import { SMALL_WINDOW } from './styling/size-class.ts';

export const input = variantsOf(
  'Input',
  {
    Opened: {},
    Dismissed: {},
    Event: { node: z.string(), value: json<unknown>() },
  },
  {
    about:
      'What the renderer sends a view: that it is shown, that its dialog was closed, or what the person did in it.',
    members: {
      Opened:
        'A pane shows the view, and again whenever the browser reconnects: the view asks its queries again and tells its parent it is open.',
      Dismissed:
        'The person closed the dialog the view shows in (Escape, its close button or a press outside): a modal view is done and its parent is told.',
      Event:
        'An edit or a press. `node` is the path from the root of the drawing to what was edited or pressed, such as `/children/1/value`; `value` is what the person entered, as JSON, `null` for a press. Where nothing takes it, it is refused and told to the person as a danger toast.',
    },
  },
);

export const covering = structOf(
  'Covering',
  {
    view: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    size,
  },
  {
    about: 'A modal shown over a view: its own view, drawn in a dialog.',
    members: {
      view: "The name of the modal's own view, which fills the dialog and takes its edits and presses as any view does.",
      title: "The dialog's heading.",
      description: 'A line under the title, in the secondary ink; none draws no line.',
      size: `The dialog's width (\`Size.Sm\` 400 px, \`Md\` 560, \`Lg\` 800), a full-screen sheet in a window under ${SMALL_WINDOW} px.`,
    },
  },
);

export const output = structOf(
  'Output',
  {
    drawing: json<Node>(),
    covered: covering.nullable(),
  },
  {
    about:
      'What a view sends the renderer each time it has handled something: its drawing, and the modal over it.',
    members: {
      drawing:
        "The view's whole tree as JSON: each node its component's `_type` and props, nested components as arrays.",
      covered:
        "The modal over the view, none when there is none or it hasn't started yet; one at a time.",
    },
  },
);

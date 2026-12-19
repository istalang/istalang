/** Text's view: its markdown rendered. */

import Markdown from 'react-markdown';
import { uiOf } from '../../kit/ui.ts';
import { text } from './text.schema.ts';

export const textUi = uiOf(text, {
  view: ({ markdown }) => (
    <div className="text-slate-700 text-sm">
      <Markdown>{markdown}</Markdown>
    </div>
  ),
  text: ({ markdown }) => markdown,
});

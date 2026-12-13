/**
 * Any node of a served form's tree, drawn by its kind and widget (spec §6.4): one recursive
 * component that knows nothing of any particular form. Every node is keyed by its node key, so React
 * keeps a node's elements and state (a wizard's step, an input's draft) across trees.
 * - The runtime gives the host an unchanged node as the same frozen object (spec §17.4), so a node
 *   view is memoized on its node: an edit re-renders only the nodes it changed.
 *
 * - A node's `ui.parent` (a section's span, an hstack's grow) styles the wrapper its parent layout
 *   puts it in; a table column's width is its header's (repeat-view.tsx).
 * - A layout's label style applies to the fields it holds directly, as spec §4.6 says the parent
 *   layout draws its children's labels: it is handed to each child view (`labels`), and a field
 *   reads it.
 * - A layout's children come and go as the form's rules decide, and animate in and out
 *   (motion.tsx); so do a repeat's rows.
 * - A framed group (section, step, repeat, variant) is drawn as a panel, or, inside another, as a
 *   lighter inner panel (`Frame`), so nesting reads without boxes stacking up.
 * - A repeat's rows are drawn by repeat-view.tsx, a wizard's steps by wizard-view.tsx.
 * - A markdown layout's text is rendered as markdown (react-markdown, which draws no raw HTML), in
 *   a callout.
 * - A dynamic mount (another form, run by the host) is not run: it takes the form's data as JSON
 *   (mount-view.tsx).
 */

import { ChevronDown, Info } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { createContext, memo, type ReactNode, useContext } from 'react';
import Markdown from 'react-markdown';
import { type ByType, byType } from './dispatch.ts';
import { ErrorList } from './error-list.tsx';
import { FieldView } from './field-view.tsx';
import { MountView } from './mount-view.tsx';
import { reveal } from './presence.ts';
import { RadioChips } from './radio-chips.tsx';
import { RepeatRows } from './repeat-view.tsx';
import { cx, fieldLabel, hint, innerPanel, panel, panelTitle } from './styles.ts';
import type {
  FormNode,
  Gap,
  LabelStyle,
  LayoutNode,
  LayoutWidget,
  ParentUi,
  Send,
  VariantNode,
  VariantWidget,
} from './tree.ts';
import { WizardView } from './wizard-view.tsx';

type Labels = LabelStyle['_type'];

interface Props<N> {
  readonly node: N;
  readonly send: Send;
}

/** `node` and what it shows; its fields' labels as `labels` says (`Top` by default). */
export const NodeView = memo(nodeView);

function nodeView({
  node,
  send,
  labels = 'Top',
}: Props<FormNode> & { readonly labels?: Labels }): ReactNode {
  return byType(kinds, node, { send, labels });
}

const kinds = {
  Field: (node, { send, labels }) => <FieldView node={node} send={send} labels={labels} />,
  Layout: (node, { send }) => byType(layouts, node.widget, { node, send }),
  Repeat: (node, { send, labels }) => (
    <Frame as="fieldset" title={node.label} bare={labels === 'Hidden'}>
      <RepeatRows
        node={node}
        send={send}
        draw={(row, rowLabels) => <NodeView node={row} send={send} labels={rowLabels} />}
      />
      <ErrorList errors={node.errors} />
    </Frame>
  ),
  Variant: (node, { send, labels }) => (
    <Frame as="fieldset" title={node.label} bare={labels === 'Hidden'}>
      {byType(variants, node.widget, { node, send })}
      <AnimatePresence initial={false}>
        {node.body === null ? null : (
          <motion.div key={node.body.key} {...reveal}>
            <NodeView node={node.body} send={send} />
          </motion.div>
        )}
      </AnimatePresence>
      <ErrorList errors={node.errors} />
    </Frame>
  ),
  Mount: (node, { send }) => <MountView node={node} send={send} />,
} satisfies ByType<FormNode, { readonly send: Send; readonly labels: Labels }>;

/** Whether a frame is drawn inside another. */
const Framed = createContext(false);

/**
 * A framed group: a panel, or an inner panel inside another, titled when it has a title. A `bare`
 * one, under a layout that hides its children's labels (a table's cell, whose column header names
 * it), has no frame, and its title is for assistive tech only.
 */
function Frame({
  as: Tag,
  title,
  description = null,
  bare = false,
  children,
}: {
  readonly as: 'section' | 'fieldset';
  readonly title: string | null;
  readonly description?: string | null;
  readonly bare?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const nested = useContext(Framed);
  const Title = Tag === 'fieldset' ? 'legend' : 'h3';
  return (
    <Framed value={true}>
      <Tag
        className={cx('grid min-w-0', bare ? 'gap-2' : cx('gap-5', nested ? innerPanel : panel))}
      >
        {title === null && description === null ? null : (
          <div
            className={cx(
              'grid gap-1',
              Tag === 'fieldset' && 'float-left w-full',
              bare && 'sr-only',
            )}
          >
            {title === null ? null : (
              <Title className={nested ? panelTitle : cx(panelTitle, 'text-lg')}>{title}</Title>
            )}
            {description === null ? null : <p className={hint}>{description}</p>}
          </div>
        )}
        {children}
      </Tag>
    </Framed>
  );
}

const layouts = {
  Section: ({ title, description, collapsible, labels }, props) =>
    collapsible === true ? (
      <details open={true} className={cx('group', panel)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
          <span className="grid gap-1">
            <span className={panelTitle}>{title}</span>
            {description === null ? null : <span className={hint}>{description}</span>}
          </span>
          <ChevronDown
            aria-hidden={true}
            className="size-5 text-fb-muted transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <div className="pt-5">
          <Framed value={true}>
            <Children {...props} labels={labels} />
          </Framed>
        </div>
      </details>
    ) : (
      <Frame as="section" title={title} description={description}>
        <Children {...props} labels={labels} />
      </Frame>
    ),
  Labeled: ({ labels }, props) => <Children {...props} labels={labels} />,
  Money: (_, props) => (
    <div className="grid gap-1.5">
      <span className={fieldLabel}>{props.node.label}</span>
      <Children {...props} className="flex gap-2 *:min-w-0 *:flex-1" />
    </div>
  ),
  Hstack: ({ gap, labels }, props) => (
    <Children
      {...props}
      labels={labels}
      className={cx('flex flex-col sm:flex-row *:min-w-0 sm:*:flex-1', gaps[gap?._type ?? 'Md'])}
    />
  ),
  Wizard: (_, props) => (
    <WizardView node={props.node} step={(step) => <NodeView node={step} send={props.send} />} />
  ),
  Step: ({ title, labels }, props) => (
    <Frame as="section" title={title}>
      <Children {...props} labels={labels} />
    </Frame>
  ),
  Tablerow: (_, props) => <Children {...props} className="flex gap-3 *:min-w-0 *:flex-1" />,
  Markdown: ({ markdown }) => (
    <div className="flex gap-3 rounded-fb border border-fb-accent/20 bg-fb-accent/5 p-4 text-sm leading-relaxed text-fb-ink">
      <Info aria-hidden={true} className="mt-0.5 size-4 shrink-0 text-fb-accent" />
      <div className="grid gap-2 [&_a]:text-fb-accent [&_a]:underline [&_code]:font-mono [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:ps-5">
        <Markdown>{markdown}</Markdown>
      </div>
    </div>
  ),
  Errors: (_, { node }) => <ErrorList errors={node.errors} />,
  Divider: () => <hr className="border-fb-line" />,
} satisfies ByType<LayoutWidget, Props<LayoutNode>>;

const gaps = {
  Sm: 'gap-2',
  Md: 'gap-4',
  Lg: 'gap-6',
} as const satisfies Record<Gap['_type'], string>;

/** A layout's children, each placed as its `ui.parent` says, under its label style. */
function Children({
  node,
  send,
  labels = null,
  className = 'grid gap-5',
}: Props<LayoutNode> & {
  readonly labels?: LabelStyle | null;
  readonly className?: string;
}): ReactNode {
  return (
    <>
      <div className={className}>
        <AnimatePresence initial={false}>
          {node.children.map((child) => (
            <motion.div key={child.key} {...reveal} style={placed(child.parent)}>
              <NodeView node={child} send={send} labels={labels?._type ?? 'Top'} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <ErrorList errors={node.errors} />
    </>
  );
}

const variants = {
  /** A case picker writing the tag, as a row of chips. */
  Inline: (_, { node, send }) => (
    <RadioChips
      name={node.key}
      label={node.label}
      choices={node.cases}
      picked={node.active}
      pick={(each) => send({ _type: 'Set', key: node.key, value: JSON.stringify(each.value) })}
    />
  ),
  /** The active case only: its tag is written elsewhere. */
  Panel: ({ title }) => (title === null ? null : <h4 className={panelTitle}>{title}</h4>),
} satisfies ByType<VariantWidget, Props<VariantNode>>;

/** The styles a parent widget sets on a child's wrapper. */
interface Placement {
  readonly gridColumn?: string;
  readonly flexGrow?: number;
}

/** What a parent widget reads of a child, as the child's wrapper's style. */
function placed(parent: ParentUi | null): Placement {
  return parent === null ? {} : byType(placements, parent, undefined);
}

const placements = {
  Section: ({ span }) => (span === null ? {} : { gridColumn: `span ${span}` }),
  Hstack: ({ grow }) => (grow === null ? {} : { flexGrow: grow }),
  /** A column's width is the table's to draw, on its header (`columnStyle`). */
  Tablerow: () => ({}),
} satisfies ByType<ParentUi, undefined, Placement>;
